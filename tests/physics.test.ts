import assert from 'node:assert/strict'
import { test } from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { Simulation, neutral, STEP, HALF, TOP_SPEED, CRATES, RADIUS, type Drive } from '../src/simulation.ts'

await RAPIER.init()

function run(sim: Simulation, frames: number, input: Partial<Drive> = {}) {
  for (let i = 0; i < frames; i++) sim.step({ ...neutral, ...input })
}

test('fixed 60 Hz, CCD, stable idle and reset', () => {
  const sim = new Simulation()
  assert.ok(Math.abs(sim.world.timestep - STEP) < 1e-8)
  assert.ok([sim.bot, ...sim.crates].every(b => b.isCcdEnabled()))
  run(sim, 120)
  assert.ok(sim.speed < 0.02)
  assert.ok(Math.abs(sim.bot.translation().y - RADIUS) < 0.01)
  run(sim, 60, { throttle: 1 })
  sim.reset()
  assert.ok(Math.abs(sim.bot.translation().z - 5.1) < 0.01)
  assert.ok(sim.speed < 0.02)
  sim.world.free()
})

test('accelerates, brakes, reverses and holds a straight line', () => {
  const sim = new Simulation()
  run(sim, 65, { throttle: 1 })
  assert.ok(sim.speed > TOP_SPEED * 0.94 && sim.speed < TOP_SPEED + 0.05, String(sim.speed))
  assert.ok(Math.abs(sim.bot.translation().x) < 0.05)
  run(sim, 45, { brake: true })
  assert.ok(sim.speed < 0.15)
  run(sim, 45, { throttle: -1 })
  assert.ok(sim.bot.linvel().z > 4)
  sim.world.free()
})

test('skid steering pivots right and left and drives in the new direction', () => {
  for (const turn of [1, -1]) {
    const sim = new Simulation()
    run(sim, 30, { turn })
    assert.ok(sim.bot.rotation().y * turn < -0.4)
    assert.ok(sim.speed < 0.1)
    run(sim, 30, { throttle: 1 })
    assert.ok(sim.bot.translation().x * turn > 0.6)
    sim.world.free()
  }
})

test('wheels in midair provide no drive force', () => {
  const sim = new Simulation()
  sim.bot.setTranslation({ x: 0, y: 3, z: 0 }, true)
  run(sim, 1)
  run(sim, 20, { throttle: 1, turn: 1 })
  assert.ok(sim.speed < 0.01 && sim.bot.linvel().y < -2)
  sim.world.free()
})

test('idle bodies sleep and wake on the next drive input', () => {
  const sim = new Simulation()
  run(sim, 300)
  assert.equal(sim.resting, true)
  run(sim, 30, { throttle: 1 })
  assert.ok(!sim.resting && sim.speed > 5)
  sim.world.free()
})

test('contact transfers momentum to loose crates, reset restores the layout', () => {
  const sim = new Simulation()
  sim.crates[0].setTranslation({ x: 0, y: 0.48, z: 1 }, true)
  run(sim, 65, { throttle: 1 })
  assert.ok(sim.crates[0].translation().z < 0)
  sim.reset()
  assert.ok(Math.abs(sim.crates[0].translation().x - CRATES[0][0]) < 0.01)
  sim.world.free()
})

test('wall contains full speed impacts and allows reversing away', () => {
  const sim = new Simulation()
  for (let i = 0; i < 210; i++) {
    run(sim, 1, { throttle: 1 })
    assert.ok(sim.bot.translation().z > -HALF + 0.65)
  }
  assert.ok(sim.bot.translation().z < -HALF + 0.8)
  run(sim, 40, { throttle: -1 })
  assert.ok(sim.bot.translation().z > -HALF + 1.6)
  sim.world.free()
})
