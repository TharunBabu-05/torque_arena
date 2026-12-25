import * as T from 'three'
import { type Model, specs } from '../robot'
import { batch, box, paint } from './parts'

const steel = paint(0xc6d4df, 0.8, 0.27)
const gunmetal = paint(0x465262, 0.76, 0.32)
const rubber = paint(0x121922, 0.25, 0.69)
const bronze = paint(0xee8820, 0.68, 0.28)
const cylinders = new Map<number, T.CylinderGeometry>()

function hub(parent: T.Group, material: T.Material, radius: number, depth: number, vertical = false, sides = 32) {
  if (!cylinders.has(sides)) cylinders.set(sides, new T.CylinderGeometry(1, 1, 1, sides))
  const mesh = new T.Mesh(cylinders.get(sides), material)
  mesh.scale.set(radius, depth, radius)
  if (!vertical) mesh.rotation.z = Math.PI / 2
  parent.add(mesh)
  return mesh
}

export function equipment(body: T.Group, model: Model | undefined, color: T.Material) {
  const rotor = new T.Group()
  const arm = new T.Group()
  if (!model) return { rotor, arm }
  const { radius, width, y, z } = specs[model]
  const frame = new T.Group()
  body.add(rotor, arm, frame)
  rotor.position.set(0, y, z)
  const horizontal = model === 'Sweeper'
  const drum = model === 'Roller'
  for (const side of [-1, 1]) {
    if (horizontal) {
      box(frame, gunmetal, 0.13, 0.08, 0.52, 0.118 * side, 0.151, -0.85, 0.012).rotation.y = -side * 0.48
      box(frame, color, 0.17, 0.1, 0.28, 0.25 * side, 0.119, -0.74, 0.019)
    } else {
      const gap = drum ? 0.49 : 0.178
      box(frame, rubber, 0.095, 0.19, 0.5, side * gap, y * 0.66, -0.848, 0.026).rotation.x = y
      box(frame, color, 0.045, 0.136, 0.48, side * (gap + 0.047), y * 0.76, -0.848, 0.011).rotation.x = y
      hub(frame, steel, 0.062, 0.095, false, 8).position.set(side * (gap + 0.04), y, z)
      if (model === 'Chopper') {
        box(frame, steel, 0.106, 0.047, 0.83, side * 0.32, -0.169, -1.07, 0.008).rotation.x = -0.042
        box(frame, gunmetal, 0.105, 0.081, 0.44, side * 0.32, -0.108, -0.856, 0.008).rotation.x = -0.17
      }
    }
    if (model === 'Buzzsaw') {
      box(arm, color, 0.045, 0.048, 0.93, side * 0.31, 0, 0.465, 0.01)
      hub(frame, steel, 0.054, 0.063).position.set(0.31 * side, 0.248, -0.38)
    }
  }
  if (model === 'Buzzsaw') {
    arm.position.set(0, 0.248, -0.38)
    box(arm, gunmetal, 0.67, 0.063, 0.051, 0, 0, 0.93, 0.01)
  }
  if (horizontal) {
    box(rotor, steel, 1.88, 0.095, 0.171, 0, 0, 0, 0.024)
    box(rotor, gunmetal, 1.59, 0.104, 0.076, 0, 0, 0, 0.015)
    for (const side of [-1, 1]) {
      box(rotor, color, 0.16, 0.109, 0.194, 0.818 * side, 0, 0, 0.009)
      box(rotor, steel, 0.118, 0.125, 0.241, 0.911 * side, 0, -side * 0.046, 0.01)
    }
    hub(rotor, rubber, 0.172, 0.22, true)
    hub(rotor, bronze, 0.119, 0.32, true)
    hub(rotor, steel, 0.074, 0.35, true, 8)
  } else if (model === 'Chopper') {
    box(rotor, gunmetal, width, radius * 1.77, 0.163, 0, 0, 0, 0.014)
    for (const side of [-1, 1]) {
      box(rotor, color, width + 0.006, 0.095, 0.169, 0, side * 0.244, 0, 0.007)
      box(rotor, steel, width + 0.036, 0.107, 0.208, 0, side * 0.333, side * 0.026, 0.011)
    }
    hub(rotor, bronze, 0.11, 0.245)
    hub(rotor, steel, 0.07, 0.359)
  } else {
    hub(rotor, gunmetal, radius - 0.043, width)
    hub(rotor, steel, radius * 0.75, width + 0.01)
    hub(rotor, rubber, radius * 0.56, width + 0.02)
    hub(rotor, bronze, radius * 0.31, drum ? 0.96 : 0.3)
    const teeth = drum ? 6 : 16
    for (let i = 0; i < teeth; i++) {
      const angle = 2 * Math.PI * i / teeth
      const tooth = box(rotor, drum && i % 2 ? color : steel, width + 0.014, 0.072, drum ? 0.059 : 0.075, 0, 0, 0, 0.008)
      tooth.rotation.x = angle
      tooth.translateY(radius - 0.039)
      tooth.rotateX(0.36)
      if (!drum && i % 2 === 0) {
        const bolt = hub(rotor, rubber, 0.025, width + 0.017, false, 10)
        bolt.position.set(0, Math.cos(angle) * 0.239, Math.sin(angle) * 0.239)
      }
    }
  }
  for (const group of [frame, arm, rotor]) batch(group, true)
  return { rotor, arm }
}
