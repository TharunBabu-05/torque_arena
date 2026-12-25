import * as T from 'three'
import type { RigidBody } from '@dimforge/rapier3d-compat'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { HALF, BOX_SIZE, type Simulation } from '../simulation'
import { arena } from './arena'
import { shadow } from './parts'
import { crateModel, rig } from './rig'
import { BattleEffects, type Machine } from './battle'
import type { Robot } from '../robot'

export const views = ['Chase', 'High chase', 'Overhead']
const ahead = new T.Vector3()
const vertical = new T.Vector3(0, 1, 0)
const clamp = T.MathUtils.clamp

class Actor {
  readonly node: T.Object3D
  private readonly body: RigidBody
  private readonly from = new T.Vector3()
  private readonly orientation = new T.Quaternion()
  private readonly shade: ReturnType<typeof shadow>
  private readonly height: number
  heading = 0

  constructor(scene: T.Scene, body: RigidBody, node: T.Object3D, size: number, height: number) {
    this.body = body
    this.node = node
    this.height = height
    this.shade = shadow(size)
    scene.add(node, this.shade)
    this.save()
  }

  save() {
    this.body.translation(this.from)
    this.body.rotation(this.orientation)
  }

  remove() {
    this.node.removeFromParent()
    this.shade.removeFromParent()
    this.shade.material.map?.dispose()
    this.shade.material.dispose()
  }

  shadowVisible(show: boolean) { this.shade.visible = show }

  draw(alpha: number) {
    const { node } = this
    this.body.translation(node.position)
    // Rapier writes plain x/y/z/w components. Slerp from the last physics tick.
    node.quaternion.copy(this.body.rotation()).slerp(this.orientation, 1 - alpha)
    node.position.lerp(this.from, 1 - alpha)
    this.updateShadow()
  }

  updateShadow() {
    const { node, shade } = this
    ahead.set(0, 0, -1).applyQuaternion(node.quaternion)
    this.heading = Math.atan2(-ahead.x, -ahead.z)
    shade.position.set(node.position.x, 0.008, node.position.z)
    shade.quaternion.setFromAxisAngle(vertical, this.heading)
    shade.rotateX(-Math.PI / 2)
    shade.material.opacity = clamp(0.87 - (node.position.y - this.height) * 1.4, 0, 0.87)
  }
}

export class View {
  readonly renderer: T.WebGLRenderer
  private readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(52, 1, 0.035, 68)
  private localIndex = 0
  rival = 1
  private readonly models = new Map<string, Machine>()
  private readonly effects = new BattleEffects(this.scene)
  private readonly crate = crateModel()
  private machines: Machine[] = []
  readonly actors: Actor[] = []
  preview = false
  private yaw = 0
  private arm = 3.4
  private clearance = 0
  private readonly target = new T.Vector3()
  private previousSpin: number[][] = []
  private previousAngles: number[] = []
  mode = 0

