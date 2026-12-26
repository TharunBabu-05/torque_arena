import * as T from 'three'
import { rectangular, type Zone } from '../venue'
import { quality } from './finish'
import { drawing, panel, randomSource, texture } from './parts'

// Tiling fractal noise shared by lava, ice and sand.
let shared: T.CanvasTexture | undefined
export function noise() {
  if (shared) return shared
  const size = 256, random = randomSource(6011)
  const ctx = drawing(size)
  const image = ctx.createImageData(size, size)
  const layers = [4, 8, 16, 32, 64].map(n => ({ n, cells: Float32Array.from({ length: n * n * 2 }, random) }))
  const ease = (t: number) => t * t * (3 - 2 * t)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 2; c++) {
    let sum = 0, gain = .5
    for (const { n, cells } of layers) {
      const u = x * n / size, v = y * n / size, i = Math.floor(u), j = Math.floor(v)
      const at = (a: number, b: number) => cells[((b % n) * n + a % n) * 2 + c]
      const s = ease(u - i), t = ease(v - j)
      sum += gain * ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t)
      gain /= 2
    }
    image.data[(y * size + x) * 4 + c] = sum * 263
    image.data[(y * size + x) * 4 + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  shared = texture(ctx)
  shared.colorSpace = T.NoColorSpace
  return shared
}

const looks: Record<Exclude<Zone['kind'], 'water'>, string> = {
  charge: `
    float r=length(q);
    float phase=fract(time*.75);
    float wave=(1.-smoothstep(.01,.07,abs(r-phase)))*(1.-phase);
    float ring=1.-smoothstep(.01,.03,abs(r-.953));
    float ticks=step(.45,fract(atan(q.y,q.x)*3.81972))*smoothstep(.77,.8,r)*(1.-smoothstep(.85,.88,r));
    vec2 a=vec2(q.x-q.y*.32,q.y);
    float bolt=step(abs(a.x+.12*sign(a.y)),.15)*step(abs(a.y),.57)*step(abs(a.x+a.y*.39),.27);
    vec3 color=vec3(.012,.09,.16)+vec3(.03,1.6,2.4)*(ring+ticks*.5+wave*.52+bolt)+bolt*.65;
    float alpha=.94*(1.-smoothstep(.98,1.02,r));`,
  belt: `
    float edge=abs(q.x);
    float track=fract(q.y*10.-time*3.);
    float groove=smoothstep(.05,.13,track)*(1.-smoothstep(.87,.97,track));
    float stripe=fract(q.y*2.8+edge*.39-time*1.25);
    float chevron=smoothstep(.08,.12,stripe)*(1.-smoothstep(.39,.44,stripe))*(1.-smoothstep(.63,.67,edge));
    vec3 color=vec3(.012,.022,.032)+groove*vec3(.06,.10,.12)+chevron*vec3(.03,1.28,.82);
    if(edge>.83) color=mix(vec3(.03),vec3(1.,.51,.075),step(.5,fract(q.y*11.+edge*2.2)));
    float alpha=1.;`,
  lava: `
    vec2 flow=vec2(time*.012,-time*.017);
    float a=texture2D(cloud,wp.xz*.11+flow).r, b=texture2D(cloud,wp.zx*.23-flow*1.7+a*.21).g;
    float crack=1.-smoothstep(.0,.15,abs(b-.5));
    float heat=clamp(crack*.75+smoothstep(.42,.72,a)*.62-.12,0.,1.);
    heat*=.9+.1*sin(time*1.7+a*20.);
    vec3 color=mix(vec3(.055,.012,.006),vec3(3.2,.52,.03),heat)+vec3(1.6,1.5,.5)*pow(heat,5.);
    color=mix(color,vec3(.028,.021,.02),smoothstep(.95,1.03,d));
    float alpha=1.-smoothstep(1.07,1.13,d);`,
  ice: `
    vec3 ray=normalize(wp-cameraPosition);
    vec2 deep=wp.xz+ray.xz*.1;
    float a=texture2D(cloud,wp.xz*.09).r, b=texture2D(cloud,deep*.19+.3).g, c=texture2D(cloud,deep*.47).r;
    float vein=pow(1.-min(1.,abs(b-.5)*15.),3.)+.5*pow(1.-min(1.,abs(c-.5)*17.),3.);
    float fresnel=pow(1.-abs(ray.y),3.);
    vec3 color=mix(vec3(.012,.085,.15),vec3(.10,.33,.46),a)+vein*vec3(.24,.4,.46)+fresnel*vec3(.42,.72,.86);
    color+=pow(max(0.,dot(reflect(ray,vec3(0.,1.,0.)),normalize(vec3(-5.,9.,3.)))),210.)*2.;
    float snow=smoothstep(.86,1.04,d);
    color=mix(color,vec3(.62,.75,.84),snow);
    float alpha=mix(.88,.8,snow)*(1.-smoothstep(1.03,1.13,d));`,
  sand: `
    float a=texture2D(cloud,wp.xz*.08).r, b=texture2D(cloud,wp.xz*.7).g;
    float wave=sin(wp.x*9.+wp.z*4.+a*19.);
    float facing=cos(wp.x*9.+wp.z*4.+a*19.);
    vec3 color=mix(vec3(.43,.23,.10),vec3(.72,.45,.22),.5+.28*wave+.5*(a-.5))*(.82+.36*b)+facing*vec3(.06,.04,.02);
    float alpha=.97*(1.-smoothstep(.93,1.12,d+(b-.5)*.2));`,
  boost: `
    float v=fract(q.y*1.7-time*1.5-abs(q.x)*.62);
    float arrow=smoothstep(.0,.05,v)*(1.-smoothstep(.36,.42,v))*(1.-smoothstep(.72,.8,abs(q.x)));
    float edge=smoothstep(.87,.9,max(abs(q.x),abs(q.y)))*(1.-smoothstep(.97,1.,max(abs(q.x),abs(q.y))));
    vec3 color=vec3(.03,.01,.05)+arrow*mix(vec3(.1,1.5,2.2),vec3(2.3,.25,1.9),q.y*.5+.5)+edge*vec3(.2,1.3,1.8);
    float alpha=.9*step(max(abs(q.x),abs(q.y)),1.);`,
}

