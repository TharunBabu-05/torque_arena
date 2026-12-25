import { plume, Sparks, trail } from './particles'
import * as T from 'three'
import { type Combat, hazards, phase, type Fragment } from '../combat'
import { STEP, type Robot } from '../robot'
import { batch, box, flare, lit, paint } from './parts'
import type { rig } from './rig'

export type Machine = ReturnType<typeof rig>

const hot = lit(0xffac20)
const dark = paint(0x222732)
const silver = paint(0xa6b5c4, 0.7)

function traps() {
  const root = new T.Group()
  // Keep the Steel Box light count stable from setup through the fight.
  // A different count would recompile every lit material at the start bell.
  const lamps = new T.Group()
  const fixtures = hazards.map(h => {
    const base = new T.Group()
    base.position.set(h.x, 0.014, h.z)
    root.add(base)
    box(base, dark, 1.1, 0.022, 0.85, 0, 0, 0)
    const warning = lit(0xf5aa0c)
    for (const s of [-1, 1]) {
      box(base, warning, 1.1, 0.017, 0.041, 0, 0.015, s * 0.412)
      box(base, warning, 0.045, 0.017, 0.84, 0.53 * s, 0.015, 0)
    }
    const tool = new T.Group()
    const jet = h.kind === 'fire' ? plume(true) : undefined
    let glow: T.PointLight | undefined
    base.add(tool)
    if (h.kind === 'hammer') {
      const side = Math.sign(h.x)
      tool.position.set(side * 1.34, 0.65, 0)
      box(base, dark, 0.17, 1.24, 0.43, side * 1.34, 0.62, 0)
      box(tool, silver, 1.34, 0.132, 0.124, -side * 0.67, 0, 0)
      box(tool, dark, 0.61, 0.78, 0.68, -side * 1.34, -0.084, 0, 0.036)
      box(tool, hot, 0.62, 0.143, 0.69, -side * 1.34, -0.084, 0)
    } else if (h.kind === 'saw') {
      const blade = new T.Mesh(new T.CylinderGeometry(0.316, 0.316, 0.074, 24), silver)
      blade.rotation.z = Math.PI / 2
      tool.add(blade)
      for (let n = 0; n < 16; n++) {
        const tooth = box(tool, silver, 0.09, 0.092, 0.069, 0, 0, 0)
        tooth.rotation.x = n * Math.PI / 8
        tooth.translateY(0.323)
        tooth.rotateX(0.41)
      }
    } else {
      for (let n = -3; n <= 3; n++) {
        box(base, silver, 0.042, 0.03, 0.69, n * 0.129, 0.016, 0)
      }
      jet!.position.y = .65
      jet!.scale.set(1.18,1.3,.89)
      tool.add(jet!)
      flare(tool, 0xff6c13, 0.9, 0, 0.46, 0, 2, 2.4)
      glow = new T.PointLight(0xff670f, 0, 2.45)
      glow.position.set(h.x,.524,h.z)
      lamps.add(glow)
    }
    batch(base)
    batch(tool)
    return { h, warning, tool, glow, jet }
  })
  return {
    root, lamps,
    reset() {
      for(const {glow} of fixtures) if(glow) glow.intensity=0
    },
    draw(tick: number) {
      for (const { h, warning, tool, glow, jet } of fixtures) {
        const t = phase(tick, h.offset)
        const active = t < (h.kind === 'hammer' ? 15 : h.kind === 'saw' ? 133 : 88)
        warning.color.setHex(active ? 0xff4023 : t >= 240 && t % 16 < 8 ? 0xffb410 : 0x606974)
        if (h.kind === 'hammer') {
          const rise = active ? 0 : T.MathUtils.clamp(Math.min((t - 15) / 42, (300 - t) / 10), 0, 1)
          tool.rotation.z = -Math.sign(h.x) * 1.43 * rise
        } else if (h.kind === 'saw') {
          tool.position.y = active ? -0.058 : -0.4
          tool.rotation.x = tick * 0.37
        } else {
          jet!.material.uniforms.elapsed.value = tick*STEP*3
          tool.visible = active
          tool.scale.y = 1 + 0.24 * Math.sin(t * 1.6)
          if (glow) glow.intensity = active ? 6 * tool.scale.y : 0
        }
      }
    },
  }
}

