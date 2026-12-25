import { Quaternion, Vector3 } from 'three'
import { flat, HALF, Robot, spins, STEP } from './robot.ts'
import { clearance, type Solid } from './venue.ts'

export interface Contact {
  local: Vector3
  part: 'weapon' | 'wheel' | 'armor'
  index: number
}

// Intersect a swept sphere with the target's expanded local bounds. Each
// chord joins two successive positions of the same point on a tooth or bar.
function intersects(a: Vector3, b: Vector3, x: number, y: number, z: number,
                    w: number, h: number, d: number) {
  let entry = 0
  let exit = 1
  for (let axis = 0; axis < 3; axis++) {
    const origin = a.getComponent(axis) - (axis === 0 ? x : axis === 1 ? y : z)
    const span = b.getComponent(axis) - a.getComponent(axis)
    const half = axis === 0 ? w : axis === 1 ? h : d
    if (Math.abs(span) < 1e-7) {
      if (Math.abs(origin) > half) return false
      continue
    }
    const near = (-half - origin) / span
    const far = (half - origin) / span
    entry = Math.max(entry, Math.min(near, far))
    exit = Math.min(exit, Math.max(near, far))
    if (entry > exit) return false
  }
  return true
}

function contact(bot: Robot, a: Vector3, b: Vector3, radius: number): Contact | undefined {
  const { spec } = bot
  // A stationary target envelope covers the hub and the rotor's cutting zone.
  let w = spec.width / 2, h = spec.radius * 0.84, depth = spec.radius * 0.81, z = spec.z
  if (spec.kind === 'bar') { w = 0.29; h = 0.065; depth = 0.23 }
  else if (spec.kind === 'shell') { w = 0.86; h = 0.05; depth = 0.86 }
  else if (spec.kind === 'hammer') { w = 0.1; h = 0.16; depth = 0.25 }
  else if (spec.kind === 'flame') { w = 0.1; h = 0.08; depth = 0.18 }
  else if (!spins(spec.kind)) { h = 0.09; depth = spec.radius * 0.4; z -= spec.radius * 0.55 }
  if (bot.weapon && intersects(a, b, 0, spec.y, z, w + radius, h + radius, depth + radius)) {
    return { part: 'weapon', index: 0, local: b.clone() }
  }
  for (let i = 0; i < bot.layout.length; i++) {
    const [x, z] = bot.layout[i]
    if (bot.tires[i] && intersects(a, b, x, 0, z, 0.11 + radius, 0.2 + radius, 0.2 + radius)) {
      return { part: 'wheel', index: i, local: b.clone() }
    }
  }
  if (intersects(a, b, 0, 0, 0, 0.51 + radius, 0.18 + radius, 0.74 + radius)) {
    return { part: 'armor', index: b.x < 0 ? 0 : 1, local: b.clone() }
  }
}

export class Sweep {
  private readonly start = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly points: Vector3[] = []
  private readonly previous: Vector3[] = []
  private readonly thickness: number
  private readonly range: number
  private readonly axis = new Vector3()
  private readonly frame = new Quaternion()
  private readonly inverse = new Quaternion()
  private readonly offset = new Vector3()
  private readonly rotated = new Vector3()
  readonly robot: Robot

