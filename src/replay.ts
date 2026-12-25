import type { Combat } from './combat.ts'
import { Simulation } from './simulation.ts'
import { Replica, snapshot, type Frame } from './net/state.ts'

type Clip = { frames: Frame[]; tick: number; target: number; power: number }

// Preserve only the lead-in and the strongest collision, including its aftermath.
// Frames are immutable and shared between the two bounded windows.
export class Highlights {
  private recent: Frame[] = []
  private seen = 0
  private noted = 0
  best?: Clip

  record(match: Combat) {
    const last = this.recent.at(-1)
    if (last && last.tick === match.tick) return
    if (match.impacts.length === this.seen && match.tick%2 && !match.result && last && match.tick-last.tick<2) return
    const frame = snapshot(match,this.seen,this.noted)
    this.seen = match.impacts.length
    this.noted = match.moments.length
    this.recent.push(frame)
    while (this.recent[0].tick < frame.tick-78) this.recent.shift()
    if (this.best && frame.tick <= this.best.tick+102) this.best.frames.push(frame)
    for (const hit of frame.impacts) {
      if (hit.kind !== 'metal' || hit.amount <= (this.best?.power ?? 0)) continue
      this.best = { frames:this.recent.slice(), tick:frame.tick, target:hit.id, power:hit.amount }
    }
  }
}

// The clip owns a disposable world. Playback interpolates transforms without
// stepping Rapier or submitting input to the room.
export class Playback {
  readonly sim: Simulation
  readonly clip: Clip
  private replica = new Replica()
  private index = 0
  private cursor: number
  private freeze = 0
  private held = false
  progress = 0
  delta = 0

  constructor(live: Simulation, clip: Clip) {
    this.clip = clip
    this.cursor = clip.frames[0].tick
    this.sim = new Simulation(live.combat!.robots.map(({model,look,name,team})=>({model,look,name,team})),
      live.localIndex, live.venue, live.combat!.rules)
    this.advance(0)
  }

  advance(dt: number) {
    const {frames,tick} = this.clip
    const last = frames[frames.length-1].tick
    const before = this.cursor
    const distance = Math.abs(this.cursor-tick)
    const rate = distance<26 ? .23 : distance<47 ? .46 : .79
    if (this.freeze>0) this.freeze-=dt
    else this.cursor = Math.min(last,this.cursor+Math.min(dt,.1)*rate*60)
    if (!this.held && this.cursor>=tick) {
      this.held = true
      this.cursor = tick
      this.freeze = .115
    }
    this.delta = (this.cursor-before)/60
    while (this.index<frames.length && frames[this.index].tick<=this.cursor) {
      const frame = frames[this.index++]
      this.replica.receive(this.sim,frame,0,frame.tick)
      this.replica.display(this.sim,frame.tick,frame)
    }
    this.replica.display(this.sim,this.cursor,frames[this.index] ?? frames[frames.length-1])
    this.sim.combat!.tick = this.cursor
    this.progress = (this.cursor-frames[0].tick)/Math.max(1,last-frames[0].tick)
    return this.cursor >= last && this.freeze<=0
  }
}