// One small quad per zone keeps the shader off the rest of the floor.
export function surfaces(root: T.Group, zones: Zone[], clock: T.IUniform<number>) {
  const made = new Map<string, T.ShaderMaterial>()
  for (const zone of zones) {
    if (zone.kind === 'water') continue
    if (!made.has(zone.kind)) made.set(zone.kind, new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: clock, cloud: { value: noise() } },
      vertexShader: `
        varying vec3 wp; varying vec2 q;
        void main(){
          q=(uv*2.-1.)*${rectangular(zone.kind) ? '1.' : '1.15'};
          wp=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
      fragmentShader: `
        varying vec3 wp; varying vec2 q;
        uniform float time; uniform sampler2D cloud;
        void main(){
          float d=length(q)+(texture2D(cloud,wp.xz*.31).r-.5)*.13;
          ${looks[zone.kind]}
          if(alpha<.01) discard;
          gl_FragColor=vec4(color,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    const grow = rectangular(zone.kind) ? 2 : 2.3
    const mesh = panel(root, made.get(zone.kind)!, zone.rx * grow, zone.rz * grow, zone.x, .012, zone.z)
    mesh.rotation.set(-Math.PI / 2, zone.yaw, 0, 'YXZ')
    mesh.renderOrder = -1
  }
}

// Snow, embers and dust: points that wrap around inside the arena on the GPU.
export function drift(root: T.Group, clock: T.IUniform<number>, color: number, amount: number,
                      size: number, velocity: [number, number, number], glow = false) {
  const count = Math.round(amount * [.35, .7, 1, 1.4][quality])
  const random = randomSource(331)
  const points = new T.Points(new T.BufferGeometry(), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: glow ? T.AdditiveBlending : T.NormalBlending,
    uniforms: { time: clock, tint: { value: new T.Color(color) }, wind: { value: new T.Vector3(...velocity) }, size: { value: size } },
    vertexShader: `
      attribute vec4 seed;
      uniform float time,size; uniform vec3 wind;
      varying float fade;
      void main(){
        vec3 p=seed.xyz*vec3(44.,9.,44.)+wind*time*(.6+.8*seed.w);
        p.xz+=vec2(sin(time*.9+seed.w*40.),cos(time*.7+seed.w*31.))*.4;
        p=mod(p,vec3(44.,9.,44.))-vec3(22.,0.,22.);
        vec4 eye=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=min(9.,size*(.5+seed.w)*300./max(.5,-eye.z));
        fade=smoothstep(.3,1.6,-eye.z)*smoothstep(0.,.6,p.y)*(1.-smoothstep(7.,9.,p.y));
      }`,
    fragmentShader: `
      uniform vec3 tint; varying float fade;
      void main(){
        float a=(1.-smoothstep(.1,.5,length(gl_PointCoord-.5)))*fade;
        if(a<.02) discard;
        gl_FragColor=vec4(tint*${glow ? '2.6' : '1.'},a*.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  points.geometry.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(count * 3), 3))
  points.geometry.setAttribute('seed', new T.Float32BufferAttribute(Float32Array.from({ length: count * 4 }, random), 4))
  points.frustumCulled = false
  points.renderOrder = 3
  root.add(points)
}
