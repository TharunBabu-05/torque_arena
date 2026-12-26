import * as T from 'three'
import { GRID_RADIUS, HALF, layouts, type Solid } from '../venue'
import { arenaReflections, art, quality } from './finish'
import { batch, box, drawing, emblem, flare, lit, paint, panel, randomSource, texture } from './parts'
import { drift, surfaces } from './surfaces'

type Theme = Exclude<keyof typeof layouts, 'Steel Box' | 'Garden Yard'>
type Ink = CanvasRenderingContext2D
const WIDE = HALF * 2

const cylinders = new Map<string, T.BufferGeometry>()
function can(parent: T.Object3D, mat: T.Material, r: number, h: number, x: number, y: number, z: number, top = r, segments = 20) {
  const key = [r, h, top, segments].join()
  if (!cylinders.has(key)) cylinders.set(key, new T.CylinderGeometry(top, r, h, segments))
  const mesh = new T.Mesh(cylinders.get(key)!, mat)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
const pipe = (parent: T.Object3D, mat: T.Material, r: number, length: number, x: number, y: number, z: number) => {
  const mesh = can(parent, mat, r, length, x, y, z, r, 12)
  mesh.rotation.z = Math.PI / 2
  return mesh
}
const torus = new T.TorusGeometry(1, .3, 9, 28)
const hoop = new T.TorusGeometry(1, .06, 8, 44)

function sides(root: T.Group, build: (side: T.Group, wall: number) => void) {
  for (let wall = 0; wall < 4; wall++) {
    const side = new T.Group()
    side.rotation.y = -wall * Math.PI / 2
    side.translateZ(-HALF)
    root.add(side)
    build(side, wall)
    batch(side)
  }
}

function speckle(ctx: Ink, seed: number, layers: [number, number][]) {
  const random = randomSource(seed), { width } = ctx.canvas
  ctx.save()
  ctx.globalCompositeOperation = 'overlay'
  for (const [size, strength] of layers) {
    const noise = drawing(size)
    const image = noise.createImageData(size, size)
    for (let i = 0; i < image.data.length; i += 4) {
      image.data[i] = image.data[i + 1] = image.data[i + 2] = random() * 255
      image.data[i + 3] = 255
    }
    noise.putImageData(image, 0, 0)
    ctx.globalAlpha = strength
    ctx.drawImage(noise.canvas, 0, 0, width, width)
  }
  ctx.restore()
}

function sign(text: string, back: string, ink: string, accent: string, glow = false) {
  const ctx = drawing(1024, 144)
  ctx.fillStyle = back
  ctx.fillRect(0, 0, 1024, 144)
  ctx.textAlign = 'center'
  ctx.font = 'italic 900 116px "Barlow Condensed"'
  if (glow) { ctx.shadowColor = ink; ctx.shadowBlur = 24 }
  ctx.fillStyle = ink
  ctx.fillText(text, 560, 113)
  ctx.shadowColor = accent
  emblem(ctx, 130, 74, 88, accent)
  return new T.MeshBasicMaterial({ map: texture(ctx) })
}

// Repeating detail, one floor-sized drawing of markings and one of baked light.
function ground(root: T.Group, tile: Ink, repeat: number, lines: (ctx: Ink) => void, light: (ctx: Ink) => void,
                metalness: number, roughness: number, relief: number, gloss = 0) {
  const map = texture(tile, repeat)
  map.anisotropy = 4
  const spill = drawing(1024)
  spill.fillStyle = '#000'
  spill.fillRect(0, 0, 1024, 1024)
  spill.translate(512, 512)
  spill.scale(1024 / WIDE, 1024 / WIDE)
  spill.globalCompositeOperation = 'lighter'
  light(spill)
  const mat = new T.MeshStandardMaterial({
    map, metalness, roughness, normalMap: art.plateNormal, normalScale: new T.Vector2(relief, relief),
    emissiveMap: texture(spill), emissive: 0xffffff, emissiveIntensity: .8,
  })
  if (gloss) arenaReflections(mat, gloss)
  const base = panel(root, mat, WIDE, WIDE, 0, 0, 0)
  base.rotation.x = -Math.PI / 2
  base.receiveShadow = true
  const ink = drawing(2048)
  ink.translate(1024, 1024)
  ink.scale(2048 / WIDE, 2048 / WIDE)
  lines(ink)
  const top = panel(root, new T.MeshStandardMaterial({
    map: texture(ink), transparent: true, depthWrite: false, roughness: .7,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }), WIDE, WIDE, 0, .001, 0)
  top.rotation.x = -Math.PI / 2
  top.renderOrder = -2
  top.receiveShadow = true
}

function pool(ctx: Ink, x: number, z: number, w: number, d: number, color: string) {
  ctx.save()
  ctx.translate(x, z)
  ctx.scale(w, d)
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  fade.addColorStop(0, color)
  fade.addColorStop(1, '#000')
  ctx.fillStyle = fade
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

// Court markings are drawn in meters. Scuffs then erase part of the paint.
function court(ctx: Ink, main: string, accent: string, wear: number) {
  const random = randomSource(82)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = main
    ctx.fillRect(1.1 - HALF, .85 - HALF, WIDE - 2.2, .1)
    for (let n = -29; n <= 29; n++) {
      ctx.save()
      ctx.translate(n * .62, .38 - HALF)
      ctx.transform(1, 0, -.7, 1, 0, 0)
      ctx.fillRect(0, 0, .32, .34)
      ctx.restore()
    }
    ctx.fillStyle = accent
    for (const s of [-1, 1]) {
      ctx.fillRect(s * 1.1, GRID_RADIUS - .9, .08, 1.9)
      ctx.fillRect(s * 1.1, GRID_RADIUS - .9, -s * .6, .08)
      ctx.fillRect(s * 1.1, GRID_RADIUS + .92, -s * .6, .08)
    }
    ctx.lineWidth = .16
    ctx.strokeStyle = main
    ctx.beginPath()
    ctx.arc(0, 0, 3.4, .06, Math.PI / 2 - .06)
    ctx.stroke()
    ctx.rotate(Math.PI / 2)
  }
  emblem(ctx, 0, 0, 3.6, accent)
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < wear; i++) ctx.fillRect(random() * WIDE - HALF, random() * WIDE - HALF, random() * .1, random() * .045)
  ctx.globalCompositeOperation = 'source-over'
}

function container(color: string, text: string, rust: number, seed: number) {
  const random = randomSource(seed), ctx = drawing(512, 256)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 512, 256)
  for (let x = 0; x < 512; x += 24) {
    ctx.fillStyle = '#00000048'
    ctx.fillRect(x, 12, 7, 232)
    ctx.fillStyle = '#ffffff24'
    ctx.fillRect(x + 11, 12, 4, 232)
  }
  ctx.fillStyle = '#ffffffd8'
  ctx.font = '800 92px "Barlow Condensed"'
  ctx.fillText(text, 38, 152)
  ctx.font = '600 26px "Barlow Condensed"'
  ctx.fillText('MAX GROSS  30 480 KG', 40, 188)
  for (let i = 0; i < rust * 260; i++) {
    const x = random() * 512, y = Math.pow(random(), 2) * 256
    ctx.fillStyle = ['#5a260e', '#7b3a16', '#2d1710'][i % 3] + '66'
    ctx.beginPath()
    ctx.ellipse(x, y, random() * 14, random() * 9, 0, 0, 6.29)
    ctx.fill()
    ctx.fillRect(x, y, 1 + random() * 3, random() * 60)
  }
  ctx.strokeStyle = '#0000006c'
  ctx.lineWidth = 16
  ctx.strokeRect(0, 0, 512, 256)
  return new T.MeshStandardMaterial({ map: texture(ctx), metalness: .3, roughness: .62 })
}

