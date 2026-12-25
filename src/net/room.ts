import type { Venue } from '../venue.ts'
import { Peer, type DataConnection, type PeerOptions } from 'peerjs'
import { roster, neutral, type Model, type Drive } from '../robot.ts'
import type { Simulation } from '../simulation.ts'
import { Replica, snapshot, type Frame } from './state.ts'

export const validCode = /^[A-Z2-9]{6}$/
const prefix = 'torque-v2-'
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
function makeCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => alphabet[byte & 31]).join('')
}

function options(): PeerOptions {
  const address = import.meta.env.VITE_PEER_SERVER
  if (!address) return {}
  const url = new URL(address)
  const secure = url.protocol === 'https:'
  return { host: url.hostname, path: url.pathname, secure, port: Number(url.port || (secure ? 443 : 80)) }
}

interface Slot { model: Model; ready: boolean; left: boolean }
interface Member extends Slot {
  link?: DataConnection
  drive: Drive
  received: number
  sequence: number
  applied: number
  seen: number
}
type Packet =
  | { kind: 'lobby' | 'start'; seats: Slot[]; you: number; venue: Venue }
  | { kind: 'select'; model: Model; ready: boolean }
  | { kind: 'input'; drive: Drive; seq: number }
  | { kind: 'frame'; frame: Frame; ack: number; countdown: number }
  | { kind: 'reject'; full: boolean }
  | { kind: 'leave' | 'ping' | 'pong' }

interface Events {
  lobby: () => void
  start: (models: Model[], index: number) => Simulation
  end: (reason: string) => void
}

function member(model: Model, link?: DataConnection): Member {
  return { model, link, ready: !link, left: false, sequence: 0, applied: 0, drive: neutral,
    seen: performance.now(), received: 0 }
}

export function validDrive(d: Drive) {
  return d && Number.isFinite(d.turn) && Math.abs(d.turn) <= 1 && Number.isFinite(d.throttle) &&
    Math.abs(d.throttle) <= 1 && typeof d.brake === 'boolean' && typeof d.weapon === 'boolean' &&
    typeof d.right === 'boolean'
}

function send(link: DataConnection, packet: Packet) {
  if (link.open) link.send(packet)
}

// The room owns transport, host authority, and guest prediction. The UI only
// supplies local input and responds to room state changes.
export class Room {
  readonly host: boolean
  readonly code: string
  readonly events: Events
  private readonly peer: Peer
  private readonly timer: number
  private members: Member[] = []
  private uplink?: DataConnection
  private replica = new Replica()
  private seq = 0
  private lastPacket = performance.now()
  private lastSend = -Infinity
  private sentHits = 0
  private finished = false
  private closed = false
  private initial: Model
  private sim?: Simulation
  seats: Slot[] = []
  you = 0
  countdown = 0

  venue: Venue

  constructor(code: string | undefined, model: Model, events: Events, venue: Venue) {
    this.venue = venue
    this.code = code ?? makeCode()
    this.host = !code
    this.initial = model
    this.events = events
    this.peer = new Peer(prefix + (this.host ? this.code : 'guest-' + makeCode() + makeCode()), options())
    this.peer.on('open', () => {
      if (this.closed || this.seats.length) return
      if (this.host) {
        this.members = [member(model)]
        this.broadcast()
      } else {
        const link = this.uplink = this.peer.connect(prefix + this.code, { reliable: true, serialization: 'json' })
        link.on('data', data => this.guestPacket(data as Packet))
        const lost = () => this.close('The host has left the room.')
        link.on('close', lost)
        link.on('error', lost)
      }
    })
    this.peer.on('connection', link => {
      if (!this.host) return link.close()
      link.on('open', () => {
        if (this.closed) return link.close()
        if (this.sim || this.members.length >= 4) {
          send(link, { kind: 'reject', full: this.members.length >= 4 })
          window.setTimeout(() => link.close(), 600)
          return
        }
        const guest = member(roster[this.members.length], link)
        this.members.push(guest)
        link.on('data', data => this.hostPacket(guest, data as Packet))
        link.on('close', () => this.drop(guest))
        link.on('error', () => this.drop(guest))
        this.broadcast()
      })
    })
    this.peer.on('error', err => {
      if (this.closed) return
      if (this.sim && !this.peer.destroyed) return
      this.close(err.type === 'peer-unavailable' ? 'Room not found. Check the code and that the host is online.'
        : err.type === 'unavailable-id' ? 'Room code already in use. Create another room.'
        : 'Could not reach the room service. Check your connection.')
    })
    this.timer = window.setInterval(() => this.heartbeat(), 2000)
  }

