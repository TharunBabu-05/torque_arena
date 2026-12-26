import { neutral, type Drive } from './simulation'
import { profile } from './profile'

export type Action = 'pause' | 'camera' | 'reset' | 'controls' | 'fullscreen' | 'weapon' | 'right'
  | 'power' | 'center' | 'next' | 'chat' | 'fight' | 'p-prev' | 'p-next' | 'b-prev' | 'b-next'
const bindings: Record<string, Action> = {
  Escape: 'pause', KeyP: 'pause', KeyC: 'camera', KeyR: 'reset', KeyH: 'controls', KeyF: 'fullscreen',
  KeyQ: 'right', KeyE: 'weapon', KeyX: 'power', KeyV: 'center', KeyN: 'next', Enter: 'chat',
}
const driveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space']
export interface Eye { playing: () => boolean; look: (x: number, y: number) => void; zoom: (factor: number) => void }
const typing = (e: Event) => e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) &&
  !(e.target instanceof HTMLInputElement && /range|checkbox/.test(e.target.type))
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

  private readonly eye: Eye
  private readonly canvas: HTMLCanvasElement
  private grip?: { id: number; x: number; y: number }
  private expected = false
  private released = -1000
  private polled = performance.now()

  constructor(action: (action: Action) => void, canvas: HTMLCanvasElement, eye: Eye) {
    this.action = action
    this.canvas = canvas
    this.eye = eye
    this.mouse()
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.altKey || e.metaKey || typing(e)) return
      if (document.querySelector('#account[open], #room[open], #mixer[open], #quality[open], #transition[open], #maps[open], #robots[open], #rules[open]')) return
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
      // Some browsers also deliver the Escape that released the pointer.
      if (e.code === 'Escape' && performance.now() - this.released < 250) return e.preventDefault()
      if (e.code === 'Enter' && e.target instanceof HTMLButtonElement) return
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

  // Move the pointer to turn the view. Clicking the arena captures it. When
  // capture is refused or switched off, holding a button does the same job.
  private mouse() {
    const { canvas, eye } = this
    const turn = (x: number, y: number, scale = 1) => {
      const { sensitivity, invert } = profile.camera
      const rate = sensitivity * 5.2e-5 * scale
      eye.look(x * rate, y * rate * (invert ? -1 : 1))
    }
    canvas.addEventListener('pointerdown', e => {
      if (!eye.playing()) return
      if (this.captured) {
        const press: Action[] = ['power', 'center', 'weapon']
        if (press[e.button]) this.action(press[e.button])
        return
      }
      if (this.grip) return
      this.grip = { id: e.pointerId, x: e.clientX, y: e.clientY }
      if (e.pointerType === 'mouse' && !profile.camera.drag && e.button === 0) {
        // Older browsers return nothing here instead of a promise.
        try { void Promise.resolve(canvas.requestPointerLock()).catch(() => {}) } catch { /* Dragging still works */ }
      } else canvas.setPointerCapture(e.pointerId)
    })
    window.addEventListener('pointermove', e => {
      if (!eye.playing()) return
      if (this.captured) return turn(e.movementX, e.movementY)
      if (this.grip?.id !== e.pointerId) return
      turn(e.clientX - this.grip.x, e.clientY - this.grip.y, e.pointerType === 'mouse' ? 1.5 : 2.6)
      this.grip.x = e.clientX
      this.grip.y = e.clientY
    })
    for (const event of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(event, e => { if (this.grip?.id === e.pointerId) this.grip = undefined })
    }
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault() })
    canvas.addEventListener('wheel', e => {
      if (!eye.playing()) return
      e.preventDefault()
      eye.zoom(Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * .0013))
    }, { passive: false })
    document.addEventListener('pointerlockchange', () => {
      document.body.classList.toggle('captured', this.captured)
      this.grip = undefined
      if (this.captured) return
      this.released = performance.now()
      if (!this.expected && eye.playing()) this.action('pause')
      this.expected = false
    })
  }

  get captured() { return document.pointerLockElement === this.canvas }
  // Give the pointer back without treating it as a request to pause.
  release() {
    if (!this.captured) return
    this.expected = true
    document.exitPointerLock()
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
        [1, 'weapon'], [5, 'right'], [4, 'power'], [11, 'center'], [0, 'fight'], [14, 'p-prev'], [15, 'p-next'], [12, 'b-prev'], [13, 'b-next']]
      for (const [index, action] of actions) {
        if (pressed[index] && !this.lastButtons[index]) this.action(action)
      }
      this.lastButtons = pressed
      const now = performance.now(), dt = Math.min(.1, (now - this.polled) / 1000)
      this.polled = now
      const x = axis(pad.axes[2] ?? 0), y = axis(pad.axes[3] ?? 0)
      if ((x || y) && this.eye.playing()) this.eye.look(x * 2.9 * dt, y * 1.7 * dt * (profile.camera.invert ? -1 : 1))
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
