import { ground, type Venue } from './venue.ts'
import { kits, stock, type Look } from './looks.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'

export { HALF } from './venue.ts'
export const STEP = 1 / 60
export const TOP_SPEED = 8.6
export const RADIUS = 0.215
const TRACK = 0.595
export const WHEELS = [[-TRACK, -0.4], [TRACK, -0.4], [-TRACK, 0.4], [TRACK, 0.4]]
export const TWO_WHEELS = [[-TRACK, 0.18], [TRACK, 0.18]]
export const roster = ['Sweeper', 'Roller', 'Chopper', 'Buzzsaw', 'Flipjack', 'Warhammer', 'Scorch', 'Mantis', 'Bulwark', 'Cyclone'] as const
export type Model = typeof roster[number]
export type Kind = 'bar' | 'drum' | 'blade' | 'disc' | 'flipper' | 'hammer' | 'flame' | 'claw' | 'ram' | 'shell'
export interface Spec {
  label: string; kind: Kind; drive: 2 | 4; mass: number; inertia: number; max: number; spool: number
  radius: number; width: number; z: number; y: number; lift: number; speed: number; turn: number
  teeth: number; rights: boolean; trait: string; power: string; effect: string; ticks: number
}
// Spinner energy is 1/2 I w^2. The other weapons use the same store for air
// pressure, hydraulic charge, fuel or momentum, on a 0-100 scale.
export const specs: Record<Model, Spec> = {
  Sweeper: { label: 'Horizontal bar', kind: 'bar', drive: 2, mass: 108, inertia: 3.55, max: 88, spool: 2.7,
    radius: 0.97, width: 0.12, z: -1.02, y: 0.025, lift: 0.21, speed: 7.9, turn: 3.45, teeth: 7, rights: false,
    trait: 'Longest reach and drives upside down', power: 'Overspin', effect: 'Bar jumps past its limit for 5 seconds', ticks: 300 },
  Roller: { label: 'Drum spinner', kind: 'drum', drive: 2, mass: 108, inertia: 0.30, max: 212, spool: 1.6,
    radius: 0.228, width: 0.89, z: -0.94, y: 0.044, lift: 0.73, speed: 9.3, turn: 4.55, teeth: 9, rights: false,
    trait: 'Fastest turning and drives upside down', power: 'Turbo', effect: '55% more speed and harder launches for 4 seconds', ticks: 240 },
  Chopper: { label: 'Vertical bar', kind: 'blade', drive: 4, mass: 108, inertia: 0.81, max: 146, spool: 2.1,
    radius: 0.389, width: 0.155, z: -0.98, y: 0.202, lift: 0.92, speed: 8.6, turn: 3.85, teeth: 8, rights: false,
    trait: 'Forks and 18% more traction', power: 'Uppercut', effect: 'Next hit within 7 seconds launches much harder', ticks: 420 },
  Buzzsaw: { label: 'Vertical disc', kind: 'disc', drive: 4, mass: 108, inertia: 0.43, max: 180, spool: 1.15,
    radius: 0.368, width: 0.104, z: -1.01, y: 0.186, lift: 0.81, speed: 8.35, turn: 3.65, teeth: 13, rights: true,
    trait: 'Rapid spin-up and a self-righting arm', power: 'Shredder', effect: 'Disc bites repeatedly without slowing for 5 seconds', ticks: 300 },
  Flipjack: { label: 'Pneumatic flipper', kind: 'flipper', drive: 4, mass: 108, inertia: 1.75, max: 100, spool: 2.6,
    radius: 0.82, width: 0.86, z: -0.56, y: -0.095, lift: 0.94, speed: 8.7, turn: 3.9, teeth: 5, rights: true,
    trait: 'Throws robots high and flips itself back over', power: 'Rocket leap', effect: 'Leaps forward and slams the ground on landing', ticks: 100 },
  Warhammer: { label: 'Overhead hammer', kind: 'hammer', drive: 4, mass: 112, inertia: 1.75, max: 100, spool: 2.2,
    radius: 1.16, width: 0.3, z: -0.16, y: 0.25, lift: -0.3, speed: 8.1, turn: 4.1, teeth: 4, rights: true,
    trait: 'Blows go straight through armor panels', power: 'Quake', effect: 'Ground shock throws and damages rivals within 4.5 m', ticks: 24 },
  Scorch: { label: 'Flamethrower', kind: 'flame', drive: 2, mass: 104, inertia: 0.8, max: 100, spool: 1.2,
    radius: 2.3, width: 0.5, z: -0.76, y: 0.08, lift: 0, speed: 9, turn: 4.2, teeth: 3, rights: false,
    trait: 'Burns from range, immune to fire and lava', power: 'Inferno', effect: 'Ring of fire burns rivals within 2.8 m for 4 seconds', ticks: 240 },
  Mantis: { label: 'Hydraulic claw', kind: 'claw', drive: 4, mass: 110, inertia: 1.05, max: 100, spool: 1.5,
    radius: 0.72, width: 0.78, z: -0.68, y: 0.04, lift: 0.2, speed: 8.4, turn: 4, teeth: 5, rights: true,
    trait: 'Grabs, holds and crushes through armor', power: 'Harpoon', effect: 'Reels in the nearest rival ahead, up to 9 m away', ticks: 50 },
  Bulwark: { label: 'Armored ram', kind: 'ram', drive: 4, mass: 146, inertia: 1.7, max: 100, spool: 1,
    radius: 0.34, width: 1.16, z: -0.78, y: -0.02, lift: 0.36, speed: 8.5, turn: 3.5, teeth: 3, rights: false,
    trait: 'Heaviest frame, half damage from the front', power: 'Fortress', effect: 'Blocks 75% of damage and shoves for 6 seconds', ticks: 360 },
  Cyclone: { label: 'Full-body spinner', kind: 'shell', drive: 2, mass: 118, inertia: 2.5, max: 84, spool: 3.1,
    radius: 1.02, width: 0.12, z: 0, y: 0.03, lift: 0.16, speed: 7.9, turn: 3.2, teeth: 6, rights: false,
    trait: 'Hits on every side while the shell protects the wheels', power: 'Static burst', effect: 'Shuts down rival weapons within 5 m for 3.5 seconds', ticks: 24 },
}
const spinners: Kind[] = ['bar', 'drum', 'blade', 'disc', 'shell']
export const spins = (kind: Kind) => spinners.includes(kind)
export const flat = (kind: Kind) => kind === 'bar' || kind === 'shell'

