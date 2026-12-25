import { Quaternion, Vector3 } from 'three'
import { HALF, Robot, STEP } from './robot.ts'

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
  const horizontal = bot.model === 'Sweeper'
  const w = horizontal ? 0.29 : spec.width / 2
  const h = horizontal ? 0.065 : spec.radius * 0.84
  const depth = horizontal ? 0.23 : spec.radius * 0.81
  if (bot.weapon && intersects(a, b, 0, spec.y, spec.z, w + radius, h + radius, depth + radius)) {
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
  private readonly axis = new Vector3()
  private readonly frame = new Quaternion()
  private readonly inverse = new Quaternion()
  private readonly offset = new Vector3()
  private readonly rotated = new Vector3()
  readonly robot: Robot

  constructor(robot: Robot) {
    this.robot = robot
    const { spec, model } = robot
    const horizontal = model === 'Sweeper'
    this.axis.set(horizontal ? 0 : 1, horizontal ? 1 : 0, 0)
    this.thickness = horizontal ? 0.066 : 0.057
    const reach = spec.radius - this.thickness
    const count = Math.ceil(reach / (this.thickness * 1.6))
    if (model === 'Roller') {
      for (let n = -4; n <= 4; n++) for (let i = 0; i < 4; i++) {
        this.points.push(new Vector3(n * 0.099, reach * Math.cos(i * Math.PI / 2), reach * Math.sin(i * Math.PI / 2)))
      }
    } else if (model === 'Buzzsaw') {
      for (let n = 0; n < 16; n++) {
        this.points.push(new Vector3(0, reach * Math.cos(n * Math.PI / 8), reach * Math.sin(n * Math.PI / 8)))
      }
    } else {
      for (let n = -count; n <= count; n++) {
        const distance = reach * n / count
        this.points.push(horizontal ? new Vector3(distance, 0, 0) : new Vector3(0, distance, 0))
      }
    }
    this.previous = this.points.map(() => new Vector3())
  }

  save() {
    this.start.copy(this.robot.position)
    this.rotation.copy(this.robot.rotation)
  }

  wall() {
    const { robot, frame, offset, rotated, inverse } = this
    const { spec, angle, position } = robot
    if (Math.max(Math.abs(position.x), Math.abs(position.z)) < HALF - 2.3 ||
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
      }
    }
  }

  find(target: Sweep) {
    const { robot, offset, frame, inverse, rotated } = this
    const { spec, omega, angle } = robot
    if (!robot.weapon || robot.cooldown || omega < 0.32 * spec.max ||
        robot.position.distanceToSquared(target.robot.position) > 16) return
    const arc = omega * STEP
    // Subdivide rotation so a chord deviates from the actual arc by < 1 cm.
    const slices = Math.max(1, Math.ceil(arc / 0.25))
    for (let j = 0; j <= slices; j++) {
      const t = j / slices
      inverse.slerpQuaternions(target.rotation, target.robot.rotation, t).invert()
      frame.slerpQuaternions(this.rotation, robot.rotation, t).premultiply(inverse)
      offset.lerpVectors(this.start, robot.position, t)
        .sub(rotated.lerpVectors(target.start, target.robot.position, t)).applyQuaternion(inverse)
      offset.add(rotated.set(0, spec.y, spec.z).applyQuaternion(frame))
      frame.multiply(this.inverse.setFromAxisAngle(this.axis, angle + t * arc))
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
