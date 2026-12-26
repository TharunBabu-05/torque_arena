import { isVenue, type Venue } from '../venue.ts'
import { Peer, type DataConnection, type PeerOptions } from 'peerjs'
import { roster, neutral, type Drive, type Entry } from '../robot.ts'
import { cleanLook, randomLook } from '../looks.ts'
import { cleanRules, MAX_DRIVERS, validRules, type Rules } from '../rules.ts'
import type { Simulation } from '../simulation.ts'
import { impactsSince, Replica, snapshot, type Frame } from './state.ts'
import { decode, encode } from './codec.ts'
import { flag, tidy, validDrive, validLineup, validProfile, validSeats, type Profile, type Seat } from './packets.ts'

const PROTOCOL = 10
// Keep the discovery address stable so old tabs receive the version warning.
const prefix = 'torque-v8-'
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
// A dropped driver has this long to come back before losing the seat.
const GRACE = 20000
const cpuNames = ['Rusty', 'Gizmo', 'Sprocket', 'Diesel', 'Bolts', 'Ratchet', 'Piston', 'Clank']

function makeCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => alphabet[byte & 31]).join('')
}

function options(): PeerOptions {
  const address = import.meta.env?.VITE_PEER_SERVER
  if (!address) return {}
  const url = new URL(address)
  const secure = url.protocol === 'https:'
  return { host: url.hostname, path: url.pathname, secure, port: Number(url.port || (secure ? 443 : 80)) }
}

interface Member extends Seat {
  link?: DataConnection
  token: string
  slot: number
  left: boolean
  lost: number
  drive: Drive
  received: number
  sequence: number
  applied: number
  seen: number
  hits: number
  moments: number
  talk: number[]
}
export interface Setup { venue: Venue; rules: Rules }
type Lobby = Setup & { seats: Seat[]; you: number; running: boolean; token: string; revision: number }
type Packet =
  | { kind: 'hello'; version: number; token: string; profile: Profile }
  | { kind: 'lobby' } & Lobby
  | { kind: 'start'; lineup: Entry[]; slot: number; revision: number } & Setup
  | { kind: 'select'; profile: Profile; ready: boolean; team: number; revision: number }
  | { kind: 'input'; drive: Drive; seq: number; revision: number }
  | { kind: 'chat'; from: number; text: string }
  | { kind: 'reject'; reason: string }
  | { kind: 'ping'; at: number; rtt: number }
  | { kind: 'pong'; at: number }
  | { kind: 'pings'; pings: number[] }
  | { kind: 'leave' }

export interface Events {
  lobby: () => void
  start: (lineup: Entry[], index: number, setup: Setup) => Simulation
  end: (reason: string) => void
  chat: (name: string, text: string, seat: number) => void
  notice: (text: string) => void
}

