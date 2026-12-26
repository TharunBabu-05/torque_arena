import type { Venue } from '../venue.ts'
import { layouts } from '../venue'
import { specs, type Entry } from '../robot'
import type { Simulation } from '../simulation'
import type { Room, Setup } from './room'
import { seatColor } from '../looks'
import { modeInfo } from '../rules'
import { prepareArena } from '../graphics/finish'
import { arenaImage, el, make, pickArena, pickRobot, robotImage, RulesForm } from '../catalog'
import { lookOf, profile, save } from '../profile'

const validCode = /^[A-Z2-7]{6}$/
const panel = document.querySelector<HTMLDialogElement>('#room')!
const field = document.querySelector<HTMLInputElement>('#room-code')!
const link = document.querySelector<HTMLInputElement>('#link')!
const ready = document.querySelector<HTMLButtonElement>('#ready')!
const nickname = document.querySelector<HTMLInputElement>('#driver-name')!
const info = el('room-info')
const me = () => ({ name: profile.name, model: profile.model, look: lookOf(profile.model) })

interface Stage {
  play: (lineup: Entry[], slot: number, setup: Setup) => Simulation
  home: (venue?: Venue) => void
  venue: () => Venue
  notice: (text: string) => void
  customize: (done: () => void) => void
}

export class Lobby {
  room?: Room
  private readonly stage: Stage
  private readonly form: RulesForm
  private previewing?: Venue
  private attempt = 0
  private painting = false
  playing = false

  constructor(stage: Stage) {
    this.stage = stage
    this.form = new RulesForm(el('room-rules'), false, rules => this.room?.configure({ rules }))
    nickname.value = profile.name
    nickname.onchange = () => {
      profile.name = nickname.value.replace(/\s+/g, ' ').trim().slice(0, 14) || profile.name
      nickname.value = profile.name
      save()
    }
    el('online').onclick = () => this.open()
    el('create-room').onclick = () => this.connect()
    el('join-form').onsubmit = e => {
      e.preventDefault()
      const code = field.value.trim().toUpperCase()
      if (validCode.test(code)) this.connect(code)
      else info.textContent = 'Room codes have six characters: letters and the digits 2 to 7.'
    }
    el('leave').onclick = () => this.leave()
    panel.oncancel = e => { e.preventDefault(); this.leave() }
    el('pick-robot').onclick = () => {
      this.unready()
      pickRobot(profile.model, model => {
        profile.model = model
        save()
        this.update(false)
      })
    }
    el('customize').onclick = () => {
      this.unready()
      this.painting = true
      panel.close()
      this.stage.customize(() => {
        this.painting = false
        if (!this.room || this.playing) return
        this.update(false)
        void this.render()
      })
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-team]')) {
      button.onclick = () => this.update(this.room!.seats[this.room!.you].ready, Number(button.dataset.team))
    }
    el('room-arena').onclick = () => {
      if (this.room?.host) pickArena(this.room.venue, venue => this.room?.configure({ venue }))
    }
    ready.onclick = () => {
      const room = this.room
      if (!room) return
      if (room.host) room.start()
      else this.update(!room.seats[room.you].ready)
    }
    el('share-invite').hidden = !navigator.share
    el('share-invite').onclick = async () => {
      const room = this.room
      if (!room) return
      try {
        await navigator.share({ title: 'Torque Arena', text: 'Join my ' + room.venue + ' fight · ' + room.code, url: link.value })
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        info.textContent = 'Sharing unavailable. Use Copy invite to send the link.'
      }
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
    for (const id of ['room-chat', 'chat-form']) {
      const form = el(id) as HTMLFormElement, input = form.querySelector('input')!
      form.onsubmit = e => {
        e.preventDefault()
        if (input.value.trim()) this.room?.chat(input.value)
        input.value = ''
        if (id === 'chat-form') this.talk(false)
      }
      input.onkeydown = e => {
        if (e.key !== 'Escape' || id !== 'chat-form') return
        e.preventDefault()
        e.stopPropagation()
        this.talk(false)
      }
      if (id === 'chat-form') input.onblur = () => this.talk(false)
    }
    window.setInterval(() => this.latency(), 1500)
    const url = new URL(location.href)
    const code = url.searchParams.get('room')?.toUpperCase()
    if (code && validCode.test(code)) {
      field.value = code
      this.open('Room code filled in. Check your name, then press Join.')
      url.searchParams.delete('room')
      history.replaceState(null, '', url)
      el('join-room').focus()
    }
  }

