import assert from 'node:assert/strict'
import { test } from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { ROUND, COUNT_OUT } from '../src/combat.ts'
import { Simulation, neutral } from '../src/simulation.ts'
import { roster as all } from '../src/robot.ts'
import { decode, encode } from '../src/net/codec.ts'
import { Replica, snapshot, validFrame, type Frame } from '../src/net/state.ts'

await RAPIER.init()

const roster = all.slice(0, 4), eight = all.slice(0, 8)
const forward = { ...neutral, throttle: 1 }
const idle = roster.map(() => neutral)
// Send every frame through the binary packet used by a real room.
const wire = (f: Frame): Frame => decode(encode(f, 0, 0))!.frame

test('two to eight independently controlled robots spawn facing center and reset after a forfeit', () => {
  assert.throws(() => new Simulation(['Chopper']), RangeError)
  assert.throws(() => new Simulation([...eight, 'Roller']), RangeError)
  for (const count of [2, 3, 4, 8]) {
    const sim = new Simulation(eight.slice(0, count), count - 1)
    const match = sim.combat!
    assert.equal(sim.player, match.robots[count - 1])
    const start = match.robots.map(r => r.position.length())
    for (let i = 0; i < 30; i++) sim.multiplayer(match.robots.map(() => forward))
    match.robots.forEach((r, i) => assert.ok(r.position.length() < start[i] - .7))
    for (let i = 0; i < count - 1; i++) {
      assert.equal(match.result, null)
      match.forfeit(i)
      assert.equal(match.robots[i].body.isEnabled(), false)
    }
    assert.equal(match.result!.winner, sim.player)
    assert.equal(match.result!.reason, 'Forfeit')
    sim.reset()
    assert.ok(match.robots.every(r => r.body.isEnabled() && !r.out))
    assert.equal(match.result, null)
    sim.world.free()
  }
})

test('knockout removes a driver, remaining players decide the round, ties draw', () => {
  const sim = new Simulation([...roster])
  const match = sim.combat!
  const [a, b, c, d] = match.robots
  a.hull = 0
  a.damage = 1000
  a.immobilized = COUNT_OUT - 1
  sim.multiplayer(idle)
  assert.ok(a.out)
  assert.equal(match.result, null)
  b.damage = 60
  c.damage = d.damage = 20
  match.tick = ROUND - 1
  sim.multiplayer(idle)
  const decision = snapshot(match, 0).result!
  assert.equal(decision.winner, 1)
  assert.equal(decision.reason, 'Decision')
  assert.deepEqual(decision.scores[0], [0, 3, 1, 1])
  sim.reset()
  match.tick = ROUND - 1
  sim.multiplayer(idle)
  assert.equal(snapshot(match, 0).result!.winner, -1)
  sim.world.free()
})

test('snapshot validation rejects malformed state, extraneous drivers and invalid indices', () => {
  const sim = new Simulation([...roster])
  const frame = wire(snapshot(sim.combat!, 0))
  assert.ok(validFrame(frame, sim))
  assert.ok(!validFrame({ ...frame, tick: -1 }, sim))
  assert.ok(!validFrame({ ...frame, bots: [...frame.bots, frame.bots[0]] }, sim))
  assert.ok(!validFrame({ ...frame, fragments: [{ serial: 1, id: 2, part: 'armor', index: 2, pose: frame.bots[0].pose }] }, sim))
  frame.bots[1].pose[1] = NaN
  assert.ok(!validFrame(frame, sim))
  sim.world.free()
})

test('guest prediction replays unacknowledged commands and smooths remote poses without judging damage', () => {
  const host = new Simulation([...roster])
  const guest = new Simulation([...roster], 2)
  const replica = new Replica()
  const match = host.combat!
  for (let i = 0; i < 15; i++) host.multiplayer(idle)
  const first = wire(snapshot(match, 0))
  replica.receive(guest, first, 0, 100)
  replica.display(guest, 100)
  for (let i = 1; i <= 6; i++) replica.predict(guest, i, { ...forward, turn: 0.5, weapon: false })
  assert.ok(guest.speed > 0.7)
  assert.ok(guest.player.steer > 0)
  assert.ok(guest.player.omega < first.bots[2].omega)
  assert.equal(guest.combat!.tick, first.tick)
  assert.equal(guest.combat!.impacts.length, 0)
  for (let i = 0; i < 3; i++) host.multiplayer(idle)
  const next = wire(snapshot(match, 0))
  next.bots[0].pose[0] = 2
  replica.receive(guest, next, 3, 150)
  replica.receive(guest, first, 0, 151)
  replica.display(guest, 200)
  assert.ok(guest.speed > 0 && guest.speed < 0.8)
  assert.ok(Math.abs(guest.combat!.robots[0].position.x - 1) < 0.01)
  host.multiplayer(idle)
  replica.receive(guest, wire(snapshot(match, 0)), 6, 220)
  replica.display(guest, 310)
  assert.ok(guest.speed < 0.01)
  assert.equal(guest.player.steer, 0)
  assert.ok(Math.abs(guest.player.angle - match.robots[2].angle) < 1e-4)
  assert.equal(guest.combat!.tick, match.tick)
  host.world.free()
  guest.world.free()
})

test('host impacts, broken parts and a final same-tick forfeit arrive exactly once', () => {
  const host = new Simulation(['Roller', 'Sweeper'])
  const guest = new Simulation(['Roller', 'Sweeper'], 1)
  const match = host.combat!
  const target = match.robots[0]
  target.tires[1] = 0
  match.detach(target, 'wheel', 1)
  match.impacts.push({ target, tick: match.tick, amount: 32, local: new Vector3(0, 0, 1), kind: 'metal' })
  const replica = new Replica()
  const f = wire(snapshot(match, 0))
  replica.receive(guest, f, 0, 100)
  replica.receive(guest, f, 0, 101)
  replica.display(guest, 180)
  assert.equal(guest.combat!.robots[0].wheels[1].isEnabled(), false)
  match.forfeit(0)
  replica.receive(guest, wire(snapshot(match, 1)), 0, 200)
  replica.display(guest, 200)
  assert.equal(guest.combat!.result!.winner, guest.player)
  assert.equal(guest.combat!.impacts.length, 1)
  assert.equal(guest.combat!.fragments.length, 1)
  host.world.free()
  guest.world.free()
})