function hazard(a: string, b: string) {
  const ctx = drawing(1024, 64)
  ctx.fillStyle = a
  ctx.fillRect(0, 0, 1024, 64)
  ctx.fillStyle = b
  for (let x = -64; x < 1088; x += 64) {
    ctx.beginPath()
    for (const [dx, y] of [[0, 64], [32, 0], [64, 0], [32, 64]]) ctx.lineTo(x + dx, y)
    ctx.fill()
  }
  speckle(ctx, 4, [[90, .3]])
  return new T.MeshStandardMaterial({ map: texture(ctx), roughness: .6 })
}

// An equirectangular painting serves as the distant scenery.
function backdrop(stops: [number, string][], paintSky: (ctx: Ink, random: () => number) => void) {
  const ctx = drawing(2048, 1024)
  const fill = ctx.createLinearGradient(0, 0, 0, 1024)
  for (const [at, color] of stops) fill.addColorStop(at, color)
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 2048, 1024)
  paintSky(ctx, randomSource(77))
  const map = texture(ctx)
  map.mapping = T.EquirectangularReflectionMapping
  return map
}
function stars(ctx: Ink, random: () => number, count: number) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = 'rgba(225,240,255,' + (.2 + random() * .8) + ')'
    ctx.fillRect(random() * 2048, random() * 430, 1 + random() * 1.6, 1 + random() * 1.6)
  }
}

function foundry(root: T.Group, solids: Solid[]) {
  const tile = drawing(1024), random = randomSource(18)
  tile.fillStyle = '#17130f'
  tile.fillRect(0, 0, 1024, 1024)
  for (let row = 0; row < 8; row++) for (let col = -1; col < 4; col++) {
    const x = col * 256 + (row % 2) * 128, v = 50 + random() * 22
    tile.fillStyle = 'rgb(' + [v + 9, v + 1, v - 6].map(Math.round) + ')'
    tile.fillRect(x + 4, row * 128 + 4, 248, 120)
    tile.fillStyle = '#ffffff12'
    tile.fillRect(x + 4, row * 128 + 4, 248, 3)
  }
  speckle(tile, 6, [[12, .22], [70, .2], [512, .3]])
  ground(root, tile, 7, ctx => court(ctx, '#ff9a1f', '#f3dcc0', 26000), ctx => {
    for (const z of layouts['Molten Foundry'].zones) pool(ctx, z.x, z.z, z.rx * 2.3, z.rz * 2.3, '#c8430a')
    for (let i = 0; i < 4; i++) {
      for (const x of [-7, 0, 7]) pool(ctx, x, HALF - .6, 2.6, 4.6, '#8c3509')
      ctx.rotate(Math.PI / 2)
    }
  }, .34, .66, .7)

  const iron = paint(0x2a2420, .5, .62), dark = paint(0x120e0c, .3, .8), steel = paint(0x5d5650, .7, .45)
  const amber = lit(0xffb14a), molten = lit(0xff7a1c), stripes = hazard('#1d1916', '#e08a12')
  const brick = drawing(1024, 512)
  brick.fillStyle = '#160d0a'
  brick.fillRect(0, 0, 1024, 512)
  for (let row = 0; row < 26; row++) for (let col = -1; col < 21; col++) {
    const v = random()
    brick.fillStyle = 'rgb(' + [62 + v * 34, 28 + v * 16, 18 + v * 10].map(Math.round) + ')'
    brick.fillRect(col * 50 + (row % 2) * 25, row * 20, 47, 17)
  }
  speckle(brick, 5, [[60, .3], [8, .4]])
  const masonry = new T.MeshStandardMaterial({ map: texture(brick), roughness: .92 })
  masonry.map!.repeat.set(2, 1)
  const title = sign('MOLTEN FOUNDRY', '#140c08', '#ffd9a4', '#ff7a1c')
  const mouth = drawing(256, 256)
  const glow = mouth.createLinearGradient(0, 0, 0, 256)
  for (const [at, color] of [[0, '#5b1204'], [.45, '#ff5a0c'], [.8, '#ffc04a'], [1, '#fff1b8']] as const) glow.addColorStop(at, color)
  mouth.fillStyle = glow
  mouth.fillRect(0, 0, 256, 256)
  mouth.fillStyle = '#1b0904'
  for (let x = 20; x < 256; x += 44) mouth.fillRect(x, 0, 13, 256)
  const furnace = new T.MeshBasicMaterial({ map: texture(mouth) })
  sides(root, (side, wall) => {
    panel(side, masonry, WIDE + 6, 9, 0, 4.5, -2.2)
    box(side, iron, WIDE, .6, .36, 0, .3, -.18)
    for (let i = -4; i <= 4; i++) panel(side, stripes, WIDE / 9 - .1, .24, i * WIDE / 9, .3, .006)
    box(side, steel, WIDE, .09, .4, 0, .64, -.18)
    for (const y of [1.02, 1.36]) pipe(side, steel, .035, WIDE, 0, y, -.18)
    for (let i = -8; i <= 8; i++) {
      const x = i * 2.32
      box(side, iron, .1, .8, .1, x, 1, -.18)
      if (i % 2) continue
      // Riveted columns hold the crane rails.
      box(side, iron, .5, 7.4, .12, x, 3.7, -1.2)
      box(side, iron, .14, 7.4, .5, x, 3.7, -1.42)
      for (let n = 0; n < 6; n++) for (const s of [-1, 1]) box(side, steel, .05, .05, .04, x + s * .18, .9 + n * 1.12, -1.13)
      box(side, amber, .12, .5, .05, x, 2.5, -1.12)
      flare(side, 0xff9a3c, .55, x, 2.5, -1.02, 1.2, 1.9)
    }
    for (const x of [-13.95, -9.3, -4.65, 4.65, 9.3, 13.95]) {
      box(side, iron, 2.8, 2.7, .4, x, 1.62, -1.98)
      panel(side, furnace, 2, 1.75, x, 1.6, -1.77)
      for (const s of [-1, 1]) box(side, dark, .28, 2.2, .3, x + s * 1.18, 1.6, -1.72)
      box(side, dark, 2.65, .34, .34, x, 2.7, -1.72)
      flare(side, 0xff5b10, .85, x, 1.4, -1.45, 5.2, 4.2)
    }
    for (const [y, r] of [[4.4, .22], [5.05, .13], [5.5, .3]]) {
      pipe(side, y < 5 ? steel : iron, r, WIDE + 4, 0, y, -1.75)
      for (let i = -7; i <= 7; i++) pipe(side, iron, r + .05, .16, i * 2.9 + .9, y, -1.75)
    }
    box(side, iron, WIDE + 4, .5, .55, 0, 6.6, -1.1)
    for (let i = -7; i <= 7; i++) {
      const x = i * 2.6 + .7, length = 1 + random() * 1.5
      box(side, steel, .035, length, .035, x, 6.3 - length / 2, -1)
      const hook = new T.Mesh(hoop, steel)
      hook.scale.setScalar(.13)
      hook.position.set(x, 6.2 - length, -1)
      side.add(hook)
    }
    if (wall % 2 === 0) {
      // A ladle pours a bright stream into the channel behind the barrier.
      can(side, iron, .72, 1.4, 0, 4.7, -1.5, .95)
      can(side, molten, .85, .03, 0, 5.38, -1.5)
      box(side, molten, .13, 3.6, .1, .82, 3.05, -1.1)
      flare(side, 0xff8420, .9, .82, 3, -.95, 1.7, 5.8)
      flare(side, 0xffa030, .8, .82, 1.1, -.9, 3.2, 1.8)
    }
    box(side, dark, 5.6, .95, .2, 0, 3.4, -.95)
    panel(side, title, 5.4, .76, 0, 3.4, -.84)
  })

  // Crucibles double as cover.
  const cover = new T.Group()
  const pot = new T.LatheGeometry([[0, 0], [.6, 0], [.68, .08], [.78, 1.45], [.84, 1.5], [.84, 1.68], [.7, 1.7], [.66, 1.5], [0, 1.5]]
    .map(([x, y]) => new T.Vector2(x, y)), 36)
  for (const s of solids) {
    const shell = new T.Mesh(pot, iron)
    shell.position.set(s.x, 0, s.z)
    cover.add(shell)
    can(cover, molten, .69, .04, s.x, 1.55, s.z)
    for (const y of [.35, 1.02]) {
      const band = new T.Mesh(hoop, steel)
      band.position.set(s.x, y, s.z)
      band.rotation.x = Math.PI / 2
      band.scale.set(.7 + y * .06, .7 + y * .06, .8)
      cover.add(band)
    }
    for (const a of [0, 1, 2, 3]) {
      const lamp = box(cover, amber, .16, .06, .03, s.x, .68, s.z)
      lamp.rotation.y = a * Math.PI / 2
      lamp.translateZ(.735)
    }
    flare(root, 0xff7a20, .8, s.x, 1.72, s.z, 2.6, 1.3)
  }
  batch(cover, true)
  root.add(cover)
}

