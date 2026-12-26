import * as T from 'three'
import { art, quality } from './finish'
import { batch, box, drawing, emblem, paint, panel, randomSource, texture } from './parts'
import { HALF, pools, wet } from '../venue'
import type { Robot } from '../robot'

function railing(parent: T.Group) {
  const green = paint(0x11423c, .25)
  const wood = paint(0xa26338, .02, .75)
  const bone = paint(0xffedbc, .16)
  const yellow = paint(0xffae15)
  const sign = drawing(1536, 256)
  sign.fillStyle = '#0b3431'
  sign.fillRect(0,0,1536,256)
  sign.fillStyle = '#fff2ce'
  sign.font = 'italic 900 197px "Barlow Condensed"'
  sign.textAlign = 'center'
  sign.fillText('GARDEN YARD', 845, 196)
  emblem(sign, 205, 127, 161, '#ffb42c')
  for (const x of [28,1496]) for (const y of [24,224]) sign.fillRect(x,y,11,11)
  const title = new T.MeshStandardMaterial({ map:texture(sign) })
  const flags = new T.BufferGeometry()
  flags.setAttribute('position', new T.Float32BufferAttribute([-.19,0,0, 0,-.43,0, .19,0,0],3))
  flags.computeVertexNormals()
  for (let k=0;k<4;k++) {
    const side = new T.Group()
    parent.add(side)
    side.rotation.y = k*Math.PI/2
    side.translateZ(-HALF)
    side.scale.x = HALF/9
    const name = new T.Group()
    name.scale.x = 9/HALF*1.1
    side.add(name)
    box(side,green,18,.4,.25,0,.2,-.12)
    for (let n=0;n<4;n++) box(side, wood,18,.132,.12,0,.48+n*.151,-.17)
    for (const y of [.37,1.05]) box(side,bone,18,.07,.16,0,y,-.069)
    for (let i=-5;i<=5;i++) {
      const post = Math.abs(i) === 5 || i === 0
      const x = i*1.78
      box(side,green,.166,post?3.35:1.18,.166,x,post?1.675:.59,-.102)
      box(side,yellow,.18,.09,.18,x,post?3.35:1.18,-.102)
      if (Math.abs(i) > 1) for (let n=-1;n<=1;n++)
        box(side,yellow,.127,.255,.016,x+.326*n,.196,.013).rotation.z = -.47
    }
    for (let i=-16;i<16;i++) {
      const y = (t:number) => 3.25-.83*Math.abs(Math.sin(t*Math.PI/16))
      const x = (i+.5)*.55625
      const dy = y(i+1)-y(i)
      const cord = box(side,green,Math.hypot(.557,dy),.018,.018,x,y(i)+dy/2,-.14)
      cord.rotation.z = Math.atan2(dy,.557)
      const flag = new T.Mesh(flags,[bone,yellow,green,yellow][i+16 & 3])
      flag.position.copy(cord.position)
      flag.rotation.z = cord.rotation.z
      side.add(flag)
    }
    box(name,green,5.54,1.01,.11,0,.85,-.032)
    panel(name,title,5.42,.91,0,.85,.031)
    box(name,yellow,5.54,.053,.13,0,1.37,-.02)
    batch(side,true)
    batch(name,true)
  }
}

