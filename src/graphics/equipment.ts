import * as T from 'three'
import { type Model, specs } from '../robot'
import { box } from './parts'
import { hardware } from './finish'
import { arsenal } from './arsenal'
import { cut, hose, ring, screw, shaft, weld } from './machine-parts'

const sides = [-1, 1]

// The cutters share the swept volumes and pivots used by the combat solver.
function sweeper(frame: T.Group, rotor: T.Group, coat: T.Material, reach: number) {
  const { frame: dark, black, blade, steel, copper } = hardware()
  // A bridge carries the spindle above the spinning bar.
  cut(frame, dark, [[-.42,-.54],[.42,-.54],[.24,-.9],[.11,-1.15],[-.11,-1.15],[-.24,-.9]], .077, 'y', .151)
  for (const s of sides) {
    cut(frame, coat, [[.38*s,-.53],[.23*s,-.53],[.09*s,-.93],[.18*s,-.94]], .047,'y',.21)
    screw(frame, 'y', s*.25, .236, -.66)
  }
  shaft(frame, black, .142, .086, 'y', 0, .19, -1.02)
  ring(frame, copper, .107, .016, 'y', 0, .23, -1.02)
  shaft(frame, steel, .076, .08, 'y', 0, .235, -1.02, 8)
  const outline: [number, number][] = [[-.92,.14],[-.91,-.084],[-.31,-.093],[-.12,-.17],[.11,-.17],
    [.55,-.093],[.92,-.14],[.91,.084],[.31,.093],[.12,.17],[-.11,.17],[-.55,.093]]
  cut(rotor, blade, outline, .088, 'y', 0, .009, sides.flatMap(s =>
    [.31,.45,.59].map(x => [x*s, 0, .042] as [number, number, number])))
  shaft(rotor, dark, .175, .118, 'y', 0, 0, 0)
  shaft(rotor, copper, .096, .162, 'y', 0, 0, 0)
  for (const s of sides) {
    box(rotor, coat, .123, .103, .202, .748*s, 0, -.014*s, .008)
    cut(rotor, steel, [[.819*s,.091*s],[(reach-.007)*s,.047*s],[(reach-.008)*s,-.17*s],[.841*s,-.128*s]], .12, 'y', 0)
    screw(rotor,'y', .885*s, .062, -.009*s, .025)
  }
}

function forks(frame: T.Group) {
  const { blade, frame: dark, steel, black } = hardware()
  for (const s of sides) {
    const x = .32*s
    cut(frame, dark, [[-.59,.008],[-.85,-.006],[-1.2,-.165],[-.65,-.171]], .123, 'x', x)
    cut(frame, blade, [[-.67,-.121],[-1.12,-.139],[-1.48,-.193],[-1.48,-.204],[-1.18,-.192],[-.68,-.171]], .096,'x',x,.004)
    box(frame, steel, .096, .015, .139, x, -.188,-1.414,.003).rotation.x = -.105
    shaft(frame, black, .066, .151, 'x', x,-.076,-.79)
    shaft(frame, steel, .043, .158, 'x', x,-.076,-.79, 8)
    screw(frame, 'x', x+s*.081, -.076, -.79)
  }
}

function drum(rotor: T.Group, width: number, radius: number, coat: T.Material) {
  const { frame, blade, steel, black, copper } = hardware()
  shaft(rotor, frame, radius-.045, width, 'x', 0,0,0,48)
  for (let col = -3; col <= 3; col++) {
    const x = col*.119
    shaft(rotor, col === 0 ? coat : blade, radius-.037, .111, 'x',x,0,0,48)
    // Stagger paired teeth in a chevron to cut across the full drum width.
    for (let n = 0; n < 4; n++) {
      const a = n*Math.PI/2 + Math.abs(col)*.204
      const tooth = box(rotor, steel, .105, .036, .068, x,0,0,.004)
      tooth.rotation.x = a
      tooth.translateY(radius-.025)
      tooth.rotateX(.24)
      const bolt = shaft(rotor, black, .011, .009, 'y',x,0,0,6)
      bolt.rotation.x = a
      bolt.translateY(radius-.006)
    }
  }
  for (const s of sides) {
    shaft(rotor, copper, .165, .03, 'x', s*.426,0,0)
    ring(rotor, black, .125, .016, 'x', s*.443,0,0)
  }
}

