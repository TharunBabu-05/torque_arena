// Exercise the actual host physics and wire format. Model one slow receiver
// per match with a varying send interval and a delayed, ordered data channel.
import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Simulation } from '../src/simulation.ts'
import { roster } from '../src/robot.ts'
import { defaults, modes } from '../src/rules.ts'
import { venues } from '../src/venue.ts'
import { decode, encode } from '../src/net/codec.ts'
import { Replica, snapshot, validFrame } from '../src/net/state.ts'

await RAPIER.init()
const arenas = process.argv.includes('--all') ? venues : ['Orbital Relay','Tidal Mill']
let matches = 0, frames = 0, impacts = 0, ticks = 0
for (const arena of arenas) for (const mode of modes) {
  const rules = { ...defaults, minutes:1, mode, damage:1.5, charge:2, skill:2, goal:0 }
  const lineup = Array.from({length:8}, (_,i) => ({ model:roster[(i+matches)%roster.length], name:'P'+(i+1), team:i%2 }))
  const slot = matches % 7 + 1
  const host = new Simulation(lineup,0,arena,rules)
  const guest = new Simulation(lineup,slot,arena,rules)
  const game = host.combat, replica = new Replica(), queue = []
  let hits = 0, notes = 0, next = 1
  const display = tick => {
    while (queue.length && queue[0].due <= tick) {
      const packet = decode(queue.shift().bytes)
      assert.ok(packet && validFrame(packet.frame, guest), arena + ' ' + mode + ' invalid frame at ' + tick)
      assert.ok(replica.receive(guest,packet.frame,packet.ack,tick*1000/60))
      frames++
    }
    replica.display(guest,tick*1000/60)
  }
  while (!game.result) {
    const input = game.robots.map((_,i) => game.auto(i))
    host.multiplayer(input)
    replica.predict(guest,game.tick,input[slot])
    assert.ok(game.tick <= game.limit, 'overtime')
    if (game.tick >= next || game.result) {
      const f = snapshot(game,hits,notes)
      hits = game.impacts.length
      notes = game.moments.length
      const due = game.tick + 2 + game.tick % 6
      queue.push({due,bytes:encode(f,game.tick,0)})
      next = game.tick + (game.tick % 43 === 0 ? 21 : 3)
    }
    display(game.tick)
  }
  display(game.tick + 30)
  const copy = guest.combat
  assert.equal(copy.tick,game.tick)
  assert.equal(copy.impacts.length,hits)
  assert.deepEqual(copy.moments,game.moments)
  assert.deepEqual(copy.result.winners,game.result.winners)
  assert.deepEqual(copy.result.scores,game.result.scores)
  assert.equal(copy.result.reason,game.result.reason)
  for (const [i, bot] of game.robots.entries()) {
    assert.ok(copy.robots[i].position.distanceTo(bot.position)<.003, 'final pose mismatch')
    assert.equal(copy.robots[i].life,bot.life)
    assert.equal(copy.robots[i].left,bot.left)
  }
  impacts += hits
  ticks += game.tick
  matches++
  console.log(arena, mode, game.result.reason, game.tick, 'ticks,', hits, 'hits,', game.moments.filter(m=>m.kind==='spawn').length,'respawns')
  host.world.free()
  guest.world.free()
}
console.log({ matches, ticks, frames, impacts })