export interface Entry { model: Model; look?: Look; name?: string; team?: number; cpu?: boolean }

export interface Drive { throttle: number; turn: number; brake: boolean; weapon?: boolean; right?: boolean; power?: boolean }
export const neutral: Drive = { throttle: 0, turn: 0, brake: false }
export const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v))
const up = new Vector3(0, 1, 0)
const zero = new Vector3()
const axle = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)

export function place(body: RAPIER.RigidBody, x: number, y: number, z: number, yaw: number) {
  body.setTranslation({ x, y, z }, true)
  body.setRotation(new Quaternion().setFromAxisAngle(up, yaw), true)
  body.setLinvel(zero, true)
  body.setAngvel(zero, true)
}

export class Robot {
  readonly body: RAPIER.RigidBody
  readonly model: Model
  readonly spec: Spec
  readonly look: Look
  readonly name: string
  readonly team: number
  readonly cpu: boolean
  readonly tune: { speed: number; taken: number; power: number }
  readonly wheels: RAPIER.Collider[]
  readonly layout: number[][]
  readonly spin: number[]
  readonly tires: number[]
  readonly armor = [100, 100]
  readonly position = new Vector3()
  readonly rotation = new Quaternion()
  readonly forward = new Vector3()
  readonly right = new Vector3()
  readonly normal = new Vector3()
  private readonly velocity = new Vector3()
  private readonly impulse = new Vector3()
  private readonly contact = new Vector3()
  steer = 0
  hull = 100
  weapon = 100
  enabled = true
  omega = 0
  angle = 0
  cooldown = 0
  armTime = 0
  grounded = 0
  immobilized = 0
  damage = 0
  aggression = 0
  control = 0
  hits = 0
  out = false
  // Charged power, 0-100, and ticks left while it is in use.
  power = 0
  active = 0
  jam = 0
  // Ticks a claw keeps hold, and the seat it is holding.
  grip = 0
  held = -1
  // Respawn modes. "life" changes whenever the machine is rebuilt.
  life = 0
  respawn = 0
  left = false
  kos = 0
  falls = 0
  hill = 0
  foe = -1
  foeTick = 0