function dock(root: T.Group, solids: Solid[]) {
  const tile = drawing(1024), random = randomSource(91)
  tile.fillStyle = '#7e8b96'
  tile.fillRect(0, 0, 1024, 1024)
  speckle(tile, 61, [[10, .2], [80, .22], [512, .3]])
  tile.strokeStyle = '#4c5862'
  tile.lineWidth = 7
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) tile.strokeRect(x * 512, y * 512, 512, 512)
  // Snow gathers in the joints and in shallow drifts.
  for (let i = 0; i < 260; i++) {
    const joint = i % 2, x = joint ? Math.round(random() * 2) * 512 + random() * 26 - 13 : random() * 1024
    const w = 18 + random() * 80
    const drifted = tile.createRadialGradient(0, 0, 0, 0, 0, w)
    drifted.addColorStop(0, 'rgba(238,247,255,' + (.18 + random() * .3) + ')')
    drifted.addColorStop(1, 'rgba(238,247,255,0)')
    tile.save()
    tile.translate(x, random() * 1024)
    tile.scale(joint ? .4 : 1, joint ? 1.6 : .55)
    tile.fillStyle = drifted
    tile.fillRect(-w, -w, w * 2, w * 2)
    tile.restore()
  }
  ground(root, tile, 5, ctx => {
    court(ctx, '#ff7b2e', '#f4fbff', 30000)
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = '#e8c341'
      for (const x of [-9.4, 9.4]) ctx.fillRect(x, -12.4, .12, 6.4)
      ctx.rotate(Math.PI / 2)
    }
  }, ctx => {
    for (let i = 0; i < 4; i++) {
      for (const x of [-9, 0, 9]) pool(ctx, x, HALF - 1, 3.4, 5.4, x ? '#3c5c70' : '#6b4a22')
      ctx.rotate(Math.PI / 2)
    }
  }, .08, .82, .28)

  const concrete = paint(0x8d99a3, .02, .92), snow = paint(0xeaf5ff, 0, .95), steel = paint(0x46525e, .6, .5)
  const orange = paint(0xe5662a, .2, .55), lamp = lit(0xdaf4ff), warm = lit(0xffc06a)
  const boxes = [container('#1f6f8f', 'POLAR', .2, 3), container('#b8472a', 'NORDSJØ', .35, 5),
    container('#d7dde0', 'ARCTIC', .15, 8), container('#2d7a55', 'FJORD', .25, 13)]
  const title = sign('FROST DOCK', '#0d2230', '#eaf8ff', '#ff7b2e')
  sides(root, (side, wall) => {
    // Concrete road barriers carry a continuous cap of snow.
    for (let i = -6; i <= 6; i++) {
      const x = i * 3.12
      box(side, concrete, 3.02, .34, .6, x, .17, -.3)
      box(side, concrete, 3.02, .5, .3, x, .56, -.3)
      box(side, snow, 3.0, .09, .36, x, .84, -.3, .04)
      box(side, orange, .5, .16, .02, x, .6, -.142)
    }
    box(side, snow, WIDE + 6, .22, 1.2, 0, .1, -1.3)
    for (let level = 0; level < 3; level++) for (let i = -4; i <= 4; i++) {
      if (level === 2 && random() < .55 || level === 1 && random() < .16) continue
      const x = i * 4.7 + (level % 2) * .7, z = -3.2 - level * .12
      box(side, boxes[Math.floor(random() * 4)], 4.5, 2, 2.1, x, 1 + level * 2.03, z)
      box(side, snow, 4.5, .1, 2.16, x, 2.05 + level * 2.03, z, .04)
    }
    for (const x of [-10.5, 0, 10.5]) {
      can(side, steel, .1, 6.4, x, 3.2, -1.35, .07)
      box(side, steel, 1.5, .1, .1, x, 6.3, -1.2)
      for (const s of [-1, 1]) {
        box(side, steel, .56, .3, .2, x + s * .55, 6.2, -1.1).rotation.x = .5
        box(side, lamp, .46, .2, .04, x + s * .55, 6.16, -.98).rotation.x = .5
      }
      flare(side, 0xbfe9ff, .85, x, 6.15, -.9, 4.6, 2.4)
      box(side, warm, .1, .42, .06, x, 1.5, -1.22)
      flare(side, 0xffa040, .5, x, 1.5, -1.15, .8, 1.4)
    }
    if (wall === 0) {
      // Gantry crane over the quay.
      for (const x of [-7.5, 7.5]) for (const z of [-4.6, -7.4]) box(side, orange, .5, 11, .5, x, 5.5, z)
      for (const z of [-4.6, -7.4]) box(side, orange, 21, .8, .4, 0, 10.7, z)
      box(side, steel, 1.6, 1, 2.6, 2.4, 10.2, -6)
      box(side, steel, .05, 3.6, .05, 2.4, 8, -6)
      box(side, boxes[1], 3.6, 1.5, 1.6, 2.4, 5.6, -6)
    }
    box(side, steel, 5.3, .92, .16, 0, 2.05, -1.02)
    panel(side, title, 5.1, .74, 0, 2.05, -.93)
    box(side, snow, 5.36, .1, .24, 0, 2.55, -1.02, .04)
  })
  const cover = new T.Group()
  solids.forEach((s, i) => {
    const crate = new T.Group()
    crate.position.set(s.x, 0, s.z)
    crate.rotation.y = s.yaw
    box(crate, boxes[i], s.w * 2, s.h - .1, s.d * 2, 0, (s.h - .1) / 2 + .02, 0)
    box(crate, snow, s.w * 2 + .04, .12, s.d * 2 + .04, 0, s.h - .05, 0, .05)
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      box(crate, steel, .09, s.h - .08, .09, x * (s.w - .03), s.h / 2 - .03, z * (s.d - .03))
      box(crate, warm, .07, .07, .03, x * (s.w - .2), s.h - .28, z * (s.d + .015))
    }
    batch(crate, true)
    cover.add(crate)
  })
  root.add(cover)
}

