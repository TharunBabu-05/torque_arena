import * as T from 'three'
import { quality } from './finish'
import { randomSource } from './parts'

const random = randomSource(127)
let texture: T.Data3DTexture | undefined

// Local density fields are evaluated only on pixels covered by a plume.
// March from the front face to the first exit plane in object space.
export function plume(fire: boolean) {
  if (!texture) {
    const bytes = Uint8Array.from({ length:32**3 },()=>random()*255)
    texture = new T.Data3DTexture(bytes,32,32,32)
    texture.format = T.RedFormat
    texture.wrapS = texture.wrapT = texture.wrapR = T.RepeatWrapping
    texture.minFilter = texture.magFilter = T.LinearFilter
    texture.needsUpdate = true
  }
  const material = new T.ShaderMaterial({
    uniforms:{ fogNoise:{value:texture}, elapsed:{value:0}, power:{value:1} },
    defines:{ FIRE:fire?1:0, COUNT:quality<1 ? 5 : quality===1 ? 8 : 14 },
    transparent:true, depthWrite:false, premultipliedAlpha:true,
    vertexShader:`
      varying vec3 eye, local;
      void main(){
        local=position;
        eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      precision highp sampler3D;
      varying vec3 eye,local;
      uniform sampler3D fogNoise;
      uniform float elapsed,power;
      void main(){
        vec3 d=normalize(local-eye);
        vec3 t=(sign(d)*.5-local)/(d+1.e-7);
        float stepSize=min(t.x,min(t.y,t.z))/float(COUNT);
        vec3 p=local+d*stepSize*.43;
        vec4 sum=vec4(0.);
        for(int i=0;i<COUNT;i++){
          float h=p.y+.5;
          vec3 uvw=p*vec3(.21,.31,.21)-vec3(0.,elapsed*.15,0.);
          float n=texture(fogNoise,uvw).r*.68+texture(fogNoise,uvw*2.43).r*.32;
          vec2 offset=vec2(.089*sin(h*6.-elapsed),.048*cos(h*7.-elapsed))*h;
          float r=length(p.xz-offset);
          #if FIRE == 1
            float heat=clamp(1.3-r*2.35-h*1.08+(n-.5)*1.5,0.,1.);
            float density=smoothstep(.05,.65,heat)*10.;
            vec3 color=mix(vec3(1.6,.08,.004),vec3(4.,2.54,.65),heat*heat*heat);
          #else
            float density=max(0.,n-.22)*8.*power*(1.-smoothstep(.01,.154+h*.4,r));
            vec3 color=mix(vec3(.018,.024,.035),vec3(.35,.39,.44),h*n);
          #endif
          density*=1.-smoothstep(.63,1.,h);
          float a=1.-exp(-density*stepSize);
          sum+=(1.-sum.a)*vec4(color,1.)*a;
          p+=d*stepSize;
        }
        if(sum.a<.003) discard;
        gl_FragColor=vec4(sum.rgb/sum.a,sum.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`,
  })
  const volume = new T.Mesh(new T.BoxGeometry(),material)
  volume.renderOrder=4
  return volume
}

