import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { mkdir, readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright-core'

const { version } = JSON.parse(await readFile('package.json','utf8'))
const zip = await readFile('releases/torque-arena-' + version + '.zip')
const site = unzipSync(zip)
const prefix = '/torque_arena/'
const types = {
  '.html':'text/html', '.css':'text/css', '.js':'application/javascript', '.woff2':'font/woff2',
  '.mp3':'audio/mpeg', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.png':'image/png',
  '.webmanifest':'application/manifest+json',
}
const requests = new Set()
// Serve only ZIP entries at the project path. A root-relative request or an
// absent asset has to fail, even when Vite would have supplied an HTML fallback.
const server = createServer((request,response)=>{
  const path = new URL(request.url,'http://localhost').pathname
  const key = path.slice(prefix.length) || 'index.html'
  if (!path.startsWith(prefix) || !Object.hasOwn(site,key)) return response.writeHead(404).end()
  requests.add(key)
  response.writeHead(200,{'Content-Type':types[extname(key)] || 'application/octet-stream'})
  response.end(site[key])
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let browser
try {
  await mkdir('.validation',{recursive:true})
  browser = await chromium.launch({ channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true })
  const p = await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:844}})
  const errors = []
  p.setDefaultTimeout(60000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if (r.status()>=400) errors.push(r.url())})
  p.on('console',m=>{if (/GL_INVALID|GL_FRAMEBUFFER|Shader Error/.test(m.text())) errors.push(m.text())})
  const address = 'http://127.0.0.1:' + server.address().port + prefix
  const loaded = () => p.waitForSelector('#loading',{state:'detached'})
  const snap = name => p.screenshot({path:'.validation/release-'+name+'.png',scale:'css'})
  const center = async selector => {
    const r = await p.locator(selector).boundingBox()
    const point = { x:r.x+r.width/2, y:r.y+r.height/2 }
    assert.ok(await p.evaluate(({selector,x,y})=>document.elementFromPoint(x,y)?.closest(selector)!=null,
      {selector,...point}),selector+' is obscured')
    return point
  }
  await p.goto(address)
  await loaded()
  assert.ok(!Array.from(requests).some(key=>/garden_nook|concrete_pavers|assets\/room-|audio\//.test(key)))
  assert.ok(requests.has('materials/studio_small_09_1k.hdr'))
  console.log('Steel Box initial resources:',[...requests].reduce((total,key)=>total+site[key].length,0),'bytes')
  const manifest = JSON.parse(new TextDecoder().decode(site['manifest.webmanifest']))
  for (const icon of manifest.icons) assert.ok(site[icon.src.slice(2)])
  for (const name of ['steel','garden','foundry','frost','neon','scrap','sweeper','cyclone']) assert.ok(site['thumbs/'+name+'.jpg'])
  await snap('setup')
  await p.tap('#driver-card')
  await p.tap('#account-tab')
  assert.ok(await p.isVisible('#guest-only'))
  await p.fill('#profile-name','Turbo')
  await p.tap('#driver-form button')
  await p.tap('#garage-tab')
  assert.equal(await p.locator('#saved-bots button').count(), 10)
  await p.waitForFunction(()=>[...document.querySelectorAll('#saved-bots img')].every(i=>i.naturalWidth>0))
  await snap('garage')
  await p.tap('#account-close')
  await p.reload()
  await loaded()
  await p.tap('#driver-card')
  assert.equal(await p.textContent('#account-title'),'Turbo')
  await p.tap('#account-close')
  for (const [width,height] of [[320,568],[568,320],[390,844],[600,900]]) {
    await p.setViewportSize({width,height})
    for (const selector of ['#driver-card','#venues','#online','#free']) await center(selector)
    for (const id of ['p','b']) {
      const inspect = '#'+id+'-inspect', next = '#'+id+'-next'
      await center(inspect)
      await center(next)
      const a = await p.locator(inspect).boundingBox(), b = await p.locator(next).boundingBox()
      assert.ok(a.y+a.height<=b.y || b.y+b.height<=a.y, 'Inspect overlaps selection at '+width)
      const name = await p.locator('#'+id+'-name').boundingBox(), prev = await p.locator('#'+id+'-prev').boundingBox()
      assert.ok(prev.x+prev.width<=name.x+1 && name.x+name.width<=b.x+1, 'Arrows cover the robot name at '+width)
    }
  }
  await p.tap('#controls')
  await p.tap('[data-side=right]')
  await p.tap('[data-curve=precise]')
  await p.tap('#resume')
  await p.reload()
  await loaded()
  assert.equal(await p.getAttribute('[data-curve=precise]','aria-pressed'),'true')
  await p.tap('#free')
  const stick = await center('#stick')
  const brake = await center('#brake')
  assert.ok(stick.x>brake.x)
  const client = await p.context().newCDPSession(p)
  const touch = (type,touchPoints) => client.send('Input.dispatchTouchEvent',{type,touchPoints})
  const gear = s=>p.waitForFunction(x=>document.querySelector('#gear').textContent===x,s)
  const drag = {id:1,...stick,y:stick.y-38}
  await touch('touchStart',[drag])
  await gear('D')
  await touch('touchStart',[drag,{id:2,...brake}])
  await gear('B')
  await touch('touchCancel',[])
  await gear('N')
  assert.equal(await p.getAttribute('#brake','aria-pressed'),'false')
  await touch('touchStart',[drag])
  await gear('D')
  await p.setViewportSize({width:844,height:390})
  await gear('N')
  await touch('touchEnd',[])
  await center('#reset')
  await p.tap('#pause')
  await snap('controls')
  await p.tap('#resume')
  await p.tap('#practice')
  console.log('Saved touch settings, mirrored steering, braking, cancellation and rotation passed')

  const pick = async venue => { await p.tap('#venues'); await p.tap('#maps [data-value="'+venue+'"]') }
  await p.tap('#setup-rules')
  await p.selectOption('#solo-rules [data-rule=mode]', {label:'Moving hill'})
  await p.tap('#rules-done')
  for (const [venue,width,height] of [['Tidal Mill',390,844],['Orbital Relay',844,390]]) {
    await p.setViewportSize({width,height})
    await pick(venue)
    await p.waitForFunction(v=>document.querySelector('#venue-choice').textContent===v,venue)
    await p.tap('#fight')
    await p.waitForFunction(()=>document.getElementById('goal').textContent.includes('North in'))
    const edge = await p.locator('#sound').boundingBox()
    const hp = await p.locator('#b-bar').boundingBox()
    assert.ok(hp.x+hp.width < edge.x, 'Opponent bar overlaps the mixer at '+width)
    const goal = await p.locator('#goal').boundingBox()
    const notice = await p.locator('#notice').boundingBox()
    if (notice) assert.ok(goal.y+goal.height < notice.y, 'Notice overlaps the goal at '+width)
    await snap(venue.split(' ')[0])
    await p.tap('#pause')
    await p.tap('#change')
  }
  await pick('Steel Box')
  await p.waitForFunction(()=>document.querySelector('#venue-choice').textContent==='Steel Box')
  console.log('Both new arenas and the moving objective passed on phone viewports')
  await p.route('**/garden_nook_1k.hdr',route=>route.abort(),{times:1})
  await pick('Garden Yard')
  await p.waitForFunction(()=>document.querySelector('#cancel-transition').textContent==='Back')
  await p.tap('#cancel-transition')
  assert.equal(await p.textContent('#venue-name'),'Steel Box')
  await pick('Garden Yard')
  await p.waitForFunction(()=>document.querySelector('#venue-choice').textContent==='Garden Yard' && !document.querySelector('#transition[open]'))
  await p.tap('#fight')
  await p.waitForFunction(()=>document.querySelector('#clock').textContent!=='03:00')
  for (const selector of ['#weapon','#camera','#brake','#stick','#charge','#pause']) await center(selector)
  await snap('fight')
  await p.tap('#weapon')
  await p.waitForFunction(()=>document.querySelector('#power').textContent==='Weapon off')
  await p.tap('#pause')
  await p.tap('#change')
  requests.clear()
  await p.goto(address+'?room=ABC234')
  await loaded()
  await p.waitForSelector('#room[open]')
  assert.equal(await p.inputValue('#room-code'),'ABC234')
  assert.ok(!requests.has('materials/studio_small_09_1k.hdr'))
  assert.ok(requests.has('materials/garden_nook_1k.hdr'))
  assert.deepEqual(errors,[])
  console.log('ZIP subfolder, arena retry, mobile fight, saved Garden Yard and invite link passed')
} finally {
  await browser?.close()
  server.close()
}