function circuit(root: T.Group, solids: Solid[]) {
  const tile = drawing(1024), random = randomSource(47)
  tile.fillStyle = '#15131f'
  tile.fillRect(0, 0, 1024, 1024)
  speckle(tile, 21, [[30, .16], [256, .2]])
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
    tile.fillStyle = 'rgba(120,110,170,' + random() * .1 + ')'
    tile.fillRect(x * 256 + 3, y * 256 + 3, 250, 250)
    tile.strokeStyle = '#2b2740'
    tile.lineWidth = 3
    tile.strokeRect(x * 256 + 3, y * 256 + 3, 250, 250)
  }
  const cyan = '#21e6ff', pink = '#ff3dc8', violet = '#8d5bff'
  ground(root, tile, 6, ctx => court(ctx, '#3b2f63', '#4c4278', 9000), ctx => {
    ctx.lineCap = 'round'
    const trace = (color: string, width: number, draw: () => void) => {
      for (const [w, alpha] of [[width * 7, .1], [width * 3, .22], [width, 1]]) {
        ctx.globalAlpha = alpha
        ctx.lineWidth = w
        ctx.strokeStyle = color
        ctx.beginPath()
        draw()
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
    // Racing lines link the pads, and circuit traces run to the walls.
    trace(cyan, .07, () => ctx.arc(0, 0, 8, 0, 6.29))
    trace(pink, .06, () => ctx.arc(0, 0, 3.4, 0, 6.29))
    trace(violet, .05, () => ctx.rect(1.1 - HALF, 1.1 - HALF, WIDE - 2.2, WIDE - 2.2))
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) trace(s > 0 ? pink : cyan, .045, () => {
        ctx.moveTo(s * .7, 3.6)
        ctx.lineTo(s * .7, 5.4)
        ctx.lineTo(s * 2.6, 7.3)
        ctx.lineTo(s * 2.6, 10.2)
        ctx.lineTo(s * 4.4, 12)
        ctx.lineTo(s * 4.4, HALF - 1.1)
      })
      pool(ctx, -7, HALF - .4, 6, 3.6, '#5c1650')
      pool(ctx, 7, HALF - .4, 6, 3.6, '#0d4a63')
      ctx.rotate(Math.PI / 2)
    }
    for (const s of solids) pool(ctx, s.x, s.z, 2, 2, '#6d2bb0')
  }, .5, .3, .35, .34)

  const shell = paint(0x12101c, .6, .4), trim = paint(0x37325a, .7, .35)
  const tubes = [lit(0x21e6ff), lit(0xff3dc8), lit(0x9b6bff), lit(0xffd24a)]
  const title = sign('NEON CIRCUIT', '#0c0818', '#ff7ae0', '#21e6ff', true)
  const towers = [0, 1, 2].map(n => {
    const ctx = drawing(128, 256)
    ctx.fillStyle = '#0a0916'
    ctx.fillRect(0, 0, 128, 256)
    for (let y = 6; y < 250; y += 10) for (let x = 6; x < 122; x += 10) {
      if (random() < .52) continue
      ctx.fillStyle = [['#ffd98a', '#8fdcff', '#ff8ae0'], ['#7ef3ff', '#5fb0ff', '#fff'], ['#ffb45e', '#ffe9b8', '#d08bff']][n][Math.floor(random() * 3)]
      ctx.globalAlpha = .25 + random() * .75
      ctx.fillRect(x, y, 6, 5)
    }
    return new T.MeshBasicMaterial({ map: texture(ctx) })
  })
  const screens = ['OVERDRIVE', 'FULL CHARGE', 'TORQUE FM'].map((text, n) => {
    const ctx = drawing(512, 256)
    const wash = ctx.createLinearGradient(0, 0, 512, 256)
    wash.addColorStop(0, ['#4a0a5e', '#062c4e', '#4d1230'][n])
    wash.addColorStop(1, ['#0b1c5a', '#5a0b52', '#2a0f66'][n])
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = [cyan, pink, violet][i % 3] + '50'
      ctx.fillRect(i * 62, 256 - 30 - random() * 120, 44, 256)
    }
    ctx.textAlign = 'center'
    ctx.font = 'italic 900 96px "Barlow Condensed"'
    ctx.shadowColor = ctx.fillStyle = ['#7ef3ff', '#ffd24a', '#ff8ae0'][n]
    ctx.shadowBlur = 18
    ctx.fillText(text, 256, 150)
    ctx.shadowBlur = 0
    ctx.fillStyle = '#00000050'
    for (let y = 0; y < 256; y += 4) ctx.fillRect(0, y, 512, 1.4)
    return new T.MeshBasicMaterial({ map: texture(ctx) })
  })
  sides(root, (side, wall) => {
    box(side, shell, WIDE, .7, .34, 0, .35, -.17)
    box(side, trim, WIDE, .06, .4, 0, .72, -.17)
    box(side, tubes[0], WIDE, .035, .03, 0, .6, .01)
    box(side, tubes[1], WIDE, .035, .03, 0, .14, .01)
    for (const y of [.14, .6]) for (const x of [-7, 7]) flare(side, y > .3 ? 0x21e6ff : 0xff3dc8, .5, x, y, .05, 15, .5)
    for (let i = -6; i <= 6; i++) {
      const x = i * 3.4
      box(side, shell, .32, 5.4, .4, x, 2.7, -.75)
      box(side, tubes[(i + 8 + wall) % 3], .06, 4.4, .04, x, 2.9, -.53)
      flare(side, [0x21e6ff, 0xff3dc8, 0x9b6bff][(i + 8 + wall) % 3], .5, x, 2.9, -.45, .8, 5.6)
    }
    for (const [x, n] of [[-8.5, wall], [8.5, wall + 1], [-1.7, wall + 2]]) {
      box(side, shell, 3.1, 1.75, .16, x, 3.2, -.95)
      panel(side, screens[n % 3], 2.94, 1.56, x, 3.2, -.86)
    }
    // Arches of tubing over the grandstand.
    for (let i = 0; i < 3; i++) {
      const arch = new T.Mesh(hoop, tubes[i])
      arch.position.set(0, .6, -2 - i * .9)
      arch.scale.set(11 + i * 2.2, 5.6 + i * .9, 1.1)
      side.add(arch)
    }
    for (let i = 0; i < 15; i++) {
      const h = 5 + random() * 13
      box(side, towers[i % 3], 2 + random() * 1.8, h, 2, -21 + i * 3 + random(), h / 2 - 1, -11 - random() * 8)
    }
    box(side, shell, 5.4, .95, .16, 0, 1.55, -.42)
    panel(side, title, 5.2, .76, 0, 1.55, -.33)
  })
  const cover = new T.Group()
  solids.forEach((s, i) => {
    can(cover, shell, s.w * .93, s.h - .1, s.x, s.h / 2 - .03, s.z, s.w * .93, 32)
    can(cover, trim, s.w, .09, s.x, .06, s.z, s.w, 32)
    can(cover, trim, s.w * .8, .08, s.x, s.h - .05, s.z, s.w * .6, 32)
    for (const y of [.26, .5, .74]) {
      const ring = new T.Mesh(hoop, tubes[(i + Math.round(y * 4)) % 2])
      ring.rotation.x = Math.PI / 2
      ring.scale.set(s.w * .95, s.w * .95, .7)
      ring.position.set(s.x, y, s.z)
      cover.add(ring)
    }
    can(cover, tubes[2], s.w * .4, .03, s.x, s.h + .005, s.z, s.w * .4, 32)
    flare(root, 0xb070ff, .65, s.x, .55, s.z, 2.7, 2)
  })
  batch(cover, true)
  root.add(cover)
}

