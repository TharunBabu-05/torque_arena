import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { quality } from './finish'

// Integrate visibility over the angular interval between opposing horizons
// on each view-space slice. Use depth to avoid a normal prepass.
const fragmentShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D beauty, depths;
uniform mat4 invProjection, projection, cameraWorld;
uniform vec2 texel;

vec3 point(vec2 uv) {
  float z = texture2D(depths, uv).x;
  vec4 p = invProjection * vec4(uv*2.-1.,z*2.-1.,1.);
  return p.xyz / p.w;
}

float horizon(vec3 center, vec3 eye, vec2 axis, float pixels) {
  float highest = -1.;
  for (int i=1; i<=STEPS; i++) {
    float r = float(i)/float(STEPS);
    vec2 uv = vUv + axis*texel*(1.3 + r*r*pixels);
    vec3 delta = point(uv) - center;
    float dist = max(.00001,length(delta));
    float fade = 1.-smoothstep(.09,.58,dist);
    float cosine = dot(delta,eye)/dist - .038;
    highest = max(highest,mix(-1.,cosine,fade));
  }
  return acos(clamp(highest,-1.,1.));
}
float arc(float h, float n) {
  return .25*(cos(n)+2.*h*sin(n)-cos(2.*h-n));
}
float gtao(vec3 p, vec3 n) {
  vec3 eye = normalize(-p);
  float pixels = clamp(.22*projection[1].y/(-p.z*texel.y),3.,62.);
  float sum = 0.;
  for (int i=0; i<SLICES; i++) {
    float a = 3.14159265*(float(i)+.273)/float(SLICES);
    vec2 axis = vec2(cos(a),sin(a));
    vec3 across = normalize(cross(eye,vec3(axis,0.)));
    vec3 along = cross(across,eye);
    vec3 projected = n-dot(n,across)*across;
    float len = max(.00001,length(projected));
    float angle = atan(dot(projected,along),max(.00001,dot(projected,eye)));
    float lo = max(angle-1.5707963,-horizon(p,eye,-axis,pixels));
    float hi = min(angle+1.5707963,horizon(p,eye,axis,pixels));
    sum += len*(arc(lo,angle)+arc(hi,angle));
  }
  return clamp(sum/float(SLICES), .2,1.);
}

// Short reflected rays on the steel floor. The local probe supplies off-screen
// light, while a depth crossing and binary refinement locate visible objects.
vec4 reflection(vec3 origin, vec3 dir) {
  float previous = .025;
  for (int i=1; i<=RAYS; i++) {
    float r = float(i)/float(RAYS);
    float t = .04 + 8.*r*r;
    vec3 p = origin + dir*t;
    vec4 clip = projection*vec4(p,1.);
    vec2 uv = .5 + .5*clip.xy/clip.w;
    if(clip.w<=0. || any(greaterThan(abs(uv-.5), vec2(.495)))) break;
    float dz = point(uv).z - p.z;
    if(dz>0. && dz < .1+(t-previous)*1.1) {
      float left=previous, right=t;
      for(int j=0;j<4;j++) {
        float m = (left+right)*.5;
        vec3 mid = origin+dir*m;
        vec4 xy = projection*vec4(mid,1.);
        uv = .5+.5*xy.xy/xy.w;
        if(point(uv).z>mid.z) right=m;
        else left=m;
      }
      float border = .5-max(abs(uv.x-.5),abs(uv.y-.5));
      float fade = smoothstep(.0,.09,border)*(1.-smoothstep(4.,8.,t));
      return vec4(textureLod(beauty,uv,min(4.6,1.+t*.84)).rgb, fade);
    }
    previous = t;
  }
  return vec4(0.);
}
void main() {
  vec3 p = point(vUv);
  vec3 world = (cameraWorld*vec4(p,1.)).xyz;
  vec3 n = normalize(cross(dFdx(p),dFdy(p)));
  vec3 color = texture2D(beauty,vUv).rgb;
  if(p.z> -18. && world.y<3.) {
    float ao = gtao(p,n);
    color *= mix(1.,ao,.79);
    if(abs(world.y)<.008 && p.z> -12.) {
      vec3 up = vec3(0.,1.,0.)*mat3(cameraWorld);
      vec3 incident = normalize(p);
      vec4 bounce = reflection(p+up*.014,reflect(incident,up));
      color = mix(color,bounce.rgb, (.115+.19*pow(1.-abs(dot(incident,up)),2.))*bounce.a);
    }
  }
  gl_FragColor = vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class ScreenLighting {
  private target = new T.WebGLRenderTarget(1,1,{
    type: T.HalfFloatType, depthTexture: new T.DepthTexture(1,1), samples: quality === 3 ? 4 : 2,
    generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter,
  })
  private texel = new T.Vector2()
  private quad: FullScreenQuad

  constructor(camera: T.PerspectiveCamera) {
    const ultra = quality === 3
    this.quad = new FullScreenQuad(new T.ShaderMaterial({
      uniforms: {
        beauty: { value: this.target.texture }, depths: { value: this.target.depthTexture },
        invProjection: { value: camera.projectionMatrixInverse }, projection: { value: camera.projectionMatrix },
        cameraWorld: { value: camera.matrixWorld }, texel: { value: this.texel },
      },
      defines: { SLICES: ultra ? 4 : 2, STEPS: ultra ? 6 : 4, RAYS: ultra ? 36 : 20 },
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader,
    }))
  }

  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
    const { width, height } = renderer.domElement
    this.target.setSize(width,height)
    this.texel.set(1/width,1/height)
    renderer.setRenderTarget(this.target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }
}
