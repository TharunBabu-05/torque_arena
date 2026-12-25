import * as T from 'three'
import { type Combat, hazards, phase, type Impact, type Fragment } from '../combat'
import { STEP, type Robot } from '../robot'
import { batch, box, drawing, flare, lit, paint, randomSource, texture } from './parts'
import type { rig } from './rig'

export type Machine = ReturnType<typeof rig>

function markMap() {
  const ctx = drawing(128)
  const r = randomSource(14)
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 63)
  gradient.addColorStop(0, '#040303fc')
  gradient.addColorStop(0.42, '#200f0ce6')
  gradient.addColorStop(1, '#180f0700')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = r() > 0.55 ? '#d7d8d798' : '#000b'
    ctx.lineWidth = r() * 2
    ctx.beginPath()
    const x = r() * 54 + 14
    const y = r() * 67 + 8
    ctx.moveTo(x, y)
    ctx.lineTo(x + 42 * r(), y + r() * 66)
    ctx.stroke()
  }
  return texture(ctx)
}

const scarMap = markMap()
const scarGeometry = new T.PlaneGeometry()
const scarMaterial = new T.MeshBasicMaterial({
  map: scarMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
})

function scratch(hit: Impact, machine: Machine, count: number) {
  const mesh = new T.Mesh(scarGeometry, scarMaterial)
  const { x, z } = hit.local
  const size = hit.kind === 'fire' ? 0.32 : Math.min(0.29, 0.1 + hit.amount * 0.004)
  mesh.scale.setScalar(size)
  mesh.position.set(T.MathUtils.clamp(x * 0.56, -0.26, 0.26), 0.207 + count * 0.0001,
    T.MathUtils.clamp(z * 0.5, -0.46, 0.46))
  mesh.rotation.x = -Math.PI / 2
  mesh.rotateZ(count * 2.75)
  machine.body.add(mesh)
  return mesh
}

const hot = lit(0xffac20)
const dark = paint(0x222732)
const silver = paint(0xa6b5c4, 0.7)

function traps() {
  const root = new T.Group()
  const fixtures = hazards.map(h => {
    const base = new T.Group()
    base.position.set(h.x, 0.014, h.z)
    root.add(base)
    box(base, dark, 1.1, 0.022, 0.85, 0, 0, 0)
    const warning = lit(0xf5aa0c)
    for (const s of [-1, 1]) {
      box(base, warning, 1.1, 0.017, 0.041, 0, 0.015, s * 0.412)
      box(base, warning, 0.045, 0.017, 0.84, 0.53 * s, 0.015, 0)
    }
    const tool = new T.Group()
    base.add(tool)
    if (h.kind === 'hammer') {
      const side = Math.sign(h.x)
      tool.position.set(side * 1.34, 0.65, 0)
      box(base, dark, 0.17, 1.24, 0.43, side * 1.34, 0.62, 0)
      box(tool, silver, 1.34, 0.132, 0.124, -side * 0.67, 0, 0)
      box(tool, dark, 0.61, 0.78, 0.68, -side * 1.34, -0.084, 0, 0.036)
      box(tool, hot, 0.62, 0.143, 0.69, -side * 1.34, -0.084, 0)
    } else if (h.kind === 'saw') {
      const blade = new T.Mesh(new T.CylinderGeometry(0.316, 0.316, 0.074, 24), silver)
      blade.rotation.z = Math.PI / 2
      tool.add(blade)
      for (let n = 0; n < 16; n++) {
        const tooth = box(tool, silver, 0.09, 0.092, 0.069, 0, 0, 0)
        tooth.rotation.x = n * Math.PI / 8
        tooth.translateY(0.323)
        tooth.rotateX(0.41)
      }
    } else {
      for (let n = -3; n <= 3; n++) {
        box(base, silver, 0.042, 0.03, 0.69, n * 0.129, 0.016, 0)
        const flame = new T.Mesh(new T.ConeGeometry(0.125, 0.88, 7), n % 2 ? hot : lit(0xff5909))
        flame.position.set(n * 0.11, 0.456, (n % 2) * 0.13)
        tool.add(flame)
      }
      flare(tool, 0xff6c13, 0.9, 0, 0.46, 0, 2, 2.4)
    }
    batch(base)
    batch(tool)
    return { h, warning, tool }
  })
  return {
    root,
    draw(tick: number) {
      for (const { h, warning, tool } of fixtures) {
        const t = phase(tick, h.offset)
        const active = t < (h.kind === 'hammer' ? 15 : h.kind === 'saw' ? 133 : 88)
        warning.color.setHex(active ? 0xff4023 : t >= 240 && t % 16 < 8 ? 0xffb410 : 0x606974)
        if (h.kind === 'hammer') {
          const rise = active ? 0 : T.MathUtils.clamp(Math.min((t - 15) / 42, (300 - t) / 10), 0, 1)
          tool.rotation.z = -Math.sign(h.x) * 1.43 * rise
        } else if (h.kind === 'saw') {
          tool.position.y = active ? -0.058 : -0.4
          tool.rotation.x = tick * 0.37
        } else {
          tool.visible = active
          tool.scale.y = 1 + 0.24 * Math.sin(t * 1.6)
        }
      }
    },
  }
}

