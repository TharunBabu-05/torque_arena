import * as T from 'three'
import { CSM } from 'three/addons/csm/CSM.js'
import { localReflection, quality } from './finish'
import { keyDirection, keyPower, keyTint, sky } from './probes'
import type { Mood } from './stages'
import { ScreenLighting } from './screen'

export class Lighting {
  private csm?: CSM
  private readonly keys: T.DirectionalLight[] = []
  private readonly room: ReturnType<typeof sky>
  private screen?: ScreenLighting
  private capture?: T.CubeCamera
  private face = 0
  private lastFace = 0
  private lastProjection = new T.Matrix4()

  constructor(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
    this.room = sky(scene)
    renderer.shadowMap.enabled = quality > 0
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = .96
    if (quality < 2) {
      const key = new T.DirectionalLight(keyTint, keyPower)
      key.position.copy(keyDirection).multiplyScalar(-16)
      key.castShadow = quality > 0
      key.shadow.mapSize.setScalar(innerWidth*devicePixelRatio < 640 ? 512 : innerWidth < 900 ? 1024 : 2048)
      Object.assign(key.shadow.camera, {left:-18,right:18,top:16,bottom:-16,near:.1,far:40})
      key.shadow.normalBias = .009
      key.shadow.bias = -.00018
      key.shadow.radius = 2.5
      scene.add(key)
      this.keys.push(key)
      return
    }

    const original = T.ShaderChunk.lights_fragment_begin
    const ultra = quality === 3
    this.csm = new CSM({
      camera, parent: scene, cascades: ultra ? 3 : 2, maxFar: 48,
      shadowMapSize: ultra ? 2048 : 1024, lightDirection: keyDirection,
      lightIntensity: keyPower, lightMargin: 14, lightFar: 110, shadowBias: -.000048,
      mode: 'custom', customSplitsCallback: (count,_near,far,splits) => {
        splits.push(7.8/far)
        if (count === 3) splits.push(16/far)
        splits.push(1)
      },
    })
    // Three r188's CSM addon still uses the older probe interface. Retain the
    // renderer's current grid integration after its cascaded direct-light loop.
    const token = '#if defined( RE_IndirectDiffuse )'
    const modified = T.ShaderChunk.lights_fragment_begin
    T.ShaderChunk.lights_fragment_begin = modified.slice(0, modified.indexOf(token)) + original.slice(original.indexOf(token))
    this.csm.fade = true
    this.csm.lights.forEach((light,i) => {
      light.color.setHex(keyTint)
      light.shadow.normalBias = .004 + i * .006
      light.shadow.radius = 2.25
      this.keys.push(light)
    })
    this.screen = new ScreenLighting(camera)
    const target = new T.WebGLCubeRenderTarget(ultra ? 256 : 128, {
      generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, type: T.HalfFloatType,
    })
    this.capture = new T.CubeCamera(.12, 46, target)
    this.capture.position.y = 1.1
  }

  // Recolor the fixed set of lights for a venue.
  mood({ key, rim, fill }: Mood) {
    for (const light of this.keys) {
      light.color.setHex(key[0])
      light.intensity = key[1]
    }
    this.room.rim.color.setHex(rim[0])
    this.room.rim.intensity = rim[1]
    this.room.fill.color.setHex(fill[0])
    this.room.fill.groundColor.setHex(fill[1])
    this.room.fill.intensity = fill[2]
  }

  register(scene: T.Scene) {
    const csm = this.csm
    if (!csm) return
    scene.traverse(object => {
      if (!(object instanceof T.Mesh)) return
      const mat = object.material
      if (!(mat instanceof T.MeshStandardMaterial) || csm.shaders.has(mat)) return
      const previous = mat.onBeforeCompile
      const key = mat.customProgramCacheKey()
      csm.setupMaterial(mat)
      const shadows = mat.onBeforeCompile
      mat.customProgramCacheKey = () => 'csm-' + key
      mat.onBeforeCompile = (shader,renderer) => {
        previous.call(mat,shader,renderer)
        shadows.call(mat,shader,renderer)
      }
    })
  }

  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera,
       heat: T.Vector4[], mood: Mood, focus: number, moving: boolean) {
    if (!this.csm || !this.screen || !this.capture) return renderer.render(scene,camera)
    camera.updateMatrixWorld()
    if (!this.lastProjection.equals(camera.projectionMatrix)) {
      this.csm.updateFrustums()
      this.lastProjection.copy(camera.projectionMatrix)
    }
    this.csm.update()
    const now = performance.now()
    const cube = this.capture
    if (!localReflection.value || now - this.lastFace > (quality === 3 ? 34 : 95)) {
      const initial = !localReflection.value
      localReflection.value = null // never sample the face currently being written
      renderer.shadowMap.autoUpdate = false
      if (initial) cube.update(renderer,scene)
      else {
        renderer.setRenderTarget(cube.renderTarget as T.WebGLCubeRenderTarget, this.face)
        renderer.render(scene,cube.children[this.face] as T.Camera)
        renderer.setRenderTarget(null)
        this.face = (this.face+1)%6
      }
      renderer.shadowMap.autoUpdate = true
      localReflection.value = cube.renderTarget.texture
      this.lastFace = now
    }
    this.screen.draw(renderer,scene,camera,heat,mood,focus,moving)
  }
}
