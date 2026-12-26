import type { Playback } from '../replay'
import * as T from 'three'
import type { RigidBody } from '@dimforge/rapier3d-compat'
import { Garden } from './garden'
import { art, chooseQuality, localReflection, quality } from './finish'
import { installBounce, keyPower, keyTint } from './probes'
import { Lighting } from './lighting'
import { HALF, BOX_SIZE, type Simulation } from '../simulation'
import { HILL } from '../combat'
import { clearance, layouts, spawn, type Venue } from '../venue'
import { seatColor } from '../looks'
import { arena } from './arena'
import { Stage, type Mood } from './stages'
import { shadow } from './parts'
import { crateModel, rig } from './rig'
import { BattleEffects, type Machine } from './battle'
import { flat, type Robot } from '../robot'

export const views = ['Chase', 'High chase', 'Overhead', 'Broadcast']
const ahead = new T.Vector3()
const vertical = new T.Vector3(0, 1, 0)
const clamp = T.MathUtils.clamp
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

class Actor {
  readonly node: T.Object3D
  private readonly body: RigidBody
  private readonly from = new T.Vector3()
  private readonly orientation = new T.Quaternion()
  private readonly shade: ReturnType<typeof shadow>
  private readonly height: number
  private readonly raised: boolean
  heading = 0

  constructor(scene: T.Scene, body: RigidBody, node: T.Object3D, size: number, height: number, raised: boolean) {
    this.raised = raised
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
    // A respawn or a network correction is a cut, not a very fast slide.
    if (node.position.distanceToSquared(this.from) < 4) node.position.lerp(this.from, 1 - alpha)
    this.updateShadow()
  }

  updateShadow() {
    const { node, shade } = this
    ahead.set(0, 0, -1).applyQuaternion(node.quaternion)
    this.heading = Math.atan2(-ahead.x, -ahead.z)
    shade.position.set(node.position.x, this.raised ? .043 : .02, node.position.z)
    if(this.raised) shade.renderOrder = 2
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
  private readonly stages = new Map<Venue, Stage>()
  private stage?: Stage
  private mood!: Mood
  private bounce?: T.Object3D
  private current?: Venue
  readonly camera = new T.PerspectiveCamera(52, 1, 0.035, 180)
  private localIndex = 0
  rival = 1
  private readonly models = new Map<string, Machine>()
  private readonly effects: BattleEffects
  private readonly crate = crateModel()
  private machines: Machine[] = []
  readonly actors: Actor[] = []
  preview = false
  readonly inspection = { slot: -1, yaw: 0, pitch: 0, zoom: 1 }
  // Mouse, touch and right-stick look, relative to the robot's heading.
  readonly orbit = { yaw: 0, pitch: 0, zoom: 1, idle: 9 }
  autoCenter = true
  // Seat followed by the camera. Knocked-out drivers can switch it.
  watching = 0
  private yaw = 0
  private arm = 3.4
  private clearance = 0
  private readonly target = new T.Vector3()
  private readonly point = new T.Vector3()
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
    const renderer = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
    chooseQuality(renderer)
    this.effects = new BattleEffects(this.scene)
    this.lighting = new Lighting(renderer, this.scene, this.camera)
    this.scene.add(this.steel)
    this.load(simulation)
    this.resize()
  }

  async bake() {
    this.bounce = await installBounce(this.scene)
    this.bounce.visible = this.current === 'Steel Box'
  }

  get animated() { return this.current !== 'Steel Box' }

  private setArena(venue: Venue) {
    if (venue === this.current) return
    localReflection.value = null
    this.current = venue
    const garden = venue === 'Garden Yard', steel = venue === 'Steel Box'
    if (garden && !this.garden) {
      this.garden = new Garden()
      this.scene.add(this.garden.root)
    }
    if (steel && !this.steel.children.length) arena(this.steel)
    if (!garden && !steel && !this.stages.has(venue)) {
      const stage = new Stage(venue)
      this.stages.set(venue, stage)
      this.scene.add(stage.root)
    }
    this.stage = this.stages.get(venue)
    this.stages.forEach(stage => { stage.root.visible = stage === this.stage })
    this.steel.visible = steel
    if (this.bounce) this.bounce.visible = steel
    if (this.garden) this.garden.root.visible = garden
    this.effects.venue(venue)
    const standard = { key: [keyTint, keyPower] as [number, number], rim: [0xa0d7ff, 1.7] as [number, number],
      fill: [0xc6dfff, 0x643821, .46] as [number, number, number] }
    const mood = this.mood = this.stage?.mood ?? (garden
      ? { ...standard, sky: art.outside, skyPower: 1.52, blur: .025, fog: [0xd6e6ca, .013], environment: .62, haze: 0xffe9b8, canopy: true }
      : { ...standard, sky: this.steel.background as T.Color, fog: [0x0b1928, .016], environment: .48, haze: 0xacd2ff, gloss: true })
    this.scene.environment = garden ? art.outside : art.environment
    this.scene.environmentIntensity = mood.environment
    this.scene.background = mood.sky
    this.scene.backgroundBlurriness = mood.blur ?? 0
    this.scene.backgroundIntensity = mood.skyPower ?? 1
    this.scene.fog = new T.FogExp2(...mood.fog)
    this.lighting.mood(mood)
  }