export class BattleEffects {
  readonly fixtures = traps()
  private readonly sparks = new T.InstancedMesh(new T.BoxGeometry(0.015, 0.015, 0.123), hot, 120)
  private readonly flare = new T.PointLight(0xff7c10, 0, 2.7)
  private readonly matrix = new T.Object3D()
  private readonly bursts: { origin: T.Vector3; tick: number }[] = []
  private readonly marks: T.Mesh[] = []
  private readonly broken: { piece: Fragment; object: T.Object3D; home: T.Group; position: T.Vector3 }[] = []
  private seen = 0

  constructor(scene: T.Scene) {
    this.sparks.frustumCulled = false
    scene.add(this.fixtures.root, this.sparks, this.flare)
  }

  clear() {
    for (const mark of this.marks) mark.removeFromParent()
    for (const { object, home, position } of this.broken) {
      object.position.copy(position)
      object.rotation.set(0, 0, 0)
      home.add(object)
    }
    this.seen = this.broken.length = this.marks.length = this.bursts.length = this.sparks.count = 0
    this.flare.intensity = 0
  }

  draw(scene: T.Scene, combat: Combat, machines: Machine[], alpha: number) {
    const machine = (bot: Robot) => machines[bot === combat.robots[0] ? 0 : 1]
    this.fixtures.draw(combat.tick)
    for (; this.seen < combat.impacts.length; this.seen++) {
      const hit = combat.impacts[this.seen]
      const model = machine(hit.target)
      if (this.marks.length < 32) this.marks.push(scratch(hit, model, this.seen))
      const origin = hit.local.clone().applyQuaternion(hit.target.rotation).add(hit.target.position)
      this.bursts.unshift({ origin, tick: hit.tick })
      this.bursts.length = Math.min(this.bursts.length, 4)
    }
    for (let n = this.broken.length; n < combat.fragments.length; n++) {
      const piece = combat.fragments[n]
      const model = machine(piece.target)
      const object = piece.part === 'wheel' ? model.wheels[piece.index] :
        piece.part === 'armor' ? model.plates[piece.index] : model.rotor
      this.broken.push({ object, piece, home: model.body, position: object.position.clone() })
      scene.add(object)
    }
    for (const { piece, object } of this.broken) {
      piece.body.translation(object.position)
      object.quaternion.copy(piece.body.rotation())
    }
    let count = 0
    this.flare.intensity = 0
    for (const burst of this.bursts) {
      const t = (combat.tick - burst.tick + alpha) * STEP
      if (t > 0.48) continue
      if (!count) {
        this.flare.position.copy(burst.origin)
        this.flare.intensity = 7 * Math.max(0, 1 - t * 6)
      }
      for (let i = 0; i < 30; i++) {
        const angle = 2.4 * i + burst.tick
        const velocity = 2 + i % 5
        const p = this.matrix
        p.position.copy(burst.origin)
        p.position.x += Math.cos(angle) * velocity * t
        p.position.z += Math.sin(angle) * velocity * t
        p.position.y += (i % 7) * t * 0.7 - 6 * t * t
        p.position.y = Math.abs(p.position.y)
        p.lookAt(burst.origin)
        p.scale.setScalar(1 - t * 2)
        p.updateMatrix()
        this.sparks.setMatrixAt(count++, p.matrix)
      }
    }
    this.sparks.count = count
    this.sparks.instanceMatrix.needsUpdate = true
  }
}
