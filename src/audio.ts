import { wet } from './venue'
import { Vector3, type Camera } from 'three'
import type { Robot } from './robot'
import type { Simulation } from './simulation'
import { hazards, phase } from './combat'

type Sample = 'Redline' | 'steel' | 'arena'
type Scene = 'setup' | 'free' | 'fight' | 'result' | 'replay'
const channels = ['master', 'music', 'effects', 'crowd'] as const
const el = (id: string) => document.getElementById(id)!
const mixer = document.querySelector<HTMLDialogElement>('#mixer')!
const ease = (ctx: AudioContext, param: AudioParam, value: number, time = 0.045) =>
  param.setTargetAtTime(value, ctx.currentTime, time)

function gain(ctx: AudioContext, target: AudioNode, value = 0) {
  const node = ctx.createGain()
  node.gain.value = value
  node.connect(target)
  return node
}

function spatial(ctx: AudioContext, destination: AudioNode) {
  const p = ctx.createPanner()
  p.panningModel = 'equalpower'
  p.distanceModel = 'inverse'
  p.refDistance = 4
  p.rolloffFactor = 0.72
  p.connect(destination)
  return p
}

// Blend the tail into the samples immediately before the loop head.
function loopBuffer(ctx: AudioContext, source: AudioBuffer, start: number, stop: number, blend: number) {
  const sr = source.sampleRate
  const from = Math.round(start * sr)
  const size = Math.min(source.length - from, Math.round((stop - start) * sr))
  const fade = Math.min(from, Math.floor(sr * blend))
  const out = ctx.createBuffer(source.numberOfChannels, size, sr)
  for (let c = 0; c < source.numberOfChannels; c++) {
    const input = source.getChannelData(c), output = out.getChannelData(c)
    output.set(input.subarray(from, from + size))
    for (let j = 0; j < fade; j++) {
      const t = j / fade
      output[size - fade + j] = output[size - fade + j] * (1 - t) + input[from - fade + j] * t
    }
  }
  return out
}

class Motors {
  private readonly motor: OscillatorNode
  private readonly rotor: OscillatorNode
  private readonly whine: OscillatorNode
  private readonly spin: GainNode
  private readonly tire: GainNode
  private readonly position: PannerNode
  private readonly spray: GainNode
  private readonly ctx: AudioContext

  constructor(ctx: AudioContext, output: GainNode) {
    this.ctx = ctx
    this.position = spatial(ctx, output)
    // One continuously looped noise source per driver. A fast attack gives the
    // initial splash a crest, then the steady wash follows wheel speed.
    this.spray = gain(ctx,this.position)
    const noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i=0; i<data.length; i++) data[i] = (Math.random()*2-1)*(.74+.26*Math.sin(i*16*Math.PI/data.length))
    const wash = ctx.createBufferSource()
    wash.loop = true
    wash.buffer = noise
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1750
    band.Q.value = .64
    wash.connect(band).connect(this.spray)
    wash.start()
    this.tire = gain(ctx, this.position)
    this.spin = gain(ctx, this.position)
    const voice = (partials: number[], target: GainNode) => {
      const node = ctx.createOscillator()
      node.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials)))
      node.connect(target)
      node.start()
      return node
    }
    this.motor = voice([0, 1, 0.54, 0.1, 0.06, 0.14, 0.03, 0.01, 0.08], this.tire)
    this.rotor = voice([0, 1, 0.11, 0.23, 0.05, 0.13, 0, 0.1], this.spin)
    this.whine = voice([0, 0.85, 0.18, 0.03], gain(ctx, this.spin, 0.21))
  }

  update(bot?: Robot, armed = false, garden = false, rate = 1) {
    const c = this.ctx
    if (!bot || bot.out || !bot.hull) {
      ease(c, this.spray.gain, 0)
      ease(c, this.spin.gain, 0)
      ease(c, this.tire.gain, 0)
      return
    }
    const { x, y, z } = bot.position
    this.position.setPosition(x, y, z)
    const speed = Math.min(1, (bot.speed + Math.abs(bot.body.angvel().y) * 0.51) / bot.spec.speed)
    const ratio = armed ? bot.omega / bot.spec.max : 0
    const teeth = { Chopper: 8, Roller: 9, Sweeper: 7, Buzzsaw: 13 }[bot.model]
    const water = garden && y<.36 && wet(x,z)
    if (water && speed>.25 && this.spray.gain.value<.01)
      this.spray.gain.setValueAtTime(.64*speed,c.currentTime)
    ease(c,this.spray.gain,water ? speed*.19 : 0,.083)
    const hz = (35 + teeth * bot.omega / (2 * Math.PI))*rate
    ease(c, this.motor.frequency, (38 + speed * 146)*rate)
    ease(c, this.tire.gain, speed * 0.108)
    ease(c, this.rotor.frequency, hz, 0.065)
    ease(c, this.whine.frequency, hz * 2.035, 0.082)
    ease(c, this.spin.gain, ratio * (0.067 + 0.009 * Math.sin(2 * bot.angle)))
  }
}

