import { clamp, HALF, neutral, type Drive, type Robot } from './robot.ts'
import { clearance, ground, type Layout, type Venue } from './venue.ts'

const pace = [0.62, 0.77, 0.94]
const aim = [1.1, 1.8, 2.5]

// The computer uses the same drive inputs and weapon limits as the player.
export class Driver {
  private backOff = 0
  private stuck = 0
  private side = 1
  private target?: Robot
  private hold = 0
  private patience = 0
  private readonly skill: number

  constructor(skill = 1) { this.skill = skill }

  private choose(bot: Robot, rivals: Robot[]) {
    if (this.target && !this.target.out && this.hold-- > 0 && rivals.includes(this.target)) return this.target
    let best = Infinity
    this.target = undefined
    for (const rival of rivals) {
      if (rival.out) continue
      // Prefer close and weakened robots, and stay with a target for a while.
      const cost = rival.position.distanceTo(bot.position) + rival.hull * 0.02 + (rival.immobilized > 75 ? 20 : 0)
      if (cost < best) { best = cost; this.target = rival }
    }
    this.hold = 100
    return this.target
  }

  input(bot: Robot, rivals: Robot[], venue: Venue, layout: Layout, hill?: { x: number; z: number }): Drive {
    if (!bot.powered) return neutral
    const opponent = this.choose(bot, rivals)
    if (!opponent && !hill) return { ...neutral, brake: true, right: true }
    const parked = !!opponent && opponent.immobilized > 75
    const center = hill ? Math.hypot(bot.position.x - hill.x, bot.position.z - hill.z) : 0
    // Return to the hill unless a rival is already within reach.
    const seek = hill && (center > 2 || !opponent) && (!opponent || opponent.position.distanceTo(bot.position) > 2.6)
    if (parked && !seek) return { ...neutral, brake: true, right: true, weapon: rivals.length > 1, power: false }
    const delta = seek || !opponent
      ? bot.position.clone().set(hill!.x - bot.position.x, 0, hill!.z - bot.position.z)
      : opponent.position.clone().sub(bot.position)
    if (seek && center < 1.1) return { ...neutral, brake: true, right: true, weapon: true }
    const distance = delta.length()
    let angle = Math.atan2(delta.dot(bot.right), delta.dot(bot.forward))
    const trapped = bot.speed < 0.65 && Math.abs(angle) < 0.65 && !bot.grip
    this.stuck = trapped ? this.stuck + 1 : 0
    if (this.stuck > 47 || (!this.backOff && bot.cooldown > 9 && distance < 2.8 && bot.spec.kind !== 'claw' && bot.spec.kind !== 'flame')) {
      this.backOff = 32
      this.stuck = 0
      this.side *= -1
    }
    if (this.backOff > 0) {
      this.backOff--
      return { throttle: -0.76, turn: 0.37 * this.side, brake: false, right: true }
    }
    angle = this.avoid(bot, distance, angle, venue, layout)
    const turn = clamp(angle * aim[this.skill] + 0.14 * bot.body.angvel().y, 1)
    const throttle = Math.abs(angle) > 1.03 ? 0 : distance > 3.2 ? pace[this.skill] : pace[this.skill] * 0.77
    return { throttle, turn, brake: false, right: true, weapon: true, power: this.release(bot, distance, angle) }
  }

  // Look along the intended path and steer around cover and lava.
  private avoid(bot: Robot, distance: number, angle: number, venue: Venue, layout: Layout) {
    if (!layout.solids.length && !layout.zones.some(z => z.kind === 'lava')) return angle
    const heading = Math.atan2(bot.forward.x, bot.forward.z)
    const blocked = (offset: number) => {
      const x = Math.sin(heading - offset), z = Math.cos(heading - offset)
      for (let d = 0.7; d < Math.min(distance - 0.6, 3.4); d += 0.55) {
        const px = bot.position.x + x * d, pz = bot.position.z + z * d
        if (Math.max(Math.abs(px), Math.abs(pz)) > HALF - 0.8) return true
        if (layout.solids.some(s => clearance(s, px, pz) < 0.72)) return true
        if (bot.spec.kind !== 'flame' && ground(venue, px, pz)?.kind === 'lava') return true
      }
      return false
    }
    if (!blocked(angle)) return angle
    for (const step of [0.4, 0.8, 1.2, 1.7]) {
      for (const sign of [this.side, -this.side]) {
        if (!blocked(angle + step * sign)) return angle + step * sign
      }
    }
    return angle
  }

  private release(bot: Robot, distance: number, angle: number) {
    if (bot.power < 100 || !this.skill) return false
    // Easy drivers never use it. Others wait for a sensible moment.
    if (++this.patience < (this.skill === 2 ? 12 : 90)) return false
    const near: Record<string, number> = { bar: 3.5, drum: 8, blade: 4, disc: 2.6, flipper: 4, hammer: 3.6, flame: 2.6, claw: 8, ram: 4, shell: 4.4 }
    if (distance > near[bot.spec.kind] || (Math.abs(angle) > 0.5 && !['hammer', 'flame', 'shell'].includes(bot.spec.kind))) return false
    this.patience = 0
    return true
  }
}
