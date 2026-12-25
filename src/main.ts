import './style.css'
import './match.css'
import RAPIER from '@dimforge/rapier3d-compat'
import { Simulation, STEP } from './simulation'
import { roster, specs, type Model } from './robot'
import { View, views } from './graphics/view'
import { message, showResult, telemetry } from './hud'
import { Input, type Action } from './input'

const element = (id: string) => document.getElementById(id)!
const canvas = document.querySelector<HTMLCanvasElement>('#arena')!
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const result = document.querySelector<HTMLDialogElement>('#result')!
const models: [Model, Model] = ['Chopper', 'Roller']

async function start() {
  await Promise.all([
    RAPIER.init(),
    document.fonts.load('italic 900 28px "Barlow Condensed"'),
    document.fonts.load('italic 800 28px "Barlow Condensed"'),
    document.fonts.load('800 28px "Barlow Condensed"'),
  ])
  let sim = new Simulation(models)
  const view = new View(canvas, sim)
  const input = new Input(inputAction)
  let previous = performance.now()
  let accumulator = 0
  let settleTime = 0
  let dirty = true
  let weapon = true
  let right = false

  function toggleHelp(show: boolean) {
    element('instructions').hidden = !show
    element('heading').textContent = show ? 'Controls' : 'Paused'
    element('help').textContent = show ? 'Back' : 'Controls'
    element('mode').textContent = 'Steel Box / ' + (sim.combat ? 'Practice' : 'Free drive')
    element('help').hidden = element('restart').hidden = element('change').hidden = view.preview
    element('resume').textContent = view.preview ? 'Back' : 'Resume'
    element('restart').textContent = sim.combat ? 'Restart fight' : 'Reset arena'
  }

  function pause(showHelp = false) {
    input.clear()
    toggleHelp(showHelp)
    if (!menu.open) menu.showModal()
    element('resume').focus({ preventScroll: true })
    menu.scrollTop = 0
  }

  function resume() {
    menu.close()
    input.clear()
    previous = performance.now()
  }

  function reset() {
    sim.reset()
    view.reset(sim)
    accumulator = settleTime = 0
    weapon = true
    right = false
    dirty = true
    message(sim.combat ? 'Fight!' : 'Arena reset')
  }

  function load(mode: 'setup' | 'free' | 'fight') {
    resume()
    result.close()
    element('game').className = mode
    document.querySelector('.status')!.textContent = mode === 'free' ? 'Free drive' : 'Practice'
    element('notice').classList.remove('visible')
    element('count').textContent = ''
    view.preview = mode === 'setup'
    const same = mode === 'free' ? !sim.combat : sim.combat?.robots.every((bot, i) => bot.model === models[i])
    if (!same) {
      const old = sim
      sim = new Simulation(mode === 'free' ? undefined : models)
      view.load(sim)
      old.world.free()
    }
    models.forEach((model, i) => {
      const id = i ? 'b-' : 'p-'
      element(id + 'name').textContent = model
      element(id + 'label').textContent = model
      element(id + 'info').textContent = specs[model].label + '  /  ' + specs[model].drive + 'WD'
    })
    view.mode = 0
    reset()
    if (mode !== 'fight') element('notice').classList.remove('visible')
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      message('Fullscreen unavailable')
    }
  }

  function inputAction(action: Action) {
    if (result.open) {
      if (action === 'fight') load('fight')
      else if (action === 'pause') load('setup')
      return
    }
    if (action === 'pause') return menu.open ? resume() : pause(view.preview)
    if (action === 'controls') return menu.open ? toggleHelp(!!element('instructions').hidden) : pause(true)
    if (menu.open) return
    if (action === 'fullscreen') return void fullscreen()
    if (view.preview) {
      if (action === 'fight') return load('fight')
      if (action.endsWith('-next') || action.endsWith('-prev')) {
        const index = action.startsWith('p') ? 0 : 1
        const step = action.endsWith('-next') ? 1 : -1
        models[index] = roster[(roster.indexOf(models[index]) + step + roster.length) % roster.length]
        load('setup')
      }
      return
    }
    if (action === 'camera') {
      view.mode = (view.mode + 1) % views.length
      settleTime = 0
      message(views[view.mode] + ' camera')
    } else if (action === 'reset' && !sim.combat) reset()
    else if (action === 'weapon' && sim.combat && sim.player.weapon) weapon = !weapon
    else if (action === 'right' && sim.player.canRight) right = true
  }

  for (const name of ['controls', 'camera', 'reset', 'pause', 'fullscreen', 'p-next', 'p-prev',
    'b-prev', 'b-next', 'fight', 'weapon', 'right'] as const) {
    element(name).onclick = () => {
      element(name).blur()
      inputAction(name)
    }
  }
  if (!document.fullscreenEnabled) element('fullscreen').remove()
  element('free').onclick = element('drive').onclick = () => load('free')
  element('change').onclick = element('choose').onclick = element('practice').onclick = () => load('setup')
  element('rematch').onclick = () => load('fight')
  element('help').onclick = () => toggleHelp(!!element('instructions').hidden)
  element('resume').onclick = resume
  element('restart').onclick = () => { reset(); resume() }
  menu.oncancel = e => { e.preventDefault(); resume() }
  result.oncancel = e => { e.preventDefault(); load('setup') }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !menu.open && !result.open && !view.preview) pause()
  })
  window.addEventListener('resize', () => {
    view.resize()
    view.draw(sim, accumulator / STEP, 0)
  })

  function tick(now: number) {
    const drive = input.read()
    const dt = Math.max(0, Math.min(0.25, (now - previous) / 1000))
    previous = now
    if (drive.throttle || drive.turn || drive.brake || !sim.resting) settleTime = 0
    if (view.preview) {
      if (dirty) view.draw(sim, 1, 0)
      dirty = false
    } else if (!menu.open && !result.open && settleTime < 0.7) {
      settleTime += dt
      accumulator += dt
      while (accumulator >= STEP && !sim.combat?.result) {
        view.save(sim)
        sim.step({ ...drive, weapon, right })
        right = false
        accumulator -= STEP
      }
      if (sim.combat?.result) accumulator = 0
      view.draw(sim, sim.combat?.result ? 1 : accumulator / STEP, dt)
      telemetry(sim, drive, view)
      if (sim.combat?.result) showResult(sim.combat)
    }
    requestAnimationFrame(tick)
  }
  load('setup')
  tick(previous)
  element('loading').remove()
}

start().catch(error => {
  console.error(error)
  element('loading').textContent = 'Could not start the arena. Enable WebGL 2 and reload the page.'
})