// A fixed pool of streaks, each driven by its launch data. Solve the
// ballistic floor crossing analytically and retain 46% of vertical velocity.
export class Sparks {
  private readonly start = new T.InstancedBufferAttribute(new Float32Array(512*4),4)
  private readonly launch = new T.InstancedBufferAttribute(new Float32Array(512*4),4)
  private readonly time = {value:0}
  private cursor = 0
  private rings = Array.from({length:12},()=>{
    const mesh = new T.Mesh(new T.RingGeometry(.94,1,64),
      new T.MeshBasicMaterial({color:0xffd695,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
    mesh.rotation.x = -Math.PI/2
    mesh.visible = false
    return {mesh,start:-1,reach:2.24,life:.29}
  })
  private index = 0
  private mesh: T.Mesh
  private until = 0

  constructor(scene:T.Scene) {
    const geometry = new T.InstancedBufferGeometry()
    const quad = new T.PlaneGeometry()
    geometry.index = quad.index
    geometry.setAttribute('position',quad.getAttribute('position'))
    geometry.setAttribute('uv',quad.getAttribute('uv'))
    geometry.setAttribute('start',this.start)
    geometry.setAttribute('launch',this.launch)
    geometry.instanceCount=512
    const material = new T.ShaderMaterial({
      transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
      uniforms:{clock:this.time},
      vertexShader:`
        attribute vec4 start,launch;
        uniform float clock;
        varying vec2 coord;
        varying float energy;
        vec3 travel(float t) {
          vec3 p=start.xyz+launch.xyz*t;
          float v=launch.y, y=max(.01,start.y);
          for(int i=0;i<3;i++){
            float hit=sqrt(v*v+22.*y);
            float flight=(v+hit)/11.;
            if(t<flight) break;
            t-=flight;
            v=hit*.46;
            y=.0;
          }
          p.y=max(.013,y+v*t-5.5*t*t);
          return p;
        }
        void main(){
          coord=uv;
          float t=clock-start.w;
          if(t<0.||t>=launch.w){ gl_Position=vec4(2.,2.,2.,1.);return; }
          energy=1.-t/launch.w;
          vec4 a=viewMatrix*vec4(travel(t),1.);
          vec4 b=viewMatrix*vec4(travel(t+.022*energy),1.);
          vec2 tangent=normalize(b.xy-a.xy+vec2(.00001));
          vec4 p=mix(a,b,uv.x);
          p.xy+=vec2(-tangent.y,tangent.x)*position.y*(.009+.018*energy);
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        varying float energy;
        varying vec2 coord;
        void main(){
          float edge=1.-smoothstep(.08,.5,abs(coord.y-.5));
          gl_FragColor=vec4(3.,1.86*energy*energy,.32*energy,energy*edge*(.24+coord.x));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.mesh = new T.Mesh(geometry,material)
    this.mesh.frustumCulled=false
    this.mesh.visible=false
    this.mesh.renderOrder=5
    scene.add(this.mesh,...this.rings.map(r=>r.mesh))
  }

  reset() {
    this.mesh.visible=false
    this.until=0
    this.launch.array.fill(0)
    this.launch.needsUpdate=true
    for (const ring of this.rings) ring.mesh.visible=false
  }

  emit(p:T.Vector3, seconds:number, amount:number) {
    const power = Math.min(1,amount/40)
    const count = (12+power*60)*(quality===0?.5:1)
    for(let i=0;i<count;i++){
      const a = random()*6.283
      const speed = (1+random()*6)*(.55+power*.45)
      const slot=this.cursor++%512
      this.start.setXYZW(slot,p.x,Math.max(.045,p.y),p.z,seconds)
      this.launch.setXYZW(slot,Math.sin(a)*speed,random()*4-1,Math.cos(a)*speed,.21+random()*.68)
    }
    this.start.needsUpdate=this.launch.needsUpdate=true
    this.until=seconds+.92
    if(amount>=13) this.ring(p,seconds)
  }

  // Expanding floor ring for hits, shock waves and arrivals.
  ring(p:T.Vector3, seconds:number, reach=2.24, life=.29, color=0xffd695) {
    const ring=this.rings[this.index++%this.rings.length]
    Object.assign(ring,{start:seconds,reach,life})
    ring.mesh.material.color.setHex(color)
    ring.mesh.position.copy(p).setY(.057)
    ring.mesh.visible=true
  }

  draw(seconds:number) {
    this.time.value=seconds
    this.mesh.visible=seconds<this.until
    for(const {mesh,start,reach,life} of this.rings) {
      if(!mesh.visible) continue
      const f=(seconds-start)/life
      mesh.visible=f<1
      mesh.scale.setScalar(.14+(reach-.14)*(1-(1-f)**2))
      mesh.material.opacity=(life>.4?.9:.58)*(1-f)**2
    }
  }
}

export function trail() {
  const mat = new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    color:0xffc973,blending:T.AdditiveBlending})
  const mesh = new T.Mesh(new T.RingGeometry(.81,1,44,1,0,2.32),mat)
  mesh.visible=false
  return mesh
}