export class Engine {
  readonly ctx = new AudioContext()
  private readonly limiter = this.ctx.createDynamicsCompressor()
  private readonly master = gain(this.ctx, this.limiter)
  private readonly music = gain(this.ctx, this.master)
  private readonly effects = gain(this.ctx, this.master)
  private readonly crowd = gain(this.ctx, this.master)
  private readonly duck = gain(this.ctx, this.music, 1)
  private readonly filter = this.ctx.createBiquadFilter()
  private readonly motors = Array.from({ length: 4 }, () => new Motors(this.ctx, this.effects))
  private readonly noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate)
  private readonly samples: Partial<Record<Sample, AudioBuffer>> = {}
  private readonly forward = new Vector3()
  private readonly up = new Vector3()
  private readonly menu = gain(this.ctx, this.filter)
  private score?: { source: AudioBufferSourceNode; volume: GainNode }
  private scene: Scene = 'setup'
  private seen = 0
  private pieces = 0
  private lastTick = 0
  private lastSpeed = 0
  private lastCue = ''
  private lastCheer = -5
  private paused = false

  constructor() {
    const c = this.ctx
    const noise = this.noise.getChannelData(0)
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
    this.limiter.threshold.value = -9
    this.limiter.knee.value = 12
    this.limiter.ratio.value = 10
    this.limiter.attack.value = 0.003
    this.limiter.release.value = 0.18
    this.limiter.connect(c.destination)
    this.filter.frequency.value = 4600
    this.filter.Q.value = 0.34
    this.filter.connect(this.duck)
    for (const name of ['steel', 'arena', 'Redline'] as const) void this.fetch(name).catch(() => {
      el('audio-status').textContent = 'An audio file failed to load. Reload to retry.'
    })
  }

  private async fetch(name: Sample) {
    const response = await fetch(import.meta.env.BASE_URL + 'audio/' + name + '.mp3')
    if (!response.ok) throw new Error('Audio unavailable')
    const b = await this.ctx.decodeAudioData(await response.arrayBuffer())
    this.samples[name] = b
    const loop = (start: number, end: number, fade: number, out: AudioNode) => {
      const source = this.ctx.createBufferSource()
      source.buffer = loopBuffer(this.ctx, b, start, end, fade)
      source.loop = true
      source.connect(out)
      source.start()
    }
    if (name === 'Redline') {
      loop(0.045, 16.045, 0.04, this.menu)
      if (this.scene === 'free') this.startScore(0)
    } else if (name === 'arena') {
      loop(0.42, 5.45, 0.42, gain(this.ctx, this.crowd, 0.83))
    }
  }

  // AudioBufferSourceNodes are single use. On resume, enter the song at
  // the actual match time, including when the download finished mid-fight.
  private startScore(seconds: number) {
    const buffer = this.samples.Redline
    if (!buffer || this.score || seconds >= buffer.duration) return
    const source = this.ctx.createBufferSource()
    const volume = gain(this.ctx, this.filter)
    this.score = { source, volume }
    source.buffer = buffer
    source.loop = this.scene === 'free'
    source.connect(volume)
    source.start(0, seconds)
    source.onended = () => volume.disconnect()
    ease(this.ctx, volume.gain, 0.76, 0.085)
    ease(this.ctx, this.menu.gain, 0, 0.07)
  }

  private stopScore() {
    if (!this.score) return
    const { source, volume } = this.score
    this.score = undefined
    ease(this.ctx, volume.gain, 0, 0.05)
    source.stop(this.ctx.currentTime + 0.35)
  }

  levels(values: number[], mute: boolean) {
    channels.forEach((key, i) => {
      const v = Math.pow(values[i] / 100, 1.35)
      ease(this.ctx, this[key].gain, key === 'master' && mute ? 0 : v)
    })
  }

  private sample(name: Sample, start: number, seconds: number, rate: number, volume: number, pos?: Vector3) {
    const c = this.ctx
    const buffer = this.samples[name]
    if (!buffer) return
    const source = c.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const destination = name === 'arena' ? this.crowd : this.effects
    const panner = pos && spatial(c, destination)
    if (pos) panner?.setPosition(pos.x, pos.y, pos.z)
    const level = gain(c, panner ?? destination, volume)
    const end = c.currentTime + seconds / rate
    level.gain.setValueAtTime(volume, end - Math.min(0.17, seconds * 0.19))
    level.gain.linearRampToValueAtTime(0, end)
    source.connect(level)
    source.start(c.currentTime, start, seconds)
    source.onended = () => { level.disconnect(); panner?.disconnect() }
  }

  pulse(frequency: number, target: number, duration: number, strength: number) {
    const c = this.ctx, now = c.currentTime
    const osc = c.createOscillator()
    const level = gain(c, this.effects)
    level.gain.setValueAtTime(0, now)
    level.gain.linearRampToValueAtTime(strength, now + 0.004)
    level.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.frequency.setValueAtTime(frequency, now)
    osc.frequency.exponentialRampToValueAtTime(target, now + duration)
    osc.connect(level)
    osc.start()
    osc.stop(now + duration)
    osc.onended = () => level.disconnect()
  }

  private impact(power: number, pos: Vector3) {
    const force = Math.min(1, power / 40)
    const pitch = this.scene === 'replay' ? .54 : 1.1 + Math.random() * 0.21 - force * 0.39
    this.sample('steel', force < 0.34 ? 0 : force < 0.78 ? 2 : 8, 1.91, pitch, 0.45 + 0.27 * force, pos)
    this.pulse(136, 31, 0.26 + 0.19 * force, force * 0.52)
    if (force > 0.48) {
      const now = this.ctx.currentTime
      this.duck.gain.cancelScheduledValues(now)
      this.duck.gain.setTargetAtTime(0.36, now, 0.013)
      this.duck.gain.setTargetAtTime(1, now + 0.12, 0.22)
      if (now - this.lastCheer > 3.7) {
        this.lastCheer = now
        this.sample('arena', 6.3, 5.3, 1.05, 0.94)
      }
    }
  }

  private flame(x: number, z: number) {
    const c = this.ctx
    const p = spatial(c, this.effects)
    p.setPosition(x, 0.5, z)
    const filter = c.createBiquadFilter()
    filter.frequency.value = 540
    const level = gain(c, filter, 0.42)
    filter.connect(p)
    level.gain.setTargetAtTime(0, c.currentTime + 0.36, 0.19)
    const source = c.createBufferSource()
    source.buffer = this.noise
    source.playbackRate.value = 0.68
    source.connect(level)
    source.start()
    source.onended = () => { level.disconnect(); filter.disconnect(); p.disconnect() }
  }

  mode(scene: Scene, win = false) {
    this.scene = scene
    this.seen = this.pieces = this.lastTick = this.lastSpeed = 0
    this.lastCue = ''
    const battle = scene === 'fight'
    this.stopScore()
    ease(this.ctx, this.menu.gain, battle || scene === 'replay' ? 0.34 : 0.74, 0.19)
    if (scene === 'free') this.startScore(0)
    this.pause(false)
    this.motors.forEach(m => m.update())
    if (battle) this.pulse(330, 48, 0.62, 0.42)
    if (scene === 'result') {
      this.sample('arena', 6, 7.6, 1, win ? 1.7 : 0.75)
      this.sample('steel', 0, 1.9, win ? 1.16 : 0.62, 0.64)
      this.pulse(win ? 380 : 144, win ? 760 : 35, 0.48, 0.25)
    }
  }

  pause(paused: boolean) {
    this.paused = paused
    if (paused && this.scene === 'fight') {
      this.stopScore()
      ease(this.ctx, this.menu.gain, 0.56, 0.12)
    }
    ease(this.ctx, this.filter.frequency, paused ? 720 : this.scene === 'fight' ? 19000 : 6200, 0.16)
    if (paused) this.motors.forEach(m => m.update())
  }

  update(sim: Simulation, camera: Camera, countdown: number) {
    if (this.paused || this.scene === 'result') return
    const match = sim.combat
    const listener = this.ctx.listener
    camera.getWorldDirection(this.forward)
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    listener.setPosition(camera.position.x, Math.min(5.5, camera.position.y), camera.position.z)
    listener.setOrientation(this.forward.x, this.forward.y, this.forward.z, this.up.x, this.up.y, this.up.z)
    this.motors.forEach((m, i) => m.update(match ? match.robots[i] : i === 0 ? sim.player : undefined,
      !!match, sim.venue === 'Garden Yard', this.scene === 'replay' ? .53 : 1))
    if (this.lastSpeed - sim.speed > 2.8) this.impact(12, sim.player.position)
    this.lastSpeed = sim.speed
    if (!match) return
    if (!countdown && !match.result && this.scene === 'fight' && !this.score) this.startScore(match.tick / 60)
    while (this.seen < match.impacts.length) {
      const hit = match.impacts[this.seen++]
      if (hit.kind === 'metal') this.impact(hit.amount, hit.target.position)
    }
    while (this.pieces < match.fragments.length) {
      const piece = match.fragments[this.pieces++]
      this.sample('steel', 8.48, 1.36, 1 + Math.random() * 0.3, 0.52, piece.target.position)
    }
    if (sim.venue === 'Steel Box') for (const h of hazards) {
      if (phase(this.lastTick, h.offset) <= phase(match.tick, h.offset)) continue
      if (h.kind === 'fire') this.flame(h.x, h.z)
      else this.sample('steel', h.kind === 'hammer' ? 0 : 4, 1.88, 1, 0.52, new Vector3(h.x, 0, h.z))
    }
    this.lastTick = match.tick
    const ko = Math.max(...match.robots.map(r => r.out ? 0 : r.immobilized))
    const cue = countdown ? 'start' + Math.ceil(countdown / 60) : ko >= 45 ? 'ko' + Math.ceil(ko / 60) : ''
    if (cue !== this.lastCue && (cue || this.lastCue.startsWith('start'))) {
      this.pulse(countdown ? 640 : cue ? 330 : 1080, cue ? 310 : 850, cue ? 0.16 : 0.4, 0.24)
    }
    this.lastCue = cue
  }
}

