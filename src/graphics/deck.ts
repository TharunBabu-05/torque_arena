import * as T from 'three'
import type { Impact } from '../combat'
import { specs, type Model } from '../robot'
import { trims, type Look } from '../looks'
import { drawing, emblem, randomSource, texture } from './parts'
import { enamel } from './finish'

// Paint the livery between the two dark end bands of the access panel.
function livery(ctx: CanvasRenderingContext2D, pattern: number, ink: string) {
  const random = randomSource(911)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,116,512,537)
  ctx.clip()
  ctx.fillStyle = ctx.strokeStyle = ink
  const shape = (...points: number[]) => {
    ctx.beginPath()
    for (let i=0;i<points.length;i+=2) ctx.lineTo(points[i],points[i+1])
    ctx.fill()
  }
  if (pattern === 0) {
    ctx.transform(1,0,-.28,1,92,0)
    for (const [x,width] of [[-110,113],[15,10],[471,10],[493,155]]) ctx.fillRect(x,0,width,768)
  } else if (pattern === 1) {
    for (let y=60;y<760;y+=118) shape(0,y+90,256,y,512,y+90,512,y+138,256,y+48,0,y+138)
  } else if (pattern === 2) {
    for (const s of [0,1]) for (let i=0;i<6;i++) {
      const x = s ? 512 : 0, d = s ? -1 : 1, y = 640-i*92
      ctx.beginPath()
      ctx.moveTo(x,y+60)
      ctx.bezierCurveTo(x+d*70,y+50,x+d*60,y-20,x+d*(118+30*(i%2)),y-96)
      ctx.bezierCurveTo(x+d*50,y-60,x+d*28,y-40,x,y-46)
      ctx.fill()
    }
  } else if (pattern === 3) {
    for (let i=0;i<46;i++) {
      ctx.globalAlpha = i%3 ? .85 : .45
      ctx.beginPath()
      ctx.ellipse(random()*512,random()*768,30+random()*62,14+random()*28,random()*3,0,6.29)
      ctx.fill()
    }
  } else if (pattern === 4) {
    for (let y=0;y<12;y++) for (let x=0;x<8;x++) if ((x+y)%2) ctx.fillRect(x*64,y*64,64,64)
  } else if (pattern === 5) {
    ctx.lineWidth = 7
    for (let i=0;i<22;i++) {
      let x = Math.round(random()*16)*32, y = Math.round(random()*24)*32
      ctx.beginPath()
      ctx.moveTo(x,y)
      for (let n=0;n<4;n++) {
        if (n%2) x += (random()>.5?1:-1)*64
        else y += (random()>.5?1:-1)*96
        ctx.lineTo(x,y)
      }
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x,y,12,0,6.29)
      ctx.fill()
    }
  } else if (pattern === 6) {
    for (const s of [0,1]) for (let y=90;y<720;y+=74) {
      const x = s ? 512 : 0, d = s ? -1 : 1, tip = 150+random()*90
      shape(x,y,x+d*tip,y+44+random()*26,x,y+38)
    }
  }
  ctx.restore()
}

// Keep the identification panel on the same subdivided surface as the damage.
// Coordinates are measured from the axle plane, like the combat hit positions.
export function accessPanel(model: Model | undefined, look: Look, color: string) {
  const ctx = drawing(512,768)
  const w = model === 'Buzzsaw' ? .522 : model === 'Roller' ? .709 : .611
  const length = model === 'Sweeper' ? .669 : .747
  const z = model === 'Sweeper' ? .096 : .018
  const top = model === 'Roller' ? .164 : model === 'Sweeper' ? .19 : .215
  const g = new T.PlaneGeometry(w,length,26,34)
  const position = g.getAttribute('position')
  const ink = '#111823', trim = trims[look.trim][1]
  ctx.fillStyle = color
  ctx.fillRect(0,0,512,768)
  ctx.fillStyle = ink
  ctx.fillRect(0,0,512,116)
  ctx.fillRect(0,653,512,115)
  livery(ctx,look.pattern,trim)
  ctx.fillStyle = '#fafafa'
  ctx.font = 'italic 900 70px "Barlow Condensed"'
  ctx.textAlign = 'center'
  ctx.fillText(model?.toUpperCase() ?? 'TORQUE',256,79)
  // An outline keeps the number readable over every pattern and paint.
  ctx.font = 'italic 900 392px "Barlow Condensed"'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 26
  ctx.strokeStyle = color
  const digits = String(look.number).padStart(2,'0')
  ctx.strokeText(digits,252,517,359)
  ctx.fillStyle = trim
  ctx.fillText(digits,252,517,359)
  ctx.lineWidth = 5
  ctx.strokeStyle = ink
  ctx.strokeText(digits,252,517,359)
  ctx.fillStyle = color
  ctx.fillRect(66,533,364,92)
  ctx.fillStyle = ink
  ctx.fillRect(119,546,257,12)
  ctx.font = '800 31px Oxanium'
  ctx.fillText(specs[model ?? 'Chopper'].drive+'WD   /   '+specs[model ?? 'Chopper'].mass+' KG',246,609)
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
  const panel = new T.Mesh(g,enamel('#ffffff',map,look.finish))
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
