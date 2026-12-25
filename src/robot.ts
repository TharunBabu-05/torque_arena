import { wet } from './venue.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'

export const STEP = 1 / 60
export const HALF = 9
export const TOP_SPEED = 8.6
export const RADIUS = 0.215
const TRACK = 0.595
export const WHEELS = [[-TRACK, -0.4], [TRACK, -0.4], [-TRACK, 0.4], [TRACK, 0.4]]
export const TWO_WHEELS = [[-TRACK, 0.18], [TRACK, 0.18]]
export const roster = ['Sweeper', 'Roller', 'Chopper', 'Buzzsaw'] as const
export type Model = typeof roster[number]
export const specs = {
  Sweeper: { label: 'Horizontal bar', drive: 2, inertia: 3.55, max: 88, spool: 2.7,
    radius: 0.97, width: 0.12, z: -1.02, y: 0.025, lift: 0.21, speed: 7.9, turn: 3.45 },
  Roller: { label: 'Drum spinner', drive: 2, inertia: 0.30, max: 212, spool: 1.6,
    radius: 0.228, width: 0.89, z: -0.94, y: 0.044, lift: 0.73, speed: 9.3, turn: 4.55 },
  Chopper: { label: 'Vertical bar', drive: 4, inertia: 0.81, max: 146, spool: 2.1,
    radius: 0.389, width: 0.155, z: -0.98, y: 0.202, lift: 0.92, speed: 8.6, turn: 3.85 },
  Buzzsaw: { label: 'Vertical disc', drive: 4, inertia: 0.43, max: 180, spool: 1.15,
    radius: 0.368, width: 0.104, z: -1.01, y: 0.186, lift: 0.81, speed: 8.35, turn: 3.65 },
}

export interface Drive { throttle: number; turn: number; brake: boolean; weapon?: boolean; right?: boolean }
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
  readonly spec: typeof specs[Model]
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

  constructor(world: RAPIER.World, model?: Model) {
    this.model = model ?? 'Chopper'
    this.spec = specs[this.model]
    const { roundCuboid, roundCylinder, ball } = RAPIER.ColliderDesc
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(1.3))
    this.layout = this.spec.drive === 2 ? TWO_WHEELS : WHEELS
    this.spin = this.layout.map(() => 0)
    this.tires = this.layout.map(() => 100)
    world.createCollider(roundCuboid(0.48, 0.125, 0.71, 0.03)
      .setMass(108 - this.layout.length * 4).setFriction(0.32).setRestitution(0.15), this.body)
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
    if (model && this.spec.drive === 4) {
      // The gearbox holds the tires clear when the machine lands on its roof.
      world.createCollider(roundCuboid(0.31, 0.055, 0.47, 0.035)
        .setTranslation(0, 0.17, 0).setMass(0), this.body)
    }
  }

  reset(x: number, z: number, yaw: number) {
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
    this.immobilized = this.grounded = this.damage = this.aggression = this.control = this.hits = 0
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
  get inverted() { return this.normal.y < -0.35 }
  get powered() { return this.hull > 0 && this.tires.some(hp => hp > 0) }
  get canRight() { return this.model === 'Buzzsaw' && this.hull > 0 && this.normal.y < 0.4 && this.armTime === 0 }

  spool(input: Drive) {
    const { max, spool } = this.spec
    if (input.weapon !== undefined) this.enabled = input.weapon
    this.cooldown = Math.max(0, this.cooldown - 1)
    this.armTime = Math.max(0, this.armTime - 1)
    const target = this.enabled && this.hull && this.weapon ? max * (0.75 + this.weapon * 0.0025) : 0
    this.omega += clamp(target - this.omega, STEP * max / spool)
    if (input.right && this.canRight && this.position.y < 0.84) {
      this.armTime = 150
      this.body.applyImpulse({ x: 0, y: 396, z: 0 }, true)
      const sign = this.forward.z * this.normal.x - this.forward.x * this.normal.z < 0 ? -1 : 1
      this.body.applyTorqueImpulse(this.impulse.copy(this.forward).multiplyScalar(81 * sign), true)
    }
    if (this.model === 'Roller' && this.grounded && this.omega > 0) {
      const gyro = this.spec.inertia * this.omega * this.body.angvel().y
      // Limit the amplified precession as soon as the inside tire lifts.
      const lean = Math.abs(this.normal.dot(this.right))
      const response = 3.4 * Math.max(0, 1 - lean / 0.28)
      this.body.applyTorqueImpulse(this.impulse.copy(this.forward).multiplyScalar(gyro * STEP * response), true)
    }
  }

  drive(world: RAPIER.World, floor: RAPIER.Collider, input: Drive, combat: boolean, garden = false) {
    const { body, forward, right, velocity, impulse, contact } = this
    body.linvel(velocity)
    const speed = velocity.dot(forward)
    const slip = velocity.dot(right)
    const yawRate = body.angvel().y
    const throttle = input.brake ? 0 : clamp(input.throttle, 1)
    const targetSpeed = throttle * (throttle < 0 ? 5.6 : this.spec.speed)
    this.steer += clamp((input.brake ? 0 : clamp(input.turn, 1)) - this.steer, 10 * STEP)
    const targetYaw = -this.steer * ((combat ? this.spec.turn : 3.65) - Math.min(Math.abs(speed) * 0.17, 1.5))
    const gripBonus = combat && this.model === 'Chopper' ? 1.18 : 1
    const maxAccel = input.brake ? 17 : throttle === 0 ? 4.8 : 12.5 * gripBonus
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
      const drive = accel + Math.sign(x) * differential
      const grip = Math.max(1, Math.hypot(drive, lateral) / 19)
      impulse.copy(forward).multiplyScalar(drive).addScaledVector(right, lateral)
        .multiplyScalar(massStep * (0.5 + this.tires[i] / 200) / grip)
      this.wheels[i].translation(contact)
      if (garden && wet(contact.x, contact.z)) {
        impulse.multiplyScalar(0.58).addScaledVector(forward, -speed * massStep * 0.75)
      }
      contact.y -= RADIUS
      body.applyImpulseAtPoint(impulse, contact, !!(throttle || this.steer || input.brake))
    }
  }
}
