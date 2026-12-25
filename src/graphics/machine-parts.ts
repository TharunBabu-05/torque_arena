import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { hardware } from './finish'

type Point = [number, number]
type Axis = 'x' | 'y' | 'z'

// Cut plate from its profile in XZ (deck), ZY (cheek), or XY (bulkhead).
export function cut(parent: T.Group, mat: T.Material, outline: Point[], depth: number,
                    axis: Axis, center: number, bevel = 0.006, holes: [number, number, number][] = []) {
  const path = new T.Shape()
  const point = (u: number, v: number) => new T.Vector2(axis === 'x' ? -u : u, axis === 'y' ? -v : v)
  path.setFromPoints(outline.map(([u, v]) => point(u, v)))
  path.closePath()
  for (const [u, v, radius] of holes) {
    const p = point(u, v)
    const hole = new T.Path()
    hole.absarc(p.x, p.y, radius, 0, 2 * Math.PI, true)
    path.holes.push(hole)
  }
  const edge = Math.min(bevel, depth * 0.4)
  const geometry = new T.ExtrudeGeometry(path, { depth: depth - edge * 2, bevelEnabled: edge > 0,
    bevelThickness: edge, bevelSize: edge, bevelSegments: 1, curveSegments: 8 })
  geometry.translate(0, 0, edge - depth * 0.5)
  const mesh = new T.Mesh(geometry, mat)
  if (axis === 'y') mesh.rotation.x = -Math.PI / 2
  if (axis === 'x') mesh.rotation.y = Math.PI / 2
  mesh.position[axis] = center
  parent.add(mesh)
  return mesh
}

const stock = new Map<string, T.BufferGeometry>()
export function shaft(group: T.Group, mat: T.Material, r: number, length: number, axis: Axis,
                      x: number, y: number, z: number, sides = 32) {
  const id = 'c' + sides
  if (!stock.has(id)) stock.set(id, new T.CylinderGeometry(1, 1, 1, sides))
  const m = new T.Mesh(stock.get(id), mat)
  m.scale.set(r, length, r)
  m.position.set(x, y, z)
  if (axis === 'x') m.rotation.z = Math.PI / 2
  if (axis === 'z') m.rotation.x = Math.PI / 2
  group.add(m)
  return m
}

export function ring(group: T.Group, mat: T.Material, r: number, gauge: number, axis: Axis,
                     x: number, y: number, z: number) {
  const id = 'r' + r + '-' + gauge
  if (!stock.has(id)) stock.set(id, new T.TorusGeometry(r, gauge, 6, 36))
  const m = new T.Mesh(stock.get(id), mat)
  m.position.set(x, y, z)
  if (axis === 'x') m.rotation.y = Math.PI / 2
  if (axis === 'y') m.rotation.x = Math.PI / 2
  group.add(m)
}

export function screw(g: T.Group, axis: Axis, x: number, y: number, z: number, radius = 0.014) {
  const { black, steel } = hardware()
  shaft(g, black, radius * 1.32, radius * .49, axis, x, y, z, 12)
  shaft(g, steel, radius, radius * .79, axis, x, y, z, 6)
  shaft(g, black, radius * .45, radius * .88, axis, x, y, z, 6)
}

export function hose(group: T.Group, mat: T.Material, radius: number, points: [number, number, number][]) {
  const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)))
  group.add(new T.Mesh(new T.TubeGeometry(path, 14, radius, 8, false), mat))
}

// Only combine rigid children within one local frame. Wheels, weapon, armor,
// the repairable deck and self-righting linkage retain their own transforms.
export function weld(group: T.Group) {
  const byMaterial = new Map<T.Material, T.BufferGeometry[]>()
  for (const part of [...group.children]) {
    if (!(part instanceof T.Mesh) || part.material.transparent) continue
    const mat = part.material
    part.updateMatrix()
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
    geometry.applyMatrix4(part.matrix)
    if (!byMaterial.has(mat)) byMaterial.set(mat, [])
    byMaterial.get(mat)!.push(geometry)
    group.remove(part)
  }
  const detail = new T.LOD()
  const near = new T.Group(), far = new T.Group()
  const size = new T.Vector3()
  for (const [mat, geometries] of byMaterial) {
    for (const g of geometries) g.computeBoundingBox()
    const fine = (g:T.BufferGeometry)=>g.boundingBox!.getSize(size).length()<.14
    // Put the structural pieces first. The distant mesh shares all GPU
    // attributes, but skips the triangles for bolts, tire lugs and fittings.
    geometries.sort((a,b)=>Number(fine(a))-Number(fine(b)))
    const keep = geometries.reduce((n,g)=>n+(fine(g)?0:g.attributes.position.count),0)
    const combined = mergeGeometries(geometries)!
    if ('Float16Array' in globalThis) {
      for (const key of ['position','uv']) {
        const attr=combined.attributes[key]
        combined.setAttribute(key,new T.Float16BufferAttribute(attr.array,attr.itemSize))
      }
    }
    const normals=Int16Array.from(combined.attributes.normal.array,x=>Math.round(x*32767))
    combined.setAttribute('normal',new T.Int16BufferAttribute(normals,3,true))
    const mesh = new T.Mesh(combined, mat)
    mesh.castShadow = mesh.receiveShadow = true
    near.add(mesh)
    if (!keep) continue
    const reduced = new T.BufferGeometry()
    for(const [key,attr] of Object.entries(combined.attributes)) reduced.setAttribute(key,attr)
    reduced.setDrawRange(0,keep)
    const distant = new T.Mesh(reduced,mat)
    distant.castShadow = distant.receiveShadow = true
    far.add(distant)
  }
  detail.addLevel(near,0)
  detail.addLevel(far,8.8,.12)
  group.add(detail)
}
