import assert from 'node:assert/strict'
import { test } from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { RESPAWN } from '../src/combat.ts'
import { kits, randomLook, stock, validLook } from '../src/looks.ts'
import { decode, encode } from '../src/net/codec.ts'
import { tidy, validDrive, validLineup, validProfile } from '../src/net/packets.ts'
import { Replica, snapshot, validFrame } from '../src/net/state.ts'
import { roster, specs, type Entry, type Model } from '../src/robot.ts'
import { choices, defaults, modes, validRules, type Rules } from '../src/rules.ts'
import { HALF, neutral, Simulation } from '../src/simulation.ts'
import { clearance, ground, layouts, spawn, venues, type Venue } from '../src/venue.ts'

await RAPIER.init()

const forward = { ...neutral, throttle: 1 }
const fight = (models: (Model | Entry)[], rules: Partial<Rules> = {}, venue: Venue = 'Steel Box') => {
  const sim = new Simulation(models, 0, venue, { ...defaults, traps: false, ...rules })
  return { sim, match: sim.combat!, bots: sim.combat!.robots }
}
const run = (sim: Simulation, ticks: number, commands = sim.combat!.robots.map(() => neutral)) => {
  for (let i = 0; i < ticks && !sim.combat!.result; i++) sim.multiplayer(commands)
}
const place = (sim: Simulation, i: number, x: number, z: number, yaw = 0) => {
  const bot = sim.combat!.robots[i]
  bot.repair(x, z, yaw)
  return bot
}
// A robot at the center facing north with a rival two meters ahead.
function charged(model: Model, rival: Model = 'Roller', gap = 2) {
  const { sim, match, bots } = fight([model, rival])
  const user = place(sim, 0, 0, 0), target = place(sim, 1, 0, -gap, Math.PI)
  for (const bot of bots) bot.weapon = 0
  run(sim, 5)
  user.weapon = 100
  user.power = 100
  const fire = () => sim.multiplayer([{ ...neutral, power: true }, neutral])
  return { sim, match, user, target, fire }
}

test('ten robots differ in weapon and power, and every one stays controllable', () => {
  assert.equal(roster.length, 10)
  assert.equal(new Set(roster.map(m => specs[m].kind)).size, 10)
  assert.equal(new Set(roster.map(m => specs[m].power)).size, 10)
  for (const model of roster) {
    const { sim, bots } = fight([model, 'Roller'])
    place(sim, 1, 12, 12)
    place(sim, 0, 0, 5)
    run(sim, 60, [forward, neutral])
    assert.ok(bots[0].position.z < 1.5, model + ' drives forward')
    assert.ok(bots[0].normal.y > .8, model + ' stays level')
    place(sim, 0, 0, 0)
    run(sim, 25, [{ ...neutral, turn: 1 }, neutral])
    assert.ok(bots[0].forward.x > .5, model + ' turns right')
    sim.world.free()
  }
})

test('power follows match time, charges faster late, and obeys the host setting', () => {
  const gain = (charge: number, late: boolean) => {
    const { sim, match, bots } = fight(['Chopper', 'Roller'], { charge })
    if (late) match.tick = match.limit - 700
    run(sim, 480)
    const { power } = bots[0]
    sim.world.free()
    return power
  }
  const early = gain(1, false)
  assert.ok(early > 39 && early < 43)
  assert.ok(gain(1, true) > early * 1.85)
  assert.ok(gain(2, false) > early * 1.95)
  assert.equal(gain(0, true), 0)
  const { sim, match, bots } = fight(['Chopper', 'Roller'])
  bots[0].power = 99
  sim.multiplayer([{ ...neutral, power: true }, neutral])
  assert.equal(match.moments.length, 0)
  run(sim, 30)
  sim.multiplayer([{ ...neutral, power: true }, neutral])
  assert.deepEqual(match.moments.map(m => [m.kind, m.id]), [['power', 0]])
  assert.ok(bots[0].power < 1 && bots[0].active > 0)
  // Holding the button does not restart a running power.
  run(sim, 20, [{ ...neutral, power: true }, neutral])
  assert.equal(match.moments.length, 1)
  sim.world.free()
})