  constructor(world: RAPIER.World, entry?: Model | Entry, tuning = true) {
    const { model, look = stock(), name = '', team = -1, cpu = false }: Partial<Entry> =
      typeof entry === 'string' ? { model: entry } : entry ?? {}
    this.model = model ?? 'Chopper'
    this.spec = specs[this.model]
    this.look = look
    this.name = name
    this.team = team
    this.cpu = cpu
    this.tune = kits[tuning ? look.kit : 0]
    const { roundCuboid, roundCylinder, ball } = RAPIER.ColliderDesc
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(1.3))
    this.layout = this.spec.drive === 2 ? TWO_WHEELS : WHEELS
    this.spin = this.layout.map(() => 0)
    this.tires = this.layout.map(() => 100)
    world.createCollider(roundCuboid(0.48, 0.125, 0.71, 0.03)
      .setMass(this.spec.mass - this.layout.length * 4).setFriction(0.32).setRestitution(0.15), this.body)
    this.wheels = this.layout.map(([x, z]) =>
      world.createCollider(roundCylinder(0.09, RADIUS - 0.022, 0.022)
        .setRotation(axle).setTranslation(x, 0, z).setMass(4)
        .setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), this.body))
    for (const side of [-1, 1]) {
      if (this.spec.drive === 2) {
        for (const sign of [-1, 1]) {
          world.createCollider(ball(0.05).setTranslation(0.36 * side, sign * 0.164, -0.58)
            .setMass(0).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), this.body)
        }
      }
      if (model === 'Chopper') {
        world.createCollider(roundCuboid(0.042, 0.013, 0.405, 0.009)
          .setTranslation(side * 0.32, -0.177, -1.07).setMass(0).setFriction(0.1), this.body)
      }
    }
    const skid = (shape: RAPIER.ColliderDesc, y: number, z: number) =>
      world.createCollider(shape.setTranslation(0, y, z).setMass(0).setFriction(0.1), this.body)
    if (model === 'Flipjack') skid(roundCuboid(0.38, 0.011, 0.34, 0.009), -0.172, -1.02)
    if (model === 'Bulwark') skid(roundCuboid(0.54, 0.12, 0.05, 0.02), -0.035, -0.96)
    if (model === 'Cyclone') skid(RAPIER.ColliderDesc.cylinder(0.045, 0.965), this.spec.y, 0)
    if (model && this.spec.drive === 4) {
      // The gearbox holds the tires clear when the machine lands on its roof.
      world.createCollider(roundCuboid(0.31, 0.055, 0.47, 0.035)
        .setTranslation(0, 0.17, 0).setMass(0), this.body)
    }
  }

  reset(x: number, z: number, yaw: number) {
    this.repair(x, z, yaw)
    this.damage = this.aggression = this.control = this.hits = 0
    this.power = this.life = this.kos = this.falls = this.hill = 0
    this.left = false
  }

  // Rebuild the machine at a starting position. The score and charge survive.
  repair(x: number, z: number, yaw: number) {
    place(this.body, x, RADIUS + 0.004, z, yaw)
    this.spin.fill(0)
    this.tires.fill(100)
    this.wheels.forEach(wheel => wheel.setEnabled(true))
    this.armor.fill(100)
    this.hull = this.weapon = 100
    this.enabled = true
    this.out = false
    this.body.setEnabled(true)
    this.angle = this.omega = this.cooldown = this.steer = this.armTime = 0
    this.immobilized = this.grounded = this.active = this.jam = this.grip = this.respawn = this.foeTick = 0
    this.held = this.foe = -1
    this.angle = this.pose
    this.sync()
  }

  sync() {
    this.body.translation(this.position)
    this.body.rotation(this.rotation)
    this.normal.copy(up).applyQuaternion(this.rotation)
    this.forward.set(0, 0, -1).applyQuaternion(this.rotation).setY(0).normalize()
    this.right.set(-this.forward.z, 0, this.forward.x)
  }

  get speed() {
    const { x, z } = this.body.linvel()
    return Math.hypot(x, z)
  }

  get energy() { return 0.5 * this.spec.inertia * this.omega ** 2 }
  get boost() { return this.active > 0 ? this.model : undefined }
  // Resting and firing angle of the weapons that swing on a hinge.
  get pose() {
    const { kind } = this.spec
    const phase = (cycle: number) => this.cooldown ? Math.min(1, (cycle - this.cooldown) / cycle) : 1
    if (kind === 'flipper' || kind === 'hammer') {
      if (this.armTime > 100) return kind === 'hammer' ? 2.1 - 2.2 * Math.sin((150 - this.armTime) / 50 * Math.PI) : Math.sin((150 - this.armTime) / 50 * Math.PI) * 1.15
      const t = phase(kind === 'hammer' ? 50 : 45)
      const fired = t < .1 ? t / .1 : Math.max(0, 1 - (t - .1) / .72)
      return kind === 'hammer' ? 2.1 - 2.2 * fired : 1.15 * fired
    }
    return kind === 'claw' ? this.grip ? .06 : .72 * (1 - Math.min(1, this.cooldown / 60)) : 0
  }
  turnWeapon() {
    if (spins(this.spec.kind)) this.angle += this.omega * STEP
    else this.angle = this.pose
  }
  get inverted() { return this.normal.y < -0.35 }
  get powered() { return this.hull > 0 && this.tires.some(hp => hp > 0) }
  get canRight() { return this.spec.rights && this.hull > 0 && this.normal.y < 0.4 && this.armTime === 0 }

  spool(input: Drive) {
    const { max, spool, kind } = this.spec
    this.jam = Math.max(0, this.jam - 1)
    if (input.weapon !== undefined) this.enabled = input.weapon
    this.cooldown = Math.max(0, this.cooldown - 1)
    this.armTime = Math.max(0, this.armTime - 1)
    const over = this.boost === 'Sweeper'
    const target = this.enabled && this.hull && this.weapon && !this.jam
      ? max * (0.75 + this.weapon * 0.0025) * (over ? 1.32 : 1) : 0
    // A ram carries no motor. Its charge is the speed of the whole machine.
    if (kind === 'ram') this.omega = target * Math.min(1, this.speed / this.spec.speed)
    else this.omega += clamp(target - this.omega, STEP * max / spool * (over ? 4 : 1))
    if (input.right && this.canRight && this.position.y < 0.84) {
      this.armTime = 150
      this.body.applyImpulse({ x: 0, y: 396, z: 0 }, true)
      const sign = this.forward.z * this.normal.x - this.forward.x * this.normal.z < 0 ? -1 : 1
      this.body.applyTorqueImpulse(this.impulse.copy(this.forward).multiplyScalar(81 * sign), true)
    }
    if (this.model === 'Cyclone' && this.omega > 0) {
      // The heavy spinning ring settles flat instead of rolling on its rim.
      const tilt = this.impulse.set(-this.normal.z, 0, this.normal.x).multiplyScalar(this.normal.y < 0 ? -1 : 1)
      const spin = this.body.angvel()
      tilt.multiplyScalar(260).sub({ x: spin.x * 24, y: 0, z: spin.z * 24 } as Vector3)
      this.body.applyTorqueImpulse(tilt.multiplyScalar(STEP * this.omega / max), true)
    }
    if (this.model === 'Roller' && this.grounded && this.omega > 0) {
      const gyro = this.spec.inertia * this.omega * this.body.angvel().y
      // Limit the amplified precession as soon as the inside tire lifts.
      const lean = Math.abs(this.normal.dot(this.right))
      const response = 3.4 * Math.max(0, 1 - lean / 0.28)
      this.body.applyTorqueImpulse(this.impulse.copy(this.forward).multiplyScalar(gyro * STEP * response), true)
    }
  }

  drive(world: RAPIER.World, floor: RAPIER.Collider, input: Drive, combat: boolean, venue: Venue = 'Steel Box') {
    const { body, forward, right, velocity, impulse, contact } = this
    body.linvel(velocity)
    const speed = velocity.dot(forward)
    const slip = velocity.dot(right)
    const yawRate = body.angvel().y
    const throttle = input.brake ? 0 : clamp(input.throttle, 1)
    const turbo = this.boost === 'Roller'
    const pace = this.tune.speed * (turbo ? 1.55 : 1)
    const targetSpeed = throttle * (throttle < 0 ? 5.6 : this.spec.speed) * pace
    this.steer += clamp((input.brake ? 0 : clamp(input.turn, 1)) - this.steer, 10 * STEP)
    const targetYaw = -this.steer * ((combat ? this.spec.turn : 3.65) - Math.min(Math.abs(speed) * 0.17, 1.5))
    const gripBonus = combat && this.model === 'Chopper' ? 1.18 : 1
    const maxAccel = input.brake ? 17 : throttle === 0 ? 4.8 : 12.5 * gripBonus * (turbo ? 1.4 : 1)
    const accel = clamp((targetSpeed - speed) * (input.brake ? 14 : 6), maxAccel)
    const lateral = clamp(-slip * 14, 13 * gripBonus)
    const differential = clamp((targetYaw - yawRate) * 9, 9)
    const massStep = body.mass() * STEP / this.wheels.length
    this.grounded = 0
    for (let i = 0; i < this.wheels.length; i++) {
      if (!this.tires[i]) continue
      const x = this.layout[i][0] * (this.inverted ? -1 : 1)
      this.spin[i] -= (speed + yawRate * x) * STEP / RADIUS * (this.inverted ? -1 : 1)
      let touching = false
      world.contactPair(this.wheels[i], floor, manifold => {
        if (manifold.numSolverContacts() > 0) touching = true
      })
      if (!touching || !this.hull || (combat && this.spec.drive === 4 && this.inverted)) continue
      this.grounded++
      this.wheels[i].translation(contact)
      const patch = ground(venue, contact.x, contact.z)
      const ice = patch?.kind === 'ice'
      const drive = (accel + Math.sign(x) * differential) * (ice ? 0.36 : 1)
      const side = lateral * (ice ? 0.09 : 1)
      const grip = Math.max(1, Math.hypot(drive, side) / 19)
      impulse.copy(forward).multiplyScalar(drive).addScaledVector(right, side)
        .multiplyScalar(massStep * (0.5 + this.tires[i] / 200) / grip)
      if (patch?.kind === 'water') impulse.multiplyScalar(0.58).addScaledVector(forward, -speed * massStep * 0.75)
      if (patch?.kind === 'sand') impulse.multiplyScalar(0.7).addScaledVector(forward, -speed * massStep * 0.95)
      if (patch?.kind === 'lava') impulse.multiplyScalar(0.8).addScaledVector(forward, -speed * massStep * 0.6)
      // Belt speed is relative to the deck. A powered tire can drive against
      // it, and a held brake resists the moving tread.
      if (patch?.kind === 'belt' && !input.brake) {
        const px = -Math.sin(patch.yaw), pz = -Math.cos(patch.yaw)
        const along = impulse.x * px + impulse.z * pz
        const pull = clamp((4.8 - velocity.x * px - velocity.z * pz) * 6, 17) * massStep
        const force = pull - .72 * along
        impulse.x += px * force
        impulse.z += pz * force
      }
      if (patch?.kind === 'boost') {
        const px = -Math.sin(patch.yaw), pz = -Math.cos(patch.yaw)
        const push = clamp(15 - velocity.x * px - velocity.z * pz, 1.5) * massStep * 19
        impulse.x += px * Math.max(0, push)
        impulse.z += pz * Math.max(0, push)
      }
      contact.y -= RADIUS
      body.applyImpulseAtPoint(impulse, contact, !!(throttle || this.steer || input.brake || patch?.kind === 'belt'))
    }
  }
}
