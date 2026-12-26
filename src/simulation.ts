import { clearance, layouts, spawn, type Venue } from './venue.ts'
import { defaults, MAX_DRIVERS, type Rules } from './rules.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import { Combat } from './combat.ts'
import { HALF, place, Robot, STEP, type Drive, type Entry, type Model } from './robot.ts'
export { HALF, RADIUS, STEP, TOP_SPEED, neutral, type Drive } from './robot.ts'

export const BOX_SIZE = 0.95
export const CRATES = [
  [-3.95, 1.35, -0.2], [3.65, 0.84, 0.19], [-8.2, -7.1, -0.12], [-6.9, -7.5, 0.07], [3.4, -9.4, 0.19],
  [11, 8.2, -0.24], [-10.2, 9.5, 0.39], [9.6, -9.1, 0.3], [-3.2, 10.6, 0.1],
]

export class Simulation {
  readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  readonly player: Robot
  readonly combat?: Combat
  readonly crates: RAPIER.RigidBody[] = []
  private readonly floor: RAPIER.Collider
  private readonly home: number[][] = []

  readonly localIndex: number

  readonly venue: Venue

  constructor(models?: (Model | Entry)[], localIndex = 0, venue: Venue = 'Steel Box', rules: Rules = defaults, solo?: Entry) {
    this.venue = venue
    this.localIndex = localIndex
    if (models && (models.length < 2 || models.length > MAX_DRIVERS || !models[localIndex])) throw new RangeError('Invalid lineup')
    const { world } = this
    world.timestep = STEP
    world.numSolverIterations = 8
    world.maxCcdSubsteps = 4
    const { cuboid, roundCuboid } = RAPIER.ColliderDesc
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    const boundary = (shape: RAPIER.ColliderDesc) => world.createCollider(shape.setCollisionGroups(0x0004ffff), fixed)
    this.floor = boundary(cuboid(HALF, 0.2, HALF).setTranslation(0, -0.2, 0).setFriction(0.55))
    // The visible glass ends lower, but a launched robot must stay in the arena.
    for (const sign of [-1, 1]) {
      const wall = sign * (HALF + 0.2)
      boundary(cuboid(HALF + 0.4, 12, 0.2).setTranslation(0, 11.9, wall).setRestitution(0.25))
      boundary(cuboid(0.2, 12, HALF).setTranslation(wall, 11.9, 0).setRestitution(0.25))
    }
    // Cover belongs to the arena. Loose parts and robots both collide with it.
    for (const s of layouts[venue].solids) {
      const shape = s.shape === 'drum' ? RAPIER.ColliderDesc.cylinder(s.h / 2, s.w) : cuboid(s.w, s.h / 2, s.d)
      shape.setTranslation(s.x, s.h / 2, s.z).setRotation({ x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) })
      boundary(shape.setRestitution(s.bounce).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0.2))
    }
    if (models) {
      // A seat keeps its team between fights, but only a team battle uses it.
      const bots = models.map(model => new Robot(world, typeof model === 'string' || rules.mode === 'teams'
        ? model : { ...model, team: -1 }, rules.tuning))
      this.player = bots[localIndex]
      this.combat = new Combat(world, bots, venue, rules)
    } else {
      this.player = new Robot(world, solo)
      const half = BOX_SIZE / 2 - 0.025
      this.home = CRATES.filter(([x, z]) => layouts[venue].solids.every(s => clearance(s, x, z) > 0.9))
      this.crates = this.home.map(() => {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true))
        world.createCollider(roundCuboid(half, half, half, 0.025)
          .setMass(34).setFriction(0.44).setRestitution(0.16), body)
        return body
      })
    }
    this.reset()
  }

  get bot() { return this.player.body }
  get speed() { return this.player.speed }
  get resting() {
    return !this.combat && this.bot.isSleeping() && this.crates.every(body => body.isSleeping())
  }

  reset() {
    if (this.combat) this.combat.reset()
    else {
      const { x, z, yaw } = spawn(0, 2)
      this.player.reset(x, z, yaw)
    }
    this.crates.forEach((body, i) => {
      const [x, z, angle] = this.home[i]
      place(body, x, BOX_SIZE / 2 + 0.002, z, angle)
    })
    this.world.step()
    this.player.sync()
    this.combat?.robots.forEach(bot => bot.sync())
  }

  multiplayer(commands: Drive[]) {
    this.combat!.advance(this.floor, commands)
  }

  // Guests predict local driving and rotor motion. Scoring, damage, and
  // elimination are exclusively applied from host snapshots.
  predict(input: Drive) {
    const robot = this.player
    if (robot.out) return
    robot.spool(input)
    robot.drive(this.world, this.floor, input, true, this.venue)
    this.world.step()
    robot.turnWeapon()
    robot.sync()
  }

  step(input: Drive, opponent?: Drive) {
    if (this.combat) return this.combat.step(this.floor, input, opponent, this.localIndex)
    this.player.drive(this.world, this.floor, input, false, this.venue)
    this.world.step()
    this.player.sync()
  }
}
