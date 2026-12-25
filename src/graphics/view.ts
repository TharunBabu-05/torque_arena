import type { Playback } from '../replay'
import * as T from 'three'
import type { RigidBody } from '@dimforge/rapier3d-compat'
import { Garden } from './garden'
import { art, chooseQuality, localReflection, quality } from './finish'
import { installBounce } from './probes'
import { Lighting } from './lighting'
import { HALF, BOX_SIZE, type Simulation } from '../simulation'
import { arena } from './arena'
import { shadow } from './parts'
import { crateModel, rig } from './rig'
import { BattleEffects, type Machine } from './battle'
import type { Robot } from '../robot'

export const views = ['Chase', 'High chase', 'Overhead', 'Broadcast']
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
  private readonly garden: boolean
  heading = 0

  constructor(scene: T.Scene, body: RigidBody, node: T.Object3D, size: number, height: number, garden:boolean) {
    this.garden = garden
    this.body = body
    this.node = node
    node.traverse(part=>part.layers.enable(1))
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
    shade.position.set(node.position.x, this.garden ? .043 : .008, node.position.z)
    if(this.garden) shade.renderOrder = 2
    shade.quaternion.setFromAxisAngle(vertical, this.heading)
    shade.rotateX(-Math.PI / 2)
    shade.material.opacity = clamp(0.87 - (node.position.y - this.height) * 1.4, 0, 0.87)
  }
}

export class View {
  private readonly lighting: Lighting
  readonly renderer: T.WebGLRenderer
  private readonly scene = new T.Scene()
  private readonly steel = new T.Scene()
  private garden?: Garden
  private bounce?: T.Object3D
  private outdoor = false
  readonly camera = new T.PerspectiveCamera(52, 1, 0.035, 68)
  private localIndex = 0
  rival = 1
  private readonly models = new Map<string, Machine>()
  private readonly effects: BattleEffects
  private readonly crate = crateModel()
  private machines: Machine[] = []
  readonly actors: Actor[] = []
  preview = false
  readonly inspection = { slot: -1, yaw: 0, pitch: 0, zoom: 1 }
  private yaw = 0
  private arm = 3.4
  private clearance = 0
  private readonly target = new T.Vector3()
  private renderScale = 1
  private renderTime = 0
  private frames = 0
  private hold = 0
  private lastHit = 0
  private shake = 0
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  private previousSpin: number[][] = []
  private previousAngles: number[] = []
  mode = 0

  constructor(canvas: HTMLCanvasElement, simulation: Simulation) {
    const renderer = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
    chooseQuality(renderer)
    this.effects = new BattleEffects(this.scene)
    this.lighting = new Lighting(renderer, this.scene, this.camera)
    this.scene.add(this.steel)
    this.load(simulation)
    this.resize()
  }

  async bake() {
    this.bounce = await installBounce(this.scene)
    this.bounce.visible = !this.outdoor
  }

  private setArena(sim: Simulation) {
    const garden = sim.venue === 'Garden Yard'
    if (garden !== this.outdoor) localReflection.value = null
    this.outdoor = garden
    if (garden && !this.garden) {
      this.garden = new Garden()
      this.scene.add(this.garden.root)
    }
    if (!garden && !this.steel.children.length) arena(this.steel)
    this.steel.visible = !garden
    this.effects.fixtures.lamps.visible = !garden
    if (this.bounce) this.bounce.visible = !garden
    if (this.garden) this.garden.root.visible = garden
    this.scene.environment = garden ? art.outside : art.environment
    this.scene.environmentIntensity = garden ? .62 : .48
    this.scene.background = garden ? art.outside : this.steel.background
    this.scene.backgroundBlurriness = garden ? .025 : 0
    this.scene.backgroundIntensity = garden ? 1.52 : 1
    this.scene.fog = garden ? new T.FogExp2(0xd6e6ca,.019) : this.steel.fog
  }

