import { Finish, fullscreen, Velocity } from './cinema'
import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { quality } from './finish'
import type { Mood } from './stages'

// Rising heat bends the picture above fires and hot weapons.
export const HEAT = 10

// Integrate visibility over the angular interval between opposing horizons
// on each view-space slice. Use depth to avoid a normal prepass.
const fragmentShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D beauty, depths, velocity;
uniform bool moving, canopy, gloss;
uniform vec3 haze;
uniform float elapsed, focus;
uniform vec4 heat[HEAT];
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
// Integrate sun shafts and the overhead banks through a thin participating
// medium. The outdoor mask follows the projected canopy in world space.
vec3 scatter(vec3 world) {
  vec3 path = world-cameraWorld[3].xyz;
  float dist = min(length(path),26.);
  vec3 stepRay = normalize(path)*dist/10.;
  vec3 p = cameraWorld[3].xyz+stepRay*.5;
  float energy=0.;
  for(int i=0;i<10;i++) {
    if(canopy) {
      vec2 roof=p.xz+vec2(-.56,.33)*(7.-p.y);
      float opening=sin(roof.x*1.7+sin(roof.y*2.))+sin(roof.y*2.6+roof.x*.67);
      energy+=smoothstep(.83,1.82,opening);
    } else {
      vec2 bank=abs(p.xz)-vec2(8.55,13.6);
      float d=length(bank);
      energy+=max(0.,1.-d/(.72+.35*max(0.,3.4-p.y)));
    }
    p+=stepRay;
  }
  return haze*energy*dist*.0016;
}
vec3 exposure(vec3 p) {
  vec2 uv=vUv;
  float hot=0.;
  for(int i=0;i<HEAT;i++) {
    if(heat[i].w<=0.)break;
    vec3 center=(heat[i].xyz-cameraWorld[3].xyz)*mat3(cameraWorld);
    if(center.z>-.25 || center.z<p.z-.6) continue;
    vec4 ndc=projection*vec4(center,1.);
    vec2 offset=(uv*2.-1.-ndc.xy/ndc.w)*ndc.w/vec2(projection[0].x,projection[1].y);
    hot+=1.-smoothstep(.03,heat[i].w,length(offset*vec2(1.5,1.)));
  }
  uv.x+=hot*.0023*sin(uv.y*283.-elapsed*18.+sin(uv.x*163.+elapsed*4.));
  vec3 color=texture2D(beauty,uv).rgb;
  if(moving) {
    vec4 vel=texture2D(velocity,vUv);
    float depth=texture2D(depths,vUv).x;
    float speed=length(vel.xy);
    if(speed>.0009 && speed<.21 && vel.z<depth+.0006) {
      vec2 span=vel.xy*min(.48,.023/speed);
      for(int j=1;j<=5;j++) color+=texture2D(beauty,uv+span*(float(j)/5.-.58)).rgb;
      color/=6.;
    }
  }
  if(focus>0.) {
    float coc=smoothstep(.12,.82,abs(1.+focus/p.z));
    color=mix(color,textureLod(beauty,uv,2.65*coc).rgb,coc*.9);
  }
  vec3 glow=textureLod(beauty,uv,3.2).rgb*.51+textureLod(beauty,uv,5.3).rgb*.49;
  color+=max(glow-vec3(.56),vec3(0.))*.14;
  vec3 ghost=textureLod(beauty,vec2(.5)-(uv-.5)*.74,5.6).rgb;
  color+=min(max(ghost-.92,vec3(0.)),vec3(2.))*vec3(.032,.022,.014);
  return color;
}
void main() {
  vec3 p = point(vUv);
  vec3 world = (cameraWorld*vec4(p,1.)).xyz;
  vec3 n = normalize(cross(dFdx(p),dFdy(p)));
  vec3 color = exposure(p);
  if(p.z> -18. && world.y<3.) {
    float ao = gtao(p,n);
    color *= mix(1.,ao,.79);
    if(abs(world.y)<.008 && p.z> -12. && gloss) {
      vec3 up = vec3(0.,1.,0.)*mat3(cameraWorld);
      vec3 incident = normalize(p);
      vec4 bounce = reflection(p+up*.014,reflect(incident,up));
      color = mix(color,bounce.rgb, (.115+.19*pow(1.-abs(dot(incident,up)),2.))*bounce.a);
    }
  }
  gl_FragColor = vec4(color+scatter(world),1.);
}
`

export class ScreenLighting {
  private velocity = new Velocity()
  private finish = new Finish()
  private moving = {value:false}
  private focus = {value:0}
  private canopy = {value:false}
  private gloss = {value:false}
  private haze = {value:new T.Color()}
  private elapsed = {value:0}
  private heat = {value:[] as T.Vector4[]}
  private target = new T.WebGLRenderTarget(1,1,{
    type: T.HalfFloatType, depthTexture: new T.DepthTexture(1,1),
    generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter,
  })
  private texel = new T.Vector2()
  private quad: FullScreenQuad

  constructor(camera: T.PerspectiveCamera) {
    const ultra = quality === 3
    this.quad = new FullScreenQuad(new T.ShaderMaterial({
      uniforms: {
        velocity:{value:this.velocity.target.texture}, moving:this.moving, focus:this.focus,
        canopy:this.canopy, gloss:this.gloss, haze:this.haze, elapsed:this.elapsed, heat:this.heat,
        beauty: { value: this.target.texture }, depths: { value: this.target.depthTexture },
        invProjection: { value: camera.projectionMatrixInverse }, projection: { value: camera.projectionMatrix },
        cameraWorld: { value: camera.matrixWorld }, texel: { value: this.texel },
      },
      defines: { HEAT, SLICES: ultra ? 4 : 2, STEPS: ultra ? 6 : 4, RAYS: ultra ? 36 : 20 },
      depthTest: false, depthWrite: false,
      vertexShader: fullscreen,
      fragmentShader,
    }))
  }

  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera,
       heat: T.Vector4[], mood: Mood, focus: number, moving: boolean) {
    this.moving.value = moving
    this.canopy.value = !!mood.canopy
    this.gloss.value = !!mood.gloss
    this.haze.value.setHex(mood.haze)
    this.heat.value = heat
    this.elapsed.value = performance.now()*.001
    this.focus.value = focus
    const { width, height } = renderer.domElement
    this.target.setSize(width,height)
    this.texel.set(1/width,1/height)
    renderer.setRenderTarget(this.target)
    renderer.render(scene,camera)
    this.velocity.draw(renderer,scene,camera,moving)
    this.finish.input.setSize(width,height)
    renderer.setRenderTarget(this.finish.input)
    this.quad.render(renderer)
    this.finish.draw(renderer)
  }
}
