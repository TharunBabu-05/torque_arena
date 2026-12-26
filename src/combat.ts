import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { HALF, neutral, Robot, spins, STEP, type Drive, type Kind } from './robot.ts'
import { ground, layouts, spawn, type Layout, type Venue } from './venue.ts'
import { defaults, goals, hillAt, isHill, respawns, type Rules } from './rules.ts'
import { Driver } from './driver.ts'
import { Sweep, type Contact } from './weapons.ts'

export const ROUND = 180 * 60
export const COUNT_OUT = 10 * 60
export const RESPAWN = 4 * 60
export const HILL = 2.9
export const hazards = layouts['Steel Box'].traps

export const phase = (tick: number, offset: number) => (tick + offset) % 300

export interface Impact {
  tick: number
  target: Robot
  local: Vector3
  kind: 'fire' | 'metal'
  amount: number
}

export interface Fragment {
  serial: number
  body: RAPIER.RigidBody
  target: Robot
  part: Contact['part']
  index: number
}

// Notable moments shared with every player: the kill feed, power effects and
// respawns are all drawn from this list. "other" is a seat or -1.
export const moments = ['power', 'slam', 'ko', 'spawn', 'leave'] as const
export interface Moment { tick: number; kind: typeof moments[number]; id: number; other: number }

export const reasons = ['Knockout', 'Double knockout', 'Decision', 'Forfeit', 'Time', 'Target reached'] as const
export interface Result {
  reason: typeof reasons[number]
  winner: Robot | null
  winners: number[]
  scores: number[][]
  totals: number[]
}

export function scores(a: Robot, b: Robot) {
  const rows = [[a.damage, b.damage, 5], [a.aggression, b.aggression, 3], [a.control, b.control, 3]]
  return rows.map(([left, right, max]) => {
    if (left === right) return [max / 2, max / 2]
    const first = Math.round(max * left / (left + right))
    return [first, max - first]
  })
}

// transfer: share of stored energy that becomes impulse. harm: deformation.
// keep: charge left after a hit. cool: ticks before the next hit.
const hitting: Record<Kind, { transfer: number; harm: number; keep: number; cool: number; pierce?: boolean }> = {
  bar: { transfer: .32, harm: .62, keep: .24, cool: 28 }, drum: { transfer: .25, harm: 1, keep: .24, cool: 28 },
  blade: { transfer: .25, harm: 1, keep: .24, cool: 28 }, disc: { transfer: .25, harm: .67, keep: .24, cool: 28 },
  shell: { transfer: .3, harm: 1.3, keep: .3, cool: 28 }, flipper: { transfer: .46, harm: .82, keep: .04, cool: 45 },
  hammer: { transfer: .05, harm: .72, keep: .04, cool: 50, pierce: true }, claw: { transfer: .01, harm: .31, keep: .1, cool: 90, pierce: true },
  ram: { transfer: .34, harm: 1.25, keep: .4, cool: 30 }, flame: { transfer: 0, harm: 0, keep: .96, cool: 20 },
}

export class Combat {
  readonly robots: Robot[]
  readonly world: RAPIER.World
  readonly fragments: Fragment[] = []
  readonly impacts: Impact[] = []
  readonly moments: Moment[] = []
  readonly rules: Rules
  readonly venue: Venue
  readonly layout: Layout
  readonly limit: number
  private readonly sweeps: Sweep[]
  private readonly lastHazard: number[]
  private readonly drivers: Driver[]
  private serial = 0
  tick = 0
  result: Result | null = null

  constructor(world: RAPIER.World, robots: Robot[], venue: Venue = 'Steel Box', rules: Rules = defaults) {
    this.world = world
    this.robots = robots
    this.venue = venue
    this.layout = layouts[venue]
    this.rules = rules
    this.limit = rules.minutes * 3600
    this.lastHazard = robots.map(() => -100)
    this.sweeps = robots.map(robot => new Sweep(robot))
    this.drivers = robots.map(() => new Driver(rules.skill))
  }

  reset() {
    this.clear(() => true)
    this.impacts.length = this.moments.length = 0
    this.lastHazard.fill(-100)
    this.robots.forEach((bot, i) => {
      this.drivers[i] = new Driver(this.rules.skill)
      const { x, z, yaw } = spawn(i, this.robots.length)
      bot.reset(x, z, yaw)
    })
    this.tick = this.serial = 0
    this.result = null
  }

