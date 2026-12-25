import * as T from 'three'
import { type Model, specs } from '../robot'
import { box, lit } from './parts'
import { hardware } from './finish'
import { cut, hose, ring, screw, shaft } from './machine-parts'

const sides = [-1, 1]

// Every moving group pivots at the point used by the combat solver, with the
// weapon reaching along -Z when its angle is zero.
function flipper(body: T.Group, plate: T.Group, coat: T.Material) {
  const { frame, black, blade, steel, copper } = hardware()
  cut(plate, blade, [[.02, .028], [-.46, -.012], [-.8, -.082], [-.81, -.094], [-.42, -.05], [.02, -.014]], .84, 'x', 0, .004)
  for (const x of [-.34, -.17, 0, .17, .34]) cut(plate, coat, [[0, .03], [-.12, .068], [-.52, .008], [-.68, -.05], [-.4, -.03]], .036, 'x', x, .003)
  for (const x of [-.3, 0, .3]) for (const z of [-.2, -.4]) screw(plate, 'y', x + .085, .012 + z * .09, z, .014)
  shaft(plate, steel, .034, .9, 'x', 0, 0, 0)
  for (const s of sides) {
    cut(body, frame, [[-.42, -.12], [-.62, -.15], [-.64, -.05], [-.55, .02], [-.42, .1]], .07, 'x', s * .46)
    shaft(body, copper, .05, .09, 'x', s * .47, -.095, -.56)
    // Air tanks with steel straps, feeding the ram under the plate.
    shaft(body, coat, .072, .56, 'z', s * .33, .26, .12)
    for (const z of [-.08, .3]) ring(body, steel, .076, .009, 'z', s * .33, .26, z)
    shaft(body, copper, .03, .07, 'z', s * .33, .26, -.18, 12)
    hose(body, black, .016, [[s * .33, .26, -.2], [s * .3, .24, -.36], [s * .2, .1, -.5], [s * .12, -.04, -.6]])
  }
  shaft(body, steel, .05, .3, 'z', 0, -.02, -.62)
  shaft(body, copper, .066, .16, 'z', 0, -.02, -.55)
}

function hammer(body: T.Group, arm: T.Group, coat: T.Material) {
  const { frame, black, blade, steel, copper } = hardware()
  cut(arm, coat, [[.16, -.045], [.16, .045], [-.94, .032], [-.94, -.032]], .062, 'x', 0, .006, [[-.25, 0, .02], [-.45, 0, .018], [-.65, 0, .016]])
  shaft(arm, steel, .056, .3, 'x', 0, 0, 0)
  box(arm, frame, .24, .2, .24, 0, -.01, -1.04, .02)
  cut(arm, blade, [[-.93, -.1], [-1.15, -.1], [-1.1, -.2], [-1.03, -.255], [-.97, -.2]], .2, 'x', 0, .005)
  box(arm, steel, .27, .035, .27, 0, .1, -1.04, .008)
  for (const s of sides) {
    shaft(arm, copper, .05, .03, 'x', s * .125, 0, -1.04, 8)
    cut(body, frame, [[.1, .1], [-.42, .1], [-.24, .3], [-.08, .3]], .052, 'x', s * .13)
    cut(body, coat, [[.02, .12], [-.32, .12], [-.2, .27], [-.11, .27]], .02, 'x', s * .166)
    shaft(body, copper, .06, .05, 'x', s * .18, .25, -.16)
    screw(body, 'x', s * .208, .25, -.16, .024)
    hose(body, black, .017, [[s * .2, .16, .34], [s * .22, .26, .16], [s * .2, .27, 0], [s * .16, .22, -.1]])
  }
  box(arm, black, .1, .12, .12, 0, 0, .19, .012)
}

function torch(body: T.Group, nozzle: T.Group, coat: T.Material) {
  const { frame, black, blade, steel, copper } = hardware()
  shaft(nozzle, frame, .088, .22, 'z', 0, 0, .02)
  shaft(nozzle, blade, .07, .22, 'z', 0, 0, -.16)
  ring(nozzle, copper, .08, .014, 'z', 0, 0, -.1)
  ring(nozzle, steel, .068, .012, 'z', 0, 0, -.27)
  shaft(nozzle, lit(0xff8a2a), .042, .012, 'z', 0, 0, -.266, 20)
  for (let i = 0; i < 6; i++) {
    const fin = box(nozzle, black, .012, .05, .13, 0, 0, -.02)
    fin.rotation.z = i * Math.PI / 3
    fin.translateY(.1)
  }
  for (const s of sides) {
    // Fuel bottles behind a roll bar.
    shaft(body, coat, .098, .44, 'z', s * .13, .3, .2)
    shaft(body, steel, .06, .5, 'z', s * .13, .3, .2)
    for (const z of [.06, .34]) ring(body, black, .102, .01, 'z', s * .13, .3, z)
    hose(body, copper, .017, [[s * .13, .3, -.04], [s * .15, .3, -.24], [s * .1, .24, -.46], [s * .04, .12, -.66]])
    hose(body, steel, .02, [[s * .3, .16, .44], [s * .3, .43, .38], [s * .3, .43, .02], [s * .3, .18, -.08]])
    cut(body, frame, [[-.5, -.02], [-.78, .0], [-.78, .15], [-.5, .15]], .05, 'x', s * .13)
  }
  shaft(body, steel, .018, .6, 'x', 0, .43, .2)
}

