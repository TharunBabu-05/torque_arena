import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { clamp, HALF, neutral, Robot, STEP, type Drive } from './robot.ts'
import { Sweep, type Contact } from './weapons.ts'

export const ROUND = 180 * 60
export const COUNT_OUT = 10 * 60
export const hazards = [
  { kind: 'saw', x: -4.9, z: 1.6, offset: 0 }, { kind: 'saw', x: 4.9, z: -1.6, offset: 150 },
  { kind: 'fire', x: -4.3, z: -4.3, offset: 60 }, { kind: 'fire', x: 4.3, z: 4.3, offset: 210 },
  { kind: 'hammer', x: -7.55, z: -2.8, offset: 100 }, { kind: 'hammer', x: 7.55, z: 2.8, offset: 250 },
] as const

export const phase = (tick: number, offset: number) => (tick + offset) % 300

export interface Impact {
  tick: number
  target: Robot
  local: Vector3
  kind: 'fire' | 'metal'
  amount: number
}

export interface Fragment {
  body: RAPIER.RigidBody
  target: Robot
  part: Contact['part']
  index: number
}

export interface Result {
  reason: 'Knockout' | 'Double knockout' | 'Decision' | 'Forfeit'
  winner: Robot | null
  scores: number[][]
}

export function scores(a: Robot, b: Robot) {
  const rows = [[a.damage, b.damage, 5], [a.aggression, b.aggression, 3], [a.control, b.control, 3]]
  return rows.map(([left, right, max]) => {
    if (left === right) return [max / 2, max / 2]
    const first = Math.round(max * left / (left + right))
    return [first, max - first]
  })
}

// The computer uses the same drive inputs and weapon limits as the player.
export class Driver {
  private backOff = 0
  private stuck = 0
  private side = 1

  input(bot: Robot, opponent: Robot): Drive {
    if (!bot.powered) return neutral
    if (opponent.immobilized > 75) return { ...neutral, brake: true, right: true, weapon: false }
    const delta = opponent.position.clone().sub(bot.position)
    const distance = delta.length()
    const closing = delta.dot(bot.forward)
    const cross = delta.dot(bot.right)
    const angle = Math.atan2(cross, closing)
    const trapped = bot.speed < 0.65 && Math.abs(angle) < 0.65
    this.stuck = trapped ? this.stuck + 1 : 0
    if (this.stuck > 47 || (!this.backOff && bot.cooldown > 9 && distance < 2.8)) {
      this.backOff = 32
      this.stuck = 0
      this.side *= -1
    }
    if (this.backOff > 0) {
      this.backOff--
      return { throttle: -0.76, turn: 0.37 * this.side, brake: false, right: true }
    }
    const turn = clamp(angle * 1.8 + 0.14 * bot.body.angvel().y, 1)
    const throttle = Math.abs(angle) > 1.03 ? 0 : distance > 3.2 ? 0.77 : 0.59
    return { throttle, turn, brake: false, right: true, weapon: true }
  }
}

export class Combat {
  readonly robots: Robot[]
  readonly world: RAPIER.World
  readonly fragments: Fragment[] = []
  readonly impacts: Impact[] = []
  private readonly sweeps: Sweep[]
  private readonly lastHazard: number[]
  private driver = new Driver()
  tick = 0
  result: Result | null = null

  private readonly garden: boolean

  constructor(world: RAPIER.World, robots: Robot[], garden = false) {
    this.garden = garden
    this.world = world
    this.robots = robots
    this.lastHazard = robots.map(() => -100)
    this.sweeps = this.robots.map(robot => new Sweep(robot))
  }

  reset() {
    for (const piece of this.fragments) this.world.removeRigidBody(piece.body)
    this.fragments.length = this.impacts.length = 0
    this.lastHazard.fill(-100)
    this.driver = new Driver()
    this.tick = 0
    this.result = null
    this.robots[0].reset(0, 5.1, 0)
    this.robots[1].reset(0, -5.1, Math.PI)
    this.robots[2]?.reset(-5.1, 0, -Math.PI / 2)
    this.robots[3]?.reset(5.1, 0, Math.PI / 2)
  }