test('each of the ten powers has its own effect', () => {
  const effects: Record<Model, () => void> = {
    Sweeper: () => {
      const c = charged('Sweeper', 'Roller', 9)
      run(c.sim, 240); const normal = c.user.omega
      c.fire(); run(c.sim, 60)
      assert.ok(c.user.omega > normal * 1.25)
    },
    Roller: () => {
      const top = (power: boolean) => {
        const c = charged('Roller', 'Chopper', 13)
        c.user.repair(0, 12, 0); c.user.power = 100
        for (let i = 0; i < 75; i++) c.sim.multiplayer([{ ...forward, power }, neutral])
        return c.user.speed
      }
      assert.ok(top(true) > top(false) * 1.3)
    },
    Chopper: () => {
      const lift = (power: boolean) => {
        const c = charged('Chopper', 'Bulwark', 5)
        c.user.omega = specs.Chopper.max
        if (power) c.fire()
        let high = 0
        for (let i = 0; i < 100; i++) { c.sim.multiplayer([forward, neutral]); high = Math.max(high, c.target.position.y) }
        return high
      }
      assert.ok(lift(true) > lift(false) * 1.2)
    },
    Buzzsaw: () => {
      const hits = (power: boolean) => {
        const c = charged('Buzzsaw', 'Bulwark', 3)
        c.user.omega = specs.Buzzsaw.max
        if (power) c.fire()
        run(c.sim, 200, [forward, forward])
        return c.user.hits
      }
      assert.ok(hits(true) > hits(false))
    },
    Flipjack: () => {
      const c = charged('Flipjack', 'Roller', 4)
      const hull = c.target.damage + c.target.hull
      c.fire(); run(c.sim, 12)
      assert.ok(c.user.position.y > .6)
      run(c.sim, 90)
      assert.ok(c.match.moments.some(m => m.kind === 'slam'))
      assert.ok(c.user.damage > 0 && c.target.hull < hull)
    },
    Warhammer: () => {
      const c = charged('Warhammer', 'Roller', 3.5)
      c.fire(); run(c.sim, 10)
      assert.ok(c.user.damage > 5 && c.target.position.z < -3.6)
    },
    Scorch: () => {
      const c = charged('Scorch', 'Roller', 2.4)
      c.target.repair(2.2, 0, 0); c.target.weapon = 0
      c.fire(); run(c.sim, 200)
      assert.ok(c.match.impacts.filter(i => i.kind === 'fire').length >= 6)
    },
    Mantis: () => {
      const c = charged('Mantis', 'Roller', 7)
      c.fire(); run(c.sim, 50)
      assert.ok(c.target.position.distanceTo(c.user.position) < 4)
      const miss = charged('Mantis', 'Roller', 7)
      miss.target.repair(0, 7, 0)
      miss.fire()
      assert.ok(miss.user.power >= 70)
    },
    Bulwark: () => {
      const hurt = (power: boolean) => {
        const c = charged('Bulwark', 'Chopper', 6)
        if (power) c.fire()
        c.match.damage(c.user, { part: 'armor', index: 0, local: c.user.normal.clone() }, 40, c.target)
        return c.target.damage
      }
      assert.ok(hurt(true) < hurt(false) * .3)
    },
    Cyclone: () => {
      const c = charged('Cyclone', 'Buzzsaw', 4)
      c.target.weapon = 100
      run(c.sim, 90)
      const spinning = c.target.omega
      c.fire(); run(c.sim, 60)
      assert.ok(spinning > 100 && c.target.jam > 0 && c.target.omega < 10)
      run(c.sim, 260)
      assert.ok(c.target.omega > 100)
    },
  }
  for (const model of roster) effects[model]()
})

