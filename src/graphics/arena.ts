import * as T from 'three'
import { HALF } from '../simulation'
import { floor } from './floor'
import { batch, box, drawing, flare, lit, paint, panel, randomSource, texture } from './parts'

function shutter(id: number) {
  const ctx = drawing(768, 512)
  ctx.fillStyle = '#233241'
  ctx.fillRect(0, 0, 768, 512)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#eaf2f8'
  ctx.font = '800 320px "Barlow Condensed"'
  ctx.fillText('0' + id, 384, 355)
  ctx.fillStyle = '#ffb000'
  for (let x = -60; x < 800; x += 90) {
    ctx.save()
    ctx.translate(x, 434)
    ctx.transform(1, 0, -0.6, 1, 0, 0)
    ctx.fillRect(0, 0, 46, 54)
    ctx.restore()
  }
  for (let y = 0; y < 512; y += 24) {
    ctx.fillStyle = '#04091495'
    ctx.fillRect(0, y, 768, 4)
    ctx.fillStyle = '#ddeeff30'
    ctx.fillRect(0, y + 4, 768, 2)
  }
  const shading = ctx.createLinearGradient(0, 0, 768, 0)
  for (const [k, v] of [[0, 0.8], [0.13, 0.28], [0.5, 0], [0.87, 0.28], [1, 0.8]]) {
    shading.addColorStop(k, 'rgba(0,0,0,' + v + ')')
  }
  ctx.fillStyle = shading
  ctx.fillRect(0, 0, 768, 512)
  return new T.MeshBasicMaterial({ map: texture(ctx) })
}

function sign() {
  const ctx = drawing(1024, 144)
  ctx.fillStyle = '#090e14'
  ctx.fillRect(0, 0, 1024, 144)
  ctx.font = 'italic 800 120px "Barlow Condensed"'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f4f7ff'
  ctx.fillText('STEEL BOX', 512, 115)
  ctx.fillStyle = '#ffb70b'
  for (const start of [71, 790]) {
    for (let i = 0; i < 3; i++) {
      ctx.save()
      ctx.translate(start + i * 63, 34)
      ctx.transform(1, 0, -0.4, 1, 0, 0)
      ctx.fillRect(0, 0, 36, 76)
      ctx.restore()
    }
  }
  return new T.MeshBasicMaterial({ map: texture(ctx) })
}

function barrier() {
  const ctx = drawing(1024, 128)
  ctx.fillStyle = '#161c21'
  ctx.fillRect(0, 0, 1024, 128)
  for (let x = -1; x < 1050; x += 128) {
    ctx.fillStyle = '#f3a310'
    ctx.save()
    ctx.translate(x, 0)
    ctx.transform(1, 0, -0.5, 1, 0, 0)
    ctx.fillRect(0, 0, 64, 128)
    ctx.restore()
  }
  const random = randomSource(198)
  ctx.fillStyle = '#21272f8a'
  for (let i = 0; i < 2200; i++) {
    ctx.fillRect(random() * 1024, random() * 128, random() * 14, random() * 3)
  }
  return new T.MeshStandardMaterial({ map: texture(ctx) })
}

