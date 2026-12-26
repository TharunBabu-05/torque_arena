import assert from 'node:assert/strict'
import { test } from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { addFight, completed, emptyCareer, overall, readCareer } from '../src/career.ts'
import { stock } from '../src/looks.ts'
import { garageData, guestDesigns, profile, save, useAccount } from '../src/profile.ts'
import { defaults } from '../src/rules.ts'
import { Simulation } from '../src/simulation.ts'
import { HALF, spawn } from '../src/venue.ts'

await RAPIER.init()

test('team winners include a local teammate even when a different robot leads', () => {
  const sim = new Simulation([{ model: 'Roller', team: 0 }, { model: 'Chopper', team: 1 },
    { model: 'Mantis', team: 0, cpu: true }], 0, 'Tidal Mill', { ...defaults, mode: 'teams' })
  const match = sim.combat!
  assert.equal(completed(match, 0), undefined)
  match.result = { reason: 'Forfeit', winners: [0, 2], winner: match.robots[2], scores: [], totals: [] }
  assert.equal(completed(match, 0)?.outcome, 'win')
  assert.equal(completed(match, 1)?.outcome, 'loss')
  assert.equal(completed(match, 2), undefined)
  match.robots[1].left = true
  assert.equal(completed(match, 1), undefined)
  assert.equal(completed(match, 0)?.category, 'friends')
  sim.world.free()
})

test('solo records, draws, totals, duplicates and bounded recent history', () => {
  const sim = new Simulation([{ model: 'Buzzsaw' }, { model: 'Roller', cpu: true }], 0)
  const match = sim.combat!
  match.result = { reason: 'Double knockout', winners: [], winner: null, scores: [], totals: [] }
  match.robots[0].kos = 2
  const f = completed(match, 0)!
  assert.equal(f.category, 'computer')
  assert.equal(f.outcome, 'draw')
  const career = emptyCareer()
  addFight(career, f)
  addFight(career, f)
  for (let i = 0; i < 8; i++) addFight(career, { ...f, id: String(i), category: 'friends', outcome: 'win' })
  assert.deepEqual(overall(career), { played: 9, wins: 8, draws: 1, knockouts: 18 })
  assert.equal(career.recent.length, 6)
  assert.equal(career.recent[0].id, '7')
  assert.deepEqual(readCareer([{ category: 'friends', ...career.friends }], []).friends, career.friends)
  sim.world.free()
})

test('account restores only valid designs and keeps guest settings separate', () => {
  profile.name = 'Guest'
  profile.looks.Chopper = { ...stock(), number: 32 }
  const before = garageData()
  useAccount({ name: 'Nova', model: 'Roller', looks: { Roller: { ...stock(), paint: 999 } } })
  assert.deepEqual(profile.looks, {})
  assert.equal(guestDesigns().Chopper?.number, 32)
  profile.looks.Chopper = { ...stock(), number: 91 }
  save()
  useAccount()
  assert.deepEqual(garageData(), before)
})

test('eight drivers have clear starting lanes, duels keep a close start', () => {
  assert.equal(HALF * 2, 40)
  assert.equal(spawn(0, 2).z, 5.1)
  const group = Array.from({ length: 8 }, (_, i) => spawn(i, 8))
  for (const a of group) for (const b of group)
    if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 11)
})
