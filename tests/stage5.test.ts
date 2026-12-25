import assert from 'node:assert/strict'
import { test } from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { hazards } from '../src/combat.ts'
import { wet, type Venue } from '../src/venue.ts'
import { neutral, Simulation } from '../src/simulation.ts'
import { Highlights, Playback } from '../src/replay.ts'
import { snapshot } from '../src/net/state.ts'

await RAPIER.init()

test('the central ford slows submerged wheels in both host and guest simulations',()=>{
  assert.ok(wet(0,0))
  assert.ok(!wet(0,5.1))
  const run=(venue:Venue,predict=false)=>{
    const sim=new Simulation(['Roller','Chopper'],0,venue)
    sim.player.reset(4.75,1,0)
    const input = {...neutral,throttle:1,weapon:false}
    for (let i=0;i<22;i++) {
      if(predict) sim.predict(input)
      else sim.multiplayer([input,neutral])
    }
    const speed=sim.speed
    sim.world.free()
    return speed
  }
  const dry=run('Steel Box'), water=run('Garden Yard')
  assert.ok(water>0 && water<dry*.8)
  assert.ok(Math.abs(run('Garden Yard',true)-water)<.05)
})

test('Garden Yard disables all Steel Box trap damage',()=>{
  for(const trap of hazards) {
    const sim=new Simulation(['Chopper','Roller'],0,'Garden Yard')
    sim.player.reset(trap.x,trap.z,0)
    sim.combat!.tick=599-trap.offset
    sim.step(neutral,neutral)
    assert.equal(sim.player.hull,100)
    assert.equal(sim.combat!.impacts.length,0)
    sim.world.free()
  }
})

test('the best collision keeps a bounded lead-in and tail, replays debris, and leaves live state intact',()=>{
  const live=new Simulation(['Roller','Buzzsaw'],1,'Garden Yard')
  const combat=live.combat!
  const reel=new Highlights()
  const bot=combat.robots[0]
  const hit={part:'wheel' as const,index:0,local:new Vector3(.57,0,.18)}
  for(let i=1;i<=450;i++){
    live.step(neutral,neutral)
    if(i===86 || i===174 || i===300) combat.damage(bot,hit,i===174?48:10)
    reel.record(combat)
    reel.record(combat)
  }
  assert.equal(reel.best!.tick,174)
  const clip=reel.best!
  assert.equal(clip.frames[0].tick,96)
  assert.equal(clip.frames.at(-1)!.tick,276)
  assert.ok(clip.frames.length<=93)
  const initial=snapshot(combat,0)
  const replay=new Playback(live,clip)
  assert.equal(replay.sim.localIndex,1)
  assert.equal(replay.sim.venue,'Garden Yard')
  let frames=0,held=0
  while(!replay.advance(1/60)){
    assert.ok(++frames<900)
    if(replay.sim.combat!.tick===174) held++
    if(replay.sim.combat!.tick<174) assert.equal(replay.sim.combat!.fragments.length,0)
  }
  assert.ok(held>4 && frames>240)
  assert.equal(replay.sim.combat!.fragments.length,1)
  assert.equal(replay.sim.combat!.impacts.length,1)
  assert.equal(replay.progress,1)
  replay.sim.world.free()
  assert.deepEqual(snapshot(combat,0),initial)
  live.world.free()
})