export function arena(scene: T.Scene) {
  floor(scene)
  scene.background = new T.Color(0x0c1622)
  scene.fog = new T.FogExp2(0x0b1928, 0.016)
  const shell = paint(0x171f2b)
  const black = paint(0x090d13, 0.23)
  const steel = paint(0x647083)
  const gold = paint(0xffa400, 0.2)
  const tube = lit(0xe9faff)
  const warm = lit(0xffaf1f)
  const red = lit(0xff3e1c)
  const glass = new T.MeshPhysicalMaterial({
    color: 0x6faae0, transparent: true, opacity: 0.13, depthWrite: false,
    roughness: 0.13, metalness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08,
  })
  const title = sign()
  const stripes = barrier()
  const random = randomSource(241)

  for (let wall = 0; wall < 4; wall++) {
    const side = new T.Group()
    side.rotation.y = -wall * Math.PI / 2
    side.translateZ(-HALF)
    // The bays stretch with the arena. The gate and the sign keep their shape.
    side.scale.x = HALF / 9
    scene.add(side)
    const gate = new T.Group()
    gate.scale.x = 9 / HALF * 1.2
    gate.scale.y = 1.12
    side.add(gate)
    // Service galleries, steel cross-bracing and walkways outside the glass.
    box(side, black, 26, 10, 0.25, 0, 4, -4.6)
    for (let level = 0; level < 3; level++) {
      const h = 0.45 + 2.3 * level
      box(side, shell, 23, 0.28, 2, 0, h, -3.1)
      for (let n = -6; n <= 6; n++) {
        const x = 1.8 * n
        box(side, steel, 0.065, 1, 0.065, x, h + 0.5, -2.08)
        box(side, black, 1.66, 1.16, 0.24, x, h + 1.15, -4.3)
        box(side, shell, 0.18, 2.5, 0.28, x, h + 1.15, -3.92)
        if (random() < 0.8) {
          box(side, random() > 0.15 ? tube : warm, 1.28, 0.045, 0.054, x, h + 1.86, -3.85)
        }
        for (let l = 0; l < 4; l++) {
          box(side, random() > 0.6 ? red : tube, 0.03 + random() * 0.1, 0.03, 0.025,
            x + random() - 0.45, h + 0.62 + random() * 0.2, -3.8)
        }
      }
      for (const offset of [0.43, 0.94]) box(side, steel, 23, 0.048, 0.06, 0, h + offset, -2.08)
    }
    for (const x of [-8.97, -6.65, -4.32, -2, 2, 4.32, 6.65, 8.97]) {
      box(side, black, 0.2, 6, 0.38, x, 3, -0.22)
      box(side, steel, 0.085, 3.4, 0.04, x, 1.7, -0.018)
      for (let i = 0; i < 4; i++) {
        box(side, steel, 0.055, 1.34, 0.055, x, 0.62 + i * 1.25, -0.62).rotation.x = (i % 2 ? 1 : -1) * 0.45
      }
      box(side, black, 0.09, 5.6, 0.09, x, 2.8, -0.95)
      box(side, gold, 0.19, 0.4, 0.14, x, 0.35, -0.065)
      box(side, warm, 0.08, 0.44, 0.046, x, 0.98, -0.016)
    }
    for (const h of [0.61, 2.8, 3.47, 5.1]) {
      box(side, shell, 18, 0.13, 0.2, 0, h, -0.15)
    }
    for (let i = -12; i < 12; i++) {
      box(side, steel, 0.048, 0.98, 0.05, i * 0.75 + 0.375, 3.13, -0.42).rotation.z = (i % 2 ? 1 : -1) * 0.84
    }
    for (const s of [-1, 1]) {
      box(side, black, 7, 0.58, 0.35, s * 5.5, 0.29, -0.18)
      panel(side, glass, 7, 2.1, s * 5.5, 1.7, -0.115)
      for (let i = 0; i < 3; i++) {
        const x = s * (3.16 + i * 2.33)
        box(side, steel, 2.26, 0.42, 0.14, x, 0.3, -0.063)
        panel(side, stripes, 2.23, 0.295, x, 0.29, 0.012)
        box(side, black, 1.92, 0.22, 0.26, x, 2.65, -0.05)
        box(side, tube, 1.73, 0.083, 0.05, x, 2.63, 0.088)
        flare(side, 0x81c9ff, 0.45, x, 2.63, 0.14, 3.7, 0.95)
        box(side, tube, 1.62, 0.026, 0.04, x, 0.55, 0.015)
        flare(side, 0x7bcaff, 0.25, x, 0.55, 0.05, 2.85, 0.43)
      }
      // Each bank of floodlights has a single additive light halo.
      const bank = s * 5.5
      // Angled overhead trusses stop just outside the playable footprint,
      // keeping the vertical camera unobstructed.
      for (let n = 0; n < 4; n++) {
        const a = s * (2.4 + n * 1.78)
        box(side, steel, 0.077, 2.18, 0.077, a, 4.36, -0.42).rotation.z = -s * 0.83
        box(side, steel, 0.077, 2.18, 0.077, a, 4.36, -0.42).rotation.z = s * 0.83
        box(side, tube, 1.22, 0.065, 0.16, a, 4.92, 0.035)
        flare(side, 0xa4dfff, 0.49, a, 4.92, 0.13, 3.1, 0.64)
      }
      box(side, black, 2.27, 0.61, 0.3, bank, 3.36, 0)
      for (let row = 0; row < 2; row++) for (let col = -3; col <= 3; col++) {
        box(side, tube, 0.235, 0.185, 0.08, bank + col * 0.304, 3.24 + row * 0.24, 0.178)
      }
      flare(side, 0xa6d5ff, 1, bank, 3.36, 0.32, 6.3, 3.2)
      flare(side, 0xa5e5ff, 0.8, bank, 3.36, 0.32, 8.2, 0.38)
      box(side, gold, 0.29, 2.65, 0.21, s * 1.81, 1.32, -0.1)
      box(side, black, 0.12, 2.65, 0.18, s * 1.58, 1.32, -0.11)
      box(side, warm, 0.055, 2.28, 0.035, s * 1.58, 1.32, 0.01)
      flare(side, 0xff8217, 0.37, s * 1.58, 1.32, 0.1, 0.48, 4.7)
      box(side, red, 0.13, 0.09, 0.13, s * 1.96, 3.39, -0.055)
      flare(side, 0xff2703, 0.8, s * 1.96, 3.39, 0.04, 0.72, 0.62)
    }
    panel(gate, shutter(wall + 1), 3.16, 2.62, 0, 1.31, -0.05)
    for (const s of [-1, 1]) {
      box(side, black, 0.26, 2.4, 0.035, s * 1.82, 1.35, 0.02)
      for (let n = 0; n < 12; n++) {
        box(side, n < 3 ? gold : steel, 0.18, 0.065, 0.055, s * 1.82, 0.36 + n * 0.176, 0.051).rotation.z = -s * 0.4
      }
    }
    box(gate, shell, 4.18, 0.77, 0.32, 0, 2.9, -0.12)
    panel(gate, title, 4, 0.59, 0, 2.9, 0.05)
    box(gate, tube, 2.82, 0.045, 0.07, 0, 2.53, 0.045)
    batch(side)
    batch(gate)
  }
}
