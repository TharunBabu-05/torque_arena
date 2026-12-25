import type { Venue } from '../venue.ts'
import { roster, type Model } from '../robot'
import type { Simulation } from '../simulation'
import { Room, validCode } from './room'
import { colors } from '../graphics/rig'

const el = (id: string) => document.getElementById(id)!
const panel = document.querySelector<HTMLDialogElement>('#room')!
const field = document.querySelector<HTMLInputElement>('#room-code')!
const link = document.querySelector<HTMLInputElement>('#link')!
const selector = document.querySelector<HTMLSelectElement>('#model')!
const ready = document.querySelector<HTMLButtonElement>('#ready')!
const info = el('room-info')

export class Lobby {
  room?: Room
  private initial: () => Model
  private play: (models: Model[], slot: number, venue: Venue) => Simulation
  private home: (venue?: Venue) => void
  private venue: () => Venue
  private previewing?: Venue
  playing = false

  constructor(initial: () => Model, play: (models: Model[], slot: number, venue: Venue) => Simulation, home: (venue?: Venue) => void, venue: () => Venue) {
    this.venue = venue
    this.initial = initial
    this.play = play
    this.home = home
    for (const name of roster) selector.add(new Option(name, name))
    el('online').onclick = () => this.open()
    el('create-room').onclick = () => this.connect()
    el('join-form').onsubmit = e => {
      e.preventDefault()
      const code = field.value.trim().toUpperCase()
      if (validCode.test(code)) this.connect(code)
    }
    el('leave').onclick = () => this.leave()
    panel.oncancel = e => { e.preventDefault(); this.leave() }
    selector.onchange = () => this.room?.select(selector.value as Model, false)
    ready.onclick = () => {
      const room = this.room
      if (!room) return
      if (room.host) room.start()
      else room.select(selector.value as Model, !room.seats[room.you].ready)
    }
    el('copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(link.value)
        el('copy').textContent = 'Copied!'
        window.setTimeout(() => { el('copy').textContent = 'Copy invite' }, 1700)
      } catch {
        link.hidden = false
        link.select()
        info.textContent = 'Copy the selected link to invite friends.'
      }
    }
    const url = new URL(location.href)
    const code = url.searchParams.get('room')?.toUpperCase()
    if (code && validCode.test(code)) {
      field.value = code
      this.open('Room code filled in. Press Join when ready.')
      url.searchParams.delete('room')
      history.replaceState(null, '', url)
      el('join-room').focus()
    }
  }

  private open(message = 'Create a room and share the code or invite link with friends.') {
    el('room-venue').textContent = this.venue()
    el('connect').hidden = false
    el('lobby').hidden = true
    el('leave').textContent = 'Back'
    el('room-title').textContent = 'Multiplayer'
    info.textContent = message
    if (!panel.open) panel.showModal()
  }

  private connect(code?: string) {
    if (this.room) return
    el('connect').hidden = true
    el('leave').textContent = 'Cancel'
    info.textContent = code ? 'Joining ' + code + '…' : 'Creating room…'
    link.hidden = true
    try {
      this.room = new Room(code, this.initial(), {
        lobby: () => this.render(),
        start: (models, index) => {
          this.playing = true
          panel.close()
          return this.play(models, index, this.room!.venue)
        },
        end: reason => {
          this.room = undefined
          if (this.playing || this.previewing !== this.venue()) this.home()
          this.previewing = undefined
          this.playing = false
          panel.close()
          if (reason) this.open(reason)
        },
      }, this.venue())
    } catch {
      this.open('WebRTC could not start. Try another browser or connection.')
    }
  }

  private render() {
    const room = this.room!
    // Load the host's scene while guests choose their machine. Avoid a
    // simultaneous first-time environment conversion during the countdown.
    if (this.playing || (this.previewing ?? this.venue()) !== room.venue) this.home(room.venue)
    this.previewing = room.venue
    this.playing = false
    if (!panel.open) panel.showModal()
    el('room-title').textContent = 'Fight room'
    el('lobby').hidden = false
    el('room-venue').textContent = room.venue
    el('code').textContent = room.code
    el('leave').textContent = room.host ? 'Close room' : 'Leave room'
    const url = new URL(location.href)
    url.searchParams.set('room', room.code)
    link.value = url.href
    const local = room.seats[room.you]
    selector.value = local.model
    el('drivers').replaceChildren(...room.seats.map((p, i) => {
      const line = document.createElement('div')
      const status = document.createElement('span')
      status.textContent = !i ? 'Host' : p.ready ? 'Ready' : 'Choosing'
      if (p.ready) status.className = 'is-ready'
      line.style.borderColor = colors[i]
      line.append('P' + (i + 1) + ' · ' + p.model + (i === room.you ? ' (you)' : ''), status)
      return line
    }))
    const waiting = room.seats.length < 2 || room.seats.some(s => !s.ready)
    ready.disabled = room.host && waiting
    ready.textContent = room.host ? 'Start fight' : local.ready ? 'Cancel ready' : 'Ready up'
    info.textContent = room.host ? waiting ? 'Waiting for at least one guest and all drivers to be ready.'
      : 'All drivers ready. Keep this tab in front during the match.'
      : local.ready ? 'Waiting for the host to start.' : 'Pick your robot and press Ready up.'
  }

  leave() {
    if (this.room) this.room.close()
    else panel.close()
  }
}