test('six larger arenas keep starts and cover clear, and their floors act on robots', () => {
  assert.equal(venues.length, 6)
  assert.ok(HALF * 2 >= 28)
  for (const venue of venues) {
    for (const count of [2, 8]) for (let i = 0; i < count; i++) {
      const { x, z } = spawn(i, count)
      for (const s of layouts[venue].solids) assert.ok(clearance(s, x, z) > 1.1, `${venue} start ${i} clear of cover`)
      for (const t of layouts[venue].traps) assert.ok(Math.hypot(t.x - x, t.z - z) > 1.3, `${venue} start ${i} clear of traps`)
      assert.notEqual(ground(venue, x, z)?.kind, 'lava')
    }
  }
  const lava = layouts['Molten Foundry'].zones.find(z => z.kind === 'lava')!
  const burn = fight(['Chopper', 'Scorch'], {}, 'Molten Foundry')
  place(burn.sim, 0, lava.x, lava.z)
  run(burn.sim, 120)
  assert.ok(burn.bots[0].tires.some(hp => hp < 100))
  place(burn.sim, 0, 0, 10)
  place(burn.sim, 1, lava.x, lava.z)
  run(burn.sim, 120)
  assert.ok(burn.bots[1].tires.every(hp => hp === 100))

  const coast = (venue: Venue) => {
    const { sim, bots } = fight(['Chopper', 'Roller'], {}, venue)
    place(sim, 1, 12, 12)
    place(sim, 0, 0, 0, Math.PI / 2)
    bots[0].body.setLinvel({ x: 0, y: 0, z: 4 }, true)
    run(sim, 12)
    return Math.abs(bots[0].body.linvel().z)
  }
  assert.ok(coast('Frost Dock') > coast('Steel Box') + 1)

  const pad = layouts['Neon Circuit'].zones.find(z => z.kind === 'boost')!
  const neon = fight(['Chopper', 'Roller'], {}, 'Neon Circuit')
  place(neon.sim, 0, pad.x + Math.sin(pad.yaw) * 2, pad.z + Math.cos(pad.yaw) * 2, pad.yaw)
  neon.bots[0].body.setLinvel({ x: -Math.sin(pad.yaw) * 8, y: 0, z: -Math.cos(pad.yaw) * 8 }, true)
  let top = 0
  for (let i = 0; i < 30; i++) { run(neon.sim, 1, [forward, neutral]); top = Math.max(top, neon.bots[0].speed) }
  assert.ok(top > specs.Chopper.speed * 1.3, 'boost pad reached ' + top)

  for (const venue of venues) {
    const [solid] = layouts[venue].solids
    if (!solid) continue
    const { sim, bots } = fight(['Bulwark', 'Roller'], {}, venue)
    place(sim, 1, spawn(4, 8).x, spawn(4, 8).z)
    const yaw = Math.atan2(solid.x, solid.z) + Math.PI
    const start = Math.hypot(solid.x, solid.z) - solid.w - solid.d - 2
    place(sim, 0, Math.sin(yaw + Math.PI) * start, Math.cos(yaw + Math.PI) * start, yaw)
    run(sim, 180, [forward, neutral])
    assert.ok(clearance(solid, bots[0].position.x, bots[0].position.z) > .2, venue + ' cover is solid')
  }
})

test('Cyclone settles flat instead of rolling on its rim', () => {
  for (const roll of [80, 100, 260]) {
    const { sim, bots } = fight(['Cyclone', 'Roller'])
    const [bot] = bots
    place(sim, 1, 12, 12)
    place(sim, 0, 0, 0)
    bot.omega = specs.Cyclone.max
    const a = roll * Math.PI / 360
    bot.body.setTranslation({ x: 0, y: 1.05, z: 0 }, true)
    bot.body.setRotation({ x: 0, y: 0, z: Math.sin(a), w: Math.cos(a) }, true)
    bot.body.setLinvel({ x: 3, y: 0, z: 0 }, true)
    run(sim, 110)
    assert.ok(Math.abs(bot.normal.y) > .9, roll + ' degrees left it at ' + bot.normal.y)
    assert.ok(bot.immobilized < 60)
    sim.world.free()
  }
})

