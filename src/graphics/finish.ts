import { HALF, type Venue } from '../venue'
import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { drawing, paint, randomSource, texture } from './parts'

export const presets = ['Low', 'Medium', 'High', 'Ultra'] as const
export let quality = 1
export const localReflection = { value: null as T.CubeTexture | null }
export const art = {
  paving: new T.Texture(), pavingNormal: new T.Texture(), outside: new T.DataTexture(),
  scan: new T.Texture(), plateNormal: new T.Texture(), brushing: new T.Texture(),
  steelGrain: new T.Texture(), environment: new T.DataTexture(),
}

export function chooseQuality(renderer: T.WebGLRenderer) {
  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : ''
  const lightPreset = /SwiftShader|llvmpipe|software|Intel.*(?:UHD|HD Graphics)/i.test(device)
  quality = lightPreset || matchMedia('(pointer: coarse)').matches ? 1 : 2
  try {
    const saved = localStorage.getItem('torque-quality')
    if (saved !== null && /^[0-3]$/.test(saved)) quality = Number(saved)
  } catch { /* Use hardware defaults in a private session. */ }
  if (!renderer.extensions.has('EXT_color_buffer_float')) quality = Math.min(quality, 1)
}

const folder = import.meta.env.BASE_URL + 'materials/'
const loader = new T.TextureLoader()
async function tile(name: string) {
  const map = await loader.loadAsync(folder + name + '.jpg')
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}
async function lighting(name: string) {
  const map = await new HDRLoader().loadAsync(folder + name + '_1k.hdr')
  map.mapping = T.EquirectangularReflectionMapping
  return map
}

async function loadArena(venue: Venue) {
  if (venue === 'Garden Yard') {
    const [paving, pavingNormal, outside] = await Promise.all([
      tile('concrete_pavers_02_diff_1k'), tile('concrete_pavers_02_nor_gl_1k'), lighting('garden_nook'),
    ])
    paving.colorSpace = T.SRGBColorSpace
    Object.assign(art, { paving, pavingNormal, outside })
  } else {
    const [plateNormal, environment] = await Promise.all([tile('blue_metal_plate_nor_gl_1k'), lighting('studio_small_09')])
    Object.assign(art, { plateNormal, environment })
  }
}

// Only the selected venue is on the critical path. The lobby and arena
// picker can share a pending request, and a failed download stays retryable.
const venues = new Map<Venue, Promise<void>>()
export function prepareArena(venue: Venue) {
  // The themed stages all use the studio lighting and steel normal map.
  if (venue !== 'Garden Yard') venue = 'Steel Box'
  if (!venues.has(venue)) venues.set(venue, loadArena(venue).catch(error => {
    venues.delete(venue)
    throw error
  }))
  return venues.get(venue)!
}

export async function loadSurfaces(venue: Venue = 'Steel Box') {
  const [scan, brushing, steelGrain] = await Promise.all([
    tile('blue_metal_plate_diff_1k'), tile('Metal032_normal'), tile('Metal032_roughness'), prepareArena(venue),
  ])
  Object.assign(art, { scan, brushing, steelGrain })
}

// The same box-projected arena capture is shared by every coated part. Sample
// it in linear light, in addition to the prefiltered distant studio lobes.
export function arenaReflections(mat: T.MeshStandardMaterial, gain: number) {
  if (quality < 2) return
  const previous = mat.onBeforeCompile
  const key = mat.customProgramCacheKey()
  mat.customProgramCacheKey = () => key + '-box-' + gain
  mat.onBeforeCompile = (shader, renderer) => {
    previous.call(mat, shader, renderer)
    shader.uniforms.arenaCapture = localReflection
    shader.fragmentShader = 'uniform samplerCube arenaCapture;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
      vec3 worldEye = (vec4(vViewPosition, 0.) * viewMatrix).xyz;
      vec3 worldPoint = cameraPosition - worldEye;
      vec3 ray = reflect(-normalize(worldEye), transformNormalByInverseViewMatrix(normal, viewMatrix));
      vec3 wall = mix(vec3(-${HALF}.,0.,-${HALF}.), vec3(${HALF}.,6.,${HALF}.), step(vec3(0.),ray));
      vec3 limits = (wall - worldPoint) / (ray + 1.e-6);
      vec3 localRay = worldPoint + ray * min(min(limits.x, limits.y),limits.z) - vec3(0.,1.1,0.);
      vec3 reflected = textureLod(arenaCapture, localRay, clamp(material.roughness*6.,1.,4.)).rgb;
      outgoingLight += reflected * ${gain.toFixed(3)} * (.28 + .72*pow(1.-saturate(dot(normal,geometryViewDir)), 3.));
      #include <opaque_fragment>`)
  }
}

