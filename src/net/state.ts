import type { RigidBody } from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { moments as kinds, reasons, type Combat } from '../combat.ts'
import type { Simulation } from '../simulation.ts'
import type { Drive } from '../robot.ts'
import { MAX_DRIVERS } from '../rules.ts'

function pose(body: RigidBody) {
  const p = body.translation(), q = body.rotation()
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]
}

export function impactsSince(match: Combat, from: number) {
  return match.impacts.slice(from).map(h => ({
    tick: h.tick, id: match.robots.indexOf(h.target), local: h.local.toArray(), amount: h.amount, kind: h.kind,
  }))
}

export function snapshot(match: Combat, from: number, since = 0) {
  const bots = match.robots.map(r => {
    const v = r.body.linvel(), w = r.body.angvel()
    return {
      pose: pose(r.body), velocity: [v.x, v.y, v.z, w.x, w.y, w.z],
      hull: r.hull, armor: r.armor.slice(), tires: r.tires.slice(), spin: r.spin.slice(),
      weapon: r.weapon, enabled: r.enabled, angle: r.angle, omega: r.omega, arm: r.armTime,
      steer: r.steer, grounded: r.grounded,
      ko: r.immobilized, out: r.out, hits: r.hits,
      cool: r.cooldown, power: r.power, active: r.active, jam: r.jam, grip: r.grip, held: r.held,
      life: r.life, respawn: r.respawn, left: r.left, kos: r.kos, falls: r.falls, hill: r.hill, damage: r.damage,
    }
  })
  const index = (bot: Combat['robots'][number]) => match.robots.indexOf(bot)
  const impacts = impactsSince(match, from)
  const fragments = match.fragments.map(f => ({
    serial: f.serial, id: index(f.target), part: f.part, index: f.index, pose: pose(f.body),
  }))
  const moments = match.moments.slice(since)
  const result = match.result
  return {
    tick: match.tick, bots, impacts, moments, fragments,
    result: result && { reason: result.reason, scores: result.scores, totals: result.totals, winners: result.winners,
      winner: result.winner ? index(result.winner) : -1 },
  }
}

export type Frame = ReturnType<typeof snapshot>
const numbers = (x: unknown, n: number) => Array.isArray(x) && x.length === n &&
  x.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7)
export function validFrame(f: Frame, sim: Simulation) {
  const size = sim.combat!.robots.length
  const slot = (n: number) => Number.isInteger(n) && n >= 0 && n < size
  return f && Number.isInteger(f.tick) && f.tick >= 0 && f.tick <= sim.combat!.limit &&
    Array.isArray(f.bots) && f.bots.length === size && f.bots.every((b, i) => {
      const wheels = sim.combat!.robots[i].layout.length
      return b && numbers(b.pose, 7) && numbers(b.velocity, 6) && numbers(b.tires, wheels) &&
        numbers(b.armor, 2) && numbers(b.spin, wheels) && typeof b.out === 'boolean' &&
        typeof b.enabled === 'boolean' && numbers([b.hull, b.weapon, b.angle, b.omega, b.arm, b.ko, b.hits], 7) &&
        numbers([b.cool, b.power, b.active, b.jam, b.grip, b.life, b.respawn, b.kos, b.falls, b.hill, b.damage], 11) &&
        typeof b.left === 'boolean' && (b.held === -1 || slot(b.held)) &&
        Number.isFinite(b.steer) && Math.abs(b.steer) <= 1 &&
        Number.isInteger(b.grounded) && b.grounded >= 0 && b.grounded <= wheels
    }) && Array.isArray(f.impacts) && f.impacts.length <= 400 && f.impacts.every(h =>
      h && slot(h.id) && numbers(h.local, 3) && numbers([h.amount, h.tick], 2) && ['metal','fire'].includes(h.kind)) &&
    Array.isArray(f.moments) && f.moments.length <= 200 && f.moments.every(m =>
      m && slot(m.id) && (m.other === -1 || slot(m.other)) && Number.isInteger(m.tick) && kinds.includes(m.kind)) &&
    Array.isArray(f.fragments) && f.fragments.length <= 7 * MAX_DRIVERS && f.fragments.every(p =>
      p && slot(p.id) && Number.isInteger(p.serial) && numbers(p.pose, 7) && Number.isInteger(p.index) && p.index >= 0 &&
      p.index < (p.part === 'armor' ? 2 : p.part === 'weapon' ? 1 :
        p.part === 'wheel' ? sim.combat!.robots[p.id].layout.length : 0)) &&
    (f.result === null || (f.result && reasons.includes(f.result.reason) &&
      (f.result.winner === -1 || slot(f.result.winner)) && Array.isArray(f.result.winners) &&
      f.result.winners.length <= size && f.result.winners.every(slot) && numbers(f.result.totals, size) && Array.isArray(f.result.scores) &&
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
  private moments: Frame['moments'] = []

  receive(sim: Simulation, frame: Frame, ack: number, now: number) {
    if (!validFrame(frame, sim) || frame.tick < this.last) return false
    // During the starting lights all snapshots have tick zero. The room
    // still needs their countdown, but the replica does not need more poses.
    if (frame.tick === this.last && !frame.result) return frame.tick === 0
    this.last = frame.tick
    this.latest = { frame, ack }
    this.impacts.push(...frame.impacts)
    this.moments.push(...frame.moments)
    this.frames.push({ frame, time: now })
    if (this.frames.length > 8) this.frames.shift()
    return true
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
          steer: state.steer, grounded: state.grounded,
          cooldown: state.cool, power: state.power, active: state.active, jam: state.jam, grip: state.grip, held: state.held,
          life: state.life, respawn: state.respawn, left: state.left, kos: state.kos, falls: state.falls, hill: state.hill,
          damage: state.damage })
        r.body.setEnabled(!state.out)
        state.armor.forEach((hp, j) => { r.armor[j] = hp })
        state.tires.forEach((hp, j) => {
          if (!!r.tires[j] !== !!hp) r.wheels[j].setEnabled(hp > 0)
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
      match.moments.push(...this.moments)
      this.moments = []
      // Loose parts are matched by serial number, so a rebuilt robot takes
      // its own debris away without disturbing anyone else's.
      const live = new Set(frame.fragments.map(p => p.serial)), known = new Set(match.fragments.map(p => p.serial))
      match.clear(p => !live.has(p.serial))
      for (const p of frame.fragments) if (!known.has(p.serial)) match.detach(match.robots[p.id], p.part, p.index, p.serial)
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
      // Never sweep a robot across the arena when it reappears.
      const moved = start.life !== finish.life || start.out !== finish.out
      blend(robot.body, moved ? finish.pose : start.pose, finish.pose, t)
      robot.angle = start.angle + (finish.angle - start.angle) * t
      robot.spin.forEach((_, j) => { robot.spin[j] = start.spin[j] + (finish.spin[j] - start.spin[j]) * t })
      robot.sync()
    })
    const from = new Map(a.frame.fragments.map(p => [p.serial, p])), to = new Map(b.frame.fragments.map(p => [p.serial, p]))
    match.fragments.forEach(f => {
      const start = from.get(f.serial), finish = to.get(f.serial)
      if (start && finish) blend(f.body, start.pose, finish.pose, t)
    })
  }
}