test('team fights spare allies unless friendly fire is on, and a whole team wins', () => {
  const crew: Entry[] = ['Buzzsaw', 'Roller', 'Chopper', 'Bulwark'].map((model, i) => ({ model: model as Model, team: i % 2 }))
  for (const friendly of [false, true]) {
    const { sim, match, bots } = fight(crew, { mode: 'teams', friendly })
    place(sim, 1, 11, 11); place(sim, 3, -11, 11)
    place(sim, 0, 0, 2); place(sim, 2, 0, -1, Math.PI / 2)
    bots[0].omega = specs.Buzzsaw.max
    run(sim, 60, [forward, neutral, neutral, neutral])
    assert.equal(bots[0].damage + bots[0].hits > 0, friendly)
    match.forfeit(1)
    assert.equal(match.result, null)
    match.forfeit(3)
    assert.deepEqual(match.result!.winners, [0, 2])
    sim.world.free()
  }
})

test('deathmatch rebuilds knocked-out robots, credits the attacker and stops at the target', () => {
  const { sim, match, bots } = fight(['Chopper', 'Roller', 'Mantis'], { mode: 'deathmatch', goal: 0 })
  bots[1].power = 60
  for (let n = 1; n <= 5; n++) {
    match.detach(bots[1], 'wheel', 0)
    bots[1].tires[0] = 0
    bots[1].hull = 0
    bots[1].foe = 0
    bots[1].foeTick = match.tick
    bots[1].immobilized = match.countOut - 1
    sim.multiplayer([neutral, neutral, neutral])
    assert.ok(bots[1].out)
    assert.equal(bots[0].kos, n)
    if (n === 5) break
    run(sim, RESPAWN)
    assert.ok(!bots[1].out && bots[1].hull === 100 && bots[1].tires[0] === 100)
    assert.equal(match.fragments.length, 0)
    assert.equal(bots[1].life, n)
    assert.ok(bots[1].power >= 60)
  }
  assert.equal(match.result!.reason, 'Target reached')
  assert.equal(match.result!.winner, bots[0])
  sim.world.free()
})

test('the hill scores time inside the circle and splits it between rivals', () => {
  const { sim, bots } = fight(['Chopper', 'Roller', 'Mantis'], { mode: 'hill' })
  place(sim, 0, 0, 0)
  run(sim, 120)
  assert.ok(Math.abs(bots[0].hill - 2) < .05 && bots[1].hill === 0)
  place(sim, 1, 2.2, 0, Math.PI / 2)
  bots[0].weapon = bots[1].weapon = 0
  run(sim, 120)
  assert.ok(Math.abs(bots[0].hill - 3) < .1 && Math.abs(bots[1].hill - 1) < .1)
  sim.world.free()
})

test('host rules reach the fight: length, damage, traps and tuning kits', () => {
  assert.equal(fight(['Chopper', 'Roller'], { minutes: 1 }).match.limit, 3600)
  const dealt = (damage: number) => {
    const { match, bots } = fight(['Chopper', 'Roller'], { damage })
    match.damage(bots[1], { part: 'armor', index: 0, local: bots[1].normal.clone() }, 10, bots[0])
    return bots[0].damage
  }
  assert.ok(Math.abs(dealt(2) - dealt(1) * 2) < .1)
  const [trap] = layouts['Steel Box'].traps
  for (const traps of [true, false]) {
    const { sim, bots } = fight(['Bulwark', 'Roller'], { traps })
    place(sim, 0, trap.x, trap.z)
    run(sim, 400)
    assert.equal(bots[0].hull + bots[0].armor[0] + bots[0].armor[1] + bots[0].tires.reduce((a, b) => a + b) < 700, traps)
  }
  const kit = kits.findIndex(k => k.speed > 1)
  const tuned = (tuning: boolean) => fight([{ model: 'Chopper', look: { ...stock(), kit } }, 'Roller'], { tuning }).bots[0].tune
  assert.equal(tuned(true), kits[kit])
  assert.equal(tuned(false), kits[0])
  for (const mode of modes) assert.ok(validRules({ ...defaults, mode }))
  for (const bad of [null, {}, { ...defaults, minutes: 999 }, { ...defaults, damage: 100 }, { ...defaults, cpus: 8 }, { ...defaults, traps: 1 }, { ...defaults, mode: 'x' }])
    assert.equal(validRules(bad), false)
  assert.ok(choices.cpus.includes(7))
})