  load(sim: Simulation) {
    this.setArena(sim.venue)
    this.localIndex = this.watching = sim.localIndex
    this.rival = sim.localIndex === 0 ? 1 : 0
    this.effects.clear()
    this.actors.forEach(actor => actor.remove())
    this.actors.length = 0
    const robots = sim.combat?.robots ?? [sim.player]
    const raised = sim.venue !== 'Steel Box'
    const used = new Set<string>()
    this.machines = robots.map((robot, i) => {
      const color = seatColor(i, robot.team)
      const id = [i, robot.model, color, ...Object.values(robot.look)].join('/')
      used.add(id)
      if (!this.models.has(id)) this.models.set(id, rig(robot.model, robot.look, color))
      const model = this.models.get(id)!
      model.body.visible = true
      this.actors.push(new Actor(this.scene, robot.body, model.body, 1.35, 0.215, raised))
      return model
    })
    // Keep some recent builds so that picking a robot stays instant.
    for (const [id, model] of this.models) {
      if (this.models.size <= 14) break
      if (used.has(id)) continue
      model.dispose()
      this.models.delete(id)
    }
    this.actors.push(...sim.crates.map(b => new Actor(this.scene, b, this.crate.clone(), BOX_SIZE, BOX_SIZE / 2, raised)))
    this.lighting.register(this.scene)
    this.reset(sim)
  }

  private adapt(dt:number) {
    if (dt<=0) return
    this.renderTime += dt
    this.frames++
    if (this.renderTime<1.4 || this.frames<12) return
    const avg = this.renderTime/this.frames
    const next=clamp(this.renderScale+(avg>.021 ? -.1 : avg<.0175 ? .04 : 0),.55,1)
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
    this.watching = this.localIndex
    this.yaw = spawn(this.localIndex, this.machines.length).yaw
    this.recenter()
    this.arm = 3.4
    this.clearance = this.shake = this.lastHit = this.hold = 0
  }

  // Turn the view by an angle in radians. Positive x looks to the right.
  look(x: number, y: number) {
    this.orbit.yaw = wrap(this.orbit.yaw - x)
    this.orbit.pitch = clamp(this.orbit.pitch + y, -.5, 1.02)
    this.orbit.idle = 0
  }
  zoom(factor: number) {
    this.orbit.zoom = clamp(this.orbit.zoom * factor, .55, 2.4)
    this.orbit.idle = 0
  }
  recenter() { Object.assign(this.orbit, { yaw: 0, pitch: 0, zoom: 1, idle: 9 }) }

  // Follow the next robot still in the fight.
  spectate(sim: Simulation, step = 1) {
    const robots = sim.combat?.robots
    if (!robots) return
    for (let n = 1; n <= robots.length; n++) {
      const i = (this.watching + n * step + robots.length * n) % robots.length
      if (robots[i].out) continue
      this.watching = i
      return
    }
  }

  // The camera boom stops short of the walls and the cover inside the arena.
  private reach(pos: T.Vector3, dx: number, dz: number, wanted: number) {
    const boundary = (p: number, axis: number) => Math.abs(axis) < 0.0001
      ? Infinity : (HALF - 0.33 - Math.sign(axis) * p) / Math.abs(axis)
    const wall = Math.max(0.25, Math.min(boundary(pos.x, dx), boundary(pos.z, dz)))
    let limit = Math.min(wall, wanted)
    const solids = this.current ? layouts[this.current].solids : []
    for (const s of solids) {
      if (Math.hypot(s.x - pos.x, s.z - pos.z) > limit + s.w + s.d) continue
      for (let d = .8; d < limit; d += .2) {
        if (clearance(s, pos.x + dx * d, pos.z + dz * d) < .28) { limit = Math.max(.7, d - .1); break }
      }
    }
    return limit
  }

