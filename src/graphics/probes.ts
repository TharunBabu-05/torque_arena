import * as T from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import { HALF } from '../venue'
import { art } from './finish'

export function sky(scene: T.Scene) {
  scene.environment = art.environment
  scene.environmentIntensity = 0.48
  scene.environmentRotation.y = -0.19
  const rim = new T.DirectionalLight(0xa0d7ff, 1.7)
  rim.position.set(3, 4.8, -6)
  const fill = new T.HemisphereLight(0xc6dfff, 0x643821, 0.46)
  scene.add(rim, fill)
  return { rim, fill }
}

export const keyDirection = new T.Vector3(5, -9, -3).normalize()
export const keyPower = 2.58
export const keyTint = 0xffeed3

export function probeVolume() {
  const volume = new LightProbeGridWebGL(HALF * 2, 4, HALF * 2, 6, 2, 6)
  volume.position.y = 2
  volume.updateBoundingBox()
  volume.intensity = 0.43
  return volume
}

export async function installBounce(scene: T.Scene) {
  const volume = probeVolume()
  const { x, y, z } = volume.resolution
  // Each L2 probe has 27 coefficients packed into seven RGBA half floats.
  const depth = 7 * (z + 2)
  const response = await fetch(import.meta.env.BASE_URL + 'materials/steel-box.sh.bin')
  const data = new Uint16Array(await response.arrayBuffer())
  if (!response.ok || data.length !== x * y * depth * 4) throw new Error('Invalid Steel Box irradiance atlas')
  const atlas = new T.Data3DTexture(data, x, y, depth)
  atlas.type = T.HalfFloatType
  atlas.minFilter = atlas.magFilter = T.LinearFilter
  atlas.needsUpdate = true
  volume.texture = atlas
  scene.add(volume)
  return volume
}