function canyon(root: T.Group, solids: Solid[]) {
  const tile = drawing(1024), random = randomSource(66)
  tile.fillStyle = '#9a6a3f'
  tile.fillRect(0, 0, 1024, 1024)
  speckle(tile, 31, [[9, .3], [60, .28], [256, .25], [1024, .3]])
  for (let i = 0; i < 900; i++) {
    const r = 1 + Math.pow(random(), 4) * 11, x = random() * 1024, y = random() * 1024
    tile.fillStyle = '#2c1a0e55'
    tile.beginPath()
    tile.ellipse(x + r * .3, y + r * .4, r, r * .8, 0, 0, 6.29)
    tile.fill()
    const v = random() * 40
    tile.fillStyle = 'rgb(' + [128 + v, 92 + v, 62 + v].map(Math.round) + ')'
    tile.beginPath()
    tile.ellipse(x, y, r, r * .8, random() * 3, 0, 6.29)
    tile.fill()
  }
  ground(root, tile, 5, ctx => {
    court(ctx, '#f4ead2', '#f4ead2', 60000)
    // Tire tracks pressed into the dirt.
    for (let i = 0; i < 26; i++) {
      ctx.save()
      ctx.translate(random() * 20 - 10, random() * 20 - 10)
      ctx.rotate(random() * 6.28)
      const r = 2 + random() * 6, length = .6 + random() * 1.4
      ctx.strokeStyle = '#3a1f0f38'
      ctx.lineWidth = .2
      ctx.setLineDash([.09, .06])
      for (const offset of [0, 1.1]) {
        ctx.beginPath()
        ctx.arc(0, 0, r + offset, 0, length)
        ctx.stroke()
      }
      ctx.restore()
    }
  }, ctx => {
    for (let i = 0; i < 4; i++) {
      for (const x of [-8, 8]) pool(ctx, x, HALF - .6, 4, 3.4, '#4a2408')
      ctx.rotate(Math.PI / 2)
    }
  }, .02, .95, .22)

  const rubber = paint(0x17171a, .05, .9), steel = paint(0x6c5b4c, .6, .6), rust = paint(0x7a3f1f, .4, .8)
  const bulb = lit(0xffd48a), wood = paint(0x7b5433, .02, .9)
  const boxes = [container('#8c3f22', 'MESA', 1, 23), container('#3f6470', 'ROUTE 9', .9, 24),
    container('#b98a2e', 'DUSTY', .8, 25), container('#5d6a4a', 'SCRAP CO', 1, 26)]
  const title = sign('SCRAP CANYON', '#3a1c0d', '#ffe6bd', '#ff9d3a')
  // Layered mesas: each ring of a cylinder is pushed in and out by strata.
  const cliffs = [0, 1, 2].map(n => {
    const geometry = new T.CylinderGeometry(4 - n * .5, 5.4, 9 + n * 2.6, 13, 9)
    const p = geometry.attributes.position, tint = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = Math.round(Math.atan2(p.getZ(i), p.getX(i)) * 10)
      const push = 1 + .16 * Math.sin(y * 2.3 + n * 2) + .17 * Math.sin(a * 1.7 + y * .5 + n * 5)
      p.setX(i, p.getX(i) * push)
      p.setZ(i, p.getZ(i) * push)
      const c = new T.Color().setHSL(.055 + .02 * Math.sin(y * 3), .5, .27 + .1 * Math.sin(y * 2.6 + n))
      tint.set([c.r, c.g, c.b], i * 3)
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
    const flat = geometry.toNonIndexed()
    flat.computeVertexNormals()
    return flat
  })
  const rock = new T.MeshStandardMaterial({ vertexColors: true, roughness: .97 })
  sides(root, (side, wall) => {
    // Half-buried tires and a guard rail of welded scrap.
    for (let i = -14; i <= 14; i++) {
      const tire = new T.Mesh(torus, rubber)
      tire.scale.set(.52, .52, .72)
      tire.position.set(i * 1.36, .2 + random() * .08, -.3)
      tire.rotation.set(0, random() * .24 - .12, random())
      side.add(tire)
    }
    box(side, rust, WIDE, .2, .07, 0, .86, -.12)
    box(side, steel, WIDE, .09, .09, 0, 1.02, -.12)
    for (let i = -7; i <= 7; i++) {
      box(side, wood, .16, 1.5, .16, i * 2.75, .75, -.2)
      box(side, bulb, .1, .1, .1, i * 2.75, 1.56, -.2)
      flare(side, 0xffb050, .6, i * 2.75, 1.56, -.15, 1.1, 1.1)
    }
    for (let level = 0; level < 2; level++) for (let i = -4; i <= 4; i++) {
      if (level && random() < .5) continue
      const stack = box(side, boxes[Math.floor(random() * 4)], 4.4, 1.95, 2, i * 4.75 + random() * .5, .97 + level * 1.97, -3 - random() * .4)
      stack.rotation.y = random() * .16 - .08
      stack.rotation.z = level * (random() * .06 - .03)
    }
    for (let i = 0; i < 6; i++) {
      const cliff = new T.Mesh(cliffs[(i + wall) % 3], rock)
      cliff.position.set(-22 + i * 9 + random() * 3, 3 + random() * 1.5, -13 - random() * 7)
      cliff.scale.setScalar(.9 + random() * .7)
      cliff.rotation.y = random() * 6
      side.add(cliff)
    }
    if (wall === 1) {
      // Scrapyard crane with a lifting magnet.
      box(side, rust, 1.1, 9, 1.1, -9, 4.5, -6)
      box(side, steel, 13, .5, .5, -4.4, 8.8, -6).rotation.z = .12
      box(side, steel, .05, 3, .05, 1, 7.9, -6)
      can(side, rust, .95, .4, 1, 6.3, -6)
      box(side, boxes[2], 1.9, .8, 1.3, 1, 5.7, -6).rotation.y = .5
    }
    for (const s of [-1, 1]) box(side, wood, .2, 3.3, .2, s * 2.5, 1.65, -.42)
    box(side, wood, 5.5, .98, .12, 0, 2.75, -.36)
    panel(side, title, 5.3, .78, 0, 2.75, -.29)
  })
  const cover = new T.Group()
  solids.forEach((s, i) => {
    const pile = new T.Group()
    pile.position.set(s.x, 0, s.z)
    pile.rotation.y = s.yaw
    if (s.shape === 'box') {
      box(pile, boxes[i % 4], s.w * 2, s.h - .04, s.d * 2, 0, s.h / 2, 0)
      for (const x of [-1, 1]) for (const z of [-1, 1]) box(pile, rust, .1, s.h, .1, x * (s.w - .04), s.h / 2, z * (s.d - .04))
    } else for (let n = 0; n < 4; n++) {
      const tire = new T.Mesh(torus, rubber)
      tire.scale.set(.73, .73, .5)
      tire.rotation.x = Math.PI / 2
      tire.position.set(Math.sin(n * 2.4) * .04, .15 + n * .3, Math.cos(n * 2.4) * .04)
      pile.add(tire)
    }
    batch(pile, true)
    cover.add(pile)
  })
  root.add(cover)
}