// One instanced draw per species. Each canopy card holds a spray of individual
// leaves with gaps for the low sun to cast broken shadows across the court.
function grove(root: T.Group, clock: T.IUniform<number>) {
  const rand = randomSource(7894)
  const sprig = drawing(256)
  for (let i=0;i<145;i++) {
    const a = rand()*6.28, r = Math.sqrt(rand())*105
    const v = 36+Math.round(rand()*37)
    sprig.fillStyle = 'hsl('+(67+rand()*42)+',52%,'+v+'%)'
    sprig.beginPath()
    sprig.ellipse(128+Math.sin(a)*r,128+Math.cos(a)*r,5+rand()*6,10+rand()*11,a,0,6.29)
    sprig.fill()
  }
  const leaves = new T.MeshLambertMaterial({
    map:texture(sprig),alphaTest:.43,side:T.DoubleSide,
  })
  leaves.onBeforeCompile = shader => {
    shader.uniforms.elapsed = clock
    shader.vertexShader = 'uniform float elapsed;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed = position;
      float wave = sin(elapsed*1.45+instanceMatrix[3].x+instanceMatrix[3].z*.67);
      transformed.x += wave*.071*uv.y;
      transformed.z += .04*cos(elapsed*2.2+wave*2.)*uv.x;
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 sun = mat3(viewMatrix)*normalize(vec3(-5.,9.,3.));
      float backlight = pow(max(0.,dot(-sun,normalize(vViewPosition))),3.);
      outgoingLight += diffuseColor.rgb*(.13+.72*backlight)*vec3(1.18,1.,.57);
      #include <opaque_fragment>`)
  }
  const crown = new T.InstancedMesh(new T.PlaneGeometry(),leaves,4000)
  const trunk = new T.InstancedMesh(new T.CylinderGeometry(.52,1,1,7),paint(0x594031,0,.98),256)
  const flower = new T.InstancedMesh(new T.IcosahedronGeometry(1),paint(0xffffff,0),1200)
  const m = new T.Object3D()
  let a = 0, b = 0, c = 0
  function stem(from:T.Vector3, to:T.Vector3, width:number) {
    m.position.lerpVectors(from,to,.5)
    m.scale.set(width,from.distanceTo(to),width)
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),to.clone().sub(from).normalize())
    m.updateMatrix()
    trunk.setMatrixAt(b++,m.matrix)
  }
  function foliage(x:number,y:number,z:number,size:number) {
    m.position.set(x,y,z)
    m.rotation.set(rand()*2-1,rand()*6.28,rand()*3)
    m.scale.setScalar(size)
    m.updateMatrix()
    crown.setMatrixAt(a,m.matrix)
    crown.setColorAt(a++,new T.Color().setHSL(.17+rand()*.11,.53,.16+rand()*.42))
  }
  for(let k=0;k<4;k++){
    const p = (x:number,y:number,z:number)=>new T.Vector3(x,y,z).applyAxisAngle(new T.Vector3(0,1,0),k*Math.PI/2)
    for (let i=-2;i<=2;i++) {
      const foot = p(i*6.6+rand()*2,0,-HALF-1.7-rand()*2.9)
      const fork = foot.clone().add(new T.Vector3(rand()-.5,1.4+rand()*2,rand()-.5))
      stem(foot,fork,.22+rand()*.29)
      for (let n=0;n<6;n++) {
        const end = fork.clone().add(new T.Vector3(rand()*4-2,1.4+rand()*3,rand()*4-2))
        stem(fork,end,.08+rand()*.11)
        for (let j=0;j<([4,7,11,13][quality]);j++)
          foliage(end.x+rand()*2.7-1.35,end.y+rand()*2.4-1.2,end.z+rand()*2.7-1.35,1.1+rand()*1.63)
      }
    }
    for (let i=0;i<[110,180,230,280][quality];i++) {
      const loc = p((rand()*2-1)*HALF,.85+rand()*.62,-HALF-.75-rand()*.9)
      foliage(loc.x,loc.y,loc.z,.75+rand()*.8)
      m.position.copy(loc)
      m.position.y+=.3
      m.scale.set(.085,.062,.085)
      m.updateMatrix()
      flower.setMatrixAt(c,m.matrix)
      flower.setColorAt(c++,new T.Color([0xff9033,0xffdd1b,0xffedc3,0xff5341][i%4]))
    }
  }
  crown.count=a
  trunk.count=b
  flower.count=c
  // At lower settings the alpha-tested fringe stays out of the shadow map.
  // The smaller opaque tree limbs still cast real-time directional shadows.
  crown.castShadow = quality>=2
  trunk.castShadow = true
  root.add(crown,trunk,flower)
}

function paving(root:T.Group) {
  const base = new T.MeshStandardMaterial({ map:art.paving, normalMap:art.pavingNormal, roughness:.78 })
  art.paving.repeat.setScalar(6)
  art.pavingNormal.repeat.setScalar(6)
  const ground = panel(root,base,HALF*2,HALF*2,0,0,0)
  ground.rotation.x=-Math.PI/2
  ground.receiveShadow=true
  const line = drawing(1536)
  line.translate(768,768)
  line.lineWidth=7
  line.strokeStyle='#ffebc5df'
  line.strokeRect(-711,-711,1422,1422)
  line.beginPath()
  line.arc(0,0,257,0,Math.PI*2)
  line.stroke()
  emblem(line,0,0,204,'#fff3cbba')
  for(let i=0;i<4;i++) {
    line.rotate(Math.PI/2)
    line.fillStyle='#f8cd62'
    for (let j=-6;j<=6;j++) line.fillRect(j*105-3,680,6,29)
    line.fillStyle='#ffebc5df'
    for(let j=-1;j<=1;j++)line.fillRect(-79,563+j*16,158,6)
  }
  panel(root,new T.MeshStandardMaterial({map:texture(line),transparent:true,depthWrite:false}),
    HALF*2,HALF*2,0,.003,0).rotation.x=-Math.PI/2
}