export class Sound {
  private engine?: Engine
  private scene: Scene = 'setup'
  private values = [72, 50, 82, 55]
  private muted = false

  constructor() {
    try {
      const stored = JSON.parse(localStorage.getItem('torque-audio') ?? '{}')
      if (Array.isArray(stored.values) && stored.values.length === 4 &&
        stored.values.every((x: number) => Number.isInteger(x) && x >= 0 && x <= 100)) this.values = stored.values
      this.muted = stored.muted === true
    } catch { /* Site data may be disabled. */ }
    const unlock = () => {
      if (!window.AudioContext) return
      if (!this.engine) {
        this.engine = new Engine()
        this.apply()
        this.engine.mode(this.scene)
      }
      if (this.engine.ctx.state === 'suspended') void this.engine.ctx.resume()
    }
    document.addEventListener('visibilitychange', () => {
      const ctx = this.engine?.ctx
      if (!ctx) return
      if (document.hidden) void ctx.suspend()
      else void ctx.resume()
    })
    document.addEventListener('pointerdown', unlock, true)
    document.addEventListener('keydown', unlock, true)
    document.addEventListener('click', e => {
      if (e.target instanceof Element && e.target.closest('button')) {
        unlock()
        this.engine?.pulse(910, 230, 0.077, 0.14)
      }
    }, true)
    const toggle = () => { this.muted = !this.muted; this.apply() }
    window.addEventListener('keydown', e => {
      if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !document.querySelector('#room[open]')) toggle()
    })
    el('sound').onclick = () => mixer.showModal()
    el('audio-done').onclick = () => mixer.close()
    el('mute').onclick = toggle
    channels.forEach((name, i) => {
      const slider = el(name) as HTMLInputElement
      slider.value = String(this.values[i])
      slider.oninput = () => {
        this.values[i] = Number(slider.value)
        this.apply()
      }
    })
    this.apply()
  }

  private apply() {
    this.engine?.levels(this.values, this.muted)
    el('sound').classList.toggle('muted', this.muted || this.values[0] === 0)
    el('mute').textContent = this.muted ? 'Unmute' : 'Mute'
    channels.forEach((key, i) => { el(key).nextElementSibling!.textContent = this.values[i] + '%' })
    try {
      localStorage.setItem('torque-audio', JSON.stringify({ values: this.values, muted: this.muted }))
    } catch { /* The mixer also works without persistent storage. */ }
  }

  mode(scene: Scene, win = false) {
    this.scene = scene
    this.engine?.mode(scene, win)
  }

  pause(value: boolean) { this.engine?.pause(value) }
  update(sim: Simulation, camera: Camera, countdown: number) { this.engine?.update(sim, camera, countdown) }
}