// Everything that sets the light and air of a venue. Colors are applied to a
// fixed set of lights, so changing arena never adds a light.
// A low-orbit transfer platform. The horizon, charging wells and shield
// panels use the same cyan as the tactical map.
function relay(root: T.Group, solids: Solid[]) {
  const tile = drawing(512)
  tile.fillStyle = '#111a2b'
  tile.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 4; i++) {
    tile.save()
    tile.translate(i % 2 * 256, Math.floor(i / 2) * 256)
    tile.beginPath()
    for (const [x, y] of [[4, 21], [21, 4], [235, 4], [252, 21], [252, 235], [235, 252], [21, 252], [4, 235]]) tile.lineTo(x, y)
    tile.closePath()
    tile.fillStyle = i % 3 ? '#475875' : '#3e5069'
    tile.fill()
    tile.strokeStyle = '#9fbbd8'
    tile.lineWidth = 2
    tile.stroke()
    tile.fillStyle = '#1a273f'
    for (let n = 0; n < 6; n++) tile.fillRect(26 + n * 8, 218, 5, 16)
    for (const x of [22, 234]) for (const y of [22, 234]) tile.fillRect(x - 3, y - 3, 6, 6)
    tile.restore()
  }
  speckle(tile, 98, [[32, .07], [512, .16]])
  ground(root, tile, 7, ctx => {
    court(ctx, '#4ddfff', '#cdefff', 4400)
    for (const z of layouts['Orbital Relay'].zones) {
      ctx.strokeStyle = '#9bfaff'
      ctx.lineWidth = .045
      ctx.beginPath()
      ctx.moveTo(z.x, z.z)
      ctx.lineTo(z.x * 1.24, z.z * 1.24)
      ctx.lineTo(z.x * 1.24, Math.sign(z.z) * HALF)
      ctx.stroke()
    }
  }, ctx => {
    for (const z of layouts['Orbital Relay'].zones) pool(ctx, z.x, z.z, 4, 4, '#0096d8')
    for (const x of [-HALF, HALF]) { pool(ctx, x, 0, 2, 15, '#365b96'); pool(ctx, 0, x, 15, 2, '#365b96') }
  }, .46, .41, .18, .45)
  const shell = paint(0xe6ebf3, .3), frame = paint(0x222b43), orange = paint(0xff5f20)
  const cyan = lit(0x53ecff), cells = lit(0x25418e), lamp = lit(0xff8c31), white = lit(0xe4faff)
  const title = sign('ORBITAL RELAY', '#101932', '#f5fcff', '#45eaff', true)
  sides(root, side => {
    box(side, frame, WIDE, 1.05, .38, 0, .46, -.19)
    box(side, cyan, WIDE, .065, .06, 0, 1, .01)
    panel(side, title, 5.6, .79, 0, .56, .014)
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = dir * (3.94 + i * 1.8)
        box(side, shell, 1.68, .72, .1, x, .53, .012, .05)
        box(side, frame, .58, .08, .06, x, .53, .07)
        box(side, orange, .18, .72, .03, x + dir * .5, .53, .08)
      }
      // Trussed towers and unfolded photovoltaic wings beyond the rail.
      const x = dir * 9
      box(side, frame, 1.25, 9.8, 1.1, x, 3, -4)
      for (const s of [-1, 1]) box(side, shell, .16, 9, .18, x + s * .56, 3, -3.38)
      for (let i = 0; i < 7; i++) box(side, shell, 1.58, .09, .08, x, .35 + i, -3.36).rotation.z = i % 2 ? .72 : -.72
      box(side, lamp, .8, .12, .6, x, 8, -4)
      const wing = new T.Group()
      wing.position.set(x, 5.6, -3)
      wing.rotation.x = -.38
      side.add(wing)
      box(wing, shell, 10.2, 2.9, .1, 0, 0, 0)
      for (let c = 0; c < 16; c++) for (let r = 0; r < 5; r++)
        box(wing, cells, .58, .51, .06, (c - 7.5) * .625, (r - 2) * .55, .06)
      box(wing, orange, .25, 3.15, .25, 0, 0, .1)
      batch(wing)
      for (const dx of [3.1, 12.6]) {
        box(side, frame, .35, 2.75, .5, dir * dx, 1.35, -.25)
        box(side, white, .17, 1.32, .03, dir * dx, 1.87, .02)
      }
    }
  })
  for (const s of solids) {
    const shield = new T.Group()
    shield.position.set(s.x, 0, s.z)
    shield.rotation.y = s.yaw
    root.add(shield)
    box(shield, frame, s.w * 2, s.h, s.d * 2, 0, s.h / 2, 0, .09)
    box(shield, shell, s.w * 2, .2, s.d * 2, 0, s.h - .1, 0, .04)
    for (const dir of [-1, 1]) {
      box(shield, cyan, 1.85, .09, .02, 0, .92, dir * s.d)
      for (let j = -2; j <= 2; j++) box(shield, orange, .13, .34, .03, j * .29, .5, dir * s.d).rotation.z = -.42
    }
    batch(shield, true)
  }
  return backdrop([[0, '#030516'], [.27, '#0c1031'], [.49, '#3d4794'], [.52, '#68bcfa'], [1, '#10142d']], (ctx, random) => {
    stars(ctx, random, 1700)
    // The ring plane crosses in front of the lower hemisphere.
    for (const [x, y, r] of [[500, 404, 144], [1500, 365, 67]]) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(-.24)
      const rings = (front: boolean) => {
        for (let n = 0; n < 52; n++) {
          if (n > 31 && n < 36) continue
          const radius = r * (1.18 + .012 * n)
          ctx.strokeStyle = 'rgba(197,202,255,' + (.22 + random() * .55) + ')'
          ctx.beginPath()
          ctx.ellipse(0, 0, radius, radius * .2, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2)
          ctx.stroke()
        }
      }
      rings(false)
      ctx.save()
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.shadowColor = '#659fff'
      ctx.shadowBlur = 32
      ctx.fillStyle = '#d8dcff'
      ctx.fill()
      ctx.clip()
      ctx.shadowBlur = 0
      for (let n = -r; n <= r; n += 2) {
        ctx.fillStyle = 'rgba(104,86,202,' + (.2 + .16 * Math.sin(n / 7) + .23 * random()) + ')'
        ctx.fillRect(-r, n, 2 * r, 2)
      }
      const shade = ctx.createRadialGradient(r * .4, r * .2, r * .56, r * .38, r * .15, r * 1.36)
      shade.addColorStop(0, '#0f1132ff'); shade.addColorStop(.7, '#131451ae'); shade.addColorStop(1, '#3475ff00')
      ctx.fillStyle = shade
      ctx.fillRect(-r, -r, 2 * r, 2 * r)
      ctx.restore()
      rings(true)
      ctx.restore()
    }
  })
}

