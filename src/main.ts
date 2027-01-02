import type { Venue } from './venue'
import { Highlights, Playback } from './replay'
import './style.css'
import './match.css'
import './online.css'
import './garage.css'
import './final.css'
import './mobile.css'
import './drivers.css'
import './account.css'
import { Player } from './player'
import { completed } from './career'
import { accountPanel } from './account'
import { Garage } from './garage'
import { Lobby } from './net/lobby'
import { ticker } from './net/ticker'
import { Sound } from './audio'
import RAPIER from '@dimforge/rapier3d-compat'
import { Simulation, STEP } from './simulation'
import { roster, specs, type Entry } from './robot'
import { View, views } from './graphics/view'
import { loadSurfaces, prepareArena } from './graphics/finish'
import { message, prepare, showResult, telemetry } from './hud'
import { Input, type Action } from './input'
import { el as element, pickArena, pickRobot, RulesForm, summary } from './catalog'
import { cpu, field, mine, profile, save } from './profile'
import type { Setup } from './net/room'

const canvas = document.querySelector<HTMLCanvasElement>('#arena')!
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const result = document.querySelector<HTMLDialogElement>('#result')!

async function start() {
  element('loading-status').textContent = 'Loading ' + profile.venue
  const player = new Player()
  await Promise.all([
    player.start(),
    RAPIER.init(),
    loadSurfaces(profile.venue),
    document.fonts.load('800 31px Oxanium'),
    document.fonts.load('italic 900 28px "Barlow Condensed"'),
    document.fonts.load('italic 800 28px "Barlow Condensed"'),
    document.fonts.load('800 28px "Barlow Condensed"'),
  ])
  element('loading-status').textContent = 'Preparing robots'
  const pair = () => [mine(), cpu(profile.rival, 1)]
  let replay: Playback | undefined
  let reel = new Highlights()
  let sim = new Simulation(pair(), 0, profile.venue)
  const view = new View(canvas, sim)
  await view.bake()
  const playing = () => !view.preview && !replay && !document.querySelector('dialog[open]')
  const input = new Input(inputAction, canvas, {
    playing, look: (x, y) => view.look(x, y), zoom: factor => view.zoom(factor),
  })
  const sound = new Sound()
  const mixer = document.querySelector<HTMLDialogElement>('#mixer')!
  let dirty = true
  const garage = new Garage(canvas, view, () => cpu(profile.rival, 1).look!, () => {
    const old = sim
    sim = new Simulation(pair(), 0, sim.venue)
    view.load(sim)
    old.world.free()
    dirty = true
  }, () => { dirty = true })
  const lobby = new Lobby({
    play: (lineup, slot, setup) => {
      load('fight', { lineup, slot, ...setup })
      return sim
    },
    home: arena => load('setup', { venue: arena }),
    venue: () => profile.venue,
    notice: message,
    customize: done => { load('setup', { venue: sim.venue }); garage.open(0, done) },
  })
  mixer.addEventListener('close', () => { input.clear(); previous = performance.now(); sound.pause(false) })
  element('sound').addEventListener('click', () => { input.clear(); sound.pause(!lobby.playing) })
  let previous = performance.now()
  let stopClock: (() => void) | undefined
  let lastStep = 0
  let accumulator = 0
  let settleTime = 0
  const animateIdle = !matchMedia('(prefers-reduced-motion: reduce)').matches
  let ambient = 0
  const idleInterval = matchMedia('(pointer: coarse)').matches ? 1 / 10 : 1 / 15
  let weapon = true
  let right = false
  let power = false

  function toggleHelp(show: boolean) {
    element('instructions').hidden = !show
    element('view-settings').hidden = show
    element('heading').textContent = show ? 'Controls' : 'Paused'
    element('help').textContent = show ? 'Back' : 'Controls'
    element('mode').textContent = sim.venue + ' / ' + (sim.combat ? 'Practice' : 'Free drive')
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
    input.release()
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

  let recorded = false
  function reset(announce = true) {
    recorded = false
    reel = new Highlights()
    sim.reset()
    view.reset(sim)
    prepare(sim)
    accumulator = settleTime = 0
    weapon = true
    right = power = false
    dirty = true
    sound.mode(view.preview ? 'setup' : sim.combat ? 'fight' : 'free')
    if (announce) message(sim.combat ? 'Fight!' : 'Arena reset')
  }

  function captions() {
    for (const [id, model] of [['p-', profile.model], ['b-', profile.rival]] as const) {
      element(id + 'name').textContent = model
      element(id + 'info').textContent = specs[model].label + '  /  ' + specs[model].power
    }
    element('venue-choice').textContent = profile.venue
    element('duration').textContent = summary(profile.rules)
    const extra = profile.rules.cpus - 1
    element('red').querySelector('.pilot')!.textContent = extra > 0 ? 'CPU  +' + extra + ' more' : 'CPU'
  }

  type Match = Partial<Setup> & { lineup?: Entry[]; slot?: number }
  function load(mode: 'setup' | 'free' | 'fight', { lineup, slot = 0, venue = profile.venue, rules = profile.rules }: Match = {}) {
    if (replay) endReplay(false)
    garage.close()
    resume()
    result.close()
    mixer.close()
    if (mode === 'setup') input.release()
    element('game').className = mode
    document.querySelector('.status')!.textContent = mode === 'free' ? 'Free drive' : lineup ? 'Online' : 'Practice'
    element('notice').classList.remove('visible')
    element('count').textContent = ''
    element('start-count').hidden = true
    view.preview = mode === 'setup'
    captions()
    element('venue-name').textContent = venue
    document.title = 'Torque Arena — ' + venue
    canvas.setAttribute('aria-label', venue + ', 3D robot driving arena')
    const old = sim
    sim = mode === 'free' ? new Simulation(undefined, 0, venue, rules, mine())
      : new Simulation(mode === 'setup' ? pair() : lineup ?? field(), slot, venue, mode === 'setup' ? undefined : rules)
    view.load(sim)
    old.world.free()
    view.mode = 0
    reset(mode === 'fight' && !lineup)
    stopClock?.()
    stopClock = undefined
    if (lineup) {
      lastStep = performance.now()
      stopClock = ticker(advanceRoom, 1000 * STEP)
    }
    element('rematch').textContent = lineup ? 'Return to room' : 'Rematch'
    element('rematch').hidden = !!lineup && slot !== 0
    element('choose').textContent = lineup ? (slot === 0 ? 'Close room' : 'Leave room') : 'Change robots'
    element('drive').hidden = !!lineup
  }

  const transition = document.querySelector<HTMLDialogElement>('#transition')!
  let request = 0
  async function selectArena(next: Venue) {
    if (next === profile.venue || transition.open) return
    const pending = ++request
    element('transition-text').textContent = 'Loading ' + next
    element('cancel-transition').textContent = 'Cancel'
    transition.showModal()
    try {
      await prepareArena(next)
      // Let the message paint before the arena is built.
      await new Promise(resolve => setTimeout(resolve, 40))
    } catch {
      if (transition.open && pending === request) {
        element('transition-text').textContent = 'Could not load ' + next + '. Check your connection and try again.'
        element('cancel-transition').textContent = 'Back'
      }
      return
    }
    if (!transition.open || pending !== request) return
    profile.venue = next
    save()
    transition.close()
    load('setup')
  }
  element('cancel-transition').onclick = () => transition.close()
  accountPanel(player, (customize = false) => {
    load('setup')
    if (customize) garage.open(0)
  })
  element('venues').onclick = () => pickArena(profile.venue, venue => void selectArena(venue))
  element('p-pick').onclick = () => pickRobot(profile.model, model => { profile.model = model; save(); load('setup') })
  element('b-pick').onclick = () => pickRobot(profile.rival, model => { profile.rival = model; save(); load('setup') })

  const settings = document.querySelector<HTMLDialogElement>('#rules')!
  const form = new RulesForm(element('solo-rules'), true, rules => { profile.rules = rules; save(); captions() })
  element('setup-rules').onclick = () => { form.set(profile.rules); settings.showModal() }
  element('rules-done').onclick = () => settings.close()

  // Mouse camera settings live in the pause menu.
  const speed = element('sensitivity') as HTMLInputElement
  speed.value = String(profile.camera.sensitivity)
  speed.oninput = () => { profile.camera.sensitivity = Number(speed.value); save() }
  for (const [id, key] of [['auto-center', 'center'], ['invert', 'invert'], ['drag-look', 'drag']] as const) {
    const box = element(id) as HTMLInputElement
    box.checked = profile.camera[key]
    box.onchange = () => { profile.camera[key] = box.checked; view.autoCenter = profile.camera.center; save() }
  }
  view.autoCenter = profile.camera.center

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      message('Fullscreen unavailable')
    }
  }

  function endReplay(scores = true) {
    if (!replay) return
    const old = replay
    replay = undefined
    element('game').classList.remove('replaying')
    element('replay').hidden = true
    input.clear()
    view.load(sim)
    old.sim.world.free()
    if (scores) {
      sound.mode('setup')
      view.draw(sim,1,0)
      result.showModal()
    }
  }

  element('watch').onclick = () => {
    if (!reel.best || replay) return
    result.close()
    input.clear()
    replay = new Playback(sim,reel.best)
    view.load(replay.sim)
    element('game').classList.add('replaying')
    element('replay').hidden = false
    element('skip').focus()
    sound.mode('replay')
    previous = performance.now()
  }
  element('skip').onclick = () => endReplay()

  function inputAction(action: Action) {
    if (replay) {
      if (action === 'pause' || action === 'fight') endReplay()
      return
    }
    if (transition.open || mixer.open || document.querySelector('#account[open], #room[open], #quality[open], #maps[open], #robots[open], #rules[open]')) return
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
        const key = action.startsWith('p') ? 'model' : 'rival'
        const step = action.endsWith('-next') ? 1 : -1
        profile[key] = roster[(roster.indexOf(profile[key]) + step + roster.length) % roster.length]
        save()
        load('setup')
      }
      return
    }
    if (action === 'chat') return lobby.talk(true)
    if (action === 'camera') {
      view.mode = (view.mode + 1) % views.length
      view.recenter()
      settleTime = 0
      message(views[view.mode] + ' camera')
    } else if (action === 'center') { view.recenter(); settleTime = 0 }
    else if (action === 'reset' && !sim.combat) reset()
    else if (sim.player.out) {
      // A knocked-out driver changes who to watch with the same buttons.
      if (['power', 'next', 'right'].includes(action) && !sim.player.respawn) view.spectate(sim)
    } else if (action === 'weapon' && sim.combat && sim.player.weapon) weapon = !weapon
    else if (action === 'right' && sim.player.canRight) right = true
    else if (action === 'power' && sim.combat) {
      if (sim.player.power >= 100 && !sim.player.active) power = true
      else if (!sim.player.active) message(sim.player.spec.power + ' ' + Math.floor(sim.player.power) + '% charged')
    }
  }

  for (const name of ['controls', 'camera', 'reset', 'pause', 'fullscreen', 'p-next', 'p-prev',
    'b-prev', 'b-next', 'fight', 'weapon', 'right'] as const) {
    element(name).onclick = () => {
      element(name).blur()
      inputAction(name)
    }
  }
  element('charge').onclick = () => { element('charge').blur(); inputAction('power') }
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
    if (document.hidden) input.clear()
    previous = performance.now()
    if (document.hidden && playing() && !lobby.playing) pause()
  })
  window.addEventListener('resize', () => {
    view.resize()
    if (replay) return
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
        room.step({ ...drive, weapon, right, power }, now)
        if (room.host) reel.record(sim.combat!)
        right = power = false
        accumulator -= STEP
      }
    }
    room.flush(now)
    if (!room.host) reel.record(sim.combat!)
    // Nothing is drawn in a hidden tab, so finish the match from here.
    if (sim.combat!.result && document.hidden) finish()
  }

  function finish() {
    if (result.open || !sim.combat?.result) return
    if (!recorded) {
      recorded = true
      const fight = completed(sim.combat, sim.localIndex)
      if (fight) player.record(fight)
    }
    stopClock?.()
    stopClock = undefined
    input.release()
    menu.close()
    mixer.close()
    lobby.talk(false)
    sound.mode('result', sim.combat.result.winners.includes(sim.localIndex))
    element('watch').hidden = !reel.best
    showResult(sim.combat, sim.localIndex)
  }

  function tick(now: number) {
    requestAnimationFrame(tick)
    const drive = controls()
    const room = lobby.playing ? lobby.room : undefined
    const blocked = menu.open || mixer.open
    const dt = Math.max(0, Math.min(0.25, (now - previous) / 1000))
    previous = now
    if (replay) {
      const done = replay.advance(dt)
      view.draw(replay.sim, 1, replay.delta, replay)
      sound.update(replay.sim,view.camera,0)
      element('timeline').style.transform = 'scaleX(' + replay.progress + ')'
      if (done) endReplay()
      return
    }
    // The mouse can turn the view while the robot is parked.
    if (drive.throttle || drive.turn || drive.brake || !sim.resting || view.orbit.idle < .5) settleTime = 0
    if (animateIdle && view.animated && (view.preview || settleTime>=.7)
        && !document.hidden && !document.querySelector('dialog[open]')) {
      ambient+=dt
      if (ambient >= idleInterval) {
        view.draw(sim,1,ambient)
        ambient=0
        dirty=false
      }
    }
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
          sim.step({ ...drive, weapon, right, power })
          if (sim.combat) reel.record(sim.combat)
          right = power = false
          accumulator -= STEP
        }
      }
      const countdown = room?.countdown ?? 0
      element('start-count').hidden = !countdown
      if (countdown) element('start-count').textContent = String(Math.ceil(countdown / 60))
      if (sim.combat?.result) accumulator = 0
      view.draw(sim, sim.combat?.result || (room && !room.host) ? 1 : accumulator / STEP, dt)
      telemetry(sim, drive, view)
      sound.update(sim, view.camera, countdown)
      if (sim.combat?.result) finish()
    }
  }
  load('setup')
  tick(previous)
  element('loading').remove()
}

start().catch(error => {
  console.error(error)
  element('loading-status').textContent = 'Could not load the arena. Check your connection and WebGL 2 support.'
  element('loading').classList.add('failed')
  element('about').hidden = false
  element('retry').hidden = false
  element('retry').onclick = () => location.reload()
})
