import * as T from 'three'
import { BOX_SIZE } from '../simulation'
import { type Model, RADIUS, specs, TWO_WHEELS, WHEELS } from '../robot'
import { equipment } from './equipment'
import { accessPanel } from './deck'
import { glowOf, paintOf, stock, type Look } from '../looks'
import { box, drawing, flare, glowPlate, lit, texture } from './parts'
import { enamel, hardware } from './finish'
import { cut, hose, ring, screw, shaft, weld } from './machine-parts'

const red = lit(0xff3422), white = lit(0xe7fbff)
const sides = [-1, 1]
const tires = new Map<string,T.Group>()

function wheelAssembly(x: number, z: number, coat: T.Material, model: Model | undefined) {
  const s = Math.sign(x)
  const key = [s, model, coat.uuid].join('/')
  if (!tires.has(key)) {
    const { frame, black, steel, rubber, tread, copper } = hardware()
    const g = new T.Group()
    shaft(g,rubber,.199,.19,'x',0,0,0,44)
    ring(g,tread,.17,.024,'x',s*.08,0,0)
    shaft(g,frame,.144,.031,'x',s*.097,0,0)
    shaft(g,black,.118,.033,'x',s*.1,0,0)
    ring(g,steel,.136,.009,'x',s*.114,0,0)
    ring(g,coat,.119,.008,'x',s*.115,0,0)
    const spokes = model === 'Sweeper' ? 5 : model === 'Roller' ? 8 : 6
    for (let i=0;i<spokes;i++) {
      const a = i * Math.PI*2/spokes
      const spoke = box(g,model === 'Chopper' ? steel : coat,.021,.083,.034,s*.118,0,0,.004)
      spoke.rotation.x = a
      spoke.translateY(.079)
      spoke.rotateX(.21*s)
      shaft(g,steel,.008,.012,'x',s*.12,Math.cos(a)*.134,Math.sin(a)*.134,6)
    }
    shaft(g,frame,.062,.052,'x',s*.113,0,0,12)
    shaft(g,copper,.041,.031,'x',s*.131,0,0,8)
    shaft(g,black,.022,.011,'x',s*.146,0,0,6)
    for (let i=0;i<26;i++) {
      const a = i*Math.PI/13
      for (const row of sides) {
        const lug = box(g,tread,.095,.021,.037,row*.051,0,0)
        lug.rotation.x = a + row*.021
        lug.translateY(RADIUS-.0105)
        lug.rotateY(.32*row)
      }
      const edge = box(g,rubber,.015,.042,.011,s*.099,0,0)
      edge.rotation.x = a
      edge.translateY(.174)
      edge.rotateX(-.33)
    }
    weld(g)
    tires.set(key,g)
  }
  const wheel = tires.get(key)!.clone()
  wheel.position.set(x,0,z)
  return wheel
}

function armor(side: number, model: Model | undefined, coat: T.Material) {
  const g = new T.Group()
  const { frame, black, steel } = hardware()
  g.position.set(side*.408,.162,0)
  const roller = model === 'Roller' || model === 'Scorch', sweeper = model === 'Sweeper' || model === 'Cyclone'
  const profile: [number,number][] = roller
    ? [[-.76,-.218],[-.495,-.058],[.21,.048],[.587,-.008],[.712,-.124],[.643,-.246],[-.59,-.278]]
    : sweeper ? [[-.613,-.032],[-.33,.06],[.441,.052],[.659,-.097],[.583,-.223],[-.031,-.223],[-.113,-.041]]
    : [[-.663,-.133],[-.517,.006],[-.247,.063],[.438,.064],[.634,-.026],[.652,-.209],[-.59,-.224]]
  cut(g, frame, profile,.072,'x',0)
  cut(g, coat, profile.map(([z,y])=>[z*.97,y*.86-.008]),.025,'x',side*.046)
  for (let i=-2;i<=2;i++) screw(g,'x',side*.061,sweeper && i<0 ? -.01 : -.086,i*.224)
  if (roller) {
    // A sloped nose box, with a cut-away around the exposed drive wheel.
    cut(g,coat,[[-.737,-.25],[-.649,-.119],[-.115,-.025],[-.064,-.182],[-.18,-.271]],.16,'x',side*.107)
    const x = side*.19
    cut(g,black,[[-.635,-.201],[-.558,-.142],[-.157,-.078],[-.174,-.189]],.016,'x',x)
    for (let n=0;n<6;n++) box(g,steel,.017,.053+n*.006,.012,x+side*.01,-.164+n*.005,-.532+n*.059).rotation.x = .36
    cut(g,coat,[[.421,-.068],[.516,-.01],[.677,-.148],[.616,-.261],[.415,-.21]],.099,'x',side*.091)
  } else if (sweeper) {
    cut(g,coat,[[-.471,-.017],[-.25,.051],[-.079,.044],[-.103,-.044],[-.391,-.045]],.112,'x',side*.092)
    cut(g,coat,[[.4,-.048],[.48,.008],[.701,-.147],[.616,-.242],[.431,-.212]],.113,'x',side*.091)
    for (let n=0;n<5;n++) box(g,black,.116,.019,.026,side*.092,.035,-.161-.04*n).rotation.x = -.21
  } else {
    cut(g, coat,[[-.14,-.226],[-.146,-.018],[-.086,.044],[.1,.044],[.146,-.017],[.126,-.231]],.16,'x',side*.123)
    box(g,black,.021,.18,.217,side*.209,-.093,0,.008)
    for (let n=-1;n<=1;n++) box(g,steel,.026,.129,.023,side*.221,-.093,n*.053,.005).rotation.x = -.26
    if (model === 'Chopper') {
      for (const end of sides) {
        const z = .399*end
        cut(g,coat,[[z-.211,.017],[z-.145,.074],[z+.133,.074],[z+.207,.01],[z+.139,.014],[z-.129,.043]],.174,'x',side*.135,.004)
        for (const p of sides) screw(g,'y',side*.15,.078,z+p*.109,.012)
      }
    }
  }
  weld(g)
  return g
}