// An offshore mill with timber decking, mooring capstans and geared wind rotors.
function mill(root: T.Group, solids: Solid[], rotors: T.Group[]) {
  const tile = drawing(512), random = randomSource(471)
  tile.fillStyle = '#33231c'
  tile.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 12; i++) {
    const y = i * 512 / 12
    tile.fillStyle = ['#966644', '#906246', '#ac7d58', '#a26b49'][i % 4]
    tile.fillRect(0, y, 512, 40)
    for (let j = 0; j < 90; j++) {
      tile.fillStyle = random() < .55 ? '#ffc37927' : '#3d1a0b21'
      tile.fillRect(random() * 512 - 80, y + random() * 39, 10 + random() * 180, random() * 2)
    }
    tile.fillStyle = '#38261d'
    const seam = (i % 3) * 166 + 52
    tile.fillRect(seam, y, 2, 40)
    for (const x of [-8, 8]) for (const dy of [8, 31]) tile.fillRect(seam + x, y + dy, 3, 3)
  }
  speckle(tile, 164, [[12, .12], [512, .27]])
  ground(root, tile, 7, ctx => {
    court(ctx, '#163d46', '#fff5d6', 18000)
    ctx.lineWidth = .09
    ctx.strokeStyle = '#ffdb90'
    for (const s of solids) {
      ctx.beginPath(); ctx.arc(s.x, s.z, 1.12, 0, Math.PI * 2); ctx.stroke()
    }
  }, ctx => {
    for (const z of layouts['Tidal Mill'].zones)
      pool(ctx, z.x, z.z, z.x ? 1.8 : 4.3, z.x ? 4.3 : 1.8, '#007379')
  }, .13, .59, .27)
  const iron = paint(0x173640), brass = paint(0xf5a126), cream = paint(0xfff2cb, .1)
  const teal = paint(0x178c8d), rust = paint(0xe3542c), light = lit(0xffe0a5)
  const title = sign('TIDAL MILL', '#063942', '#fff9df', '#52f2cf')
  sides(root, (side, wall) => {
    box(side, iron, WIDE, .56, .36, 0, .28, -.18)
    pipe(side, brass, .07, WIDE, 0, 1.05, -.1)
    pipe(side, cream, .036, WIDE, 0, .77, -.1)
    box(side, iron, 5.38, 1, .22, 0, .55, -.09)
    panel(side, title, 5.2, .73, 0, .63, .04)
    for (let i = -9; i <= 9; i++) {
      if (Math.abs(i) < 2) continue
      const x = i * 2
      can(side, teal, .17, 1.32, x, .66, -.18)
      can(side, light, .135, .1, x, 1.34, -.18)
      if (i % 2 === 0) {
        const buoy = new T.Mesh(torus, rust)
        buoy.scale.setScalar(.29)
        buoy.position.set(x + .66, .66, -.04)
        side.add(buoy)
        for (const dir of [-1, 1]) box(side, cream, .13, .2, .19, x + .66, .66 + dir * .29, -.04)
      }
    }
    // Small wave breakers and precast supports between turbines.
    for (let n = -4; n <= 4; n++) {
      const x = n * 3.8
      box(side, iron, 4, .58, 1.6, x, .13, -12)
      can(side, cream, .32, 1.34, x, .38, -12)
      can(side, rust, .34, .35, x, .7, -12)
    }
    for (const dir of [-1, 1]) {
      const x = dir * (7 + wall % 2 * 3), z = dir === -1 ? -7 : -18
      const y = (dir === -1 ? 7 : 9) + wall % 2
      can(side, cream, .68, y + 3, x, (y - 3) / 2, z, .25)
      can(side, rust, .64, 1, x, .8, z, .57)
      box(side, cream, .9, .8, 1.8, x, y, z, .16)
      const rotor = new T.Group()
      rotor.position.set(x, y, z + 1.2)
      rotor.rotation.z = random() * 6
      side.add(rotor)
      rotors.push(rotor)
      for (let j = 0; j < 3; j++) {
        const blade = new T.Group()
        blade.rotation.z = j * Math.PI * 2 / 3
        rotor.add(blade)
        const fin = can(blade, cream, .32, 4.5, 0, 2.55, 0, .085, 8)
        fin.scale.z = .38
        fin.rotation.z = -.05
        box(blade, rust, .18, .58, .08, .12, 4.56, .015)
      }
      can(rotor, brass, .43, .7, 0, 0, .18, .14).rotation.x = Math.PI / 2
    }
  })
  const cover = new T.Group()
  root.add(cover)
  for (const s of solids) {
    can(cover, iron, s.w, s.h, s.x, s.h / 2, s.z)
    for (let j = 0; j < 5; j++) can(cover, j % 2 ? iron : brass, s.w + .01, .16, s.x, .28 + j * .16, s.z)
    can(cover, teal, s.w, .14, s.x, s.h - .06, s.z)
    can(cover, cream, .39, .07, s.x, s.h + .03, s.z)
    can(cover, iron, .25, .1, s.x, s.h + .05, s.z)
  }
  batch(cover, true)
  return backdrop([[0, '#1a639e'], [.28, '#62c7d0'], [.44, '#ffcb91'], [.495, '#ff9768'],
    [.50, '#f8c483'], [.503, '#428ba3'], [.58, '#157f94'], [1, '#072838']], (ctx, rng) => {
    const sun = ctx.createRadialGradient(451, 441, 18, 451, 441, 176)
    sun.addColorStop(0, '#fffde4'); sun.addColorStop(.07, '#ffdf8f99'); sun.addColorStop(1, '#ffb06000')
    ctx.fillStyle = sun
    ctx.fillRect(270, 258, 362, 254)
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = 'rgba(255,242,215,' + rng() * .4 + ')'
      ctx.beginPath(); ctx.ellipse(rng() * 2048, 260 + rng() * 214, 22 + rng() * 88, 2 + rng() * 6, 0, 0, 6.29); ctx.fill()
    }
    for (let i = 0; i < 5200; i++) {
      const x = rng() * 2048
      ctx.fillStyle = Math.abs(x - 451) < rng() * 82 ? '#ffdc947a' : '#c3ffff37'
      ctx.fillRect(x, 515 + rng() * 130, 1 + rng() * 42, .4 + rng())
    }
  })
}

export interface Mood {
  sky: T.Texture | T.Color; skyPower?: number; blur?: number; fog: [number, number]
  environment: number; outside?: boolean; key: [number, number]; rim: [number, number]; fill: [number, number, number]
  haze: number; canopy?: boolean; gloss?: boolean
}