function disc(rotor: T.Group, width: number, radius: number) {
  const { blade, steel, copper, frame } = hardware()
  const edges: [number, number][] = [], holes: [number, number, number][] = []
  for (let n = 0; n < 16; n++) {
    const a = n*Math.PI/8
    for (const [angle, r] of [[0,.296],[.117,.31],[.235,radius-.004],[.355,radius-.004],[.378,.296]]) {
      edges.push([Math.sin(a+angle)*r, Math.cos(a+angle)*r])
    }
    const tooth = box(rotor, steel, width+.006,.021,.044,0,0,0,.003)
    tooth.rotation.x = a+.295
    tooth.translateY(radius-.013)
    if (n % 2 === 0) holes.push([Math.sin(a)*.198,Math.cos(a)*.198,.061])
  }
  cut(rotor, blade, edges, width, 'x', 0, .003, holes)
  for (const s of sides) {
    shaft(rotor, frame, .115,.026,'x', s*.058,0,0)
    ring(rotor,copper,.092,.01,'x', s*.073,0,0)
    for (let n = 0; n < 8; n++) screw(rotor,'x',s*.055,.278*Math.cos(n*Math.PI/4),.278*Math.sin(n*Math.PI/4),.01)
  }
}

function cleaver(rotor: T.Group, width: number, radius: number, coat: T.Material) {
  const { blade, frame, steel } = hardware()
  cut(rotor, frame, [[-.077,-.32],[.052,-.306],[.116,-.127],[.116,.054],[.061,.33],
    [-.075,.322],[-.116,.104],[-.116,-.086]], width,'x',0,.01,[[0,.182,.044],[0,-.182,.044]])
  for (const s of sides) {
    box(rotor, coat, width+.006,.052,.168,0,.262*s,.008*s,.005)
    cut(rotor, blade, [[-.091*s,.28*s],[.089*s,.283*s],[.118*s,(radius-.006)*s],
      [-.051*s,(radius-.025)*s],[-.091*s,.328*s]],width+.032,'x',0)
    box(rotor, steel, width+.038,.03,.069,0,s*(radius-.024),s*.085,.003)
    shaft(rotor,frame,.032,width+.041,'x',0,.323*s,.008*s,8)
    shaft(rotor,steel,.017,width+.044,'x',0,.323*s,.008*s,6)
  }
}

export function equipment(body: T.Group, model: Model | undefined, coat: T.Material) {
  const rotor = new T.Group(), arm = new T.Group()
  if (!model) return { rotor, arm }
  const { radius, width, y, z } = specs[model]
  const { blade, frame: dark, black, steel, copper } = hardware()
  body.add(rotor, arm)
  rotor.position.set(0, y, z)
  if (model === 'Sweeper') sweeper(body,rotor,coat,radius)
  else if (arsenal(body,rotor,model,coat)) { /* Built from its own parts */ }
  else {
    const roller = model === 'Roller'
    const offset = roller ? .496 : .177
    shaft(rotor, copper, roller ? .082 : .094, offset*2-.025, 'x', 0,0,0)
    for (const s of sides) {
      const x = s*offset
      const cheek: [number, number][] = [[-.46,-.124],[-.74,-.114],[z-.065,y-.101],[z-.116,y-.034],
        [z-.105,y+.069],[z+.015,y+.112],[-.55,.16],[-.46,.089]]
      cut(body,dark,cheek,.083,'x',x)
      cut(body,coat,[[z-.038,y-.074],[z-.074,y+.038],[z+.033,y+.085],[-.565,.137],[-.632,.014]],.024,'x',x+s*.052)
      shaft(body, black,.09,.07,'x',x+s*.067,y,z)
      ring(body, blade,.072,.011,'x',x+s*.104,y,z)
      shaft(body,copper,.053,.025,'x',x+s*.107,y,z)
      shaft(body,steel,.036,.027,'x',x+s*.122,y,z,8)
      screw(body,'x',x+s*.136,y,z,.016)
      screw(body,'x',x+s*.067,y*.73,-.73,.016)
      if (!roller) {
        hose(body,black,.024,[[s*.16,.153,-.428],[s*.19,.226,-.58],[s*.192,y+.081,-.80],[x,y+.071,z]])
        hose(body,copper,.009,[[s*.2,.17,-.427],[s*.229,.217,-.58],[s*.233,y+.071,-.80],[x+s*.031,y+.061,z]])
      }
    }
    if (roller) drum(rotor,width,radius,coat)
    if (model === 'Chopper') {
      forks(body)
      cleaver(rotor,width,radius,coat)
    }
    if (model === 'Buzzsaw') {
      disc(rotor,width,radius)
      arm.position.set(0,.244,-.377)
      for (const s of sides) {
        const x = s*.307
        cut(arm,coat,[[-.033,-.019],[.931,-.019],[.96,.04],[.79,.048],[.55,.007],[.06,.03]],.049,'x',x,.004)
        shaft(body,dark,.066,.101,'x',x,.244,-.377)
        shaft(body,copper,.041,.11,'x',x,.244,-.377)
        screw(body,'x',x+s*.055,.244,-.377,.023)
      }
      shaft(arm,steel,.035,.684,'x',0,.018,.921)
      for (let i=-3;i<=3;i++) shaft(arm,black,.044,.055,'x',i*.074,.018,.921)
    }
  }
  weld(arm)
  weld(rotor)
  return { rotor, arm }
}