  detach(target: Robot, part: Contact['part'], index: number) {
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
    const shape = part === 'wheel' ? RAPIER.ColliderDesc.ball(0.194) :
      part === 'armor' ? RAPIER.ColliderDesc.cuboid(0.066, 0.035, 0.52) :
      target.model === 'Sweeper' ? RAPIER.ColliderDesc.cuboid(spec.radius, 0.05, 0.06) :
      RAPIER.ColliderDesc.cuboid(spec.width / 2, spec.radius, 0.08)
    this.world.createCollider(shape.setMass(3).setRestitution(0.41).setCollisionGroups(0x00020004), body)
    this.fragments.push({ body, target, part, index })
  }

  damage(target: Robot, hit: Contact, amount: number, attacker?: Robot, fire = false) {
    const { index, part, local } = hit
    const oldHull = target.hull
    let absorbed = 0
    if (part === 'weapon' && target.weapon > 0) {
      absorbed = Math.min(target.weapon, amount * 1.42)
      target.weapon -= absorbed
      if (!target.weapon) {
        target.omega = 0
        this.detach(target, 'weapon', 0)
      }
    } else if (part === 'wheel' && target.tires[index] > 0) {
      absorbed = Math.min(target.tires[index], amount * (target.spec.drive === 2 ? 2.8 : 2.25))
      target.tires[index] -= absorbed
      if (!target.tires[index]) {
        target.wheels[index].setEnabled(false)
        this.detach(target, 'wheel', index)
      }
    } else if (target.armor[index] > 0) {
      absorbed = Math.min(target.armor[index], amount * 1.85)
      target.armor[index] -= absorbed
      if (!target.armor[index]) this.detach(target, 'armor', index)
    }
    target.hull = Math.max(0, target.hull - amount * (absorbed ? 0.54 : 1))
    if (attacker) attacker.damage += oldHull - target.hull + 0.22 * absorbed
    this.impacts.push({ tick: this.tick, local, target, amount, kind: fire ? 'fire' : 'metal' })
  }

  private strike(source: Robot, target: Robot, hit: Contact, energy: number) {
    // Spend stored rotational energy on a separating impulse. The rest goes
    // into deformation and heat. Reduced mass couples both rigid bodies.
    const mass = 1 / (1 / source.body.mass() + 1 / target.body.mass())
    const horizontal = source.model === 'Sweeper'
    const forked = source.model === 'Chopper' && target.model === 'Roller' && !source.inverted
    const transfer = horizontal ? 0.32 : forked ? 0.34 : 0.25
    const impulse = Math.sqrt(2 * energy * transfer * mass)
    const direction = target.position.clone().sub(source.position).setY(0).normalize()
    if (horizontal) direction.addScaledVector(source.right, -0.53).normalize()
    const lift = source.spec.lift * (source.inverted ? -1 : 1)
    direction.multiplyScalar(Math.sqrt(1 - lift * lift)).setY(lift)
    const force = direction.multiplyScalar(impulse)
    const lever = hit.local.clone().clamp(new Vector3(-0.65, -0.16, -0.83), new Vector3(0.65, 0.19, 0.75))
    const point = lever.applyQuaternion(target.rotation).add(target.position)
    target.body.applyImpulseAtPoint(force, point, true)
    const pivot = source.position.clone().addScaledVector(source.forward, horizontal ? 0.59 : 0.32)
    source.body.applyImpulseAtPoint(force.negate(), pivot, true)
    source.hits++
    source.control += Math.max(0, lift) * impulse * 0.004
    const amount = 44 * Math.pow(energy / 10000, 0.72) * (forked ? 1.25 : 1)
    this.damage(target, hit, amount, source)
  }

