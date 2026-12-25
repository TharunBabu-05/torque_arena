import type { RigidBody } from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import type { Combat, Result } from '../combat.ts'
import type { Simulation } from '../simulation.ts'
import type { Drive } from '../robot.ts'

function pose(body: RigidBody) {
  const p = body.translation(), q = body.rotation()
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]
}

export function snapshot(match: Combat, from: number) {
  const bots = match.robots.map(r => {
    const v = r.body.linvel(), w = r.body.angvel()
    return {
      pose: pose(r.body), velocity: [v.x, v.y, v.z, w.x, w.y, w.z],
      hull: r.hull, armor: r.armor.slice(), tires: r.tires.slice(), spin: r.spin.slice(),
      weapon: r.weapon, enabled: r.enabled, angle: r.angle, omega: r.omega, arm: r.armTime,
      steer: r.steer, grounded: r.grounded,
      ko: r.immobilized, out: r.out, hits: r.hits,
    }
  })
  const index = (bot: Combat['robots'][number]) => match.robots.indexOf(bot)
  const impacts = match.impacts.slice(from).map(h => ({
    tick: h.tick, id: index(h.target), local: h.local.toArray(), amount: h.amount, kind: h.kind,
  }))
  const fragments = match.fragments.map(f => ({
    id: index(f.target), part: f.part, index: f.index, pose: pose(f.body),
  }))
  const result = match.result
  return {
    tick: match.tick, bots, impacts, fragments,
    result: result && { reason: result.reason, scores: result.scores, winner: result.winner ? index(result.winner) : -1 },
  }
}

export type Frame = ReturnType<typeof snapshot>
const reasons: Result['reason'][] = ['Forfeit', 'Knockout', 'Decision', 'Double knockout']
const numbers = (x: unknown, n: number) => Array.isArray(x) && x.length === n &&
  x.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7)
export function validFrame(f: Frame, sim: Simulation) {
  const size = sim.combat!.robots.length
  const slot = (n: number) => Number.isInteger(n) && n >= 0 && n < size
  return f && Number.isInteger(f.tick) && f.tick >= 0 && f.tick <= 10800 &&
    Array.isArray(f.bots) && f.bots.length === size && f.bots.every((b, i) => {
      const wheels = sim.combat!.robots[i].layout.length
      return b && numbers(b.pose, 7) && numbers(b.velocity, 6) && numbers(b.tires, wheels) &&
        numbers(b.armor, 2) && numbers(b.spin, wheels) && typeof b.out === 'boolean' &&
        typeof b.enabled === 'boolean' && numbers([b.hull, b.weapon, b.angle, b.omega, b.arm, b.ko, b.hits], 7) &&
        Number.isFinite(b.steer) && Math.abs(b.steer) <= 1 &&
        Number.isInteger(b.grounded) && b.grounded >= 0 && b.grounded <= wheels
    }) && Array.isArray(f.impacts) && f.impacts.length <= 120 && f.impacts.every(h =>
      h && slot(h.id) && numbers(h.local, 3) && numbers([h.amount, h.tick], 2) && ['metal','fire'].includes(h.kind)) &&
    Array.isArray(f.fragments) && f.fragments.length <= 28 && f.fragments.every(p =>
      p && slot(p.id) && numbers(p.pose, 7) && Number.isInteger(p.index) && p.index >= 0 &&
      p.index < (p.part === 'armor' ? 2 : p.part === 'weapon' ? 1 :
        p.part === 'wheel' ? sim.combat!.robots[p.id].layout.length : 0)) &&
    (f.result === null || (f.result && reasons.includes(f.result.reason) &&
      (f.result.winner === -1 || slot(f.result.winner)) && Array.isArray(f.result.scores) &&
      f.result.scores.length === 3 && f.result.scores.every(row => numbers(row, size))))
}

const pos = new Vector3(), end = new Vector3(), rot = new Quaternion(), turn = new Quaternion()
function blend(body: RigidBody, a: number[], b: number[], alpha: number) {
  body.setTranslation(pos.fromArray(a).lerp(end.fromArray(b), alpha), true)
  body.setRotation(rot.fromArray(a, 3).slerp(turn.fromArray(b, 3), alpha), true)
}

