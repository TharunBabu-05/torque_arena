import * as T from 'three'
import { BOX_SIZE } from '../simulation'
import { type Model, RADIUS, specs, TWO_WHEELS, WHEELS } from '../robot'
import { equipment } from './equipment'
import { batch, box, drawing, flare, lit, paint, panel, randomSource, texture } from './parts'

export const colors = ['#ffaf05', '#ff3846', '#28cfff', '#71ef91']
function deck(slot: number) {
  const ctx = drawing(512, 768)
  ctx.fillStyle = colors[slot]
  ctx.fillRect(0, 0, 512, 768)
  ctx.fillStyle = '#11151b'
  for (const x of [52, 428]) {
    ctx.fillRect(x, 0, 32, 768)
    ctx.fillRect(x === 52 ? 92 : 412, 0, 8, 768)
  }
  ctx.font = 'italic 900 292px "Barlow Condensed"'
  ctx.textAlign = 'center'
  ctx.fillText('0' + (slot + 1), 244, 448)
  ctx.fillRect(139, 484, 236, 10)
  const random = randomSource(7)
  for (let i = 0; i < 1700; i++) {
    ctx.fillStyle = random() < 0.6 ? '#1c160f52' : '#ffefdd5e'
    ctx.fillRect(random() * 512, random() * 768, 1 + random() * 4, random() * 2)
  }
  return new T.MeshStandardMaterial({ map: texture(ctx), metalness: 0.22, roughness: 0.34 })
}

export function rig(model?: Model, slot = 0) {
  const body = new T.Group()
  const black = paint(0x161a20, 0.52)
  const alloy = paint(0x8793a1, 0.62, 0.28)
  const dark = paint(0x07090c, 0.2)
  const yellow = paint(new T.Color(colors[slot]).getHex(), 0.22, 0.34)
  const red = lit(0xff2810)
  const white = lit(0xfdffff)
  const rubber = paint(0x11141a, 0.08, 0.88)
  const tread = paint(0x252830, 0.1, 0.8)

  box(body, black, 0.98, 0.275, 1.4, 0, 0, 0, 0.048)
  if (model) {
    box(body, dark, 0.69, 0.012, 1.16, 0, -0.14, 0)
    for (let n = -4; n <= 4; n++) box(body, black, 0.58, 0.012, 0.062, 0, -0.15, n * 0.112)
    for (const s of [-1, 1]) box(body, yellow, 0.058, 0.021, 1.23, s * 0.393, -0.137, 0)
  }
  box(body, yellow, 0.96, 0.095, 1.34, 0, 0.128, -0.012, 0.028)
  box(body, dark, 0.726, 0.035, 1.266, 0, 0.17, 0, 0.016)
  box(body, yellow, 0.7, 0.05, 1.24, 0, 0.18, 0, 0.015)
  panel(body, deck(slot), 0.675, 1.21, 0, 0.2055, 0).rotation.x = -Math.PI / 2
  const plates = [new T.Group(), new T.Group()]
  body.add(...plates)
  for (const z of [-0.69, 0.69]) {
    box(body, black, 1.035, 0.163, 0.11, 0, -0.064, z, 0.022)
    box(body, alloy, 0.86, 0.028, 0.042, 0, -0.052, z * 1.06, 0.008)
  }
  for (const side of [-1, 1]) {
    box(body, yellow, 0.22, 0.25, 0.31, side * 0.54, 0.007, 0, 0.028)
    box(body, dark, 0.11, 0.265, 0.26, side * 0.617, 0.003, 0, 0.018)
    const plate = plates[side < 0 ? 0 : 1]
    plate.position.set(side * 0.412, 0.17, 0)
    box(plate, black, 0.085, 0.046, 1.24, 0, 0, 0, 0.019)
    if (model) box(plate, yellow, 0.073, 0.15, 1.22, side * 0.077, -0.035, 0, 0.016)
    for (let n = -3; n <= 3; n++) {
      box(plate, alloy, 0.043, 0.016, 0.048, 0, 0.023, n * 0.18, 0.006)
    }
    batch(plate, true)
    box(body, black, 0.166, 0.11, 0.18, side * 0.396, 0.105, 0.61, 0.022)
    box(body, white, 0.206, 0.042, 0.043, side * 0.29, 0.057, -0.711)
    box(body, dark, 0.281, 0.115, 0.071, side * 0.316, 0.051, 0.694, 0.018)
    for (let i = -2; i <= 2; i++) {
      box(body, red, 0.039, 0.052, 0.015, side * 0.316 + i * 0.046, 0.054, 0.729)
    }
    flare(body, 0xff2200, 0.8, side * 0.316, 0.056, 0.752, 0.59, 0.241)
    const reflection = new T.PointLight(0xff1f05, 0.1, 0.82)
    reflection.position.set(side * 0.316, 0.04, 0.8)
    body.add(reflection)
    for (const z of [-0.553, 0.547]) {
      box(body, alloy, 0.032, 0.008, 0.032, side * 0.308, 0.208, z, 0.004)
    }
  }
  box(body, dark, 0.31, 0.15, 0.05, 0, 0.026, 0.701, 0.012)
  for (let i = -3; i <= 3; i++) box(body, alloy, 0.016, 0.097, 0.02, i * 0.037, 0.032, 0.729)
  for (const z of [-0.48, 0.448]) {
    box(body, dark, 0.374, 0.012, 0.163, 0, 0.207, z, 0.006)
    for (let i = -2; i <= 2; i++) box(body, black, 0.339, 0.013, 0.015, 0, 0.219, z + i * 0.03)
  }
  batch(body, true)

  const layout = model && specs[model].drive === 2 ? TWO_WHEELS : WHEELS
  const wheels = layout.map(([x, z]) => {
    const wheel = new T.Group()
    wheel.position.set(x, 0, z)
    const cylinder = (mat: T.Material, r: number, width: number, offset: number) => {
      const mesh = new T.Mesh(new T.CylinderGeometry(r, r, width, 32), mat)
      mesh.rotation.z = Math.PI / 2
      mesh.position.x = Math.sign(x) * offset
      wheel.add(mesh)
    }
    cylinder(rubber, RADIUS - 0.013, 0.218, 0)
    cylinder(alloy, 0.14, 0.02, 0.107)
    cylinder(black, 0.122, 0.025, 0.111)
    cylinder(yellow, 0.095, 0.02, 0.121)
    cylinder(black, 0.048, 0.02, 0.129)
    for (let i = 0; i < 22; i++) {
      const angle = i * Math.PI / 11
      for (const s of [-1, 1]) {
        const lug = box(wheel, tread, 0.108, 0.023, 0.042, s * 0.057, 0, 0)
        lug.rotation.x = angle
        lug.translateY(RADIUS - 0.0115)
        lug.rotateY(0.29 * s)
      }
    }
    batch(wheel, true)
    body.add(wheel)
    return wheel
  })
  const { rotor, arm } = equipment(body, model, yellow)
  return { body, wheels, plates, rotor, arm }
}

