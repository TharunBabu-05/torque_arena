import * as T from 'three'
import { HALF } from '../simulation'
import { drawing, emblem, panel, randomSource, texture } from './parts'

// Layer grain at several scales, then score the plates with directional wear.
function plateMap() {
  const random = randomSource(2431)
  const ctx = drawing(1024)
  ctx.fillStyle = '#4c5665'
  ctx.fillRect(0, 0, 1024, 1024)
  for (const [size, strength] of [[8, 0.11], [40, 0.09], [180, 0.1], [1024, 0.21]]) {
    const noise = drawing(size)
    const img = noise.createImageData(size, size)
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = random() * 255
      img.data[i + 3] = 255
    }
    noise.putImageData(img, 0, 0)
    ctx.globalCompositeOperation = 'overlay'
    ctx.globalAlpha = strength
    ctx.drawImage(noise.canvas, 0, 0, 1024, 1024)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 900; i++) {
    ctx.save()
    ctx.translate(random() * 1024, random() * 1024)
    ctx.rotate(random() * 6.28)
    const len = 4 + Math.pow(random(), 5) * 140
    ctx.fillStyle = random() > 0.5 ? '#eafaff2b' : '#0006102f'
    ctx.fillRect(0, 0, len, random() * 1.2)
    ctx.restore()
  }
  for (let x = 0; x < 1024; x += 512) {
    for (let y = 0; y < 1024; y += 512) {
      ctx.fillStyle = 'rgba(23,32,40,' + random() * 0.12 + ')'
      ctx.fillRect(x, y, 512, 512)
      ctx.lineWidth = 3
      ctx.strokeStyle = '#b2bcc2'
      ctx.strokeRect(x + 4, y + 4, 506, 506)
      ctx.strokeStyle = '#1a2125'
      ctx.strokeRect(x + 1, y + 1, 510, 510)
      for (const u of [17, 495]) for (const v of [17, 495]) {
        for (const [radius, offset, color] of [[7, 1, '#a8b7c4'], [6, 0, '#20272b'], [4, 1, '#545a62']] as const) {
          ctx.beginPath()
          ctx.arc(x + u, y + v + offset, radius, 0, 2 * Math.PI)
          ctx.fillStyle = color
          ctx.fill()
        }
      }
    }
  }
  return texture(ctx, 4)
}

function markings() {
  const ctx = drawing(2048)
  const random = randomSource(82)
  ctx.translate(1024, 1024)
  const gold = '#ffb407'
  const chalk = '#edf3f3'
  const ring = (radius: number, width: number, color: string, span: number, start = 0) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.arc(0, 0, radius, start, start + span)
    ctx.stroke()
  }
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = gold
    ctx.fillRect(-930, -951, 1860, 8)
    for (let n = -15; n <= 15; n++) {
      ctx.save()
      ctx.translate(n * 61, -984)
      ctx.transform(1, 0, -0.7, 1, 0, 0)
      ctx.fillRect(0, 0, 31, 28)
      ctx.restore()
    }
    ctx.fillStyle = chalk
    ctx.fillRect(-3, 421, 6, 210)
    for (const side of [-1, 1]) {
      ctx.fillRect(side * 270, 466, 9, 110)
      ctx.fillRect(side * 270, 760, 9, 80)
      ctx.fillRect(side * 270, 466, -side * 70, 9)
      ctx.fillRect(side * 270, 832, -side * 70, 8)
    }
    ring(326, 16, gold, Math.PI / 2 - 0.1, 0.05)
    ring(295, 4, chalk, Math.PI / 2 - 0.1, 0.05)
    for (let j = -5; j <= 5; j++) {
      ctx.save()
      ctx.rotate(j * Math.PI / 24)
      ctx.fillStyle = j === 0 ? gold : chalk
      ctx.fillRect(-3, 348, 6, j === 0 ? 26 : 11)
      ctx.restore()
    }
    ctx.rotate(Math.PI / 2)
  }
  emblem(ctx, 0, 0, 294, chalk)
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 32000; i++) {
    ctx.fillRect(random() * 2048 - 1024, random() * 2048 - 1024, random() * 7, random() * 3)
  }
  ctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 54; i++) {
    ctx.save()
    ctx.translate(random() * 1600 - 800, random() * 1600 - 800)
    ctx.rotate(random() * 6.28)
    const r = 90 + random() * 450
    const length = random() * 1.75 + 0.05
    for (const offset of [0, 124]) {
      for (let line = 0; line < 8; line++) {
        ring(r + offset + line * 2.6, 2 + random() * 1.5, '#070c1210', length * (0.9 + random() * 0.1))
      }
    }
    ctx.restore()
  }
  return texture(ctx)
}

// Bake the spill from the fixed banks of lights into one floor-sized map.
function illumination() {
  const ctx = drawing(1024)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.translate(512, 512)
  ctx.globalCompositeOperation = 'lighter'
  const pool = (x: number, z: number, w: number, d: number, color: string) => {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(w, d)
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, '#000')
    ctx.fillStyle = gradient
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      pool(309 * s, 469, 122, 305, '#577ea1')
      pool(90 * s, 508, 32, 235, '#b7680c')
      for (let n = 0; n < 3; n++) pool(s * (179 + 132 * n), 495, 84, 76, '#6797b6')
    }
    ctx.rotate(Math.PI / 2)
  }
  return texture(ctx)
}

export function floor(scene: T.Scene) {
  const width = HALF * 2
  const map = plateMap()
  const roughness = map.clone()
  roughness.colorSpace = T.NoColorSpace
  const metal = new T.MeshStandardMaterial({
    map, metalness: 0.47, roughnessMap: roughness, roughness: 1.86,
    bumpMap: roughness, bumpScale: 0.007, emissiveMap: illumination(),
    emissive: 0xffffff, emissiveIntensity: 0.58,
  })
  const base = panel(scene, metal, width, width, 0, 0, 0)
  base.rotation.x = -Math.PI / 2
  base.receiveShadow = true
  const lines = panel(scene, new T.MeshStandardMaterial({
    map: markings(), transparent: true, depthWrite: false, opacity: 0.82, roughness: 0.67,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }), width, width, 0, 0.001, 0)
  lines.rotation.x = -Math.PI / 2
  lines.renderOrder = -2
  lines.receiveShadow = true
}