  // Open or close the message box during a fight.
  talk(open: boolean) {
    const form = el('chat-form')
    if (!this.playing || form.hidden === !open) return
    form.hidden = !open
    if (open) form.querySelector('input')!.focus()
    else form.querySelector('input')!.blur()
  }

  private say(name: string, text: string, seat: number) {
    for (const id of ['room-log', 'chat-log']) {
      const line = make('p', seat < 0 ? 'system' : '')
      if (seat >= 0) {
        const who = make('b', '', name)
        who.style.color = seatColor(seat, this.room?.rules.mode === 'teams' ? this.room.seats[seat]?.team : -1)
        line.append(who, ' ')
      }
      line.append(text)
      const log = el(id)
      log.append(line)
      while (log.children.length > (id === 'room-log' ? 60 : 6)) log.firstChild!.remove()
      log.scrollTop = log.scrollHeight
      if (id === 'chat-log') window.setTimeout(() => line.remove(), 9000)
    }
  }

  private update(ready: boolean, team?: number) {
    const room = this.room
    if (room) room.select(me(), room.host || ready, team ?? room.seats[room.you]?.team)
  }

  private unready() {
    const room = this.room
    if (room && !room.host && room.seats[room.you]?.ready) this.update(false)
  }

  private closeEditors() {
    // A host may start or leave while a guest has a nested dialog open.
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('#robots[open], #maps[open]')) dialog.close()
    this.talk(false)
  }

  private open(message = 'Create a room and share its code. Up to eight drivers can join.') {
    nickname.value = profile.name
    el('connect').hidden = false
    el('lobby').hidden = ready.hidden = true
    panel.classList.remove('wide')
    el('leave').textContent = 'Back'
    el('room-title').textContent = 'Multiplayer'
    info.textContent = message
    if (!panel.open) panel.showModal()
  }

  private async connect(code?: string) {
    if (this.room) return
    const attempt = ++this.attempt
    el('connect').hidden = true
    el('leave').textContent = 'Cancel'
    info.textContent = code ? 'Joining ' + code + '…' : 'Creating room…'
    link.hidden = true
    el('room-log').replaceChildren()
    try {
      const { Room } = await import('./room')
      if (attempt !== this.attempt) return
      this.room = new Room(code, me(), {
        lobby: () => void this.render(),
        start: (lineup, index, setup) => {
          this.attempt++
          this.closeEditors()
          this.playing = true
          panel.close()
          el('chat').hidden = false
          el('chat-log').replaceChildren()
          return this.stage.play(lineup, index, setup)
        },
        chat: (name, text, seat) => this.say(name, text, seat),
        notice: text => {
          if (this.playing) this.stage.notice(text)
          else info.textContent = text
        },
        end: reason => {
          this.attempt++
          this.closeEditors()
          this.room = undefined
          el('chat').hidden = true
          if (this.playing || this.painting || (this.previewing ?? this.stage.venue()) !== this.stage.venue()) this.stage.home()
          this.previewing = undefined
          this.playing = this.painting = false
          panel.close()
          if (reason) this.open(reason)
        },
      }, { venue: this.stage.venue(), rules: { ...profile.rules, cpus: 0 } })
    } catch {
      if (attempt === this.attempt) this.open('WebRTC could not start. Try another browser or connection.')
    }
  }

  private latency() {
    if (!panel.open || !this.room) return
    document.querySelectorAll<HTMLElement>('#drivers .ping').forEach((node, i) => {
      const seat = this.room!.seats[i]
      node.textContent = seat?.ping ? seat.ping + ' ms' : ''
    })
  }

  private async render() {
    const room = this.room!
    const attempt = ++this.attempt
    // A guest must have the host's scene before being allowed to ready up.
    if ((this.previewing ?? this.stage.venue()) !== room.venue) {
      info.textContent = 'Loading ' + room.venue + '…'
      ready.disabled = true
      try {
        await prepareArena(room.venue)
      } catch {
        if (attempt === this.attempt) room.close('Could not load ' + room.venue + '. Check your connection and rejoin.')
        return
      }
      if (attempt !== this.attempt) return
    }
    if (this.playing || (this.previewing ?? this.stage.venue()) !== room.venue) this.stage.home(room.venue)
    this.previewing = room.venue
    if (this.playing) this.talk(false)
    this.playing = false
    el('chat').hidden = true
    if (this.painting) return
    if (!panel.open) panel.showModal()
    const { host, seats, you, rules } = room, local = seats[you], teams = rules.mode === 'teams'
    panel.classList.add('wide')
    el('connect').hidden = true
    el('lobby').hidden = ready.hidden = false
    el('room-title').textContent = host ? 'Your room' : 'Fight room'
    el('code').textContent = room.code
    el('leave').textContent = host ? 'Close room' : 'Leave room'
    const url = new URL(location.href)
    url.searchParams.set('room', room.code)
    link.value = url.href
    ;(el('my-robot') as HTMLImageElement).src = robotImage(profile.model)
    el('my-name').textContent = profile.model
    el('my-power').textContent = specs[profile.model].power + ' · ' + specs[profile.model].effect
    el('room-venue').textContent = room.venue
    el('arena-note').textContent = layouts[room.venue].note
    ;(el('arena-image') as HTMLImageElement).src = arenaImage(room.venue)
    ;(el('room-arena') as HTMLButtonElement).disabled = !host
    el('team-choice').hidden = !teams
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-team]'))
      button.setAttribute('aria-pressed', String(Number(button.dataset.team) === local.team))
    this.form.set(rules, !host)
    const lines = seats.map((p, i) => {
      const line = make('div', 'seat')
      line.style.setProperty('--accent', seatColor(i, teams ? p.team : -1))
      const who = make('b', '', p.name + (i === you ? ' (you)' : ''))
      if (p.wins) who.append(make('em', '', p.wins + (p.wins === 1 ? ' win' : ' wins')))
      const status = make('span', p.ready ? 'is-ready' : '', !i ? 'Host' : p.away ? 'Reconnecting' : p.waiting ? 'Next round' : p.ready ? 'Ready' : 'Choosing')
      line.append(who, make('small', '', p.model), make('span', 'ping', p.ping ? p.ping + ' ms' : ''), status)
      if (host && i) {
        const kick = make('button', 'kick', 'Remove')
        kick.title = 'Remove ' + p.name
        kick.onclick = () => room.kick(i)
        line.append(kick)
      }
      return line
    })
    for (let i = seats.length; i < 8; i++) {
      const cpu = i < seats.length + room.cpus
      const line = make('div', 'seat empty', cpu ? 'Computer driver' : 'Open seat')
      if (cpu) line.classList.add('cpu')
      lines.push(line)
    }
    el('drivers').replaceChildren(...lines)
    if (room.running) {
      ready.disabled = true
      ready.textContent = 'Fight in progress'
      info.textContent = 'You joined during a fight. You get a robot when the next one starts.'
      return
    }
    const obstacle = room.obstacle
    ready.disabled = host && !!obstacle
    ready.textContent = host ? 'Start fight' : local.ready ? 'Cancel ready' : 'Ready up'
    info.textContent = host ? obstacle || modeInfo[rules.mode].name + ' in ' + room.venue + '. Everyone is ready.'
      : local.ready ? 'Waiting for the host to start.' : 'Pick your robot and press Ready up.'
  }

  leave() {
    this.attempt++
    if (this.room) this.room.close()
    else panel.close()
  }
}