export class Garden {
  readonly root = new T.Group()
  private clock = { value:0 }
  private ripples = Array.from({length:24},()=>new T.Vector4(0,0,-10,0))
  private cursor = 0
  private side = 1
  private previous = 0

  constructor() {
    paving(this.root)
    railing(this.root)
    grove(this.root,this.clock)
    const water = new T.ShaderMaterial({
      transparent:true, depthWrite:false,
      uniforms:{
        time:this.clock, pools:{value:pools.map(p=>new T.Vector4(p.x,p.z,p.rx,p.rz))},
        ripples:{value:this.ripples}, skyMap:{value:art.outside}, rock:{value:art.paving},
      },
      vertexShader:`
        varying vec3 wp;
        void main(){
          wp=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
      fragmentShader:`
        varying vec3 wp;
        uniform float time;
        uniform vec4 pools[${pools.length}], ripples[24];
        uniform sampler2D skyMap,rock;
        void main(){
          vec2 p=wp.xz;
          float dist=10.;
          for(int i=0;i<${pools.length};i++)
            dist=min(dist,length((p-pools[i].xy)/pools[i].zw));
          dist+=.024*sin(p.x*6.+cos(p.y*3.))+.016*sin(p.y*11.-p.x*2.)+.009*sin(p.y*23.+p.x*15.);
          if(dist>1.105)discard;
          vec2 q=p+.35*vec2(sin(p.y*1.3+time*.3),cos(p.x*1.7-time*.25));
          vec2 slope=(vec2(sin(4.3*q.y+q.x*2.1+time),cos(5.1*q.x-q.y*1.7-time))
            +.6*vec2(cos(9.7*q.x+q.y*6.3-time*1.6),sin(8.9*q.y-q.x*7.1+time*1.4)))*.008;
          float crest=0.;
          for(int i=0;i<24;i++){
            float age=time-ripples[i].z;
            if(age<0.||age>1.45)continue;
            vec2 d=p-ripples[i].xy;
            float r=length(d), x=r-age*1.77;
            float wave=exp(-13.*x*x)*(1.-age/1.45)*ripples[i].w;
            slope+=.23*d/max(.02,r)*sin(x*25.)*wave;
            crest+=pow(max(0.,cos(x*25.)),5.)*wave;
          }
          vec3 n=normalize(vec3(slope.x,1.,slope.y));
          vec3 ray=normalize(wp-cameraPosition);
          vec3 ref=reflect(ray,n);
          vec2 direction=vec2(atan(ref.z,ref.x)*.159155+.5,asin(ref.y)*.31831+.5);
          vec3 sky=texture2D(skyMap,direction).rgb;
          vec2 bed=p+refract(ray,n,.75).xz*.18+slope*.23;
          vec3 tile=texture2D(rock,vec2(bed.x,-bed.y)/4.5+2.).rgb;
          float net=sin(bed.x*18.+sin(bed.y*12.+time))+cos(bed.y*15.-cos(bed.x*13.+time));
          float beam=pow(max(0.,1.-abs(net)*.85),6.);
          float fresnel=.23+.58*pow(1.-max(0.,dot(-ray,n)),3.);
          vec3 color=mix(tile*vec3(.26,.76,.83)+vec3(.006,.095,.125)+beam*.085,min(sky,vec3(4.)),fresnel);
          color+=crest*.52+pow(max(0.,dot(ref,normalize(vec3(-5.,9.,3.)))),115.)*3.;
          float shore=smoothstep(.94,1.02,dist);
          color=mix(color,tile*.52,shore);
          gl_FragColor=vec4(color,.67*(1.-smoothstep(1.01,1.1,dist)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const surface = panel(this.root,water,HALF*2,HALF*2,0,.039,0)
    surface.rotation.x=-Math.PI/2
    surface.renderOrder=1
  }

  reset() {
    this.ripples.forEach(v=>v.z=-10)
  }

  draw(robots:Robot[],dt:number) {
    const time = this.clock.value += dt
    if(time-this.previous < .16) return
    this.previous = time
    const side = this.side *= -1
    for(const bot of robots) {
      if(bot.out || bot.position.y>.36 || bot.speed<.45) continue
      const x = bot.position.x+side*bot.right.x*.58
      const z = bot.position.z+side*bot.right.z*.58
      if(wet(x,z)) this.ripples[this.cursor++%this.ripples.length].set(x,z,time,Math.min(1,bot.speed*.24))
    }
  }
}