  private follow(dt: number, speed: number) {
    const { camera, orbit } = this
    const aspect = camera.aspect
    const { node, heading } = this.actors[this.watching]
    const pos = node.position
    this.yaw += wrap(heading - this.yaw) * (1 - Math.exp(-10 * dt))
    orbit.idle += dt
    // Drift back behind the robot once the mouse rests and the robot moves.
    if (this.autoCenter && orbit.idle > 1.6 && speed > .8) {
      const ease = 1 - Math.exp(-2.6 * dt)
      orbit.yaw -= orbit.yaw * ease
      orbit.pitch -= orbit.pitch * ease
    }
    const angle = this.yaw + orbit.yaw

    if (this.mode === 3) {
      camera.fov = 44 + clamp((1-aspect)*53,0,33)
      const a = .92 + orbit.yaw, r = (HALF + 1.2) / clamp(orbit.zoom, .8, 2), edge = HALF - .7
      camera.position.set(clamp(Math.sin(a) * r, -edge, edge), 10 * (1 + orbit.pitch * .6), clamp(Math.cos(a) * r, -edge, edge))
      this.target.copy(pos)
      if(this.machines.length>1) this.target.lerp(this.actors[this.rival].node.position,.31)
      camera.lookAt(this.target)
    } else if (this.mode === 2) {
      camera.fov = 52
      const height = (HALF + 2.6) / Math.tan(camera.fov * Math.PI / 360) / Math.min(aspect, 1) / Math.max(orbit.zoom, .9)
      const near = clamp((orbit.zoom - 1) * 1.4, 0, 1)
      camera.position.set(pos.x * near, height, pos.z * near)
      camera.rotation.set(-Math.PI / 2, orbit.yaw, 0, 'YXZ')
    } else {
      // Shorten the camera boom at the perimeter, trading distance for height.
      const high = this.mode === 1
      const base = high ? .75 : .432
      const elevation = clamp(base + orbit.pitch, .1, 1.46)
      const radius = (high ? 6.58 : 3.75) / orbit.zoom
      const dx = Math.sin(angle)
      const dz = Math.cos(angle)
      const distance = Math.max(.35, radius * Math.cos(elevation))
      const limit = this.reach(pos, dx, dz, distance)
      this.arm = Math.min(limit, T.MathUtils.damp(this.arm, Math.min(distance, limit), 10, dt))
      // Look over crates behind the robot as it reverses or pivots.
      let obstruction = 0
      for (let i = 0; i < this.actors.length; i++) {
        if (i === this.watching || !this.actors[i].node.visible) continue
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
      const shortfall = Math.max(0, distance - this.arm)
      const tight = shortfall / distance
      const lift = radius * Math.sin(elevation) + shortfall * (high ? .22 : .3) + this.clearance * 2.4 * (high ? 0 : 1)
      camera.position.set(pos.x + dx * this.arm, Math.max(.16, pos.y + lift), pos.z + dz * this.arm)
      camera.fov = (high ? 56 : 52) + Math.min(speed * 0.42, 5) + clamp((1.1 - aspect) * 38, 0, 32) + tight * 11
      // Aim above the robot when it is seen from behind, and at it from above.
      // Against a wall the robot drops lower in the frame to keep the arena in view.
      const lead = T.MathUtils.lerp(high ? 0.115 : 0.178, .5, tight) * Math.max(0, Math.cos(elevation * 1.05))
      camera.rotation.set(-Math.atan2(camera.position.y - pos.y, this.arm) + lead, angle, 0, 'YXZ')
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
    const { kind } = robot.spec
    const resting = kind === 'flipper' ? .16 : kind === 'hammer' ? 1.05 : kind === 'claw' ? .62 : kind === 'flame' || kind === 'ram' ? 0 : .2
    const angle = this.preview ? resting : T.MathUtils.lerp(this.previousAngles[index], robot.angle, alpha)
    if (robot.weapon) {
      if (flat(kind)) rotor.rotation.y = angle
      else rotor.rotation.x = angle
    }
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
      const distance = Math.max(3.9, 3.64/aspect)/zoom
      this.camera.fov = 42
      // Leave room for the workshop panel on a wide screen.
      const side = aspect > 1.2 ? distance * .03 : 0
      this.camera.position.set(side,.16+Math.sin(pitch)*distance,Math.cos(pitch)*distance)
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
      node.visible = i < 2
      this.actors[i].shadowVisible(i < 2)
      node.position.set(side * (narrow ? 1.49 : 1.73), 0.215, 0)
      node.rotation.set(0, side * 2.21, 0)
      this.actors[i].updateShadow()
    })
  }