export function rig(model?: Model, look: Look = stock(), seat = '#ffb310') {
  const body = new T.Group()
  const { frame, black, steel, copper, ceramic } = hardware()
  const color = paintOf(look, seat), glow = glowOf(look, seat)
  const coat = enamel(color,undefined,look.finish)
  const panel = accessPanel(model,look,color)
  const top = panel.top, drum = model === 'Roller', sweep = model === 'Sweeper'
  const coverWidth = drum ? .372 : .328
  // Bent lower tub with a removable skid plate and a raised access lip.
  const nose = sweep ? -.012 : drum ? -.672 : -.547
  cut(body,frame,[[-.326,nose],[.326,nose],[.47,nose+.112],[.47,.576],[.35,.698],[-.35,.698],[-.47,.576],[-.47,nose+.112]],.238,'y',-.013,.018)
  box(body,black,.73,.022,sweep ? .563 : 1.15,0,-.148,sweep ? .286 : 0,.009)
  for (let i=sweep ? 0 : -3;i<=3;i++) box(body,frame,.549,.021,.076,0,-.159,i*.138,.006)
  box(body,black,coverWidth*2,.035,.805,0,top-.064,panel.panel.position.z,.01)
  const coverZ = panel.panel.position.z
  for (const s of sides) {
    box(body,coat,coverWidth*2+.011,.052,.05,0,top-.028,coverZ+s*(sweep ? .358 : .397),.007)
    box(body,frame,.039,.053,.755,s*(drum ? .358 : model === 'Buzzsaw' ? .278 : .317),top-.027,coverZ,.004)
  }
  const front = sweep ? -.584 : -.66
  const aft = sweep ? .467 : .411
  const cutout: [number,number][] = drum || sweep ? [] : [[-.131,front],[-.124,-.515],[.124,-.515],[.131,front]]
  cut(body,coat,[[-.388,front],...cutout,[.388,front],[.43,-.428],[.323,-.33],[-.323,-.33],[-.43,-.428]],.074,'y',top-.041,.009)
  if (sweep) {
    cut(body,black,[[-.336,-.489],[.336,-.489],[.259,-.262],[-.259,-.262]],.038,'y',top)
    for (let i=-4;i<=4;i++) box(body,steel,.02,.025,.141,i*.061,top+.02,-.364,.005).rotation.y = i*.036
  }
  if (drum) {
    for (let n=-2;n<=2;n++) box(body,black,.087,.017,.213,n*.114,top,-.512,.004).rotation.x = -.17
  }
  for (const side of sides) {
    const x = side*coverWidth
    // Narrow vertical rails frame the livery while leaving clearance for the ram.
    box(body,frame,.047,.058,.882,x,top-.011,.007,.011)
    for (const z of [-.351,-.09,.151,.358]) screw(body,'y',x,top+.019,z,.011)
    box(body,black,.167,.071,.186,side*.315,top-.039,-.565,.016)
    for (let n=0;n<3;n++) box(body,steel,.125,.016,.024,side*.315,top-.003,-.606+.046*n,.003)
    // Paired LED projectors and a recessed rear light cluster.
    const lamp = sweep ? .146 : .042
    for (let n=-1;n<=1;n++) {
      const cx = side*(.313+n*.04)
      shaft(body,black,.028,.069,'z',cx,lamp,front-.018,12)
      shaft(body,white,.016,.071,'z',cx,lamp,front-.021,12)
    }
    if (!drum) flare(body,0x9fdfff,.62,side*.313,lamp,front-.069,.34,.128)
    box(body,frame,.288,.141,.134,side*.298,.031,.647,.021)
    box(body,black,.235,.08,.021,side*.298,.05,.719,.008)
    for (let i=-2;i<=2;i++) box(body,red,.032,.042,.015,side*.298+i*.041,.051,.732,.005)
    flare(body,0xff2409,.88,side*.298,.054,.758,.52,.225)
    box(body,black,.342,.056,.057,side*.266,-.095,.692,.009)
    box(body,steel,.213,.022,.032,side*.277,-.095,.72,.003)
    for (const sign of sides) screw(body,'z',side*.277+sign*.079,-.095,.738,.012)
    // Insulated leads entering the finned motor controller.
    for (let i=0;i<2;i++) {
      const sx = side*(.245+.039*i)
      hose(body,i ? ceramic : copper,.014,[[sx,.123,.649],[sx,.175,.576],[sx-side*.065,.164,.502],[sx-side*.071,.109,.387]])
    }
    shaft(body,copper,.045,.307,'x',side*.459,0,drum||sweep ? .18 : .4)
    if (!drum && !sweep) shaft(body,copper,.045,.307,'x',side*.459,0,-.4)
  }
  box(body,black,.367,.075,.206,0,.115,aft+.102,.008)
  for (let n=-5;n<=5;n++) box(body,frame,.019,.05,.156,n*.031,.161,aft+.105,.004)
  box(body,black,.271,.157,.065,0,.005,.69,.012)
  for (let n=-3;n<=3;n++) box(body,frame,.018,.12,.041,n*.032,.008,.716,.005).rotation.z = .22
  // Light strips and the pool of light below the chassis.
  if (glow) {
    const strip = lit(new T.Color(glow).getHex())
    for (const s of sides) box(body,strip,.016,.022,.62,s*.482,-.128,.05)
    box(body,strip,.5,.018,.014,0,-.13,.716)
    glowPlate(body,glow)
  }
  const { rotor, arm } = equipment(body,model,coat)
  weld(body)
  const plates = sides.map(s=>armor(s,model,coat))
  const layout = model && specs[model].drive === 2 ? TWO_WHEELS : WHEELS
  const wheels = layout.map(([x,z])=>wheelAssembly(x,z,coat,model))
  body.add(...plates,...wheels,panel.panel)
  // Wheels share geometry within a robot, so release each buffer once.
  function dispose() {
    const parts = new Set<T.BufferGeometry>()
    for (const root of [body,rotor,arm,...plates,...wheels]) root.traverse(o => { if (o instanceof T.Mesh) parts.add(o.geometry) })
    for (const g of parts) g.dispose()
    for (const s of sides) tires.delete([s, model, coat.uuid].join('/'))
    panel.panel.material.map?.dispose()
    panel.panel.material.dispose()
    coat.dispose()
  }
  return { body, wheels, plates, rotor, arm, panel, dispose }
}