function claw(body: T.Group, jaw: T.Group, coat: T.Material) {
  const { frame, blade, steel, copper, black } = hardware()
  for (const s of sides) {
    const x = s * .27
    cut(jaw, coat, [[.07, .05], [-.12, .15], [-.4, .19], [-.62, .11], [-.6, .05], [-.4, .1], [-.14, .05], [.07, -.05]], .07, 'x', x)
    cut(jaw, blade, [[-.54, .14], [-.68, .08], [-.76, -.1], [-.7, -.17], [-.66, -.06], [-.55, .04]], .085, 'x', x, .004)
    shaft(jaw, copper, .06, .1, 'x', x, 0, 0)
    screw(jaw, 'x', x + s * .06, 0, 0, .02)
    cut(body, frame, [[-.46, -.12], [-.62, -.16], [-.74, -.06], [-.75, .08], [-.6, .12], [-.46, .08]], .06, 'x', s * .37)
    // Fixed lower jaw, inside the floor clearance of the chassis.
    cut(body, blade, [[-.6, -.11], [-.95, -.14], [-1.36, -.18], [-1.38, -.198], [-1, -.19], [-.6, -.17]], .11, 'x', s * .12, .004)
    hose(body, black, .02, [[s * .3, .16, -.3], [s * .36, .26, -.44], [s * .35, .24, -.58], [s * .33, .1, -.66]])
  }
  shaft(jaw, steel, .034, .54, 'x', 0, .13, -.4)
  shaft(jaw, steel, .04, .8, 'x', 0, 0, 0)
  for (let i = -2; i <= 2; i++) cut(jaw, blade, [[-.36, .13], [-.46, .13], [-.45, .0], [-.42, -.03]], .03, 'x', i * .09, .003)
  shaft(body, copper, .05, .26, 'z', 0, .1, -.55)
  shaft(body, steel, .03, .4, 'z', 0, .1, -.62)
}

function plow(body: T.Group, blade: T.Group, coat: T.Material) {
  const { frame, steel, blade: hard, black } = hardware()
  cut(blade, hard, [[-.02, .22], [-.1, .25], [-.17, .1], [-.21, -.06], [-.3, -.17], [-.27, -.185], [-.13, -.1], [-.08, .06]], 1.16, 'x', 0, .006)
  box(blade, coat, 1.18, .07, .06, 0, .235, -.075, .012)
  box(blade, steel, 1.18, .03, .09, 0, -.175, -.265, .005)
  for (let i = -4; i <= 4; i++) {
    const stripe = box(blade, i % 2 ? black : coat, .11, .13, .02, i * .124, .07, -.168, .003)
    stripe.rotation.set(.27, 0, 0)
  }
  for (const s of sides) {
    cut(blade, coat, [[-.02, .26], [-.2, .24], [-.3, -.17], [-.02, -.15]], .035, 'x', s * .59)
    cut(blade, frame, [[.22, -.1], [-.08, -.12], [-.08, .08], [.22, .02]], .08, 'x', s * .34)
    // Extra side armor and roof plates show the heavier frame.
    cut(body, coat, [[-.62, .02], [-.52, .15], [.5, .17], [.66, .03], [.62, -.02], [-.58, -.02]], .06, 'x', s * .53)
    box(body, frame, .13, .045, .84, s * .42, .19, .02, .01)
    for (const z of [-.32, -.1, .12, .34]) screw(body, 'y', s * .42, .22, z, .018)
  }
}

function shell(body: T.Group, rotor: T.Group, coat: T.Material, reach: number) {
  const { frame, blade, steel, copper, black } = hardware()
  const circle = (r: number) => Array.from({ length: 40 }, (_, i) =>
    [r * Math.cos(i * Math.PI / 20), r * Math.sin(i * Math.PI / 20)] as [number, number])
  cut(rotor, blade, circle(.965), .085, 'y', 0, .008, [[0, 0, .885]])
  cut(rotor, coat, circle(.95), .03, 'y', .062, .005, [[0, 0, .9]])
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3
    const tooth = box(rotor, steel, .1, .13, .17, 0, 0, 0, .012)
    tooth.rotation.y = a
    tooth.translateX(reach - .055)
    const cap = box(rotor, i % 2 ? coat : black, .13, .05, .24, 0, .07, 0, .01)
    cap.rotation.y = a
    cap.translateX(.925)
  }
  // Raised spokes clear the livery panel and carry the bearing.
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3
    const spoke = box(rotor, frame, .82, .035, .075, 0, .245, 0, .008)
    spoke.rotation.y = a
    spoke.translateX(.5)
    const leg = box(rotor, coat, .04, .22, .1, 0, .15, 0, .008)
    leg.rotation.y = a
    leg.translateX(.91)
  }
  shaft(rotor, frame, .15, .05, 'y', 0, .245, 0)
  shaft(rotor, copper, .09, .075, 'y', 0, .25, 0)
  ring(rotor, steel, .125, .012, 'y', 0, .275, 0)
  shaft(body, black, .07, .12, 'y', 0, .22, 0)
}

export function arsenal(body: T.Group, rotor: T.Group, model: Model, coat: T.Material) {
  const { kind, radius } = specs[model]
  if (kind === 'flipper') flipper(body, rotor, coat)
  else if (kind === 'hammer') hammer(body, rotor, coat)
  else if (kind === 'flame') torch(body, rotor, coat)
  else if (kind === 'claw') claw(body, rotor, coat)
  else if (kind === 'ram') plow(body, rotor, coat)
  else if (kind === 'shell') shell(body, rotor, coat, radius)
  else return false
  return true
}
