import * as T from 'three'
import type { Impact } from '../combat'
import type { Model } from '../robot'
import { drawing, emblem, randomSource, texture } from './parts'
import { enamel } from './finish'

// Keep the identification panel on the same subdivided surface as the damage.
// Coordinates are measured from the axle plane, like the combat hit positions.
export function accessPanel(model: Model | undefined, slot: number, color: string) {
  const ctx = drawing(512,768)
  const w = model === 'Buzzsaw' ? .522 : model === 'Roller' ? .709 : .611
  const length = model === 'Sweeper' ? .669 : .747
  const z = model === 'Sweeper' ? .096 : .018
  const top = model === 'Roller' ? .164 : model === 'Sweeper' ? .19 : .215
  const g = new T.PlaneGeometry(w,length,26,34)
  const position = g.getAttribute('position')
  const ink = '#111823'
  ctx.fillStyle = color
  ctx.fillRect(0,0,512,768)
  ctx.fillStyle = ink
  ctx.fillRect(0,0,512,116)
  ctx.fillRect(0,653,512,115)
  ctx.save()
  ctx.transform(1,0,-.28,1,92,0)
  for (const [x,width] of [[-110,113],[15,10],[471,10],[493,155]]) ctx.fillRect(x,0,width,768)
  ctx.restore()
  ctx.fillStyle = '#fafafa'
  ctx.font = 'italic 900 70px "Barlow Condensed"'
  ctx.textAlign = 'center'
  ctx.fillText(model?.toUpperCase() ?? 'TORQUE',256,79)
  ctx.fillStyle = ink
  ctx.font = 'italic 900 392px "Barlow Condensed"'
  ctx.fillText('0'+(slot+1),252,517,359)
  ctx.fillRect(119,546,257,12)
  ctx.font = '800 31px Oxanium'
  ctx.fillText(model === 'Roller' || model === 'Sweeper' ? '2WD   /   108 KG' : '4WD   /   108 KG',246,609)
  emblem(ctx,250,712,77,color)
  ctx.fillStyle = color
  for (let i = 0; i < 5; i++) for (const s of [-1,1]) ctx.fillRect(248+s*(85+i*26),706,s*17,12)
  const rand = randomSource(228)
  for (let i = 0; i < 2300; i++) {
    ctx.fillStyle = rand() < .5 ? '#13151855' : '#fff4dc63'
    ctx.fillRect(rand()*512,rand()*768,.9+rand()*4,rand()*2)
  }
  const pristine = ctx.getImageData(0,0,512,768)
  const map = texture(ctx)
  const panel = new T.Mesh(g,enamel('#ffffff',map))
  panel.rotation.x = -Math.PI/2
  panel.position.set(0,top,z)
  panel.receiveShadow = true
  let damaged = false

  function refresh() {
    map.needsUpdate = position.needsUpdate = true
    g.computeVertexNormals()
  }
  function reset() {
    if (!damaged) return
    ctx.putImageData(pristine,0,0)
    for (let i=0;i<position.count;i++) position.setZ(i,0)
    damaged = false
    refresh()
  }
  function damage(hit: Impact) {
    damaged = true
    const fire = hit.kind === 'fire'
    const x = T.MathUtils.clamp(hit.local.x,-w*.47,w*.47)
    const y = T.MathUtils.clamp(z-hit.local.z,-length*.47,length*.47)
    const radius = fire ? .212 : Math.min(.19,.064 + hit.amount*.002)
    if (!fire) {
      for (let i=0;i<position.count;i++) {
        const dx = position.getX(i)-x, dy = position.getY(i)-y
        const d = Math.hypot(dx,dy)/radius
        const dent = Math.min(.031, hit.amount*.00075) * Math.max(0,1-d*d)**2
        position.setZ(i, Math.max(-.042, position.getZ(i)-dent))
      }
    }
    ctx.save()
    ctx.translate(512*(.5+x/w),768*(.5-y/length))
    ctx.scale(512*radius/w,768*radius/length)
    const stain = ctx.createRadialGradient(0,0,0,0,0,1)
    stain.addColorStop(0,fire ? '#090302ff' : '#1e2229e6')
    stain.addColorStop(.5,fire ? '#421902c9' : '#14131090')
    stain.addColorStop(1,'#130b0400')
    ctx.fillStyle = stain
    ctx.fillRect(-1,-1,2,2)
    ctx.rotate(hit.tick*2.4)
    const scratch = randomSource(hit.tick + 3)
    for (let n=0;n<32;n++) {
      ctx.fillStyle = fire || n%2 ? '#0d080482' : '#ebf1ffbe'
      ctx.fillRect(scratch()*1.3-.65,scratch()*1.2-.82,scratch()*.04,scratch()*.84)
    }
    ctx.restore()
    refresh()
  }
  return { panel, reset, damage, top }
}
