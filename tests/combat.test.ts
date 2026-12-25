import assert from 'node:assert/strict'
import { test } from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { Simulation, neutral, type Drive } from '../src/simulation.ts'
import { COUNT_OUT, ROUND, hazards } from '../src/combat.ts'
import { HALF, STEP, roster as all, specs, spins, type Model } from '../src/robot.ts'
import { Sweep } from '../src/weapons.ts'

await RAPIER.init()
const roster = all.filter(model => spins(specs[model].kind))

function round(player: Model = 'Chopper', rival: Model = 'Roller') {
  const sim = new Simulation([player, rival])
  const combat = sim.combat!
  const [a, b] = combat.robots
  function run(n: number, drive: Partial<Drive> = {}, cpu: Partial<Drive> = {}) {
    for (let i = 0; i < n; i++) sim.step({ ...neutral, ...drive }, { ...neutral, ...cpu })
  }
  return { sim, combat, a, b, run }
}

test('each weapon stores rotational energy, reaches full speed and coasts down', () => {
  for (const model of roster) {
    const { sim, a, run } = round(model)
    assert.equal(a.wheels.length, a.spec.drive)
    assert.equal(a.energy, 0)
    run(30)
    assert.ok(a.omega > 0 && a.omega < a.spec.max)
    assert.equal(a.energy, 0.5 * a.spec.inertia * a.omega ** 2)
    run(240)
    assert.equal(a.omega, a.spec.max)
    run(260, { weapon: false })
    assert.equal(a.omega, 0)
    sim.world.free()
  }
})

test('a rotating bar can connect between two clear endpoint poses', () => {
  const { sim, a, b } = round('Sweeper')
  a.reset(0, 0, 0)
  b.reset(0, -2.57, 0)
  a.omega = a.spec.max
  a.angle = (Math.PI - a.omega * STEP) / 2
  const cutter = new Sweep(a)
  const target = new Sweep(b)
  cutter.save()
  target.save()
  assert.ok(1.02 + Math.sin(a.angle) * a.spec.radius + 0.07 < 2.57 - 0.74)
  assert.ok(1.02 + Math.sin(a.angle + a.omega * STEP) * a.spec.radius + 0.07 < 2.57 - 0.74)
  assert.equal(cutter.find(target)?.part, 'armor')
  b.reset(0, -3.2, 0)
  target.save()
  assert.equal(cutter.find(target), undefined)
  sim.world.free()
})

test('energy transfers to recoil, target impulse, damage and spinner slowdown', () => {
  for (const model of roster) {
    const { sim, a, b, run } = round(model)
    a.reset(0, 0, 0)
    b.reset(0, -1.76, 0)
    a.omega = a.spec.max
    const energy = a.energy
    run(1)
    assert.equal(a.hits, 1, model)
    assert.ok(a.energy < energy * 0.1)
    assert.ok(b.hull < 100)
    assert.ok(a.body.linvel().z > 0 && b.body.linvel().z < 0)
    if (a.spec.lift > 0.5) assert.ok(b.body.linvel().y > 1)
    run(15)
    assert.equal(a.hits, 1)
    sim.world.free()
  }
})

test('detached armor, wheel and weapon become debris and reset restores the machine', () => {
  const { sim, a, b, combat, run } = round()
  for (const part of ['armor', 'wheel', 'weapon'] as const) {
    for (let n = 0; n < 4; n++) combat.damage(a, { part, local: new Vector3(), index: 0 }, 20, b)
  }
  assert.deepEqual([a.weapon, a.armor[0], a.tires[0]], [0, 0, 0])
  assert.equal(a.wheels[0].isEnabled(), false)
  assert.equal(combat.fragments.length, 3)
  assert.ok(combat.fragments.every(f => f.body.isCcdEnabled()))
  run(10)
  assert.equal(a.omega, 0)
  sim.reset()
  assert.ok(a.wheels[0].isEnabled())
  assert.deepEqual([a.weapon, a.armor[0], a.tires[0], a.hull], [100, 100, 100, 100])
  assert.equal(combat.fragments.length + combat.impacts.length + combat.tick, 0)
  sim.world.free()
})

test('parking is legal, involuntary movement does not interrupt a 600-tick count', () => {
  const { sim, a, b, combat, run } = round()
  run(COUNT_OUT + 1)
  assert.equal(Boolean(combat.result), false)
  a.hull = 0
  run(COUNT_OUT - 1)
  assert.equal(Boolean(combat.result), false)
  a.body.applyImpulse({ x: 200, y: 0, z: 0 }, true)
  run(1)
  assert.equal(combat.result?.reason, 'Knockout')
  assert.equal(combat.result?.winner, b)
  const tick = combat.tick
  run(20)
  assert.equal(combat.tick, tick)
  sim.world.free()
})

test('Buzzsaw recovers and cancels the count, Chopper stays inverted', () => {
  for (const model of ['Buzzsaw', 'Chopper'] as const) {
    const { sim, a, run, combat } = round(model)
    a.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true)
    a.body.setTranslation({ x: 0, y: 0.31, z: 3 }, true)
    a.sync()
    run(120)
    assert.ok(a.inverted && a.immobilized > 100)
    run(125, { right: true })
    if (model === 'Buzzsaw') {
      assert.ok(a.normal.y > 0.9)
      assert.equal(a.immobilized, 0)
    } else {
      run(COUNT_OUT)
      assert.equal(combat.result?.reason, 'Knockout')
    }
    sim.world.free()
  }
})

test('clock expires at three minutes and the 5/3/3 scorecard decides', () => {
  const { sim, a, b, combat, run } = round()
  assert.equal(ROUND * STEP, 180)
  a.damage = 100
  b.aggression = 2
  b.control = 4
  run(ROUND - 1)
  assert.equal(Boolean(combat.result), false)
  run(1)
  assert.equal(combat.result?.reason, 'Decision')
  assert.equal(combat.result?.winner, b)
  assert.deepEqual(combat.result?.scores, [[5, 0], [0, 3], [0, 3]])
  sim.world.free()
})

test('each hazard hurts only during its active window', () => {
  for (const h of hazards) {
    const { sim, combat, a, run } = round()
    a.reset(h.x, h.z, 0)
    combat.tick = 490 - h.offset
    run(1)
    assert.equal(a.hull, 100)
    combat.tick = 599 - h.offset
    run(1)
    assert.ok(a.hull < 100, h.kind)
    sim.world.free()
  }
})

test('a fully spun Roller leans on one drive wheel during a fast pivot', () => {
  const { sim, a, run } = round('Roller')
  run(180)
  let leaning = false
  for (let i = 0; i < 120; i++) {
    run(1, { turn: 1 })
    if (a.grounded === 1 && a.normal.y < 0.998) leaning = true
  }
  assert.ok(leaning && !a.inverted)
  sim.world.free()
})

test('striking the wall spends rotor energy and pushes the chassis back', () => {
  const { sim, a, run } = round('Sweeper')
  a.reset(0, -HALF + 1.75, 0)
  a.omega = a.spec.max
  run(1)
  assert.ok(a.weapon < 100 && a.omega < a.spec.max / 2)
  assert.ok(a.body.linvel().z > 1)
  assert.equal(a.hits, 0)
  sim.world.free()
})

test('computer drives into range and makes a real weapon hit', () => {
  const { sim, b, a } = round()
  for (let i = 0; i < 275; i++) sim.step(neutral)
  assert.ok(b.hits > 0 && a.hull < 100)
  sim.world.free()
})