  load(sim: Simulation) {
    this.setArena(sim)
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
      this.actors.push(new Actor(this.scene, robot.body, model.body, 1.35, 0.215, this.outdoor))
      return model
    })
    this.actors.push(...sim.crates.map(b => new Actor(this.scene, b, this.crate.clone(), BOX_SIZE, BOX_SIZE / 2, this.outdoor)))
    this.lighting.register(this.scene)
    this.reset(sim)
  }

  private adapt(dt:number) {
    if (dt<=0) return
    this.renderTime += dt
    this.frames++
    if (this.renderTime<1.4 || this.frames<12) return
    const avg = this.renderTime/this.frames
    const next=clamp(this.renderScale+(avg>.021 ? -.1 : avg<.0175 ? .04 : 0),.62,1)
    if (Math.abs(this.renderScale-next)>.01) {
      this.renderScale = next
      this.resize()
    }
    this.renderTime = this.frames = 0
  }

  resize() {
    // A tablet can have several times the pixels of a laptop. Keep the
    // resolution budget independent of CSS size, including on rotation.
    const limit = Math.sqrt([1.05e6, 1.85e6, 2.7e6, 5.4e6][quality] / (innerWidth * innerHeight))
    const ratio = this.renderScale * Math.min(devicePixelRatio, [1,1.35,1.5,2][quality], limit)
    this.renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  save(sim: Simulation) {
    for (const actor of this.actors) actor.save()
    // Reuse the same interpolation buffers at each 60 Hz physics step.
    for (let i = 0; i < this.machines.length; i++) {
      const robot = sim.combat?.robots[i] ?? sim.player
      const spin = this.previousSpin[i] ??= []
      for (let j = 0; j < robot.spin.length; j++) spin[j] = robot.spin[j]
      this.previousAngles[i] = robot.angle
    }
  }

  reset(sim: Simulation) {
    this.effects.clear()
    if (this.preview && this.renderScale!==1) {
      this.renderScale = 1
      this.resize()
    }
    this.renderTime = this.frames = 0
    this.garden?.reset()
    this.save(sim)
    this.yaw = [0, Math.PI, -Math.PI / 2, Math.PI / 2][this.localIndex]
    this.arm = 3.4
    this.clearance = this.shake = this.lastHit = this.hold = 0
  }

  private follow(dt: number, speed: number) {
    const camera = this.camera
    const aspect = camera.aspect
    const { node, heading } = this.actors[this.localIndex]
    const pos = node.position
    const turn = heading - this.yaw
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-10 * dt))

    if (this.mode === 3) {
      camera.fov = 44 + clamp((1-aspect)*53,0,33)
      camera.position.set(7.8,6.5,5.9)
      this.target.copy(pos)
      if(this.machines.length>1) this.target.lerp(this.actors[this.rival].node.position,.31)
      camera.lookAt(this.target)
    } else if (this.mode === 2) {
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
    const { slot, yaw, pitch, zoom } = this.inspection
    if (slot >= 0) {
      const center = this.machines[slot].rotor.position.z * -.29
      this.actors.forEach((actor,i) => {
        actor.node.visible = i === slot
        actor.shadowVisible(i === slot)
        actor.node.position.set(center*Math.sin(yaw),0.215,center*Math.cos(yaw))
        actor.node.rotation.set(0,yaw,0)
        actor.updateShadow()
      })
      const distance = Math.max(3.64, 3.64/aspect)/zoom
      this.camera.fov = 42
      this.camera.position.set(0,.16+Math.sin(pitch)*distance,Math.cos(pitch)*distance)
      this.camera.rotation.set(-pitch,0,0,'YXZ')
      this.camera.updateProjectionMatrix()
      return
    }
    const narrow = aspect < 0.95
    const span = narrow ? 6.25 : 7.12
    const distance = Math.min(8.5, Math.max(4.7, span / (2 * aspect * 0.414)))
    this.camera.fov = Math.max(45, 2 * Math.atan(span / (2 * aspect * distance)) * 180 / Math.PI)
    this.camera.position.set(0, 0.26 + distance * 0.34, distance * 0.94)
    this.camera.rotation.set(-0.35, 0, 0, 'YXZ')
    this.camera.updateProjectionMatrix()
    this.actors.forEach(({ node }, i) => {
      const side = i === 0 ? -1 : 1
      node.position.set(side * (narrow ? 1.49 : 1.73), 0.215, 0)
      node.rotation.set(0, side * 2.21, 0)
      this.actors[i].updateShadow()
    })
  }

  rivalBearing() {
    if (this.mode >= 2) return null
    const target = this.actors[this.rival].node.position
    this.target.copy(target).project(this.camera)
    if (this.target.z < 1 && Math.abs(this.target.x) < 0.93 && Math.abs(this.target.y) < 0.87) return null
    this.target.subVectors(target, this.actors[this.localIndex].node.position)
    const angle = Math.atan2(this.target.x, -this.target.z) + this.yaw
    return Math.atan2(Math.sin(angle), Math.cos(angle))
  }

  private broadcast(replay: Playback) {
    const {camera,target} = this
    const {clip,progress} = replay
    const center = this.actors[clip.target].node.position
    target.copy(center)
    let nearest = Infinity
    for (const actor of this.actors) {
      const pos = actor.node.position
      const d = pos.distanceTo(center)
      if (pos!==center && d<nearest) {
        nearest=d
        target.copy(center).lerp(pos,Math.min(.42,1.22/d))
      }
    }
    const angle = .78+progress*1.16
    const distance = (3.9+Math.min(2,nearest*.21))/Math.min(1,camera.aspect+.15)
    camera.position.set(
      clamp(target.x+Math.sin(angle)*distance,-8.5,8.5),
      target.y+1.55+progress*.84,
      clamp(target.z+Math.cos(angle)*distance,-8.5,8.5))
    if (camera.position.distanceTo(target)<distance*.81) camera.position.y+=distance*.57
    camera.fov = 45
    camera.lookAt(target)
    camera.updateProjectionMatrix()
  }

  draw(sim: Simulation, alpha: number, dt: number, replay?: Playback) {
    if (!this.preview && !replay && !sim.resting) this.adapt(dt)
    if (this.hold>0 && dt>0 && !replay && !sim.combat?.result) {
      this.hold-=dt
      return
    }
    this.effects.fixtures.root.visible = !!sim.combat && !this.preview && !this.outdoor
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
      if (replay) this.broadcast(replay)
      else this.follow(dt, sim.speed)
      if (!this.reduceMotion && sim.combat && this.mode !== 2) {
        const match = sim.combat
        while(this.lastHit < match.impacts.length) {
          const hit = match.impacts[this.lastHit++]
          if (hit.kind !== 'metal' || match.tick-hit.tick>12) continue
          const force = Math.min(1,hit.amount/40)
          this.shake = Math.max(this.shake,force*.074)
          if (!replay && force>.55) this.hold=.041
        }
        this.shake *= Math.exp(-10*dt)
        this.camera.translateY(this.shake*Math.cos(match.tick*2.15))
        this.camera.rotateZ(this.shake*.42*Math.sin(match.tick*1.55))
      }
      if (sim.combat) this.effects.draw(this.scene, sim.combat, this.machines, alpha)
    }
    if (this.outdoor) this.garden!.draw(robots, dt)
    const focus = replay ? this.camera.position.distanceTo(this.target) : 0
    this.lighting.draw(this.renderer,this.scene,this.camera,this.effects.heat,this.outdoor,focus,
      !this.preview && !this.reduceMotion && dt>0)
  }
}