  private arenaDamage(bot: Robot, i: number) {
    if (this.tick - this.lastHazard[i] < 36) return
    for (const h of hazards) {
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

  private judge(bot: Robot, other: Robot, drive: Drive) {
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
    // A parked, functional robot is mobile. A driver pushing against a wall
    // can reverse out. Test for a persistent stall in open space separately.
    const nearWall = Math.max(Math.abs(bot.position.x), Math.abs(bot.position.z)) > HALF - 1.7
    const trying = Math.abs(drive.throttle) > 0.5 && !drive.brake
    const stalled = trying && !nearWall && bot.speed < 0.12 && Math.abs(bot.body.angvel().y) < 0.25
    const disabled = !bot.powered || !bot.grounded || stalled
    bot.immobilized = disabled ? bot.immobilized + 1 : 0
  }

  step(floor: RAPIER.Collider, player: Drive, opponent?: Drive) {
    if (this.result) return
    const [a, b] = this.robots
    this.advance(floor, [player, opponent ?? this.driver.input(b, a)])
  }

  advance(floor: RAPIER.Collider, commands: Drive[]) {
    if (this.result) return
    this.tick++
    this.robots.forEach((robot, i) => {
      if (robot.out) return
      this.sweeps[i].save()
      robot.spool(commands[i])
      robot.drive(this.world, floor, commands[i], true, this.garden)
    })
    this.world.step()
    this.robots.forEach(robot => robot.sync())
    // Resolve both sweeps from the same pre-impact state, including a
    // simultaneous clash even if the first contact breaks the other spinner.
    const rivals = this.robots.map(bot => this.robots
      .filter(other => other !== bot && !other.out)
      .sort((a, b) => bot.position.distanceToSquared(a.position) - bot.position.distanceToSquared(b.position)))
    const hits = this.sweeps.map((s, i) => {
      if (s.robot.out) return
      for (const other of rivals[i]) {
        const contact = s.find(this.sweeps[this.robots.indexOf(other)])
        if (contact) return { contact, other }
      }
    })
    const walls = this.sweeps.map((s, i) => hits[i] || s.robot.out ? undefined : s.wall())
    const energies = this.robots.map(bot => bot.energy)
    this.robots.forEach((robot, i) => {
      robot.angle += robot.omega * STEP
      if (hits[i] || walls[i]) {
        robot.omega *= 0.24
        robot.cooldown = 28
        if (hits[i]) robot.aggression += 1
        const wall = walls[i]
        if (wall) {
          const local = new Vector3(0, robot.spec.y, robot.spec.z)
          const point = local.clone().applyQuaternion(robot.rotation).add(robot.position)
          const impulse = Math.sqrt(2 * robot.body.mass() * energies[i] * 0.12)
          robot.body.applyImpulseAtPoint(wall.multiplyScalar(impulse), point, true)
          this.damage(robot, { part: 'weapon', index: 0, local }, energies[i] / 1100)
        }
      }
    })
    hits.forEach((hit, i) => {
      if (hit) this.strike(this.robots[i], hit.other, hit.contact, energies[i])
    })
    this.robots.forEach((bot, i) => {
      if (bot.out || !rivals[i].length) return
      if (!this.garden) this.arenaDamage(bot, i)
      this.judge(bot, rivals[i][0], commands[i])
    })
    for (const bot of this.robots) {
      if (!bot.out && bot.immobilized >= COUNT_OUT) this.eliminate(bot)
    }
    this.finish(false)
  }

  forfeit(slot: number) {
    if (this.result || !this.robots[slot] || this.robots[slot].out) return
    this.eliminate(this.robots[slot])
    this.finish(true)
  }

  private eliminate(bot: Robot) {
    bot.out = true
    bot.omega = 0
    bot.enabled = false
    bot.body.setEnabled(false)
  }

  private finish(forfeit: boolean) {
    const alive = this.robots.filter(bot => !bot.out)
    if (alive.length > 1 && this.tick < ROUND) return
    const rows = this.robots.length === 2 ? scores(this.robots[0], this.robots[1])
      : (['damage', 'aggression', 'control'] as const).map((key, n) => {
        const total = alive.reduce((sum, bot) => sum + bot[key], 0)
        return this.robots.map(bot => bot.out ? 0 : Math.round(100 * (n ? 3 : 5) *
          (total ? bot[key] / total : 1 / alive.length)) / 100)
      })
    const reason = forfeit ? 'Forfeit' : alive.length === 0 ? 'Double knockout' :
      alive.length === 1 ? 'Knockout' : 'Decision'
    const totals = this.robots.map((bot, i) =>
      bot.out ? -1 : Math.round(rows.reduce((sum, row) => sum + row[i], 0) * 100))
    const leaders = alive.filter(bot => totals[this.robots.indexOf(bot)] === Math.max(...totals))
    this.result = { reason, winner: leaders.length === 1 ? leaders[0] : null, scores: rows }
  }
}