export class BattleEffects {
  readonly fixtures = traps()
  private readonly sparks: Sparks
  private readonly smoke = Array.from({ length:4 },()=>plume(false))
  private readonly trails = Array.from({ length:4 },trail)
  readonly heat = Array.from({length:6},()=>new T.Vector4())
  private readonly flare = new T.PointLight(0xff7c10, 0, 2.7)
  private flash = -1
  private readonly damaged = new Set<Machine>()
  private readonly broken: { piece: Fragment; object: T.Object3D; home: T.Group; position: T.Vector3 }[] = []
  private seen = 0

  constructor(scene: T.Scene) {
    this.sparks = new Sparks(scene)
    this.smoke.forEach(m=>m.visible=false)
    scene.add(this.fixtures.root,this.fixtures.lamps,this.flare,...this.smoke,...this.trails)
  }

  clear() {
    for (const machine of this.damaged) machine.panel.reset()
    this.damaged.clear()
    for (const { object, home, position } of this.broken) {
      object.position.copy(position)
      object.rotation.set(0, 0, 0)
      home.add(object)
    }
    this.seen = this.broken.length = 0
    this.flash = -1
    this.sparks.reset()
    this.fixtures.reset()
    this.smoke.forEach(m=>m.visible=false)
    this.trails.forEach(m=>m.visible=false)
    this.heat.forEach(v=>v.w=0)
    this.flare.intensity = 0
  }

  draw(scene: T.Scene, combat: Combat, machines: Machine[], alpha: number) {
    const machine = (bot: Robot) => machines[combat.robots.indexOf(bot)]
    if(this.fixtures.root.visible) this.fixtures.draw(combat.tick)
    for (; this.seen < combat.impacts.length; this.seen++) {
      const hit = combat.impacts[this.seen]
      const model = machine(hit.target)
      model.panel.damage(hit)
      this.damaged.add(model)
      const origin = hit.local.clone().applyQuaternion(hit.target.rotation).add(hit.target.position)
      if (hit.kind === 'metal') {
        this.sparks.emit(origin,hit.tick*STEP,hit.amount)
        this.flare.position.copy(origin)
        this.flash=hit.tick*STEP
      }
    }
    for (let n = this.broken.length; n < combat.fragments.length; n++) {
      const piece = combat.fragments[n]
      const model = machine(piece.target)
      const object = piece.part === 'wheel' ? model.wheels[piece.index] :
        piece.part === 'armor' ? model.plates[piece.index] : model.rotor
      this.broken.push({ object, piece, home: model.body, position: object.position.clone() })
      scene.add(object)
    }
    for (const { piece, object } of this.broken) {
      piece.body.translation(object.position)
      object.quaternion.copy(piece.body.rotation())
    }
    const time = (combat.tick+alpha)*STEP
    this.sparks.draw(time)
    this.flare.intensity = 9*Math.max(0,1-(time-this.flash)*6)
    let sources=0
    for (const v of this.heat) v.w=0
    if (this.fixtures.root.visible) for (const h of hazards) {
      if(h.kind==='fire' && phase(combat.tick,h.offset)<88)
        this.heat[sources++].set(h.x,1,h.z,1.15)
    }
    combat.robots.forEach((bot,i)=>{
      const smoke=this.smoke[i], streak=this.trails[i]
      const unit=machines[i], pos=unit.body.position
      const speed=bot.omega/bot.spec.max
      const damage=Math.max((75-bot.hull)/75,bot.weapon===0 ? .4 : 0)
      smoke.visible=!bot.out && damage>0
      if(smoke.visible) {
        const height=.91+damage*1.33
        smoke.position.copy(pos).addScaledVector(bot.forward,-.28)
        smoke.position.y+=height*.5+.08
        smoke.scale.set(1.12,height,1.12)
        smoke.material.uniforms.power.value=.29+damage*1.4
        smoke.material.uniforms.elapsed.value=time+i
      }
      if(!bot.out && (speed>.82 || damage>0))
        this.heat[sources++].set(pos.x,pos.y+.54,pos.z,.39+Math.max(0,damage)*.45)
      streak.visible=!bot.out && !!bot.weapon && speed>.27
      if(streak.visible){
        unit.rotor.getWorldPosition(streak.position)
        unit.rotor.getWorldQuaternion(streak.quaternion)
        if(bot.model==='Sweeper') streak.rotateX(-Math.PI/2)
        else streak.rotateY(Math.PI/2)
        streak.scale.setScalar(bot.spec.radius)
        streak.material.opacity=.2*speed
      }
    })
  }
}