  clear(match: (piece: Fragment) => boolean) {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      if (!match(this.fragments[i])) continue
      this.world.removeRigidBody(this.fragments[i].body)
      this.fragments.splice(i, 1)
    }
  }

  allied(a: Robot, b: Robot) { return a === b || (this.rules.mode === 'teams' && a.team === b.team) }
  private note(kind: Moment['kind'], id: number, other = -1) { this.moments.push({ tick: this.tick, kind, id, other }) }

  detach(target: Robot, part: Contact['part'], index: number, serial = ++this.serial) {
    const { spec } = target
    const local = part === 'wheel' ? new Vector3(target.layout[index][0], 0, target.layout[index][1])
      : part === 'armor' ? new Vector3(index ? 0.4 : -0.4, 0.19, 0) : new Vector3(0, spec.y, spec.z)
    const pos = local.applyQuaternion(target.rotation).add(target.position)
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + 0.08, pos.z).setRotation(target.rotation)
      .setCcdEnabled(true).setAngularDamping(0.65))
    const v = target.body.linvel()
    const side = index ? 1 : -1
    body.setLinvel({ x: v.x + 2.3 * side, y: 3.7, z: v.z - 1.6 }, true)
    body.setAngvel({ x: 6, y: 9 * side, z: 3 }, true)
    // Loose pieces interact with the arena, without wedging under the chassis.
    const { cuboid, cylinder, ball } = RAPIER.ColliderDesc
    const shape = part === 'wheel' ? ball(0.194) : part === 'armor' ? cuboid(0.066, 0.035, 0.52) :
      spec.kind === 'bar' ? cuboid(spec.radius, 0.05, 0.06) : spec.kind === 'shell' ? cylinder(0.06, 0.95) :
      spins(spec.kind) ? cuboid(spec.width / 2, spec.radius, 0.08) :
      cuboid(spec.width / 2, 0.06, Math.min(.6, spec.radius) / 2)
    this.world.createCollider(shape.setMass(3).setRestitution(0.41).setCollisionGroups(0x00020004), body)
    this.fragments.push({ serial, body, target, part, index })
  }

  damage(target: Robot, hit: Contact, amount: number, attacker?: Robot, fire = false, pierce = false) {
    if (target.out) return
    const { index, part, local } = hit
    if (fire && target.spec.kind === 'flame') return
    amount *= this.rules.damage * target.tune.taken
    if (target.boost === 'Bulwark') amount *= 0.25
    if (target.spec.kind === 'ram' && target.weapon && local.z < -0.3) amount *= 0.5
    const oldHull = target.hull
    let absorbed = 0
    if (part === 'weapon' && target.weapon > 0) {
      absorbed = Math.min(target.weapon, amount * 1.42)
      target.weapon -= absorbed
      if (!target.weapon) {
        target.omega = 0
        target.grip = 0
        this.detach(target, 'weapon', 0)
      }
    } else if (part === 'wheel' && target.tires[index] > 0) {
      absorbed = Math.min(target.tires[index], amount * (target.spec.drive === 2 ? 2.8 : 2.25))
      target.tires[index] -= absorbed
      if (!target.tires[index]) {
        target.wheels[index].setEnabled(false)
        this.detach(target, 'wheel', index)
      }
    } else if (!pierce && target.armor[index] > 0) {
      absorbed = Math.min(target.armor[index], amount * 1.85)
      target.armor[index] -= absorbed
      if (!target.armor[index]) this.detach(target, 'armor', index)
    }
    target.hull = Math.max(0, target.hull - amount * (absorbed ? 0.54 : 1))
    if (attacker && !this.allied(attacker, target)) {
      attacker.damage += oldHull - target.hull + 0.22 * absorbed
      if (oldHull) {
        target.foe = this.robots.indexOf(attacker)
        target.foeTick = this.tick
      }
      // Fighting tops up the power meter for both drivers.
      if (!attacker.active) attacker.power = Math.min(100, attacker.power + amount * 0.16 * this.rules.charge)
      if (!target.active) target.power = Math.min(100, target.power + amount * 0.08 * this.rules.charge)
    }
    this.impacts.push({ tick: this.tick, local: local.clone(), target, amount, kind: fire ? 'fire' : 'metal' })
  }

  private side(target: Robot, from: Vector3): Contact {
    const local = from.clone().sub(target.position).applyQuaternion(target.rotation.clone().invert())
      .clamp(new Vector3(-0.5, -0.1, -0.7), new Vector3(0.5, 0.17, 0.7))
    return { part: 'armor', index: local.x < 0 ? 0 : 1, local }
  }

  private strike(source: Robot, target: Robot, hit: Contact, energy: number) {
    const { kind } = source.spec
    const { harm, transfer: share, pierce } = hitting[kind]
    source.hits++
    if (kind === 'flame') return this.damage(target, hit, 5.9 * source.tune.power, source, true)
    energy *= source.tune.power
    // Spend stored rotational energy on a separating impulse. The rest goes
    // into deformation and heat. Reduced mass couples both rigid bodies.
    const mass = 1 / (1 / source.body.mass() + 1 / target.body.mass())
    const horizontal = kind === 'bar' || kind === 'shell'
    const forked = source.model === 'Chopper' && target.model === 'Roller' && !source.inverted
    const uppercut = source.boost === 'Chopper', shredding = source.boost === 'Buzzsaw'
    const turbo = source.boost === 'Roller', fortress = source.boost === 'Bulwark'
    const impulse = Math.sqrt(2 * energy * (forked ? 0.34 : share) * mass) *
      (uppercut ? 1.5 : turbo ? 1.25 : shredding ? 0.4 : fortress ? 1.5 : 1) * (target.boost === 'Bulwark' ? 0.25 : 1)
    const direction = target.position.clone().sub(source.position).setY(0).normalize()
    if (horizontal) direction.addScaledVector(source.right, -0.53).normalize()
    const lift = source.spec.lift * (source.inverted ? -1 : 1)
    direction.multiplyScalar(Math.sqrt(1 - lift * lift)).setY(lift)
    const force = direction.multiplyScalar(impulse)
    const lever = hit.local.clone().clamp(new Vector3(-0.65, -0.16, -0.83), new Vector3(0.65, 0.19, 0.75))
    const point = lever.applyQuaternion(target.rotation).add(target.position)
    target.body.applyImpulseAtPoint(force, point, true)
    if (kind !== 'hammer' && kind !== 'claw') {
      const pivot = source.position.clone().addScaledVector(source.forward, kind === 'shell' ? 0 : horizontal ? 0.59 : 0.32)
      force.negate()
      // A flipper is braced against the floor by its own weight.
      if (kind === 'flipper') force.multiplyScalar(0.3)
      if (kind === 'ram') force.multiplyScalar(0.45)
      source.body.applyImpulseAtPoint(force, pivot, true)
    }
    if (kind === 'claw') {
      source.grip = 75
      source.held = this.robots.indexOf(target)
    }
    source.control += Math.max(0, lift) * impulse * 0.004
    const amount = 38 * Math.pow(energy / 10000, 0.72) * harm * (forked ? 1.25 : 1) *
      (uppercut ? 1.45 : shredding ? 0.3 : 1)
    if (uppercut) source.active = 0
    this.damage(target, hit, amount, source, false, pierce)
  }

  // Keep a gripped robot in front of the jaws and squeeze it.
  private crush(source: Robot) {
    // The harpoon holds its target from a distance, without the jaws.
    if (!source.grip && source.boost === 'Mantis') return
    const target = this.robots[source.held]
    if (!source.grip || !target || target.out || !source.weapon || !source.hull) { source.grip = 0; source.held = -1; return }
    source.grip--
    const want = source.position.clone().addScaledVector(source.forward, 1.42)
    const offset = want.sub(target.position).setY(0)
    if (offset.length() > 1.5) { source.grip = 0; return }
    const v = target.body.linvel(), own = source.body.linvel()
    const pull = offset.multiplyScalar(7).add(new Vector3(own.x - v.x, 0, own.z - v.z)).clampLength(0, 5)
      .multiplyScalar(target.body.mass() * 0.22 * (target.boost === 'Bulwark' ? 0.3 : 1))
    target.body.applyImpulse(pull, true)
    source.body.applyImpulse(pull.multiplyScalar(-0.35), true)
    source.control += STEP * 1.5
    if (source.grip % 25 === 0) this.damage(target, this.side(target, source.position), 4.6 * source.tune.power, source, false, true)
  }

  private nearby(source: Robot, radius: number) {
    return this.robots.filter(bot => !bot.out && bot !== source && (this.rules.friendly || !this.allied(source, bot)) &&
      bot.position.distanceTo(source.position) < radius)
  }

  private shock(source: Robot, radius: number, amount: number, lift: number) {
    for (const bot of this.nearby(source, radius)) {
      const away = bot.position.clone().sub(source.position).setY(0)
      const fade = 1 - 0.55 * away.length() / radius
      const guard = bot.boost === 'Bulwark' ? 0.25 : 1
      bot.body.applyImpulse(away.normalize().multiplyScalar(420 * fade * guard).setY(lift * fade * guard), true)
      this.damage(bot, this.side(bot, source.position), amount * fade * source.tune.power, source)
    }
  }

  private activate(i: number) {
    const bot = this.robots[i]
    if (bot.power < 100 || bot.active || !bot.hull || bot.jam) return
    bot.power = 0
    bot.active = bot.spec.ticks
    let other = -1
    if (bot.model === 'Flipjack') {
      bot.body.applyImpulse(bot.forward.clone().multiplyScalar(bot.body.mass() * 5.2).setY(bot.body.mass() * 5.8), true)
    } else if (bot.model === 'Warhammer') this.shock(bot, 4.5, 15, 520)
    else if (bot.model === 'Cyclone') {
      for (const rival of this.nearby(bot, 5)) if (rival.boost !== 'Bulwark') {
        rival.jam = 210
        rival.omega *= 0.15
        rival.grip = 0
      }
    } else if (bot.model === 'Mantis') {
      let best = 9
      for (const rival of this.nearby(bot, 9)) {
        const to = rival.position.clone().sub(bot.position), distance = to.length()
        if (distance < best && to.normalize().dot(bot.forward) > 0.72) { best = distance; other = this.robots.indexOf(rival) }
      }
      bot.held = other
      // Refund most of the charge when there was nothing to hook.
      if (other < 0) { bot.active = 0; bot.power = 70 }
    }
    this.note('power', i, other)
  }

  private sustain(i: number) {
    const bot = this.robots[i]
    if (!bot.active) return
    bot.active--
    const elapsed = bot.spec.ticks - bot.active
    if (bot.model === 'Flipjack' && elapsed > 16 && (bot.grounded > 0 || bot.position.y < 0.3)) {
      bot.active = 0
      this.note('slam', i)
      this.shock(bot, 3.2, 10, 300)
    }
    if (bot.model === 'Scorch' && elapsed % 20 === 0) {
      for (const rival of this.nearby(bot, 2.8)) this.damage(rival, this.side(rival, bot.position), 4 * bot.tune.power, bot, true)
    }
    const caught = this.robots[bot.held]
    if (bot.model === 'Mantis' && caught && !caught.out) {
      const line = bot.position.clone().sub(caught.position).setY(0)
      if (line.length() < 1.7) { bot.active = 0; return }
      const v = caught.body.linvel()
      line.normalize().multiplyScalar(11).sub(new Vector3(v.x, 0, v.z)).clampLength(0, 3)
      caught.body.applyImpulse(line.multiplyScalar(caught.body.mass() * (caught.boost === 'Bulwark' ? .08 : .3)).setY(caught.position.y < .4 ? 12 : 0), true)
    }
  }

  private arenaDamage(bot: Robot, i: number) {
    if (this.tick - this.lastHazard[i] < 36) return
    // Lava is part of the floor, so it stays on when timed traps are off.
    if (bot.position.y < 0.5 && ground(this.venue, bot.position.x, bot.position.z)?.kind === 'lava') {
      const wheel = bot.tires.findIndex(Boolean)
      this.damage(bot, { part: wheel < 0 ? 'armor' : 'wheel', index: Math.max(0, wheel), local: new Vector3(0, -0.12, 0.2) }, 5, undefined, true)
      this.lastHazard[i] = this.tick
      return
    }
    if (!this.rules.traps) return
    for (const h of this.layout.traps) {
      const time = phase(this.tick, h.offset)
      const fire = h.kind === 'fire'
      const hammer = h.kind === 'hammer'
      const duration = fire ? 88 : hammer ? 15 : 133
      if (time >= duration || bot.position.y > (fire || hammer ? 1 : 0.48)) continue
      const local = new Vector3(h.x, bot.position.y, h.z).sub(bot.position).applyQuaternion(bot.rotation.clone().invert())
      if (Math.abs(local.x) > 0.98 || Math.abs(local.z) > 1.07) continue
      const side = local.x < 0 ? 0 : 1
      let wheel = -1
      if (!fire && !hammer) {
        wheel = bot.layout.findIndex(([x, z], n) => bot.tires[n] && Math.hypot(x - local.x, z - local.z) < 0.43)
      }
      this.damage(bot, { local, part: wheel < 0 ? 'armor' : 'wheel', index: wheel < 0 ? side : wheel },
        fire ? 11 : hammer ? 31 : 18, undefined, fire)
      if (!fire) bot.body.applyImpulse({ x: -Math.sign(h.x) * (hammer ? 265 : 75), y: hammer ? 65 : 185, z: 0 }, true)
      this.lastHazard[i] = this.tick
      break
    }
  }

  private judge(bot: Robot, other: Robot | undefined, drive: Drive) {
    if (other) {
      const delta = other.position.clone().sub(bot.position)
      const distance = delta.length()
      const advancing = delta.normalize().dot(bot.forward) * drive.throttle
      const v = bot.body.linvel()
      if (bot.grounded && advancing > 0.35 && bot.speed > 0.42) {
        bot.aggression += STEP * advancing
        if (distance < 2.55 && delta.dot(v) > 0.1) {
          const pin = Math.max(Math.abs(other.position.x), Math.abs(other.position.z)) > HALF - 1.4
          bot.control += STEP * (pin ? 2 : 1)
        }
      }
    }
    // A parked, functional robot is mobile. A driver pushing against a wall
    // can reverse out. Test for a persistent stall in open space separately.
    const nearWall = Math.max(Math.abs(bot.position.x), Math.abs(bot.position.z)) > HALF - 1.7
    const trying = Math.abs(drive.throttle) > 0.5 && !drive.brake
    const held = this.robots.some(r => r.grip && r.held >= 0 && this.robots[r.held] === bot)
    const crowded = !!other && other.position.distanceTo(bot.position) < 2.2
    const stalled = trying && !nearWall && !held && !crowded && !this.blocked(bot) &&
      bot.speed < 0.12 && Math.abs(bot.body.angvel().y) < 0.25
    const disabled = !bot.powered || !bot.grounded || stalled
    bot.immobilized = disabled ? bot.immobilized + 1 : 0
  }

  private blocked(bot: Robot) {
    return this.layout.solids.some(s => Math.hypot(s.x - bot.position.x, s.z - bot.position.z) < Math.hypot(s.w, s.d) + 1.3)
  }

  get countOut() { return respawns(this.rules.mode) ? 150 : COUNT_OUT }

  // Commands for the seats the computer controls. A missing guest is included.
  auto(i: number) {
    const bot = this.robots[i]
    return bot.out ? neutral : this.drivers[i].input(bot, this.robots.filter(r => !this.allied(bot, r)), this.venue, this.layout,
      isHill(this.rules.mode) ? hillAt(this.rules.mode, this.tick + 1) : undefined)
  }

  step(floor: RAPIER.Collider, player: Drive, opponent?: Drive, local = 0) {
    if (this.result) return
    this.advance(floor, this.robots.map((_, i) => i === local ? player : opponent ?? this.auto(i)))
  }

  advance(floor: RAPIER.Collider, commands: Drive[]) {
    if (this.result) return
    this.tick++
    // Power builds with match time. By the final bell it charges twice as fast.
    const charge = 100 / (20 * 60) * this.rules.charge * (1 + this.tick / this.limit)
    this.robots.forEach((robot, i) => {
      if (robot.out) return
      if (!robot.active && robot.hull) {
        const pad = robot.grounded && robot.position.y < .45 && ground(this.venue, robot.position.x, robot.position.z)?.kind === 'charge'
        robot.power = Math.min(100, robot.power + charge * (pad ? 3 : 1))
      }
      if (commands[i].power) this.activate(i)
      this.sweeps[i].save()
      robot.spool(commands[i])
      robot.drive(this.world, floor, commands[i], true, this.venue)
    })
    this.world.step()
    this.robots.forEach(robot => robot.sync())
    // Resolve both sweeps from the same pre-impact state, including a
    // simultaneous clash even if the first contact breaks the other spinner.
    const rivals = this.robots.map(bot => bot.out ? [] : this.robots
      .filter(other => other !== bot && !other.out && !this.allied(bot, other))
      .sort((a, b) => bot.position.distanceToSquared(a.position) - bot.position.distanceToSquared(b.position)))
    const hits = this.sweeps.map((s, i) => {
      if (s.robot.out) return
      const targets = this.rules.friendly && this.rules.mode === 'teams'
        ? this.robots.filter(r => r !== s.robot && !r.out) : rivals[i]
      for (const other of targets) {
        const contact = s.find(this.sweeps[this.robots.indexOf(other)])
        if (contact) return { contact, other }
      }
    })
    const walls = this.sweeps.map((s, i) => hits[i] || s.robot.out ? undefined : s.wall(this.layout.solids))
    const energies = this.robots.map(bot => bot.energy)
    this.robots.forEach((robot, i) => {
      robot.turnWeapon()
      if (hits[i] || walls[i]) {
        const { keep, cool } = hitting[robot.spec.kind]
        const shredding = robot.boost === 'Buzzsaw' && !!hits[i]
        robot.omega *= shredding ? 0.9 : keep
        robot.cooldown = shredding ? 9 : cool
        if (hits[i]) robot.aggression += robot.spec.kind === 'flame' ? 0.2 : 1
        const wall = walls[i]
        if (wall) {
          const local = new Vector3(0, robot.spec.y, robot.spec.z)
          const point = local.clone().applyQuaternion(robot.rotation).add(robot.position)
          const impulse = Math.sqrt(2 * robot.body.mass() * energies[i] * 0.12)
          robot.body.applyImpulseAtPoint(wall.multiplyScalar(impulse), point, true)
          this.damage(robot, { part: 'weapon', index: 0, local }, energies[i] / 1100 / this.rules.damage)
        }
      }
    })
    hits.forEach((hit, i) => {
      if (hit) this.strike(this.robots[i], hit.other, hit.contact, energies[i])
    })
    this.robots.forEach((bot, i) => {
      if (bot.out) return
      this.crush(bot)
      this.sustain(i)
      this.arenaDamage(bot, i)
      this.judge(bot, rivals[i][0], commands[i])
    })
    // Several launches in one instant can add up. Keep robots within view.
    for (const bot of this.robots) {
      const v = bot.body.linvel()
      if (v.y > 8.5) bot.body.setLinvel({ x: v.x, y: 8.5, z: v.z }, true)
    }
    if (isHill(this.rules.mode)) this.holdHill()
    for (const bot of this.robots) {
      if (!bot.out && bot.immobilized >= this.countOut) this.eliminate(bot)
    }
    this.robots.forEach((bot, i) => {
      if (bot.out && !bot.left && bot.respawn > 0 && --bot.respawn === 0) this.revive(i)
    })
    this.finish(false)
  }

  private holdHill() {
    const { x, z } = hillAt(this.rules.mode, this.tick)
    const inside = this.robots.filter(b => !b.out && b.hull && Math.hypot(b.position.x - x, b.position.z - z) < HILL)
    for (const bot of inside) bot.hill += STEP / inside.length
  }

  private revive(i: number) {
    const bot = this.robots[i]
    let best = spawn(i, 8), clear = -1
    for (let n = 0; n < 8; n++) {
      const place = spawn((i + n) % 8, 8)
      const room = Math.min(...this.robots.filter(r => r !== bot && !r.out).map(r => Math.hypot(r.position.x - place.x, r.position.z - place.z)))
      if (room > clear + 0.5) { clear = room; best = place }
    }
    this.clear(piece => piece.target === bot)
    bot.repair(best.x, best.z, best.yaw)
    bot.life = (bot.life + 1) % 250
    this.note('spawn', i)
  }

  forfeit(slot: number) {
    const bot = this.robots[slot]
    if (this.result || !bot || bot.left) return
    bot.left = true
    if (!bot.out) {
      bot.out = true
      bot.omega = 0
      bot.enabled = false
      bot.body.setEnabled(false)
    }
    this.note('leave', slot)
    this.finish(true)
  }

  private eliminate(bot: Robot) {
    const i = this.robots.indexOf(bot)
    bot.out = true
    bot.omega = 0
    bot.enabled = false
    bot.body.setEnabled(false)
    bot.falls++
    bot.respawn = respawns(this.rules.mode) ? RESPAWN : 0
    // Credit whoever caused the knockout, even if a trap finished the job.
    const recent = bot.foe >= 0 && this.tick - bot.foeTick < COUNT_OUT + 600 && !this.robots[bot.foe].left
    if (recent) this.robots[bot.foe].kos++
    this.note('ko', i, recent ? bot.foe : -1)
  }

  private finish(forfeit: boolean) {
    const { mode } = this.rules
    const alive = this.robots.filter(bot => !bot.out)
    const seated = this.robots.filter(bot => !bot.left)
    const again = respawns(mode)
    const goal = mode === 'deathmatch' ? goals.deathmatch[this.rules.goal] : isHill(mode) ? goals.hill[this.rules.goal] : Infinity
    const reached = again && seated.some(b => (isHill(mode) ? b.hill : b.kos) + 1e-9 >= goal)
    const remaining = again ? seated : alive
    const sides = mode === 'teams' ? new Set(remaining.map(b => b.team)).size : remaining.length
    if (sides > 1 && this.tick < this.limit && !reached) return
    const reason: Result['reason'] = forfeit ? 'Forfeit' : reached ? 'Target reached' : again ? 'Time' :
      alive.length === 0 ? 'Double knockout' : sides === 1 ? 'Knockout' : 'Decision'
    const cents = (n: number) => Math.round(n * 100) / 100
    const rows = again
      ? [this.robots.map(b => isHill(mode) ? Math.floor(b.hill + 1e-9) : b.kos), this.robots.map(b => isHill(mode) ? b.kos : b.falls),
        this.robots.map(b => Math.round(b.damage))]
      : this.robots.length === 2 ? scores(this.robots[0], this.robots[1])
        : (['damage', 'aggression', 'control'] as const).map((key, n) => {
          const total = alive.reduce((sum, bot) => sum + bot[key], 0)
          return this.robots.map(bot => bot.out ? 0 : cents((n ? 3 : 5) * (total ? bot[key] / total : 1 / alive.length)))
        })
    // Damage breaks ties between equal knockout or hill scores.
    const totals = this.robots.map((bot, i) => again ? bot.left ? -1 : rows[0][i] + Math.min(.99, bot.damage / 1e5)
      : cents(rows.reduce((sum, row) => sum + row[i], 0)))
    let winners: number[] = []
    if (mode === 'teams') {
      const team = (n: number) => this.robots.reduce((sum, b, i) => sum + (b.team === n && !b.out ? totals[i] : 0), 0)
      const standing = [0, 1].filter(n => alive.some(b => b.team === n))
      const best = standing.length === 1 ? standing[0] : standing.length && Math.abs(team(0) - team(1)) > .005 ? Number(team(1) > team(0)) : -1
      winners = this.robots.flatMap((b, i) => b.team === best && !b.left ? [i] : [])
    } else {
      const field = again ? seated : alive
      const value = (b: Robot) => Math.round(totals[this.robots.indexOf(b)] * 1e5)
      const top = Math.max(...field.map(value))
      const leaders = field.filter(b => value(b) === top)
      if (leaders.length === 1) winners = [this.robots.indexOf(leaders[0])]
    }
    const lead = winners.map(i => this.robots[i]).sort((a, b) => b.damage - a.damage)[0]
    this.result = { reason, winner: lead ?? null, winners, scores: rows, totals }
  }
}