export class Stage {
  readonly root = new T.Group()
  readonly mood: Mood
  private readonly clock = { value: 0 }
  private readonly rotors: T.Group[] = []

  constructor(venue: Theme) {
    const { solids, zones } = layouts[venue], { root, clock } = this
    if (venue === 'Molten Foundry') {
      foundry(root, solids)
      drift(root, clock, 0xff8a30, 260, .045, [.25, .8, -.15], true)
      this.mood = { sky: new T.Color(0x0d0705), fog: [0x1c0c06, .02], environment: .34,
        key: [0xffc48e, 1.9], rim: [0xff6a24, 1.9], fill: [0xffb98a, 0x3c1206, .5], haze: 0xff7a30, gloss: true }
    } else if (venue === 'Frost Dock') {
      dock(root, solids)
      drift(root, clock, 0xf2faff, 900, .034, [.7, -1.1, .3])
      const sky = backdrop([[0, '#071a33'], [.34, '#1c4a6d'], [.47, '#8fb7c9'], [.5, '#e4cdb4'], [.51, '#5f7d90'], [1, '#33434f']], (ctx, random) => {
        stars(ctx, random, 360)
        // Aurora curtains above snowy ridges.
        for (let n = 0; n < 3; n++) for (let x = 0; x < 2048; x += 3) {
          const y = 190 + n * 55 + 42 * Math.sin(x * 2 * Math.PI * (2 + n) / 2048 + n) + 15 * Math.sin(x * 2 * Math.PI * 11 / 2048)
          const g = ctx.createLinearGradient(0, y - 90, 0, y + 34)
          g.addColorStop(0, 'rgba(90,160,255,0)')
          g.addColorStop(.75, 'rgba(70,255,190,' + (.09 + .07 * Math.sin(x * .043 + n * 3)) + ')')
          g.addColorStop(1, 'rgba(90,255,200,0)')
          ctx.fillStyle = g
          ctx.fillRect(x, y - 90, 3, 124)
        }
        for (const [height, color] of [[74, '#7898ab'], [40, '#4e6c80']] as const) {
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.moveTo(0, 520)
          for (let x = 0; x <= 2048; x += 16) {
            const t = x * 2 * Math.PI / 2048
            ctx.lineTo(x, 514 - height * Math.abs(.55 * Math.sin(t * 7 + height) + .3 * Math.sin(t * 17) + .15 * Math.sin(t * 41)))
          }
          ctx.lineTo(2048, 520)
          ctx.fill()
        }
      })
      this.mood = { sky, skyPower: .95, fog: [0x7f9fb2, .014], environment: .5,
        key: [0xffe3c4, 2.3], rim: [0x9fdcff, 1.8], fill: [0xc4e6ff, 0x5b6d78, .85], haze: 0xa8dcff }
    } else if (venue === 'Neon Circuit') {
      circuit(root, solids)
      drift(root, clock, 0xb98aff, 130, .03, [.1, .25, .1], true)
      const sky = backdrop([[0, '#05030f'], [.36, '#150a33'], [.48, '#54206e'], [.505, '#c23a8c'], [.52, '#0a0614'], [1, '#05030a']], (ctx, random) => {
        stars(ctx, random, 700)
        for (let layer = 0; layer < 2; layer++) for (let x = 0; x < 2048; x += 14 + random() * 20) {
          const h = 25 + random() * (layer ? 60 : 110), w = 12 + random() * 24
          ctx.fillStyle = layer ? '#0a0718' : '#1c1038'
          ctx.fillRect(x, 520 - h, w, h + 40)
          for (let i = 0; i < h / 4; i++) {
            ctx.fillStyle = ['#ffd58a', '#7ef3ff', '#ff7ae0'][i % 3] + '9c'
            ctx.fillRect(x + 2 + random() * (w - 5), 524 - random() * h, 2, 2)
          }
        }
      })
      this.mood = { sky, skyPower: 1.2, fog: [0x150a2c, .013], environment: .42,
        key: [0xcfc4ff, 1.7], rim: [0xff58cf, 2.6], fill: [0x6fd8ff, 0x5a1c66, .75], haze: 0xa070ff, gloss: true }
    } else if (venue === 'Orbital Relay') {
      const sky = relay(root, solids)
      drift(root, clock, 0x80daff, 110, .028, [0, .3, .12], true)
      this.mood = { sky, skyPower: 1.18, fog: [0x263566, .009], environment: .56,
        key: [0xe8f5ff, 2.6], rim: [0x8184ff, 2.5], fill: [0x87dcff, 0x50578c, .8], haze: 0x679bff, gloss: true }
    } else if (venue === 'Tidal Mill') {
      const sky = mill(root, solids, this.rotors)
      this.mood = { sky, skyPower: 1.24, fog: [0xffdab2, .009], environment: .56,
        key: [0xffe0ac, 3], rim: [0xffa762, 1.52], fill: [0xa0eaff, 0x917050, 1.12], haze: 0xffd298 }
    } else {
      canyon(root, solids)
      drift(root, clock, 0xe9bd85, 260, .026, [1.7, .06, .5])
      const sky = backdrop([[0, '#2f5f9e'], [.3, '#7ba3c2'], [.43, '#f0c48c'], [.495, '#ffb066'], [.51, '#a8673a'], [1, '#7d4f2e']], (ctx, random) => {
        const sun = ctx.createRadialGradient(1500, 392, 6, 1500, 392, 330)
        sun.addColorStop(0, '#fffbe6')
        sun.addColorStop(.07, '#ffe9b0')
        sun.addColorStop(.12, '#ffd08070')
        sun.addColorStop(1, '#ffb06000')
        ctx.fillStyle = sun
        ctx.fillRect(1100, 0, 800, 740)
        for (let i = 0; i < 60; i++) {
          ctx.fillStyle = 'rgba(255,232,205,' + random() * .2 + ')'
          ctx.beginPath()
          ctx.ellipse(random() * 2048, 150 + random() * 270, 60 + random() * 190, 3 + random() * 11, 0, 0, 6.29)
          ctx.fill()
        }
        for (const [height, color] of [[88, '#b5764c'], [48, '#8a5030']] as const) for (let x = -60; x < 2048; x += 90 + random() * 190) {
          const w = 70 + random() * 190, h = height * (.5 + random() * .5)
          ctx.fillStyle = color
          ctx.beginPath()
          for (const [dx, y] of [[-20, 520], [6, 520 - h * .5], [14, 520 - h], [w - 14, 520 - h], [w - 4, 520 - h * .45], [w + 24, 520]]) ctx.lineTo(x + dx, y)
          ctx.fill()
        }
      })
      this.mood = { sky, skyPower: 1.05, fog: [0xdba06b, .012], environment: .42,
        key: [0xffd9a2, 3.3], rim: [0xffa562, 1.2], fill: [0xffdcb0, 0x8a4f28, .95], haze: 0xffc27a }
    }
    surfaces(root, zones, clock)
    if (quality === 0) root.traverse(o => { if (o instanceof T.Sprite) o.visible = o.scale.x > 2 })
  }

  draw(dt: number) {
    this.clock.value += dt
    for (const rotor of this.rotors) rotor.rotation.z -= dt * .68
  }
}
