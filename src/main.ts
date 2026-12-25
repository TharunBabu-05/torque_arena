import './style.css'
import './match.css'
import './online.css'
import './garage.css'
import { Garage } from './garage'
import { Lobby } from './net/lobby'
import { Sound } from './audio'
import RAPIER from '@dimforge/rapier3d-compat'
import { Simulation, STEP } from './simulation'
import { roster, specs, type Model } from './robot'
import { View, views } from './graphics/view'
import { loadSurfaces } from './graphics/finish'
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
    loadSurfaces(),
    document.fonts.load('800 31px Oxanium'),
    document.fonts.load('italic 900 28px "Barlow Condensed"'),
    document.fonts.load('italic 800 28px "Barlow Condensed"'),
    document.fonts.load('800 28px "Barlow Condensed"'),
  ])
  let sim = new Simulation(models)
  const view = new View(canvas, sim)
  await view.bake()
  const input = new Input(inputAction)
  const sound = new Sound()
  const mixer = document.querySelector<HTMLDialogElement>('#mixer')!
  const lobby = new Lobby(() => models[0], (lineup, slot) => {
    load('fight', lineup, slot)
    return sim
  }, () => load('setup'))
  mixer.addEventListener('close', () => { input.clear(); previous = performance.now(); sound.pause(false) })
  element('sound').addEventListener('click', () => { input.clear(); sound.pause(!lobby.playing) })
  let previous = performance.now()
  let onlineTimer = 0
  let lastStep = 0
  let accumulator = 0
  let settleTime = 0
  let dirty = true
  let weapon = true
  let right = false
  const garage = new Garage(canvas,view,models,() => { dirty = true })

  function toggleHelp(show: boolean) {
    element('instructions').hidden = !show
    element('heading').textContent = show ? 'Controls' : 'Paused'
    element('help').textContent = show ? 'Back' : 'Controls'
    element('mode').textContent = 'Steel Box / ' + (sim.combat ? 'Practice' : 'Free drive')
    element('help').hidden = element('restart').hidden = element('change').hidden = view.preview
    element('resume').textContent = view.preview ? 'Back' : 'Resume'
    element('restart').textContent = sim.combat ? 'Restart fight' : 'Reset arena'
    element('change').textContent = lobby.playing ? (lobby.room?.host ? 'End room' : 'Leave match') : 'Change robots'
    if (lobby.playing) {
      element('mode').textContent = 'Online / Match in progress'
      element('restart').hidden = true
      if (!show) element('heading').textContent = 'Match menu'
    }
  }

  function pause(showHelp = false) {
    input.clear()
    sound.pause(!lobby.playing)
    toggleHelp(showHelp)
    if (!menu.open) menu.showModal()
    element('resume').focus({ preventScroll: true })
    menu.scrollTop = 0
  }

  function resume() {
    menu.close()
    sound.pause(false)
    input.clear()
    previous = performance.now()
  }

  function reset(announce = true) {
    sim.reset()
    view.reset(sim)
    accumulator = settleTime = 0
    weapon = true
    right = false
    dirty = true
    sound.mode(view.preview ? 'setup' : sim.combat ? 'fight' : 'free')
    if (announce) message(sim.combat ? 'Fight!' : 'Arena reset')
  }

  function load(mode: 'setup' | 'free' | 'fight', lineup?: Model[], slot = 0) {
    garage.close()
    resume()
    result.close()
    mixer.close()
    element('game').className = mode
    document.querySelector('.status')!.textContent = mode === 'free' ? 'Free drive' : lineup ? 'Online' : 'Practice'
    element('notice').classList.remove('visible')
    element('count').textContent = ''
    element('others').textContent = ''
    element('start-count').hidden = true
    view.preview = mode === 'setup'
    const same = mode === 'free' ? !sim.combat : !lineup && sim.localIndex === 0 &&
      sim.combat?.robots.length === 2 && sim.combat.robots.every((bot, i) => bot.model === models[i])
    if (!same) {
      const old = sim
      sim = new Simulation(mode === 'free' ? undefined : lineup ?? models, slot)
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
    reset(mode === 'fight' && !lineup)
    window.clearInterval(onlineTimer)
    if (lineup) {
      lastStep = performance.now()
      onlineTimer = window.setInterval(advanceRoom, 1000 * STEP)
    }
    element('rematch').textContent = lineup ? 'Return to room' : 'Rematch'
    element('rematch').hidden = !!lineup && slot !== 0
    element('choose').textContent = lineup ? (slot === 0 ? 'Close room' : 'Leave room') : 'Change robots'
    element('drive').hidden = !!lineup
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
    if (mixer.open || document.querySelector('#room[open], #quality[open]')) return
    if (garage.active) return garage.control(action)
    if (result.open) {
      if (lobby.playing) {
        if (action === 'fight') lobby.room?.lobby()
        if (action === 'pause') lobby.leave()
        return
      }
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
  const exit = () => lobby.playing ? lobby.leave() : load('setup')
  element('change').onclick = element('choose').onclick = element('practice').onclick = exit
  element('rematch').onclick = () => lobby.playing ? lobby.room?.lobby() : load('fight')
  element('help').onclick = () => toggleHelp(!!element('instructions').hidden)
  element('resume').onclick = resume
  element('restart').onclick = () => { reset(); resume() }
  menu.oncancel = e => { e.preventDefault(); resume() }
  result.oncancel = e => { e.preventDefault(); exit() }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !menu.open && !mixer.open && !result.open && !view.preview && !lobby.playing) pause()
  })
  window.addEventListener('resize', () => {
    view.resize()
    view.draw(sim, accumulator / STEP, 0)
  })

  function controls() {
    const drive = input.read()
    if (menu.open || mixer.open) { drive.throttle = drive.turn = 0; drive.brake = true }
    return drive
  }

  // Keep network input, simulation and snapshot delivery moving between
  // expensive draws. Both the timer and the renderer share one fixed-step clock.
  function advanceRoom() {
    const room = lobby.playing ? lobby.room : undefined
    if (!room || result.open) return
    const now = performance.now()
    accumulator += Math.min(0.25, (now - lastStep) / 1000)
    lastStep = now
    if (accumulator >= STEP) {
      const drive = controls()
      while (accumulator >= STEP && !sim.combat?.result) {
        view.save(sim)
        room.step({ ...drive, weapon, right }, now)
        right = false
        accumulator -= STEP
      }
    }
    room.flush(now)
  }

  function tick(now: number) {
    const drive = controls()
    const room = lobby.playing ? lobby.room : undefined
    const blocked = menu.open || mixer.open
    const dt = Math.max(0, Math.min(0.25, (now - previous) / 1000))
    previous = now
    if (drive.throttle || drive.turn || drive.brake || !sim.resting) settleTime = 0
    if (view.preview) {
      if (dirty) view.draw(sim, 1, 0)
      dirty = false
    } else if ((!blocked || room) && !result.open && settleTime < 0.7) {
      settleTime += dt
      if (room) advanceRoom()
      else {
        accumulator += dt
        while (accumulator >= STEP && !sim.combat?.result) {
          view.save(sim)
          sim.step({ ...drive, weapon, right })
          right = false
          accumulator -= STEP
        }
      }
      const countdown = room?.countdown ?? 0
      element('start-count').hidden = !countdown
      if (countdown) element('start-count').textContent = String(Math.ceil(countdown / 60))
      if (sim.combat?.result) accumulator = 0
      view.draw(sim, sim.combat?.result || (room && !room.host) ? 1 : accumulator / STEP, dt)
      telemetry(sim, drive, view, !!room)
      sound.update(sim, view.camera, countdown)
      if (sim.combat?.result) {
        window.clearInterval(onlineTimer)
        menu.close()
        mixer.close()
        sound.mode('result', sim.combat.result.winner === sim.player)
        showResult(sim.combat, sim.localIndex, !!room)
      }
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