// Run the local tire model immediately. Rewind to the host correction, then
// replay only inputs newer than the sequence processed by that host.
export class Replica {
  private pending: { seq: number; drive: Drive }[] = []
  private frames: { time: number; frame: Frame }[] = []
  private last = -1
  private latest?: { frame: Frame; ack: number }
  private impacts: Frame['impacts'] = []

  receive(sim: Simulation, frame: Frame, ack: number, now: number) {
    if (!validFrame(frame, sim) || frame.tick < this.last || (frame.tick === this.last && !frame.result)) return
    this.last = frame.tick
    this.latest = { frame, ack }
    this.impacts.push(...frame.impacts)
    this.frames.push({ frame, time: now })
    if (this.frames.length > 8) this.frames.shift()
  }

  predict(sim: Simulation, seq: number, drive: Drive) {
    if (this.last < 0 || sim.combat!.result) return
    this.pending.push({ seq, drive })
    if (this.pending.length > 12) this.pending.shift()
    sim.predict(drive)
  }

  display(sim: Simulation, now: number, playback?: Frame) {
    if (!this.frames.length) return
    const match = sim.combat!
    if (this.latest) {
      const { frame, ack } = this.latest
      this.latest = undefined
      match.tick = frame.tick
      frame.bots.forEach((state, i) => {
        const r = match.robots[i]
        Object.assign(r, { hull: state.hull, hits: state.hits, armTime: state.arm, weapon: state.weapon,
          omega: state.omega, angle: state.angle, enabled: state.enabled, immobilized: state.ko, out: state.out,
          steer: state.steer, grounded: state.grounded })
        r.body.setEnabled(!state.out)
        state.armor.forEach((hp, j) => { r.armor[j] = hp })
        state.tires.forEach((hp, j) => {
          if (r.tires[j] && !hp) r.wheels[j].setEnabled(false)
          r.tires[j] = hp
          r.spin[j] = state.spin[j]
        })
        r.body.setLinvel(pos.fromArray(state.velocity), true)
        r.body.setAngvel(pos.fromArray(state.velocity, 3), true)
        blend(r.body, state.pose, state.pose, 1)
        r.sync()
      })
      for (const h of this.impacts) match.impacts.push({
        target: match.robots[h.id], local: new Vector3().fromArray(h.local), kind: h.kind, tick: h.tick, amount: h.amount,
      })
      this.impacts = []
      for (const p of frame.fragments.slice(match.fragments.length)) match.detach(match.robots[p.id], p.part, p.index)
      if (frame.result) {
        match.result = { ...frame.result, winner: match.robots[frame.result.winner] ?? null }
      } else {
        this.pending = this.pending.filter(p => p.seq > ack)
        for (const p of this.pending) sim.predict(p.drive)
      }
    }
    // Buffer remote motion by one to two packets, without delaying the driver.
    const time = playback ? now : match.result ? now + 1 : now - 75
    while (this.frames.length > 1 && this.frames[1].time <= time) this.frames.shift()
    const [a, next = a] = this.frames
    const b = playback ? { frame: playback, time: playback.tick } : next
    const t = b === a ? 0 : Math.max(0, Math.min(1, (time - a.time) / Math.max(1, b.time - a.time)))
    match.robots.forEach((robot, i) => {
      if (!playback && i === sim.localIndex) return
      const start = a.frame.bots[i], finish = b.frame.bots[i]
      blend(robot.body, start.pose, finish.pose, t)
      robot.angle = start.angle + (finish.angle - start.angle) * t
      robot.spin.forEach((_, j) => { robot.spin[j] = start.spin[j] + (finish.spin[j] - start.spin[j]) * t })
      robot.sync()
    })
    match.fragments.forEach((f, i) => {
      const start = a.frame.fragments[i], finish = b.frame.fragments[i]
      if (start && finish) blend(f.body, start.pose, finish.pose, t)
    })
  }
}
