import { test } from 'node:test'
import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { neutral, Simulation } from '../src/simulation.ts'
import { defaults, hillAt, HILL_PERIOD } from '../src/rules.ts'
import { clearance, layouts, venues } from '../src/venue.ts'
import { Replica, snapshot } from '../src/net/state.ts'
import { roster } from '../src/robot.ts'

await RAPIER.init()

test('charging requires contact and respects the room power setting', () => {
  for (const charge of [0, 1, 2]) {
    const sim = new Simulation(['Chopper', 'Chopper'], 0, 'Orbital Relay', { ...defaults, charge })
    const [pad, plain] = sim.combat!.robots
    const { x, z } = layouts['Orbital Relay'].zones[0]
    pad.repair(x, z, 0)
    for (let i = 0; i < 120; i++) sim.multiplayer([neutral, neutral])
    if (!charge) assert.equal(pad.power + plain.power, 0)
    else {
      assert.ok(pad.power > plain.power * 2.8 && pad.power <= plain.power * 3.01)
      pad.body.setTranslation({ x, y: 3, z }, true)
      pad.sync()
      sim.multiplayer([neutral, neutral])
      const before = pad.power - plain.power
      for (let i = 0; i < 12; i++) sim.multiplayer([neutral, neutral])
      assert.ok(Math.abs(pad.power - plain.power - before) < 1e-6)
    }
    sim.world.free()
  }
})

test('all four belts follow their marked direction and the brake resists the belt', () => {
  for (const { x, z, yaw } of layouts['Tidal Mill'].zones) {
    for (const brake of [false, true]) {
      const sim = new Simulation(['Chopper', 'Roller'], 0, 'Tidal Mill')
      sim.player.repair(x, z, yaw)
      sim.combat!.robots[1].repair(12, 12, 0)
      for (let i = 0; i < 48; i++) sim.multiplayer([{ ...neutral, brake }, neutral])
      const p = sim.player.position
      const along = -(p.x - x) * Math.sin(yaw) - (p.z - z) * Math.cos(yaw)
      assert.ok(brake ? Math.abs(along) < .1 : along > 1.2, 'belt displacement ' + along)
      sim.world.free()
    }
  }
})

test('the moving objective relocates exactly on the next tick and awards the right driver', () => {
  const sim = new Simulation(['Chopper', 'Roller'], 0, 'Steel Box', { ...defaults, mode:'moving', goal:0 })
  const m = sim.combat!
  const [center, north] = m.robots
  center.repair(0, 0, 0)
  north.repair(0, -7, 0)
  m.tick = HILL_PERIOD - 1
  sim.multiplayer([neutral, neutral])
  assert.equal(center.hill, 1 / 60)
  assert.equal(north.hill, 0)
  north.hill = 30 - 1 / 60 - 1e-12
  sim.multiplayer([neutral, neutral])
  assert.equal(center.hill, 1 / 60)
  assert.deepEqual(m.result?.winners, [1])
  assert.equal(m.result?.scores[0][1], 30)
  assert.equal(m.result?.reason, 'Target reached')
  sim.world.free()
  for (const venue of venues) for (let i = 0; i < 5; i++) {
    const { x, z } = hillAt('moving', i * HILL_PERIOD + 1)
    assert.ok(layouts[venue].solids.every(s => clearance(s, x, z) > 1.1), venue)
  }
})

test('drivers who left cannot win a team fight even with the highest damage', () => {
  const sim = new Simulation(roster.slice(0, 4).map((model,i) => ({model, team:i % 2})), 0, 'Tidal Mill', { ...defaults, mode:'teams' })
  const m = sim.combat!
  m.robots[2].damage = 500
  for (const slot of [2, 1, 3]) m.forfeit(slot)
  assert.deepEqual(m.result!.winners, [0])
  assert.equal(m.result!.winner, m.robots[0])
  sim.world.free()
})

test('starting lights can advance during tick zero and stale snapshots cannot rewind a fight', () => {
  const sim = new Simulation(['Roller','Chopper'], 1)
  const rep = new Replica()
  const frame = snapshot(sim.combat!,0)
  assert.ok(rep.receive(sim,frame,0,0))
  assert.ok(rep.receive(sim,frame,0,150))
  assert.ok(rep.receive(sim,{...frame,tick:3},0,300))
  assert.equal(rep.receive(sim,frame,0,350),false)
  rep.display(sim,360)
  assert.equal(sim.combat!.tick,3)
  sim.world.free()
})