  private heartbeat() {
    const now = performance.now()
    if ((!this.host || !this.seats.length) && now - this.lastPacket > 18000) {
      return this.close('Connection timed out. Check the room code and network.')
    }
    if (!this.host) {
      if (this.uplink) send(this.uplink, { kind: 'ping' })
    } else {
      for (const seat of [...this.members]) {
        if (seat.link && !seat.left && now - seat.seen > 18000) this.drop(seat)
      }
      if (this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect()
    }
  }

  private hostPacket(seat: Member, data: Packet) {
    if (this.closed || seat.left || !data || !seat.link) return
    seat.seen = performance.now()
    if (data.kind === 'ping') send(seat.link, { kind: 'pong' })
    if (data.kind === 'leave') return this.drop(seat)
    if (data.kind === 'select' && !this.sim && roster.includes(data.model) && typeof data.ready === 'boolean') {
      seat.model = data.model
      seat.ready = data.ready
      this.broadcast()
    }
    if (data.kind === 'input' && this.sim && Number.isSafeInteger(data.seq) && data.seq > seat.sequence && validDrive(data.drive)) {
      seat.sequence = data.seq
      seat.received = seat.seen
      seat.drive = { ...data.drive, right: seat.drive.right || data.drive.right }
    }
  }

  private guestPacket(data: Packet) {
    if (this.closed || !data) return
    this.lastPacket = performance.now()
    if (data.kind === 'reject') return this.close(data.full ? 'Room full. Four drivers are connected.' : 'This fight has already started.')
    if (data.kind === 'lobby' || data.kind === 'start') {
      if (!['Steel Box', 'Garden Yard'].includes(data.venue) || !Array.isArray(data.seats) || data.seats.length < 2 || data.seats.length > 4 ||
        !Number.isInteger(data.you) || data.you < 1 || !data.seats[data.you] ||
        data.seats.some(p => !p || !roster.includes(p.model) || typeof p.ready !== 'boolean')) return
      const first = !this.seats.length
      this.venue = data.venue
      this.seats = data.seats
      this.you = data.you
      if (data.kind === 'start') return this.begin()
      this.sim = undefined
      this.events.lobby()
      if (first && this.seats[this.you].model !== this.initial) this.select(this.initial, false)
    }
    if (data.kind === 'frame' && this.sim && Number.isSafeInteger(data.ack) && Number.isInteger(data.countdown)) {
      this.countdown = data.countdown
      this.replica.receive(this.sim, data.frame, data.ack, performance.now())
    }
  }

  private drop(member: Member) {
    if (member.left || this.closed) return
    member.left = true
    const i = this.members.indexOf(member)
    if (i < 1) return
    if (this.sim) {
      this.sim.combat!.forfeit(i)
    } else {
      this.members.splice(i, 1)
      this.broadcast()
    }
    member.link?.close()
  }

  private broadcast(start = false) {
    this.seats = this.members.map(({ model, ready, left }) => ({ model, ready, left }))
    this.members.forEach(({ link }, you) => {
      if (link) send(link, { kind: start ? 'start' : 'lobby', seats: this.seats, you, venue: this.venue })
    })
    if (start) this.begin()
    else this.events.lobby()
  }

  select(model: Model, ready: boolean) {
    if (this.sim) return
    if (this.host) {
      this.members[0].model = model
      this.broadcast()
    } else if (this.uplink) send(this.uplink, { kind: 'select', model, ready })
  }

  start() {
    if (this.host && !this.sim && this.members.length >= 2 && this.members.every(m => m.ready)) this.broadcast(true)
  }

  private begin() {
    this.replica = new Replica()
    this.sentHits = this.seq = 0
    this.lastSend = -Infinity
    this.finished = false
    this.countdown = 180
    this.sim = this.events.start(this.seats.map(s => s.model), this.you)
  }

  lobby() {
    if (!this.host) return
    this.sim = undefined
    this.members = this.members.filter(m => !m.left)
    this.members.forEach(m => {
      m.ready = !m.link
      m.drive = neutral
      m.sequence = m.applied = 0
    })
    this.broadcast()
  }

  step(drive: Drive, now: number) {
    const sim = this.sim
    if (!sim || sim.combat!.result) return
    if (this.host) {
      if (this.countdown > 0) { this.countdown--; return }
      sim.multiplayer(this.members.map((m, i) => {
        if (!i) return drive
        m.applied = m.sequence
        const current = now - m.received > 450 ? neutral : m.drive
        if (m.drive.right) m.drive = { ...m.drive, right: false }
        return current
      }))
    } else if (!this.countdown && this.uplink) {
      this.seq++
      if (now - this.lastSend >= 30 || drive.right) {
        send(this.uplink, { kind: 'input', drive, seq: this.seq })
        this.lastSend = now
      }
      this.replica.predict(sim, this.seq, drive)
    }
  }

  flush(now: number) {
    if (!this.sim || this.finished) return
    if (!this.host) return this.replica.display(this.sim, now)
    const match = this.sim.combat!
    if (!match.result && now - this.lastSend < 45) return
    const frame = snapshot(match, this.sentHits)
    for (const member of this.members) {
      if (member.link && !member.left) send(member.link, { kind: 'frame', frame, ack: member.applied, countdown: this.countdown })
    }
    this.lastSend = now
    this.sentHits = match.impacts.length
    this.finished = !!match.result
  }

  close(reason = '') {
    if (this.closed) return
    this.closed = true
    window.clearInterval(this.timer)
    if (this.uplink) send(this.uplink, { kind: 'leave' })
    this.peer.destroy()
    this.events.end(reason)
  }
}