test('eight-robot frames survive the binary packet and damaged packets are refused', () => {
  const lineup = roster.slice(2).map((model, i) => ({ model, look: randomLook(i), team: i % 2 }))
  const rules = { ...defaults, mode: 'deathmatch' as const, minutes: 2, traps: true, charge: 2 }
  const host = new Simulation(lineup, 0, 'Molten Foundry', rules), guest = new Simulation(lineup, 3, 'Molten Foundry', rules)
  const match = host.combat!, replica = new Replica()
  let hits = 0, seen = 0, size = 0, last = new ArrayBuffer(0)
  while (!match.result) {
    host.multiplayer(match.robots.map((_, i) => match.auto(i)))
    if (match.tick % 3 && !match.result) continue
    const frame = snapshot(match, hits, seen)
    hits = match.impacts.length
    seen = match.moments.length
    last = encode(frame, match.tick, 0)
    size = Math.max(size, last.byteLength)
    const packet = decode(last)!
    assert.ok(validFrame(packet.frame, guest), 'tick ' + match.tick)
    replica.receive(guest, packet.frame, packet.ack, match.tick * 1000 / 60)
    replica.display(guest, match.tick * 1000 / 60 + 200)
  }
  const copy = guest.combat!
  assert.ok(match.moments.some(m => m.kind === 'spawn') && match.moments.some(m => m.kind === 'power'))
  assert.deepEqual(copy.moments, match.moments)
  assert.equal(copy.impacts.length, match.impacts.length)
  assert.deepEqual(copy.robots.map(r => [r.kos, r.falls, r.life, r.out]), match.robots.map(r => [r.kos, r.falls, r.life, r.out]))
  assert.deepEqual(copy.fragments.map(f => f.serial).sort(), match.fragments.map(f => f.serial).sort())
  assert.deepEqual(copy.result!.winners, match.result!.winners)
  assert.ok(size < 4000, 'largest frame ' + size)

  const other = new Simulation(lineup, 3, 'Molten Foundry', rules)
  const accepted = (data: ArrayBuffer) => { const p = decode(data); return !!p && validFrame(p.frame, other) }
  assert.ok(accepted(last))
  for (let n = 0; n < last.byteLength; n += 3) assert.equal(accepted(last.slice(0, n)), false)
  for (let n = 0; n < 400; n++) accepted(crypto.getRandomValues(new Uint8Array(n * 4)).buffer)
  // The same frame for a room with fewer robots must not be applied.
  assert.equal(validFrame(decode(last)!.frame, new Simulation(['Chopper', 'Roller'])), false)
})

test('room messages from other players are checked before use', () => {
  const look = stock(), drive = { ...neutral, weapon: true, right: false, power: false }
  assert.ok(validDrive(drive))
  for (const bad of [null, {}, { ...drive, throttle: 5 }, { ...drive, turn: NaN }, { ...drive, power: 'yes' }, { ...drive, throttle: '1' }])
    assert.ok(!validDrive(bad as never))
  assert.ok(validProfile({ name: 'A', model: 'Mantis', look }))
  for (const bad of [null, { model: 'Tank', look }, { model: 'Mantis' }, { model: 'Mantis', look: { ...look, paint: 99 } }, { model: 'Mantis', look: { ...look, number: 1.5 } }])
    assert.ok(!validProfile(bad as never))
  for (let i = 0; i < 100; i++) assert.ok(validLook(randomLook(i % 8)))
  const seat = { name: 'A', model: 'Mantis' as const, look, team: 0, cpu: false }
  assert.ok(validLineup(Array(8).fill(seat)))
  assert.ok(!validLineup(Array(9).fill(seat)) && !validLineup([seat]) && !validLineup([seat, { ...seat, team: 4 }]))
  assert.equal(tidy('  a\u202eb\n\tc  ', 20), 'a b c')
  assert.equal(tidy('x'.repeat(500), 120).length, 120)
  assert.equal(tidy({}, 10), '')
})