export function crateModel() {
  const ctx = drawing(512)
  ctx.fillStyle = '#1c252d'
  ctx.fillRect(0, 0, 512, 512)
  ctx.fillStyle = '#465362'
  ctx.fillRect(42, 42, 428, 428)
  ctx.strokeStyle = '#657380'
  ctx.lineWidth = 12
  ctx.strokeRect(61, 61, 390, 390)
  ctx.fillStyle = '#263441'
  for (let i = 0; i < 9; i++) ctx.fillRect(87 + 39 * i, 72, 23, 363)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#f49c0b'
    ctx.fillRect(0, 0, 109, 36)
    ctx.fillRect(0, 0, 36, 109)
    ctx.fillStyle = '#141b21'
    ctx.fillRect(11, 12, 14, 14)
    ctx.translate(512, 0)
    ctx.rotate(Math.PI / 2)
  }
  ctx.translate(256, 256)
  ctx.rotate(Math.PI / 4)
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = '#172330'
    ctx.fillRect(-36, -262, 72, 524)
    ctx.fillStyle = '#7d8b96'
    ctx.fillRect(-26, -262, 52, 524)
    ctx.rotate(Math.PI / 2)
  }
  ctx.fillStyle = '#151c22'
  ctx.fillRect(-65, -65, 130, 130)
  ctx.fillStyle = '#ffac00'
  ctx.fillRect(-49, -49, 98, 98)
  const mat = new T.MeshStandardMaterial({ map: texture(ctx), metalness: 0.3, roughness: 0.62 })
  const mesh = new T.Mesh(new T.BoxGeometry(BOX_SIZE, BOX_SIZE, BOX_SIZE), mat)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
