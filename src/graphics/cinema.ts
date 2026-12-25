import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'

export const fullscreen = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'

// Layer 1 contains only the rigid, moving meshes. Preserve a separate previous
// clip transform for every wheel, rotor, plate and loose fragment.
export class Velocity {
  readonly target = new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
  private matrices = new WeakMap<T.Object3D,{mvp:T.Matrix4; frame:number}>()
  private frame = 0
  private material = new T.ShaderMaterial({
    uniforms:{ previous:{value:new T.Matrix4()} },
    vertexShader:`
      uniform mat4 previous;
      varying vec4 here,there;
      void main(){
        here=projectionMatrix*modelViewMatrix*vec4(position,1.);
        there=previous*vec4(position,1.);
        gl_Position=here;
      }`,
    fragmentShader:`
      varying vec4 here,there;
      void main(){
        vec2 delta=(here.xy/here.w-there.xy/max(.001,there.w))*.5;
        gl_FragColor=vec4(delta,gl_FragCoord.z,1.);
      }`,
  })

  constructor() {
    const mvp = new T.Matrix4()
    this.material.onBeforeRender = (_renderer,_scene,camera,_geometry,object)=>{
      mvp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(object.matrixWorld)
      let prev = this.matrices.get(object)
      if(!prev) {
        prev={mvp:new T.Matrix4(),frame:-1}
        this.matrices.set(object,prev)
      }
      this.material.uniforms.previous.value.copy(prev.frame===this.frame-1 ? prev.mvp : mvp)
      this.material.uniformsNeedUpdate=true
      prev.mvp.copy(mvp)
      prev.frame=this.frame
    }
  }

  draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,enabled:boolean) {
    this.frame++
    if (!enabled) return
    const {width,height} = renderer.domElement
    const mask=camera.layers.mask, sky=scene.background
    this.target.setSize(width,height)
    camera.layers.set(1)
    scene.background=null
    scene.overrideMaterial=this.material
    renderer.shadowMap.autoUpdate=false
    renderer.setRenderTarget(this.target)
    renderer.render(scene,camera)
    renderer.shadowMap.autoUpdate=true
    scene.overrideMaterial=null
    scene.background=sky
    camera.layers.mask=mask
  }
}

// A small linear RGB film look-up table. Gently cool the shadows and warm
// highlights while keeping the two drivers' paint colors distinct.
function grade() {
  const data=new Uint8Array(16**3*4)
  let i=0
  for(let b=0;b<16;b++) for(let g=0;g<16;g++) for(let r=0;r<16;r++){
    const l=(r*.213+g*.715+b*.072)/15
    const store=(value:number)=>data[i++]=Math.round(T.MathUtils.clamp(value,0,1)*255)
    store((r/15-l)*1.045+l*(.97+l*.075))
    store((g/15-l)*1.04+l)
    store((b/15-l)*1.02+l*(1.055-l*.108)+.003)
    data[i++]=255
  }
  const lut=new T.Data3DTexture(data,16,16,16)
  lut.minFilter=lut.magFilter=T.LinearFilter
  lut.needsUpdate=true
  return lut
}

export class Finish {
  readonly input=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  private clean=this.input.clone()
  private smaa=new SMAAPass()
  private seed={value:0}
  private quad=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{sceneColor:{value:this.clean.texture},lut:{value:grade()},seed:this.seed},
    depthTest:false,depthWrite:false,vertexShader:fullscreen,
    fragmentShader:`
      precision highp sampler3D;
      varying vec2 vUv;
      uniform sampler2D sceneColor;
      uniform sampler3D lut;
      uniform float seed;
      void main(){
        vec2 d=vUv-.5;
        float radius=dot(d,d);
        vec2 shift=d*radius*.0027;
        vec3 color=vec3(texture2D(sceneColor,vUv+shift).r,texture2D(sceneColor,vUv).g,texture2D(sceneColor,vUv-shift).b);
        gl_FragColor=vec4(color*(1.-radius*radius*.53),1.);
        #include <tonemapping_fragment>
        gl_FragColor.rgb=texture(lut,gl_FragColor.rgb*(15./16.)+.03125).rgb;
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy+seed,vec2(.06711,.005837))));
        gl_FragColor.rgb+=(grain-.5)*.012;
      }`,
  }))

  draw(renderer:T.WebGLRenderer) {
    const {width,height}=this.input
    this.clean.setSize(width,height)
    this.smaa.setSize(width,height)
    this.smaa.render(renderer,this.clean,this.input,0,false)
    this.seed.value=(this.seed.value+1)%64
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }
}