  constructor(robot: Robot) {
    this.robot = robot
    const { spec } = robot, { kind } = spec
    const horizontal = flat(kind)
    this.axis.set(horizontal ? 0 : 1, horizontal ? 1 : 0, 0)
    this.thickness = horizontal ? 0.066 : kind === 'flame' ? 0.13 : 0.057
    this.range = (Math.hypot(spec.radius, spec.width / 2) + Math.abs(spec.z) + 1.4) ** 2
    const reach = spec.radius - this.thickness
    const count = Math.ceil(reach / (this.thickness * 1.6))
    const add = (x: number, y: number, z: number) => this.points.push(new Vector3(x, y, z))
    // Hinged and fixed weapons have a strike zone instead of a cutting arc.
    const grid = (xs: number[], ys: number[], zs: number[]) => {
      for (const x of xs) for (const y of ys) for (const z of zs) add(x, y, z)
    }
    if (kind === 'drum') {
      for (let n = -4; n <= 4; n++) for (let i = 0; i < 4; i++) {
        add(n * 0.099, reach * Math.cos(i * Math.PI / 2), reach * Math.sin(i * Math.PI / 2))
      }
    } else if (kind === 'disc') {
      for (let n = 0; n < 16; n++) add(0, reach * Math.cos(n * Math.PI / 8), reach * Math.sin(n * Math.PI / 8))
    } else if (kind === 'shell') {
      for (let n = 0; n < 12; n++) add(reach * Math.cos(n * Math.PI / 6), 0, reach * Math.sin(n * Math.PI / 6))
    } else if (kind === 'flipper') grid([-0.36, -0.18, 0, 0.18, 0.36], [0], [-0.34, -0.56, -0.8])
    else if (kind === 'hammer') grid([-0.12, 0, 0.12], [-0.12], [-0.86, -1.02, -1.18])
    else if (kind === 'claw') grid([-0.3, 0, 0.3], [0], [-0.26, -0.46, -0.66])
    else if (kind === 'ram') grid([-0.52, -0.26, 0, 0.26, 0.52], [-0.02, 0.1], [-0.3])
    else if (kind === 'flame') {
      for (let d = 0.35; d <= 2.2; d += 0.26) grid([-0.2 * d, 0, 0.2 * d], [0.04 * d], [-d])
    } else for (let n = -count; n <= count; n++) {
      const distance = reach * n / count
      add(horizontal ? distance : 0, horizontal ? 0 : distance, 0)
    }
    this.previous = this.points.map(() => new Vector3())
  }

  save() {
    this.start.copy(this.robot.position)
    this.rotation.copy(this.robot.rotation)
  }

  wall(solids: Solid[] = []) {
    const { robot, frame, offset, rotated, inverse } = this
    const { spec, angle, position } = robot
    if (!spins(spec.kind)) return
    const near = solids.filter(s => clearance(s, position.x, position.z) < 2.3)
    if ((!near.length && Math.max(Math.abs(position.x), Math.abs(position.z)) < HALF - 2.3) ||
        robot.cooldown || !robot.weapon || robot.omega < spec.max * 0.32) return
    const arc = robot.omega * STEP
    const slices = Math.ceil(arc / 0.25)
    for (let j = 0; j <= slices; j++) {
      const t = j / slices
      frame.slerpQuaternions(this.rotation, robot.rotation, t)
      offset.lerpVectors(this.start, position, t)
      offset.add(rotated.set(0, spec.y, spec.z).applyQuaternion(frame))
      frame.multiply(inverse.setFromAxisAngle(this.axis, angle + arc * t))
      for (const p of this.points) {
        rotated.copy(p).applyQuaternion(frame).add(offset)
        const x = Math.abs(rotated.x) > HALF - this.thickness ? -Math.sign(rotated.x) : 0
        const z = Math.abs(rotated.z) > HALF - this.thickness ? -Math.sign(rotated.z) : 0
        if (x || z) return new Vector3(x, 0, z).normalize()
        for (const s of near) if (rotated.y < s.h && clearance(s, rotated.x, rotated.z) < this.thickness) {
          return new Vector3(position.x - s.x, 0, position.z - s.z).normalize()
        }
      }
    }
  }

  find(target: Sweep) {
    const { robot, offset, frame, inverse, rotated } = this
    const { spec, omega, angle } = robot
    const rotating = spins(spec.kind)
    if (!robot.weapon || robot.cooldown || omega < (rotating ? 0.32 : 0.55) * spec.max ||
        robot.position.distanceToSquared(target.robot.position) > this.range) return
    const arc = rotating ? omega * STEP : 0
    // Subdivide rotation so a chord deviates from the actual arc by < 1 cm.
    const slices = Math.max(1, Math.ceil(arc / 0.25))
    for (let j = 0; j <= slices; j++) {
      const t = j / slices
      inverse.slerpQuaternions(target.rotation, target.robot.rotation, t).invert()
      frame.slerpQuaternions(this.rotation, robot.rotation, t).premultiply(inverse)
      offset.lerpVectors(this.start, robot.position, t)
        .sub(rotated.lerpVectors(target.start, target.robot.position, t)).applyQuaternion(inverse)
      offset.add(rotated.set(0, spec.y, spec.z).applyQuaternion(frame))
      if (rotating) frame.multiply(this.inverse.setFromAxisAngle(this.axis, angle + t * arc))
      for (let i = 0; i < this.points.length; i++) {
        rotated.copy(this.points[i]).applyQuaternion(frame).add(offset)
        if (j > 0) {
          const hit = contact(target.robot, this.previous[i], rotated, this.thickness)
          if (hit) return hit
        }
        this.previous[i].copy(rotated)
      }
    }
  }
}
