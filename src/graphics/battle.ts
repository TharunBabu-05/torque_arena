import { plume, Sparks, trail } from './particles'
import { HEAT } from './screen'
import * as T from 'three'
import { type Combat, HILL, phase, type Fragment } from '../combat'
import { hillAt, isHill } from '../rules'
import { flat, spins, STEP, type Robot } from '../robot'
import { layouts, type Trap, type Venue } from '../venue'
import { MAX_DRIVERS } from '../rules'
import { seatColor } from '../looks'
import { batch, box, flare, lit, paint } from './parts'
import type { rig } from './rig'

export type Machine = ReturnType<typeof rig>

const hot = lit(0xffac20)
const dark = paint(0x222732)
const silver = paint(0xa6b5c4, 0.7)

function traps(list: Trap[]) {
  const root = new T.Group()
  const fixtures = list.map(h => {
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
    }
    batch(base)
    batch(tool)
    return { h, warning, tool, jet }
  })
  return {
    root,
    draw(tick: number, live: boolean) {
      for (const { h, warning, tool, jet } of fixtures) {
        const t = live ? phase(tick, h.offset) : 180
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
        }
      }
    },
  }
}

// The scoring circle for King of the hill.
function hillMark() {
  const root = new T.Group()
  const mat = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })
  const ring = new T.Mesh(new T.RingGeometry(HILL - .1, HILL, 72), mat)
  ring.rotation.x = -Math.PI / 2
  ring.position.y = .03
  const wallMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    uniforms: { tint: { value: mat.color }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 tint; uniform float time;
      void main(){ float bars=.6+.4*sin(vUv.x*150.+time*2.);
        gl_FragColor=vec4(tint,pow(1.-vUv.y,2.)*.34*bars);
        #include <colorspace_fragment>
      }`,
  })
  const wall = new T.Mesh(new T.CylinderGeometry(HILL, HILL, .75, 72, 1, true), wallMat)
  wall.position.y = .4
  root.add(ring, wall)
  root.visible = false
  return { root, draw(time: number, color: string) { mat.color.set(color); wallMat.uniforms.time.value = time } }
}

const shieldMaterial = () => new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  uniforms: { time: { value: 0 }, tint: { value: new T.Color(0x58c8ff) } },
  vertexShader: `varying vec3 n, eye, p; void main(){ p=position; n=normalMatrix*normal; vec4 v=modelViewMatrix*vec4(position,1.); eye=-v.xyz; gl_Position=projectionMatrix*v; }`,
  fragmentShader: `varying vec3 n, eye, p; uniform float time; uniform vec3 tint;
    void main(){ float rim=pow(1.-abs(dot(normalize(n),normalize(eye))),2.2);
      float hex=smoothstep(.86,1.,max(sin(p.x*22.),max(sin(p.y*22.+p.x*11.),sin(p.z*22.))));
      float band=pow(.5+.5*sin(p.y*7.-time*7.),8.);
      gl_FragColor=vec4(tint*(1.+rim),rim*.75+hex*.1+band*.12);
      #include <colorspace_fragment>
    }`,
})

interface Aura { ring: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; shield?: T.Mesh; fire?: ReturnType<typeof plume>; jet?: ReturnType<typeof plume>; cable?: T.Mesh }

export class BattleEffects {
  readonly fixtures = new T.Group()
  // Two trap lights follow the closest flames, so every venue has the same count.
  readonly lamps = new T.Group()
  private readonly lights = [0, 1].map(() => new T.PointLight(0xff670f, 0, 3.4))
  private readonly built = new Map<Venue, ReturnType<typeof traps>>()
  private readonly sparks: Sparks
  private readonly smoke = Array.from({ length:MAX_DRIVERS },()=>plume(false))
  private readonly trails = Array.from({ length:MAX_DRIVERS },trail)
  private readonly auras: Aura[]
  private readonly hill = hillMark()
  readonly heat = Array.from({length:HEAT},()=>new T.Vector4())
  private readonly flare = new T.PointLight(0xff7c10, 0, 2.7)
  private flash = -1
  private readonly damaged = new Set<Machine>()
  private readonly scorched = new Map<Machine, number>()
  private readonly lives: number[] = []
  private broken: { piece: Fragment; object: T.Object3D; home: T.Group; position: T.Vector3 }[] = []
  private seen = 0
  private noted = 0
  private burst = 0
  private readonly scene: T.Scene

  constructor(scene: T.Scene) {
    this.scene = scene
    this.sparks = new Sparks(scene)
    this.smoke.forEach(m=>m.visible=false)
    const circle = new T.RingGeometry(.93, 1, 48)
    this.auras = this.smoke.map(() => {
      const ring = new T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>(circle, new T.MeshBasicMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide,
      }))
      ring.rotation.x = -Math.PI / 2
      ring.visible = false
      scene.add(ring)
      return { ring }
    })
    this.lamps.add(...this.lights)
    scene.add(this.fixtures,this.lamps,this.flare,this.hill.root,...this.smoke,...this.trails)
  }

  // Build a venue's traps the first time it is used.
  venue(venue: Venue) {
    if (!this.built.has(venue)) {
      const made = traps(layouts[venue].traps)
      this.built.set(venue, made)
      this.fixtures.add(made.root)
    }
    for (const [name, { root }] of this.built) root.visible = name === venue
    this.lamps.visible = layouts[venue].traps.some(h => h.kind === 'fire')
  }

  private restore({ object, home, position }: (typeof this.broken)[number]) {
    object.position.copy(position)
    object.rotation.set(0, 0, 0)
    home.add(object)
  }

  private quiet({ ring, shield, fire, jet, cable }: Aura) {
    ring.visible = false
    for (const part of [shield, fire, jet, cable]) if (part) part.visible = false
  }

  clear() {
    for (const machine of this.damaged) machine.panel.reset()
    this.damaged.clear()
    this.scorched.clear()
    this.broken.forEach(item => this.restore(item))
    this.seen = this.noted = this.burst = this.broken.length = this.lives.length = 0
    this.flash = -1
    this.sparks.reset()
    this.hill.root.visible = false
    this.smoke.forEach(m=>m.visible=false)
    this.trails.forEach(m=>m.visible=false)
    this.auras.forEach(a => this.quiet(a))
    this.heat.forEach(v=>v.w=0)
    for (const light of [...this.lights, this.flare]) light.intensity = 0
  }

  private glow(origin: T.Vector3, seconds: number, color = 0xff7c10) {
    this.flare.position.copy(origin)
    this.flare.color.setHex(color)
    this.flash = seconds
  }

  private events(combat: Combat) {
    for (; this.noted < combat.moments.length; this.noted++) {
      const { kind, id, tick } = combat.moments[this.noted]
      // A driver who joins or a tab that wakes up skips what already happened.
      if (combat.tick - tick > 60) continue
      const bot = combat.robots[id], at = tick * STEP, spot = bot.position.clone().setY(bot.position.y + .15)
      if (kind === 'ko') {
        for (let i = 0; i < 3; i++) this.sparks.emit(spot, at + i * .05, 40)
        this.sparks.ring(spot, at, 5.5, .7, 0xff7a2a)
        this.glow(spot, at + .12)
      } else if (kind === 'spawn') {
        this.sparks.ring(spot, at, 2.6, .8, new T.Color(seatColor(id, bot.team)).getHex())
        this.sparks.ring(spot, at + .1, 1.6, .7, 0xffffff)
      } else if (kind === 'slam') {
        this.sparks.ring(spot, at, 3.2, .5)
        this.sparks.emit(spot, at, 40)
      } else if (kind === 'power') {
        const color = new T.Color(seatColor(id, bot.team)).getHex()
        this.sparks.ring(spot, at, bot.model === 'Warhammer' ? 4.5 : bot.model === 'Cyclone' ? 5 : 1.8, .6,
          bot.model === 'Cyclone' ? 0x58d8ff : bot.model === 'Warhammer' ? 0xffb04a : color)
        if (bot.model === 'Warhammer') {
          this.sparks.ring(spot, at + .08, 3.4, .55, 0xff7a2a)
          this.sparks.emit(spot, at, 40)
        }
        this.glow(spot, at, bot.model === 'Cyclone' ? 0x58d8ff : 0xffa040)
      }
    }
  }

  // Everything a driver sees while a charged power is running.
  private power(combat: Combat, bot: Robot, i: number, unit: Machine, time: number) {
    const aura = this.auras[i], pos = unit.body.position
    const color = seatColor(i, bot.team)
    const full = bot.power >= 100 && !bot.active
    aura.ring.visible = !bot.out && (full || bot.active > 0)
    if (aura.ring.visible) {
      const beat = .5 + .5 * Math.sin(time * (bot.active ? 16 : 5))
      aura.ring.position.set(pos.x, .05, pos.z)
      aura.ring.scale.setScalar((bot.active ? 1.15 : .98) + .06 * beat)
      aura.ring.material.color.set(color)
      aura.ring.material.opacity = bot.active ? .95 : .35 + .3 * beat
    }
    const shielded = !bot.out && bot.boost === 'Bulwark'
    if (shielded && !aura.shield) {
      aura.shield = new T.Mesh(new T.SphereGeometry(1.24, 32, 18), shieldMaterial())
      aura.shield.renderOrder = 5
      this.scene.add(aura.shield)
    }
    if (aura.shield) {
      aura.shield.visible = shielded
      aura.shield.position.copy(pos)
      ;(aura.shield.material as T.ShaderMaterial).uniforms.time.value = time
    }
    const burning = !bot.out && bot.boost === 'Scorch'
    if (burning && !aura.fire) this.scene.add(aura.fire = plume(true))
    if (aura.fire) {
      aura.fire.visible = burning
      aura.fire.scale.set(6, 1.9, 6)
      aura.fire.position.set(pos.x, .9, pos.z)
      aura.fire.material.uniforms.elapsed.value = time * 4
    }
    if (bot.spec.kind === 'flame') {
      if (!aura.jet) this.scene.add(aura.jet = plume(true))
      const target = combat.robots.some(r => {
        if (r === bot || r.out) return false
        const dx = r.position.x - pos.x, dz = r.position.z - pos.z, d = Math.hypot(dx, dz)
        return d < 4.4 && (dx * bot.forward.x + dz * bot.forward.z) / d > .55
      })
      const strength = bot.omega / 100 * (target ? 1 : .34)
      const { jet } = aura
      jet.visible = !bot.out && strength > .08
      if (jet.visible) {
        // The plume rises along +Y. Lay it along the nozzle.
        const length = 2.1 * strength + .12
        jet.quaternion.copy(unit.body.quaternion).multiply(lay)
        jet.position.set(0, bot.spec.y, bot.spec.z - .24 - length / 2).applyQuaternion(unit.body.quaternion).add(pos)
        jet.scale.set(.4 + strength * .75, length, .4 + strength * .75)
        jet.material.uniforms.elapsed.value = time * 6
      }
    }
    const hooked = bot.boost === 'Mantis' ? combat.robots[bot.held] : undefined
    if (hooked && !aura.cable) {
      aura.cable = new T.Mesh(new T.BoxGeometry(.035, .035, 1), lit(0xd9ecff))
      this.scene.add(aura.cable)
    }
    if (aura.cable) {
      aura.cable.visible = !!hooked && !hooked.out && !bot.out
      if (aura.cable.visible) {
        aura.cable.position.lerpVectors(pos, hooked!.position, .5).y += .12
        aura.cable.lookAt(hooked!.position)
        aura.cable.scale.z = pos.distanceTo(hooked!.position)
      }
    }
    return burning
  }

  draw(scene: T.Scene, combat: Combat, machines: Machine[], alpha: number, eye: T.Vector3) {
    const machine = (bot: Robot) => machines[combat.robots.indexOf(bot)]
    const live = combat.rules.traps
    this.built.get(combat.venue)?.draw(combat.tick, live)
    // Put repaired machines back together before new pieces break off.
    this.broken = this.broken.filter(item => {
      if (combat.fragments.includes(item.piece)) return true
      this.restore(item)
      return false
    })
    combat.robots.forEach((bot, i) => {
      if (this.lives[i] !== undefined && this.lives[i] !== bot.life) {
        machines[i].panel.reset()
        this.damaged.delete(machines[i])
      }
      this.lives[i] = bot.life
    })
    for (; this.seen < combat.impacts.length; this.seen++) {
      const hit = combat.impacts[this.seen]
      if (combat.tick - hit.tick > 90) continue
      const model = machine(hit.target)
      // Repainting a deck uploads a texture. Continuous fire does it rarely.
      if (hit.kind === 'metal' || hit.tick - (this.scorched.get(model) ?? -99) > 50) {
        model.panel.damage(hit)
        this.damaged.add(model)
        if (hit.kind === 'fire') this.scorched.set(model, hit.tick)
      }
      if (hit.kind !== 'metal') continue
      const origin = hit.local.clone().applyQuaternion(hit.target.rotation).add(hit.target.position)
      this.sparks.emit(origin,hit.tick*STEP,hit.amount)
      this.glow(origin, hit.tick*STEP)
    }
    this.events(combat)
    for (const piece of combat.fragments) {
      if (this.broken.some(b => b.piece === piece)) continue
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
    const heat = (x: number, y: number, z: number, size: number) => { if (sources < HEAT) this.heat[sources++].set(x,y,z,size) }
    const flames: { x: number; z: number; d: number }[] = []
    if (live) for (const h of layouts[combat.venue].traps) {
      if (h.kind !== 'fire' || phase(combat.tick,h.offset) >= 88) continue
      heat(h.x,1,h.z,1.15)
      flames.push({ x: h.x, z: h.z, d: (eye.x-h.x)**2+(eye.z-h.z)**2 })
    }
    combat.robots.forEach((bot,i)=>{
      const smoke=this.smoke[i], streak=this.trails[i]
      const unit=machines[i], pos=unit.body.position
      const spinning=spins(bot.spec.kind)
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
      if (this.power(combat, bot, i, unit, time)) flames.push({ x: pos.x, z: pos.z, d: pos.distanceToSquared(eye) })
      if(!bot.out && ((spinning && speed>.82) || damage>0))
        heat(pos.x,pos.y+.54,pos.z,.39+Math.max(0,damage)*.45)
      // Scrambled electronics and turbo wheels throw a few sparks.
      if (!bot.out && time - this.burst > .09 && (bot.jam || bot.boost === 'Roller')) {
        this.burst = time
        this.sparks.emit(bot.jam ? pos.clone().setY(pos.y + .25) : pos.clone().addScaledVector(bot.forward, -.7), time, 1)
      }
      streak.visible=!bot.out && !!bot.weapon && spinning && speed>.27
      if(streak.visible){
        unit.rotor.getWorldPosition(streak.position)
        unit.rotor.getWorldQuaternion(streak.quaternion)
        if(flat(bot.spec.kind)) streak.rotateX(-Math.PI/2)
        else streak.rotateY(Math.PI/2)
        streak.scale.setScalar(bot.spec.radius*(bot.active ? 1.08 : 1))
        streak.material.color.setHex(bot.active ? 0x8fe0ff : 0xffc973)
        streak.material.opacity=(bot.active ? .55 : .2)*Math.min(1,speed)
      }
    })
    flames.sort((a, b) => a.d - b.d)
    this.lights.forEach((light, i) => {
      const f = flames[i]
      light.intensity = f ? 6 * (1 + .24 * Math.sin(combat.tick * 1.6 + i)) : 0
      if (f) light.position.set(f.x, .6, f.z)
    })
    this.hill.root.visible = isHill(combat.rules.mode)
    if (this.hill.root.visible) {
      const { x, z } = hillAt(combat.rules.mode, combat.tick)
      this.hill.root.position.set(x, 0, z)
      const inside = combat.robots.flatMap((b, i) => !b.out && b.hull && Math.hypot(b.position.x - x, b.position.z - z) < HILL ? [i] : [])
      this.hill.draw(time, inside.length === 1 ? seatColor(inside[0]) : inside.length ? '#ffffff' : '#7f93a8')
    }
  }
}
const lay = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2)
