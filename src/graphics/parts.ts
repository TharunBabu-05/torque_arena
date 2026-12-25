import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export function paint(color: number, metalness = 0.38, roughness = 0.48) {
  return new T.MeshStandardMaterial({ color, metalness, roughness })
}

export function lit(color: number) {
  return new T.MeshBasicMaterial({ color, toneMapped: false })
}

export function drawing(width: number, height = width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

export function texture(ctx: CanvasRenderingContext2D, repeat = 1) {
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.setScalar(repeat)
  map.anisotropy = 8
  return map
}

export function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const cube = new T.BoxGeometry()
const square = new T.PlaneGeometry()
const rounded = new Map<string, T.BufferGeometry>()
export function box(parent: T.Object3D, mat: T.Material, w: number, h: number, d: number,
                    x: number, y: number, z: number, radius = 0) {
  let geometry: T.BufferGeometry = cube
  if (radius) {
    const key = [w, h, d, radius].join()
    if (!rounded.has(key)) rounded.set(key, new RoundedBoxGeometry(w, h, d, 1, radius))
    geometry = rounded.get(key)!
  }
  const mesh = new T.Mesh(geometry, mat)
  if (!radius) mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

export function panel(parent: T.Object3D, mat: T.Material, w: number, h: number,
                      x: number, y: number, z: number) {
  const mesh = new T.Mesh(square, mat)
  mesh.scale.set(w, h, 1)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

// Batch repeated primitives in local coordinates so that moving parts can
// still be interpolated independently.
export function batch(parent: T.Object3D, shadows = false) {
  const groups = new Map<string, T.Mesh[]>()
  for (const child of parent.children) {
    if (!(child instanceof T.Mesh) || child.material.transparent) continue
    const key = child.geometry.uuid + child.material.uuid
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(child)
  }
  for (const meshes of groups.values()) {
    const first = meshes[0]
    if (meshes.length === 1) {
      first.castShadow = first.receiveShadow = shadows
      continue
    }
    const group = new T.InstancedMesh(first.geometry, first.material, meshes.length)
    meshes.forEach((mesh, i) => {
      mesh.updateMatrix()
      group.setMatrixAt(i, mesh.matrix)
      parent.remove(mesh)
    })
    group.castShadow = group.receiveShadow = shadows
    parent.add(group)
  }
}

const halo = drawing(128)
const gradient = halo.createRadialGradient(64, 64, 0, 64, 64, 64)
for (const [r, a] of [[0, 1], [0.14, 0.62], [0.35, 0.23], [0.7, 0.05], [1, 0]]) {
  gradient.addColorStop(r, 'rgba(255,255,255,' + a + ')')
}
halo.fillStyle = gradient
halo.fillRect(0, 0, 128, 128)
const haloMap = texture(halo)

export function flare(parent: T.Object3D, color: number, opacity: number,
                      x: number, y: number, z: number, w: number, h: number) {
  const sprite = new T.Sprite(new T.SpriteMaterial({
    color, map: haloMap, opacity, depthWrite: false, transparent: true,
    blending: T.AdditiveBlending, toneMapped: false,
  }))
  sprite.position.set(x, y, z)
  sprite.scale.set(w, h, 1)
  parent.add(sprite)
  return sprite
}

// Soft colored light on the floor beneath a robot.
export function glowPlate(parent: T.Object3D, color: string) {
  const mesh = new T.Mesh(square.clone(), new T.MeshBasicMaterial({
    color, map: haloMap, transparent: true, opacity: .5, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -.195
  mesh.scale.set(2.1, 2.5, 1)
  parent.add(mesh)
  return mesh
}

export function shadow(size: number) {
  const ctx = drawing(128)
  ctx.filter = 'blur(10px)'
  ctx.fillRect(21, 21, 86, 86)
  const mesh = new T.Mesh(square, new T.MeshBasicMaterial({
    color: 0x000207, map: texture(ctx), transparent: true,
    opacity: 0.85, depthWrite: false,
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.scale.setScalar(size * 1.65)
  return mesh
}

// The same three-cut emblem is used on the HUD and on the arena floor.
export function emblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 64, size / 64)
  ctx.translate(-25, -25)
  ctx.fillStyle = color
  ctx.fill(new Path2D('M11 0H64L57 12H4ZM2 17H23L15 31H8L0 45H-14ZM29 17H53L46 29H36L24 50H10Z'))
  ctx.restore()
}