  constructor(canvas: HTMLCanvasElement, simulation: Simulation) {
    const renderer = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = 1
    const env = new RoomEnvironment()
    const pmrem = new T.PMREMGenerator(renderer)
    this.scene.environment = pmrem.fromScene(env, 0.04).texture
    this.scene.environmentIntensity = 0.37
    env.dispose()
    pmrem.dispose()

    const key = new T.DirectionalLight(0xfff4df, 2.15)
    key.position.set(-5, 12, -4.5)
    key.castShadow = true
    key.shadow.mapSize.setScalar(innerWidth <= 820 ? 1024 : 2048)
    Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 32 })
    key.shadow.normalBias = 0.013
    key.shadow.bias = -0.00018
    key.shadow.radius = 3
    const rim = new T.DirectionalLight(0x99cdff, 1.35)
    rim.position.set(3, 6, -7)
    this.scene.add(key, rim, new T.HemisphereLight(0xc6dcff, 0x324057, 0.57))
    arena(this.scene)
    this.load(simulation)
    this.resize()
  }

  load(sim: Simulation) {
    this.localIndex = sim.localIndex
    this.rival = sim.localIndex === 0 ? 1 : 0
    this.effects.clear()
    this.actors.forEach(actor => actor.remove())
    this.actors.length = 0
    const robots = sim.combat?.robots ?? [sim.player]
    this.machines = robots.map((robot, i) => {
      const id = sim.combat ? robot.model + i : 'drive'
      if (!this.models.has(id)) this.models.set(id, rig(sim.combat ? robot.model : undefined, i))
      const model = this.models.get(id)!
      model.body.visible = true
      this.actors.push(new Actor(this.scene, robot.body, model.body, 1.35, 0.215))
      return model
    })
    this.actors.push(...sim.crates.map(b => new Actor(this.scene, b, this.crate.clone(), BOX_SIZE, BOX_SIZE / 2)))
    this.reset(sim)
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  save(sim: Simulation) {
    for (const actor of this.actors) actor.save()
    const robots = sim.combat?.robots ?? [sim.player]
    this.previousSpin = robots.map(robot => robot.spin.slice())
    this.previousAngles = robots.map(robot => robot.angle)
  }

  reset(sim: Simulation) {
    this.effects.clear()
    this.save(sim)
    this.yaw = [0, Math.PI, -Math.PI / 2, Math.PI / 2][this.localIndex]
    this.arm = 3.4
    this.clearance = 0
  }

  private follow(dt: number, speed: number) {
    const camera = this.camera
    const aspect = camera.aspect
    const { node, heading } = this.actors[this.localIndex]
    const pos = node.position
    const turn = heading - this.yaw
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-10 * dt))

    if (this.mode === 2) {
      camera.fov = 52
      camera.position.set(0, (innerHeight < 500 ? 26 : 23.4) / Math.min(aspect, 1), 0)
      camera.far = Math.max(68, camera.position.y + 10)
      camera.rotation.set(-Math.PI / 2, 0, 0)
    } else {
      // Shorten the camera boom at the perimeter, trading distance for height.
      const high = this.mode === 1
      const dx = Math.sin(this.yaw)
      const dz = Math.cos(this.yaw)
      const distance = high ? 4.8 : 3.4
      const boundary = (p: number, axis: number) => Math.abs(axis) < 0.0001
        ? Infinity : (HALF - 0.33 - Math.sign(axis) * p) / Math.abs(axis)
      const limit = Math.max(0.25, Math.min(boundary(pos.x, dx), boundary(pos.z, dz)))
      this.arm = Math.min(limit, T.MathUtils.damp(this.arm, Math.min(distance, limit), 10, dt))
      // Look over crates behind the robot as it reverses or pivots.
      let obstruction = 0
      for (let i = 0; i < this.actors.length; i++) {
        if (i === this.localIndex || !this.actors[i].node.visible) continue
        const crate = this.actors[i].node.position
        const x = crate.x - pos.x
        const z = crate.z - pos.z
        const behind = dx * x + dz * z
        const lateral = Math.abs(dx * z - dz * x)
        if (behind <= 0 || behind >= this.arm) continue
        const proximity = clamp(3 - behind, 0, 1) * clamp((1.32 - lateral) * 2, 0, 1)
        obstruction = Math.max(obstruction, proximity)
      }
      this.clearance = T.MathUtils.damp(this.clearance, obstruction, 9, dt)
      const lift = high ? 4.5 + (distance - this.arm) * 0.4
        : 1.57 + (distance - this.arm) * 0.69 + this.clearance * 2.4
      camera.position.set(pos.x + dx * this.arm, pos.y + lift, pos.z + dz * this.arm)
      camera.fov = (high ? 56 : 52) + Math.min(speed * 0.42, 5) + clamp((1.1 - aspect) * 38, 0, 32)
      const pitch = Math.atan2(lift, this.arm) - (high ? 0.115 : 0.178) * this.arm / distance
      camera.rotation.set(-pitch, this.yaw, 0, 'YXZ')
    }
    camera.updateProjectionMatrix()
  }

  private machine(robot: Robot, index: number, alpha: number) {
    const { wheels, plates, rotor, arm } = this.machines[index]
    wheels.forEach((wheel, n) => {
      wheel.rotation.x = T.MathUtils.lerp(this.previousSpin[index][n], robot.spin[n], alpha)
      wheel.scale.y = 0.86 + robot.tires[n] * 0.0014
    })
    plates.forEach((plate, n) => {
      const dent = 1 - robot.armor[n] / 100
      plate.rotation.z = dent * (n ? -1 : 1) * 0.31
      plate.scale.y = 1 - dent * 0.44
    })
    const angle = this.preview ? 0.2 : T.MathUtils.lerp(this.previousAngles[index], robot.angle, alpha)
    if (robot.model === 'Sweeper') rotor.rotation.y = angle
    else rotor.rotation.x = angle
    arm.rotation.x = -2.6 * Math.sin(Math.PI * Math.min(1, (150 - robot.armTime) / 55))
  }

  private lineup() {
    const aspect = this.camera.aspect
    const narrow = aspect < 0.95
    const span = narrow ? 6.65 : 7.55
    const distance = Math.min(8.5, Math.max(4.7, span / (2 * aspect * 0.414)))
    this.camera.fov = Math.max(45, 2 * Math.atan(span / (2 * aspect * distance)) * 180 / Math.PI)
    this.camera.position.set(0, 0.26 + distance * 0.34, distance * 0.94)
    this.camera.rotation.set(-0.35, 0, 0, 'YXZ')
    this.camera.updateProjectionMatrix()
    this.actors.forEach(({ node }, i) => {
      const side = i === 0 ? -1 : 1
      node.position.set(side * (narrow ? 1.49 : 1.82), 0.215, 0)
      node.rotation.set(0, side * 2.16, 0)
      this.actors[i].updateShadow()
    })
  }

  rivalBearing() {
    if (this.mode === 2) return null
    const target = this.actors[this.rival].node.position
    this.target.copy(target).project(this.camera)
    if (this.target.z < 1 && Math.abs(this.target.x) < 0.93 && Math.abs(this.target.y) < 0.87) return null
    this.target.subVectors(target, this.actors[this.localIndex].node.position)
    const angle = Math.atan2(this.target.x, -this.target.z) + this.yaw
    return Math.atan2(Math.sin(angle), Math.cos(angle))
  }

  draw(sim: Simulation, alpha: number, dt: number) {
    this.effects.fixtures.root.visible = !!sim.combat && !this.preview
    for (const actor of this.actors) actor.draw(alpha)
    const robots = sim.combat?.robots ?? [sim.player]
    let closest = Infinity
    robots.forEach((robot, i) => {
      const actor = this.actors[i]
      actor.node.visible = !robot.out
      actor.shadowVisible(actor.node.visible)
      const distance = robot.position.distanceToSquared(sim.player.position)
      if (i !== sim.localIndex && !robot.out && distance < closest) {
        closest = distance
        this.rival = i
      }
      this.machine(robot, i, alpha)
    })
    if (sim.player.out) this.mode = 2
    if (this.preview) {
      this.lineup()
    } else {
      this.follow(dt, sim.speed)
      if (sim.combat) this.effects.draw(this.scene, sim.combat, this.machines, alpha)
    }
    this.renderer.render(this.scene, this.camera)
  }
}
