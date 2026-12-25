import { MathUtils } from 'three'
import { el, make } from './catalog'
import { lookOf, profile, save } from './profile'
import { colors, finishes, glows, kits, paints, patterns, randomLook, stock, trims, type Look } from './looks'
import { presets, quality } from './graphics/finish'
import type { View } from './graphics/view'
import { specs, spins, type Model } from './robot'
import type { Action } from './input'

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

// Paint shop: every option is a small index, so a look also travels well.
function workshop(root: HTMLElement, change: (look: Look) => void) {
  let look = stock()
  const updates: (() => void)[] = []
  const put = (part: Partial<Look>) => { look = { ...look, ...part }; change(look); show() }
  const group = (title: string, name: string) => {
    const box = make('fieldset', name)
    box.append(make('legend', '', title))
    root.append(box)
    return box
  }
  const options = (key: keyof Look, title: string, names: readonly string[], swatch?: (i: number) => string) => {
    const box = group(title, swatch ? 'swatches' : 'chips')
    names.forEach((name, i) => {
      const button = make('button', '', swatch ? '' : name)
      button.type = 'button'
      button.dataset[key] = String(i)
      if (swatch) {
        button.title = name
        button.setAttribute('aria-label', title + ': ' + name)
        button.style.setProperty('--swatch', swatch(i))
      }
      button.onclick = () => put({ [key]: i })
      updates.push(() => button.setAttribute('aria-pressed', String(look[key] === i)))
      box.append(button)
    })
    return box
  }
  const seat = 'conic-gradient(' + colors.join(',') + ')'
  options('paint', 'Paint', paints.map(p => p[0]), i => paints[i][1] || seat)
  options('trim', 'Trim', trims.map(t => t[0]), i => trims[i][1])
  options('pattern', 'Pattern', patterns)
  options('finish', 'Finish', finishes)
  options('glow', 'Underglow', glows.map(g => g[0]), i => i === 1 ? 'linear-gradient(135deg,#111 46%,#e33 47% 53%,#111 54%)' : glows[i][1] || seat)
  const box = group('Number', 'number')
  const input = make('input')
  Object.assign(input, { type: 'number', min: '0', max: '99', id: 'look-number' })
  input.setAttribute('aria-label', 'Number')
  input.oninput = () => {
    const n = Math.round(Number(input.value))
    if (input.value && n >= 0 && n < 100) put({ number: n })
  }
  input.onblur = () => { input.value = String(look.number) }
  updates.push(() => { if (document.activeElement !== input) input.value = String(look.number) })
  box.append(input)
  const tuning = group('Tuning kit', 'kits')
  kits.forEach((kit, i) => {
    const button = make('button', '', kit.name)
    button.type = 'button'
    button.append(make('small', '', kit.note))
    button.onclick = () => put({ kit: i })
    updates.push(() => button.setAttribute('aria-pressed', String(look.kit === i)))
    tuning.append(button)
  })
  const show = () => updates.forEach(update => update())
  el('look-random').onclick = () => put({ ...randomLook(), kit: look.kit })
  el('look-stock').onclick = () => put(stock())
  return (next: Look) => { look = next; show() }
}

export class Garage {
  private readonly state: View['inspection']
  private readonly invalidate: () => void
  private readonly show: (look: Look) => void
  private readonly focus: { model: () => Model; look: () => Look }[]
  private closed?: () => void

  constructor(canvas: HTMLCanvasElement, view: View, rivalLook: () => Look, repaint: () => void, invalidate: () => void) {
    graphics(view.renderer)
    const state = this.state = view.inspection
    this.invalidate = invalidate
    this.focus = [{ model: () => profile.model, look: () => lookOf(profile.model) }, { model: () => profile.rival, look: rivalLook }]
    let pending = 0
    this.show = workshop(el('looks'), look => {
      profile.looks[profile.model] = look
      save()
      this.describe()
      // Rebuild at most once per frame while options are clicked through.
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(repaint)
    })
    el('p-inspect').onclick = () => this.open(0)
    el('b-inspect').onclick = () => this.open(1)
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

  private describe() {
    const { model: read, look } = this.focus[this.state.slot]
    const model = read(), spec = specs[model], kit = kits[look().kit]
    el('inspect-name').textContent = model
    el('class-name').textContent = spec.label
    el('inspect-trait').textContent = spec.trait
    el('inspect-power').replaceChildren(make('b', '', spec.power), spec.effect)
    el('garage').style.setProperty('--accent', colors[this.state.slot])
    const data: [string, number, string][] = [
      ['Speed', spec.speed * kit.speed / 10.3, (spec.speed * kit.speed * 3.6).toFixed(0) + ' km/h'],
      ['Turning', spec.turn / 4.6, (spec.turn * 180 / Math.PI).toFixed(0) + '°/s'],
      ['Toughness', spec.mass / kit.taken / 178, spec.mass + ' kg'],
      [spins(spec.kind) ? 'Weapon energy' : 'Weapon charge', Math.min(1, .5 * spec.inertia * spec.max ** 2 * kit.power / 16000),
        spec.spool + ' s'],
    ]
    el('specs').replaceChildren(...data.map(([label, share, value]) => {
      const stat = make('div'), bar = make('div', 'bar'), level = make('i')
      level.style.width = Math.min(100, share * 100) + '%'
      bar.append(level)
      stat.append(make('span', '', label), make('strong', '', value), bar)
      return stat
    }))
  }

  open(slot: number, closed?: () => void) {
    this.closed = closed
    this.state.slot = slot
    this.describe()
    el('workshop').hidden = slot !== 0
    this.show(lookOf(profile.model))
    el('game').classList.add('inspecting')
    el('garage').hidden = false
    el('back-lineup').focus({ preventScroll:true })
    this.reset()
  }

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
    const done = this.closed
    this.closed = undefined
    done?.()
  }
}