  bearing(hill?: { x: number; z: number }) {
    if (this.mode >= 2 || (!hill && !this.actors[this.rival]?.node.visible)) return null
    const target = hill ? this.point.set(hill.x, .1, hill.z) : this.actors[this.rival].node.position
    if (hill && target.distanceTo(this.actors[this.watching].node.position) < HILL) return null
    this.target.copy(target).project(this.camera)
    if (this.target.z < 1 && Math.abs(this.target.x) < 0.93 && Math.abs(this.target.y) < 0.87) return null
    this.target.subVectors(target, this.actors[this.watching].node.position)
    return wrap(Math.atan2(this.target.x, -this.target.z) + this.yaw + this.orbit.yaw)
  }

  // Screen position for the label above a robot, or null when it is hidden.
  tag(i: number) {
    const { node } = this.actors[i]
    if (!node.visible) return null
    const { point, camera } = this
    point.copy(node.position)
    const distance = camera.position.distanceTo(point)
    point.y += this.mode === 2 ? 0 : .95
    point.project(camera)
    if (point.z >= 1 || Math.abs(point.x) > 1.02 || Math.abs(point.y) > 1.02) return null
    return { x: (point.x * .5 + .5) * innerWidth, y: (.5 - point.y * .5) * innerHeight, distance }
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
    const edge = HALF - .5
    camera.position.set(
      clamp(target.x+Math.sin(angle)*distance,-edge,edge),
      target.y+1.55+progress*.84,
      clamp(target.z+Math.cos(angle)*distance,-edge,edge))
    if (camera.position.distanceTo(target)<distance*.81) camera.position.y+=distance*.57
    // Rise above cover that would block the shot.
    for (const s of this.current ? layouts[this.current].solids : []) {
      if (clearance(s, camera.position.x, camera.position.z) < .5) camera.position.y = Math.max(camera.position.y, s.h + 1.2)
    }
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
    this.effects.fixtures.visible = !!sim.combat && !this.preview
    for (const actor of this.actors) actor.draw(alpha)
    const robots = sim.combat?.robots ?? [sim.player]
    // A driver waiting to return keeps the view of the spot where it ended.
    if (robots[this.watching]?.out && !replay && !(this.watching === sim.localIndex && sim.player.respawn)) this.spectate(sim)
    if (this.watching !== sim.localIndex && !sim.player.out) {
      this.watching = sim.localIndex
      this.recenter()
    }
    const eye = robots[this.watching] ?? sim.player
    let closest = Infinity
    robots.forEach((robot, i) => {
      const actor = this.actors[i]
      actor.node.visible = !robot.out
      actor.shadowVisible(actor.node.visible)
      const distance = robot.position.distanceToSquared(eye.position)
      if (i !== this.watching && !robot.out && distance < closest && !sim.combat?.allied(eye, robot)) {
        closest = distance
        this.rival = i
      }
      this.machine(robot, i, alpha)
    })
    if (this.preview) {
      this.lineup()
    } else {
      if (replay) this.broadcast(replay)
      else this.follow(dt, eye.speed)
      if (sim.combat) {
        const match = sim.combat
        while(this.lastHit < match.impacts.length) {
          const hit = match.impacts[this.lastHit++]
          if (hit.kind !== 'metal' || match.tick-hit.tick>12) continue
          // Only a hit on or next to this driver moves the camera.
          const near = replay ? 1 : clamp(1.4 - hit.target.position.distanceTo(eye.position) / 5, 0, 1)
          const force = Math.min(1,hit.amount/40) * near
          this.shake = Math.max(this.shake,force*.074)
          if (!replay && force>.55 && !this.reduceMotion) this.hold=.041
        }
        this.shake *= Math.exp(-10*dt)
        if (!this.reduceMotion && this.mode !== 2) {
          this.camera.translateY(this.shake*Math.cos(match.tick*2.15))
          this.camera.rotateZ(this.shake*.42*Math.sin(match.tick*1.55))
        }
        this.effects.draw(this.scene, match, this.machines, alpha, this.camera.position)
      }
    }
    if (this.current === 'Garden Yard') this.garden!.draw(robots, dt)
    this.stage?.draw(dt)
    const focus = replay ? this.camera.position.distanceTo(this.target) : 0
    this.lighting.draw(this.renderer,this.scene,this.camera,this.effects.heat,this.mood,focus,
      !this.preview && !this.reduceMotion && dt>0)
  }
}
