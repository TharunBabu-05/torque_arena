import type { Venue } from './venue.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import { Combat } from './combat.ts'
import { HALF, place, Robot, STEP, type Drive, type Model } from './robot.ts'
export { HALF, RADIUS, STEP, TOP_SPEED, neutral, type Drive } from './robot.ts'

export const BOX_SIZE = 0.95
export const CRATES = [
  [-3.95, 1.35, -0.2], [3.65, 0.84, 0.19],
  [-4.9, -4.3, -0.12], [-3.66, -4.58, 0.07], [2.55, -5.25, 0.19],
  [6.4, 5.15, -0.24], [-5.82, 6, 0.39],
]

export class Simulation {
  readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  readonly player: Robot
  readonly combat?: Combat
  readonly crates: RAPIER.RigidBody[] = []
  private readonly floor: RAPIER.Collider

  readonly localIndex: number

  readonly venue: Venue

  constructor(models?: Model[], localIndex = 0, venue: Venue = 'Steel Box') {
    this.venue = venue
    this.localIndex = localIndex
    if (models && (models.length < 2 || models.length > 4 || !models[localIndex])) throw new RangeError('Invalid lineup')
    const { world } = this
    world.timestep = STEP
    world.numSolverIterations = 8
    world.maxCcdSubsteps = 4
    const { cuboid, roundCuboid } = RAPIER.ColliderDesc
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    const boundary = (shape: RAPIER.ColliderDesc) => world.createCollider(shape.setCollisionGroups(0x0004ffff), fixed)
    this.floor = boundary(cuboid(HALF, 0.2, HALF).setTranslation(0, -0.2, 0).setFriction(0.55))
    for (const sign of [-1, 1]) {
      const wall = sign * (HALF + 0.2)
      boundary(cuboid(HALF + 0.4, 3, 0.2).setTranslation(0, 2.9, wall).setRestitution(0.25))
      boundary(cuboid(0.2, 3, HALF).setTranslation(wall, 2.9, 0).setRestitution(0.25))
    }
    if (models) {
      const bots = models.map(model => new Robot(world, model))
      this.player = bots[localIndex]
      this.combat = new Combat(world, bots, venue === 'Garden Yard')
    } else {
      this.player = new Robot(world)
      const half = BOX_SIZE / 2 - 0.025
      this.crates = CRATES.map(() => {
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
    else this.player.reset(0, 5.1, 0)
    this.crates.forEach((body, i) => {
      const [x, z, angle] = CRATES[i]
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
    robot.drive(this.world, this.floor, input, true, this.venue === 'Garden Yard')
    this.world.step()
    robot.angle += robot.omega * STEP
    robot.sync()
  }

  step(input: Drive, opponent?: Drive) {
    if (this.combat) return this.combat.step(this.floor, input, opponent)
    this.player.drive(this.world, this.floor, input, false, this.venue === 'Garden Yard')
    this.world.step()
    this.player.sync()
  }
}
