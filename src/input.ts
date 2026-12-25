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
  private pointer: number | undefined
  private lastButtons: boolean[] = []
  private readonly thumb = document.getElementById('thumb')!
  private readonly brake = document.getElementById('brake')!

  constructor(action: (action: Action) => void) {
    this.action = action
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (document.querySelector('#room[open], #mixer[open], #quality[open]')) return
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
    const stick = document.getElementById('stick')!
    const move = (e: PointerEvent) => {
      if (e.pointerId !== this.pointer) return
      const rect = stick.getBoundingClientRect()
      const x = e.clientX - rect.left - rect.width / 2
      const y = e.clientY - rect.top - rect.height / 2
      const len = Math.max(rect.width * 0.31, Math.hypot(x, y))
      this.touch.throttle = -axis(y / len)
      this.touch.turn = axis(x / len)
      const range = rect.width * 0.28
      this.thumb.style.transform = 'translate(' + x / len * range + 'px,' + y / len * range + 'px)'
    }
    stick.addEventListener('pointerdown', e => {
      if (this.pointer !== undefined) return
      stick.setPointerCapture(e.pointerId)
      this.pointer = e.pointerId
      move(e)
    })
    stick.addEventListener('pointermove', move)
    stick.addEventListener('lostpointercapture', e => {
      if (e.pointerId === this.pointer) this.releaseStick()
    })
    this.brake.addEventListener('pointerdown', e => {
      this.brake.setPointerCapture(e.pointerId)
      this.touch.brake = true
      this.brake.classList.add('active')
    })
    this.brake.addEventListener('lostpointercapture', () => this.releaseBrake())
  }

  private releaseStick() {
    this.pointer = undefined
    this.thumb.style.transform = ''
    this.touch.throttle = this.touch.turn = 0
  }

  private releaseBrake() {
    this.touch.brake = false
    this.brake.classList.remove('active')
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