function flakes() {
  const ctx = drawing(256)
  const noise = ctx.createImageData(256, 256)
  const r = randomSource(5025)
  for (let i = 0; i < noise.data.length; i += 4) {
    noise.data.set([r() * 255, r() * 255, r() < 0.065 ? 255 : 0, 255], i)
  }
  ctx.putImageData(noise, 0, 0)
  const t = texture(ctx)
  t.colorSpace = T.NoColorSpace
  return t
}
const speckle = flakes()

// Project the grain in part space, so the highlight moves under a continuous
// lacquer layer and wear follows the part when it breaks off.
const coats = [[.32,.32,.86,.21],[0,.3,1,.06],[.12,.62,.08,.6],[.96,.13,.7,.08]]
export function enamel(color: string, map?: T.Texture, finish = 0) {
  const [metalness, roughness, clearcoat, clearcoatRoughness] = coats[finish]
  const mat = new T.MeshPhysicalMaterial({
    color, map: map ?? null, metalness, roughness,
    clearcoat: map ? clearcoat*.6 : clearcoat, clearcoatRoughness: map ? clearcoatRoughness+.1 : clearcoatRoughness,
  })
  mat.onBeforeCompile = shader => {
    shader.uniforms.flakes = { value: speckle }
    shader.uniforms.wear = { value: art.scan }
    const varying = 'varying vec3 partP, partN;\n'
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npartP = position; partN = normal;')
    shader.fragmentShader = varying + 'uniform sampler2D flakes, wear;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec3 weight = pow(abs(partN),vec3(6.));
        weight /= max(dot(weight,vec3(1.)),.0001);
        vec3 p = partP * 1.24;
        float finish = dot(weight,vec3(texture2D(wear,p.zy).g, texture2D(wear,p.xz).g, texture2D(wear,p.xy).g));
        vec3 flake = weight.x * texture2D(flakes, p.zy*2.8).rgb +
          weight.y * texture2D(flakes,p.xz*2.8).rgb + weight.z * texture2D(flakes,p.xy*2.8).rgb;
        float chip = smoothstep(.62,.94,finish);
        diffuseColor.rgb = mix(diffuseColor.rgb * (.87 + .41*finish), vec3(.40,.42,.45), chip*.77);
        roughnessFactor = clamp(roughnessFactor + (.44-finish)*.17 - flake.b*.16,.12,.72);
      `).replace('#include <clearcoat_normal_fragment_begin>', `
        // Perturb only the base coat. The transparent outer layer stays smooth.
        normal = normalize(normal + (flake - vec3(.5,.5,.06)) * vec3(.15,.15,.08));
        #include <clearcoat_normal_fragment_begin>
      `)
  }
  arenaReflections(mat, 0.26)
  return mat
}

function alloy(color: number, roughness: number, tempered: boolean) {
  const mat = new T.MeshPhysicalMaterial({
    color, metalness: 0.88, roughness, anisotropy: 0.69,
    normalMap: art.brushing, normalScale: new T.Vector2(0.46, 0.46),
    iridescence: tempered ? 0.42 : 0, iridescenceIOR: 1.85,
  })
  mat.onBeforeCompile = shader => {
    shader.uniforms.grain = { value: art.steelGrain }
    shader.fragmentShader = 'uniform sampler2D grain;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float g = texture2D(grain,vNormalMapUv).g;
        roughnessFactor = clamp(roughnessFactor + (g-.4)*.46, .18, .56);
      `).replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        #ifdef USE_IRIDESCENCE
          float heat = .5+.5*cos(12.*vNormalMapUv.y + 5.*vNormalMapUv.x + g*3.);
          material.iridescenceThickness = 210. + heat*260.;
          material.iridescence *= .38 + heat*.62;
        #endif
      `)
  }
  arenaReflections(mat, 0.56)
  return mat
}

let metals: ReturnType<typeof forge> | undefined
function forge() {
  return {
    frame: paint(0x303b4a, 0.74, 0.37), black: paint(0x0e121a, 0.46, 0.46),
    rubber: paint(0x11151c, 0.04, 0.82), tread: paint(0x282c32, 0.16, 0.74),
    steel: alloy(0xd4dee7, 0.27, false), blade: alloy(0xb9c7d7, 0.24, true),
    copper: paint(0xeb8840, 0.79, 0.29), ceramic: paint(0x17181c, 0.15, 0.35),
  }
}
export function hardware() { return metals ??= forge() }