export function crateModel() {
  const ctx = drawing(512)
  ctx.fillStyle = '#1c252d'
  ctx.fillRect(0, 0, 512, 512)
  ctx.fillStyle = '#465362'
  ctx.fillRect(42, 42, 428, 428)
  ctx.strokeStyle = '#657380'
  ctx.lineWidth = 12
  ctx.strokeRect(61, 61, 390, 390)
  ctx.fillStyle = '#263441'
  for (let i = 0; i < 9; i++) ctx.fillRect(87 + 39 * i, 72, 23, 363)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#f49c0b'
    ctx.fillRect(0, 0, 109, 36)
    ctx.fillRect(0, 0, 36, 109)
    ctx.fillStyle = '#141b21'
    ctx.fillRect(11, 12, 14, 14)
    ctx.translate(512, 0)
    ctx.rotate(Math.PI / 2)
  }
  ctx.translate(256, 256)
  ctx.rotate(Math.PI / 4)
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = '#172330'
    ctx.fillRect(-36, -262, 72, 524)
    ctx.fillStyle = '#7d8b96'
    ctx.fillRect(-26, -262, 52, 524)
    ctx.rotate(Math.PI / 2)
  }
  ctx.fillStyle = '#151c22'
  ctx.fillRect(-65, -65, 130, 130)
  ctx.fillStyle = '#ffac00'
  ctx.fillRect(-49, -49, 98, 98)
  const mat = new T.MeshStandardMaterial({ map: texture(ctx), metalness: 0.3, roughness: 0.62 })
  const mesh = new T.Mesh(new T.BoxGeometry(BOX_SIZE, BOX_SIZE, BOX_SIZE), mat)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
