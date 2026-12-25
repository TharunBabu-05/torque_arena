import { MathUtils } from 'three'
import { presets, quality } from './graphics/finish'
import type { View } from './graphics/view'
import { colors } from './graphics/rig'
import { specs, type Model } from './robot'
import type { Action } from './input'

const el = (id: string) => document.getElementById(id)!

function graphics(renderer: View['renderer']) {
  const dialog = document.querySelector<HTMLDialogElement>('#quality')!
  const apply = document.querySelector<HTMLButtonElement>('#apply-level')!
  const capable = renderer.extensions.has('EXT_color_buffer_float')
  let selected = quality
  const options = presets.map((name,level) => {
    const button = document.createElement('button')
    const label = document.createElement('b')
    label.textContent = name
    button.append(label,[
      'Contact shadows and HDR lighting',
      'Soft shadows and recessed floor detail',
      'Reflections, occlusion, motion blur and replay focus',
      'High effects with finer reflections and three shadow cascades',
    ][level])
    button.disabled = !capable && level >= 2
    button.onclick = () => select(level)
    el('levels').append(button)
    return button
  })
  function select(level: number) {
    selected = level
    options.forEach((button,index)=>button.setAttribute('aria-pressed',String(index === level)))
    apply.disabled = level === quality
    el('gpu-info').textContent = capable ? 'Current setting · '+presets[quality] :
      'High and Ultra require floating-point render targets.'
  }
  el('graphics').onclick = () => { select(quality); dialog.showModal() }
  el('cancel-level').onclick = () => dialog.close()
  apply.onclick = () => {
    try {
      localStorage.setItem('torque-quality',String(selected))
      location.reload()
    } catch {
      el('gpu-info').textContent = 'Allow site storage to save a graphics setting.'
    }
  }
}

export class Garage {
  private readonly state: View['inspection']
  private readonly invalidate: () => void

  constructor(canvas: HTMLCanvasElement, view: View, models: Model[], invalidate: () => void) {
    graphics(view.renderer)
    const state = this.state = view.inspection
    this.invalidate = invalidate
    const open = (slot: number) => {
      state.slot = slot
      const model = models[slot]
      const spec = specs[model]
      el('inspect-name').textContent = model
      el('class-name').textContent = spec.label + '   /   ' + spec.drive + 'WD'
      el('garage').style.setProperty('--accent', colors[slot])
      const data = [['Weapon', Math.round(spec.max*30/Math.PI)+' rpm'], ['Spin-up', spec.spool+' s'],
        ['Top speed', (spec.speed*3.6).toFixed(1)+' km/h']]
      el('specs').replaceChildren(...data.map(([label,value])=>{
        const stat = document.createElement('div')
        const number = document.createElement('strong')
        number.textContent = value
        stat.append(label,number)
        return stat
      }))
      el('game').classList.add('inspecting')
      el('garage').hidden = false
      el('back-lineup').focus({ preventScroll:true })
      this.reset()
    }
    el('p-inspect').onclick = () => open(0)
    el('b-inspect').onclick = () => open(1)
    el('back-lineup').onclick = () => this.close()
    el('zoom-in').onclick = () => this.zoom(1.15)
    el('zoom-out').onclick = () => this.zoom(1/1.15)
    el('home-angle').onclick = () => this.reset()
    let drag: { id: number; x: number; y: number } | undefined
    canvas.addEventListener('pointerdown',e=>{
      if (!this.active || drag) return
      drag = { id:e.pointerId, x:e.clientX, y:e.clientY }
      canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove',e=>{
      if (!this.active || drag?.id !== e.pointerId) return
      state.yaw += (e.clientX - drag.x) * .01
      state.pitch = MathUtils.clamp(state.pitch + (e.clientY - drag.y)*.006, .08, 1.5)
      drag.x = e.clientX
      drag.y = e.clientY
      invalidate()
    })
    canvas.addEventListener('lostpointercapture',()=>{ drag = undefined })
    canvas.addEventListener('wheel',e=>{
      if (!this.active) return
      e.preventDefault()
      this.zoom(Math.exp(-e.deltaY*.001))
    },{ passive:false })
  }

  get active() { return this.state.slot >= 0 }

  private zoom(factor: number) {
    this.state.zoom = MathUtils.clamp(this.state.zoom*factor,.79,1.57)
    this.invalidate()
  }

  private reset() {
    Object.assign(this.state, { yaw:this.state.slot ? 2.32 : -2.32, pitch:.47, zoom:1 })
    this.invalidate()
  }

  control(action: Action) {
    if (action === 'pause' || action === 'fight') return this.close()
    if (action === 'reset') return this.reset()
    if (action.endsWith('next')) this.state.yaw += .31
    if (action.endsWith('prev')) this.state.yaw -= .31
    this.invalidate()
  }

  close() {
    if (!this.active) return
    const previous = this.state.slot ? 'b-inspect' : 'p-inspect'
    this.state.slot = -1
    el('game').classList.remove('inspecting')
    el('garage').hidden = true
    el(previous).focus({ preventScroll:true })
    this.invalidate()
  }
}
