import { neutral, type Drive } from './simulation'

export type Action = 'pause' | 'camera' | 'reset' | 'controls' | 'fullscreen' | 'weapon' | 'right'
  | 'fight' | 'p-prev' | 'p-next' | 'b-prev' | 'b-next'
const bindings: Record<string, Action> = {
  Escape: 'pause', KeyP: 'pause', KeyC: 'camera', KeyR: 'reset', KeyH: 'controls', KeyF: 'fullscreen',
  KeyQ: 'right', KeyE: 'weapon',
}
const driveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space']
const axis = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.13) / 0.87

export class Input {
  private readonly held = new Set<string>()
  private readonly touch: Drive = { ...neutral }
  private readonly action: (action: Action) => void
  private pointer?: number
  private braking?: number
  private exponent = 1.25
  private readonly stick = document.getElementById('stick')!
  private lastButtons: boolean[] = []
  private readonly thumb = document.getElementById('thumb')!
  private readonly brake = document.getElementById('brake')!

  constructor(action: (action: Action) => void) {
    this.action = action
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (document.querySelector('#room[open], #mixer[open], #quality[open], #transition[open]')) return
      if (document.querySelector('#game.setup') && !document.querySelector('dialog[open]')) {
        const select: Record<string, Action> = {
          KeyA: 'p-prev', KeyD: 'p-next', ArrowLeft: 'b-prev', ArrowRight: 'b-next', Enter: 'fight',
        }
        if (select[e.code]) {
          if (e.code === 'Enter' && e.target instanceof HTMLButtonElement) return
          e.preventDefault()
          if (!e.repeat) action(select[e.code])
          return
        }
      }
      if (bindings[e.code]) {
        e.preventDefault()
        if (!e.repeat) action(bindings[e.code])
      } else if (driveKeys.includes(e.code) && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        this.held.add(e.code)
        document.body.classList.remove('gamepad')
      }
    })
    window.addEventListener('keyup', e => this.held.delete(e.code))
    window.addEventListener('blur', () => this.clear())
    this.touchSettings()
    const { stick, brake } = this
    let cx = 0, cy = 0, radius = 0
    const move = (e: PointerEvent) => {
      if (this.pointer !== e.pointerId) return
      const x = e.clientX - cx, y = e.clientY - cy
      const length = Math.max(radius, Math.hypot(x, y))
      const steer = axis(x / length)
      this.touch.throttle = -axis(y / length)
      this.touch.turn = Math.sign(steer) * Math.abs(steer) ** this.exponent
      const travel = radius * .91 / length
      this.thumb.style.transform = 'translate3d(' + x * travel + 'px,' + y * travel + 'px,0)'
    }
    stick.addEventListener('pointerdown', e => {
      if (this.pointer !== undefined || e.button !== 0) return
      const box = stick.getBoundingClientRect()
      cx = box.x + box.width / 2
      cy = box.y + box.height / 2
      radius = box.width * .31
      stick.setPointerCapture(e.pointerId)
      stick.classList.add('active')
      this.pointer = e.pointerId
      move(e)
    })
    stick.addEventListener('pointermove', move)
    brake.addEventListener('pointerdown', e => {
      if (this.braking !== undefined || e.button !== 0) return
      brake.setPointerCapture(e.pointerId)
      this.braking = e.pointerId
      this.touch.brake = true
      brake.setAttribute('aria-pressed','true')
    })
    for (const event of ['pointerup','pointercancel','lostpointercapture'] as const) {
      stick.addEventListener(event, e => { if (this.pointer === e.pointerId) this.releaseStick() })
      brake.addEventListener(event, e => { if (this.braking === e.pointerId) this.releaseBrake() })
    }
    for (const button of [stick,brake]) button.addEventListener('contextmenu',e=>e.preventDefault())
    window.addEventListener('pagehide', () => this.clear())
    window.addEventListener('resize', () => { this.releaseStick(); this.releaseBrake() })
  }

  private touchSettings() {
    for (const key of ['side','curve'] as const) {
      const buttons = document.querySelectorAll<HTMLButtonElement>('[data-' + key + ']')
      const storage = 'torque-touch-' + key
      const choose = (button: HTMLButtonElement) => {
        const value = button.dataset[key]!
        this.clear()
        buttons.forEach(b => b.setAttribute('aria-pressed', String(b === button)))
        if (key === 'side') document.body.classList.toggle('stick-right', value === 'right')
        else this.exponent = value === 'precise' ? 1.8 : value === 'quick' ? .8 : 1.25
      }
      let saved: string | null = null
      try { saved = localStorage.getItem(storage) } catch { /* Use the defaults */ }
      for (const button of buttons) {
        if (button.dataset[key] === saved) choose(button)
        button.onclick = () => {
          choose(button)
          try { localStorage.setItem(storage, button.dataset[key]!) } catch { /* Session only */ }
        }
      }
    }
  }

  private releaseStick() {
    if (this.pointer === undefined) return
    this.stick.classList.remove('active')
    this.pointer = undefined
    this.thumb.style.transform = ''
    this.touch.throttle = this.touch.turn = 0
  }

  private releaseBrake() {
    if (this.braking === undefined) return
    this.braking = undefined
    this.touch.brake = false
    this.brake.setAttribute('aria-pressed','false')
  }

  clear() {
    this.releaseStick()
    this.releaseBrake()
    this.held.clear()
  }

  read(): Drive {
    const key = (code: string, arrow: string) => Number(this.held.has(code) || this.held.has(arrow))
    const result = {
      throttle: (key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown')) || this.touch.throttle,
      turn: (key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft')) || this.touch.turn,
      brake: this.held.has('Space') || this.touch.brake,
    }
    const pad = navigator.getGamepads?.().find(p => p?.connected && p.mapping === 'standard')
    if (pad) {
      const pressed = pad.buttons.map(b => b.pressed)
      const throttle = axis(pad.buttons[7].value - pad.buttons[6].value) || -axis(pad.axes[1])
      const turn = axis(pad.axes[0])
      if (turn || throttle || pressed.some(Boolean)) document.body.classList.add('gamepad')
      const actions: [number, Action][] = [[9, 'pause'], [2, 'camera'], [3, 'reset'],
        [1, 'weapon'], [5, 'right'], [0, 'fight'], [14, 'p-prev'], [15, 'p-next'], [12, 'b-prev'], [13, 'b-next']]
      for (const [index, action] of actions) {
        if (pressed[index] && !this.lastButtons[index]) this.action(action)
      }
      this.lastButtons = pressed
      result.turn ||= turn
      result.throttle ||= throttle
      result.brake ||= pressed[0]
    } else if (this.lastButtons.length) {
      this.lastButtons = []
      document.body.classList.remove('gamepad')
    }
    return result
  }
}