function send(link: DataConnection | undefined, packet: Packet) {
  if (link?.open) link.send(JSON.stringify(packet))
}
function parse(data: unknown): Packet | undefined {
  if (typeof data !== 'string' || data.length > 12000) return
  try {
    const packet = JSON.parse(data)
    return packet && typeof packet === 'object' ? packet : undefined
  } catch { return }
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
  private revision = 0
  private lastPacket = performance.now()
  private lastDial = 0
  private lastSend = -Infinity
  private pending = { right: false, power: false }
  private finished = false
  private closed = false
  private token = ''
  private profile: Profile
  private sim?: Simulation
  seats: Seat[] = []
  you = 0
  running = false
  countdown = 0
  ping = 0
  venue: Venue
  rules: Rules

  constructor(code: string | undefined, profile: Profile, events: Events, setup: Setup) {
    this.venue = setup.venue
    this.rules = setup.rules
    this.code = code ?? makeCode()
    this.host = !code
    this.profile = profile
    this.events = events
    this.peer = new Peer(prefix + (this.host ? this.code : 'guest-' + makeCode() + makeCode()), options())
    this.peer.on('open', () => {
      if (this.closed || this.seats.length) return
      if (this.host) {
        this.members = [this.member(profile)]
        this.broadcast()
      } else this.dial()
    })
    this.peer.on('connection', link => this.greet(link))
    this.peer.on('error', err => {
      // Losing the broker does not affect drivers who are already connected.
      if (this.closed || this.seats.length) return
      this.close(err.type === 'peer-unavailable' ? 'Room not found. Check the code and that the host is online.'
        : err.type === 'unavailable-id' ? 'Room code already in use. Create another room.'
        : 'Could not reach the room service. Check your connection.')
    })
    this.timer = window.setInterval(() => this.heartbeat(), 2000)
    window.addEventListener('pagehide', this.goodbye)
  }

  private goodbye = () => {
    if (this.host) for (const m of this.members) send(m.link, { kind: 'leave' })
    else send(this.uplink, { kind: 'leave' })
  }

  private member(profile: Profile, link?: DataConnection): Member {
    const now = performance.now()
    const crew = this.members.filter(m => !m.left)
    const gold = crew.filter(m => m.team === 0).length
    return {
      name: this.nickname(profile.name), model: profile.model, look: cleanLook(profile.look), link, ready: !link,
      team: Number(gold > crew.length - gold), wins: 0, ping: 0, waiting: !!this.sim, away: false,
      token: makeCode() + makeCode(), slot: -1, left: false, lost: 0, drive: neutral, received: now, seen: now,
      sequence: 0, applied: 0, hits: 0, moments: 0, talk: [],
    }
  }

  private nickname(value: string, self?: Member) {
    const base = tidy(value, 14) || 'Driver'
    let name = base
    for (let n = 2; this.members.some(m => m !== self && !m.left && m.name === name); n++) name = base.slice(0, 12) + ' ' + n
    return name
  }

  // Guest side. Also used to come back after an interrupted connection.
  private dial() {
    this.lastDial = performance.now()
    const old = this.uplink
    const link = this.uplink = this.peer.connect(prefix + this.code, { reliable: true, serialization: 'raw' })
    old?.close()
    if (!link) return
    link.on('open', () => {
      if (link !== this.uplink || this.closed) return link.close()
      send(link, { kind: 'hello', version: PROTOCOL, token: this.token, profile: this.profile })
    })
    link.on('data', data => { if (link === this.uplink) this.guestPacket(data) })
    const lost = () => {
      if (link !== this.uplink || this.closed) return
      if (!this.seats.length) this.close('The host has left the room.')
      else this.events.notice('Connection lost. Reconnecting…')
    }
    link.on('close', lost)
    link.on('error', lost)
  }

  // Host side. A connection has no seat until it introduces itself.
  private greet(link: DataConnection) {
    if (!this.host || this.closed) return link.close()
    let seat: Member | undefined
    const refuse = (reason: string) => {
      send(link, { kind: 'reject', reason })
      window.setTimeout(() => link.close(), 600)
    }
    const patience = window.setTimeout(() => { if (!seat) link.close() }, 10000)
    link.on('data', data => {
      const packet = parse(data)
      if (!packet || this.closed) return
      if (seat) { if (seat.link === link) this.hostPacket(seat, packet); return }
      if (packet.kind !== 'hello') return
      window.clearTimeout(patience)
      if (packet.version !== PROTOCOL) return refuse('This room uses a different game version. Refresh the page and try again.')
      const known = packet.token && this.members.find(m => m.token === packet.token && m.link && !m.left)
      if (known) {
        const previous = known.link
        seat = known
        Object.assign(known, { link, lost: 0, away: false, seen: performance.now(), received: performance.now(), drive: neutral })
        previous?.close()
        this.events.notice(known.name + ' reconnected')
        this.broadcast()
        // The result may have been decided while this driver was away.
        if (this.finished && known.slot >= 0) link.send(this.report(known))
        return
      }
      if (!validProfile(packet.profile)) return refuse('This room uses a different game version. Refresh the page and try again.')
      if (this.members.filter(m => !m.left).length >= MAX_DRIVERS) return refuse('Room full. Eight drivers are connected.')
      seat = this.member(packet.profile, link)
      this.members.push(seat)
      this.announce(seat.name + ' joined')
      this.broadcast()
    })
    const closed = () => { if (seat && seat.link === link) this.missing(seat) }
    link.on('close', closed)
    link.on('error', closed)
  }

  private missing(seat: Member) {
    if (seat.left || this.closed || seat.lost) return
    // Leaving on purpose sends a message, so this is a network problem.
    seat.lost = performance.now()
    seat.away = true
    seat.ready = false
    this.events.notice(seat.name + ' lost connection. ' + (this.sim && seat.slot >= 0 && !this.finished ? 'Autopilot is driving.' : 'Holding the seat.'))
    this.broadcast()
  }

  private heartbeat() {
    const now = performance.now()
    if (this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect()
    if (!this.host) {
      const quiet = now - this.lastPacket
      if (quiet > (this.seats.length ? GRACE : 18000)) return this.close(this.seats.length
        ? 'Lost contact with the host.' : 'Connection timed out. Check the room code and network.')
      if (this.seats.length && (!this.uplink?.open || quiet > 7000) && now - this.lastDial > 5000 && this.peer.open) this.dial()
      return send(this.uplink, { kind: 'ping', at: now, rtt: Math.round(this.ping) })
    }
    if (!this.seats.length) {
      if (now - this.lastPacket > 18000) this.close('Could not reach the room service. Check your connection.')
      return
    }
    for (const seat of [...this.members]) {
      if (!seat.link || seat.left) continue
      if (seat.lost ? now - seat.lost > GRACE : now - seat.seen > GRACE) this.drop(seat)
      else if (!seat.lost && now - seat.seen > 9000) this.missing(seat)
    }
    const pings = this.members.filter(m => !m.left).map(m => m.ping)
    this.members.forEach(m => send(m.link, { kind: 'pings', pings }))
    this.seats.forEach((seat, i) => { seat.ping = pings[i] ?? 0 })
  }

  private hostPacket(seat: Member, data: Packet) {
    if (seat.left) return
    seat.seen = performance.now()
    // A stalled uplink can start working again without the channel closing.
    if (seat.away && seat.link?.open && ((data.kind === 'ping' && Number.isFinite(data.at)) ||
        (data.kind === 'input' && data.revision === this.revision && validDrive(data.drive)))) {
      Object.assign(seat, { lost: 0, away: false, drive: neutral, received: seat.seen })
      this.events.notice(seat.name + ' reconnected')
      this.broadcast()
      if (this.finished && seat.slot >= 0) seat.link.send(this.report(seat))
    }
    if (data.kind === 'ping' && Number.isFinite(data.at)) {
      seat.ping = Math.max(0, Math.min(999, Math.round(Number(data.rtt) || 0)))
      send(seat.link, { kind: 'pong', at: data.at })
    }
    if (data.kind === 'leave') return this.drop(seat)
    if (data.kind === 'chat') this.relay(seat, data.text)
    // A map change and Ready can cross on the wire. Never arm a new
    // arena with a response to the last one, or drive with old-round input.
    if (data.kind === 'select' && data.revision === this.revision && !this.sim && validProfile(data.profile) && flag(data.ready) && (data.team === 0 || data.team === 1)) {
      Object.assign(seat, { name: this.nickname(data.profile.name, seat), model: data.profile.model,
        look: cleanLook(data.profile.look), ready: data.ready, team: data.team })
      this.broadcast()
    }
    if (data.kind === 'input' && data.revision === this.revision && this.sim && seat.slot >= 0 && Number.isSafeInteger(data.seq) && data.seq > seat.sequence && validDrive(data.drive)) {
      seat.sequence = data.seq
      seat.received = seat.seen
      // Hold one-shot commands until the next simulation step uses them.
      seat.drive = { ...data.drive, right: seat.drive.right || data.drive.right, power: seat.drive.power || data.drive.power }
    }
  }

  private guestPacket(raw: unknown) {
    if (this.closed) return
    this.lastPacket = performance.now()
    if (raw instanceof ArrayBuffer) {
      const data = this.sim && decode(raw)
      if (!data || !this.sim || data.countdown > 180 || data.ack > this.seq) return
      if (this.replica.receive(this.sim, data.frame, data.ack, performance.now())) {
        this.countdown = Math.min(this.countdown, data.countdown)
      }
      return
    }
    const data = parse(raw)
    if (!data) return
    if (data.kind === 'pong') this.ping = this.ping ? this.ping * .6 + (this.lastPacket - data.at) * .4 : this.lastPacket - data.at
    if (data.kind === 'leave') return this.close('The host has left the room.')
    if (data.kind === 'reject') return this.close(tidy(data.reason, 160) || 'The host declined the connection.')
    if (data.kind === 'chat') this.say(Number(data.from), tidy(data.text, 120))
    if (data.kind === 'pings' && Array.isArray(data.pings)) this.seats.forEach((seat, i) => { seat.ping = Number(data.pings[i]) || 0 })
    if (data.kind === 'lobby') {
      if (!isVenue(data.venue) || !validRules(data.rules) || !validSeats(data.seats) || !Number.isInteger(data.you) ||
        !data.seats[data.you] || !flag(data.running) || !Number.isSafeInteger(data.revision) || data.revision < this.revision) return
      this.revision = data.revision
      this.venue = data.venue
      this.rules = cleanRules(data.rules)
      this.seats = data.seats.map(s => ({ ...s, name: tidy(s.name, 16) || 'Driver' }))
      this.you = data.you
      this.running = data.running
      // Late arrivals change the seats during a fight without ending it. A
      // new token means the old seat expired, and its robot with it.
      const kept = !this.token || this.token === data.token
      if (typeof data.token === 'string') this.token = data.token
      if (data.running && this.sim && kept) return
      this.sim = undefined
      this.events.lobby()
    }
    if (data.kind === 'start') {
      if (this.sim || data.revision !== this.revision || data.venue !== this.venue || !isVenue(data.venue) ||
          !validRules(data.rules) || !validLineup(data.lineup) || !Number.isInteger(data.slot) || !data.lineup[data.slot]) return
      this.running = true
      this.venue = data.venue
      this.rules = cleanRules(data.rules)
      this.begin(data.lineup.map(e => ({ ...e, name: tidy(e.name, 16) })), data.slot)
    }
  }

  private drop(member: Member) {
    if (member.left || this.closed || !member.link) return
    member.left = true
    if (this.sim && member.slot >= 0) this.sim.combat!.forfeit(member.slot)
    this.members = this.members.filter(m => m !== member)
    member.link.close()
    this.announce(member.name + ' left')
    this.broadcast()
  }

  private broadcast() {
    this.running = !!this.sim
    this.seats = this.members.map(({ name, model, look, ready, team, wins, ping, waiting, away }) =>
      ({ name, model, look, ready, team, wins, ping, waiting, away }))
    this.members.forEach(({ link, token }, you) => send(link,
      { kind: 'lobby', seats: this.seats, you, token, venue: this.venue, rules: this.rules, running: this.running, revision: this.revision }))
    if (!this.sim) this.events.lobby()
  }

  // Seat -1 is a system message.
  private say(from: number, text: string) {
    if (text) this.events.chat(from >= 0 ? this.seats[from]?.name ?? 'Driver' : '', text, from)
  }
  private announce(text: string) {
    for (const m of this.members) send(m.link, { kind: 'chat', from: -1, text })
    this.say(-1, text)
  }
  private relay(seat: Member, value: unknown) {
    const text = tidy(value, 120), now = performance.now()
    seat.talk = seat.talk.filter(t => now - t < 6000)
    if (!text || seat.talk.length >= 5) return
    seat.talk.push(now)
    const from = this.members.indexOf(seat)
    for (const m of this.members) send(m.link, { kind: 'chat', from, text })
    this.say(from, text)
  }
  chat(text: string) {
    if (this.host) this.relay(this.members[0], text)
    else send(this.uplink, { kind: 'chat', from: this.you, text: tidy(text, 120) })
  }

  select(profile: Profile, ready: boolean, team = this.seats[this.you]?.team ?? 0) {
    this.profile = profile
    if (this.sim || this.running) return
    if (this.host) {
      Object.assign(this.members[0], { name: this.nickname(profile.name, this.members[0]), model: profile.model, look: profile.look, team })
      this.broadcast()
    } else send(this.uplink, { kind: 'select', profile, ready, team, revision: this.revision })
  }

  configure(setup: Partial<Setup>) {
    if (!this.host || this.sim) return
    // A new arena has to download on every device before the fight can start.
    if (setup.venue && setup.venue !== this.venue) {
      this.revision++
      this.members.forEach(m => { m.ready = !m.link })
    }
    Object.assign(this, setup)
    this.broadcast()
  }

  kick(index: number) {
    const seat = this.members[index]
    if (!this.host || !seat?.link) return
    send(seat.link, { kind: 'reject', reason: 'The host removed you from the room.' })
    const link = seat.link
    // Give the notice time to arrive before the channel closes.
    seat.left = true
    if (this.sim && seat.slot >= 0) this.sim.combat!.forfeit(seat.slot)
    this.members = this.members.filter(m => m !== seat)
    window.setTimeout(() => link.close(), 500)
    this.announce(seat.name + ' was removed')
    this.broadcast()
  }

  get cpus() { return Math.min(this.rules.cpus, MAX_DRIVERS - this.seats.length) }
  // Why the fight cannot start yet, or an empty string.
  get obstacle() {
    if (this.seats.length + this.cpus < 2) return 'Invite a friend or add computer drivers.'
    if (this.seats.some(s => !s.ready || s.away)) return 'Waiting for every driver to be ready.'
    if (this.rules.mode === 'teams' && !this.cpus && new Set(this.seats.map(s => s.team)).size < 2) return 'Put at least one driver on each team.'
    return ''
  }

  start() {
    if (!this.host || this.sim || this.obstacle) return
    const lineup: Entry[] = this.members.map(({ name, model, look, team }) => ({ name, model, look, team, cpu: false }))
    const names = [...cpuNames].sort(() => Math.random() - .5)
    const bots = [...roster].sort(() => Math.random() - .5)
    for (let i = 0, count = this.cpus; i < count; i++) {
      const gold = lineup.filter(e => e.team === 0).length
      lineup.push({ name: names[i], model: bots[i], look: randomLook(lineup.length), team: Number(gold > lineup.length - gold), cpu: true })
    }
    const now = performance.now()
    this.members.forEach((m, slot) => {
      Object.assign(m, { slot, waiting: false, sequence: 0, applied: 0, hits: 0, moments: 0, drive: neutral, received: now })
      send(m.link, { kind: 'start', lineup, slot, venue: this.venue, rules: this.rules, revision: this.revision })
    })
    this.begin(lineup, 0)
    this.running = true
  }

  private begin(lineup: Entry[], index: number) {
    this.replica = new Replica()
    this.seq = 0
    this.pending = { right: false, power: false }
    this.lastSend = -Infinity
    this.finished = false
    this.countdown = 180
    this.sim = this.events.start(lineup, index, { venue: this.venue, rules: this.rules })
  }

  lobby() {
    if (!this.host) return
    this.revision++
    this.sim = undefined
    this.members.forEach(m => Object.assign(m, { ready: !m.link, waiting: false, slot: -1, drive: neutral, sequence: 0, applied: 0 }))
    this.broadcast()
  }

  step(drive: Drive, now: number) {
    const sim = this.sim
    if (!sim || sim.combat!.result) return
    if (this.host) {
      if (this.countdown > 0) {
        this.countdown--
        this.members.forEach(m => { m.received = now })
        return
      }
      const seated = new Map(this.members.map(m => [m.slot, m]))
      sim.multiplayer(sim.combat!.robots.map((bot, i) => {
        if (!i) return drive
        const m = seated.get(i)
        if (!m) return bot.left ? neutral : sim.combat!.auto(i)
        m.applied = m.sequence
        const silence = now - m.received
        const current = m.lost || silence > 3000 ? sim.combat!.auto(i) : silence > 450 ? neutral : m.drive
        if (m.drive.right || m.drive.power) m.drive = { ...m.drive, right: false, power: false }
        return current
      }))
    } else if (!this.countdown && this.uplink) {
      this.seq++
      // Presses between two sends must not be lost.
      this.pending.right ||= !!drive.right
      this.pending.power ||= !!drive.power
      if (now - this.lastSend >= 30) {
        send(this.uplink, { kind: 'input', drive: { ...drive, ...this.pending }, seq: this.seq, revision: this.revision })
        this.pending = { right: false, power: false }
        this.lastSend = now
      }
      this.replica.predict(sim, this.seq, drive)
    }
  }

  // The current state, with every hit and event this driver has not seen.
  private report(m: Member, frame?: Frame) {
    const match = this.sim!.combat!
    const { hits, moments } = m
    m.hits = match.impacts.length
    m.moments = match.moments.length
    return encode({ ...(frame ?? snapshot(match, m.hits, m.moments)), impacts: impactsSince(match, Math.max(hits, m.hits - 300)),
      moments: match.moments.slice(Math.max(moments, m.moments - 150)) }, m.applied, this.countdown)
  }

  flush(now: number) {
    if (!this.sim || this.finished) return
    if (!this.host) return this.replica.display(this.sim, now)
    const match = this.sim.combat!
    if (!match.result && now - this.lastSend < 45) return
    let frame: Frame | undefined
    for (const m of this.members) {
      if (!m.link?.open || m.slot < 0 || m.lost) continue
      // Skip a frame for a congested guest. Its hits stay queued, because
      // every guest has its own position in the shared history.
      if (!match.result && (m.link.dataChannel?.bufferedAmount ?? 0) > 24000) continue
      // Read the physics world once per transmission, even with seven guests.
      frame ??= snapshot(match, match.impacts.length, match.moments.length)
      m.link.send(this.report(m, frame))
    }
    this.lastSend = now
    if (!match.result) return
    this.finished = true
    for (const m of this.members) if (match.result.winners.includes(m.slot)) m.wins++
    this.broadcast()
  }

  close(reason = '') {
    if (this.closed) return
    this.goodbye()
    this.closed = true
    window.clearInterval(this.timer)
    window.removeEventListener('pagehide', this.goodbye)
    // Let the farewell leave the send buffer first.
    window.setTimeout(() => this.peer.destroy(), 250)
    this.events.end(reason)
  }
}
