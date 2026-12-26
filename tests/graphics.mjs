import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const atlas = await readFile('dist/materials/steel-box.sh.bin')
assert.equal(atlas.length, 6 * 2 * 8 * 7 * 4 * 2)
assert.ok(atlas.some(Boolean))
const web = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  await mkdir('.validation', { recursive: true })
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle='+(process.env.ANGLE||'swiftshader'),'--ignore-gpu-blocklist'],
  })
  const p = await browser.newPage({ viewport: {width: 960,height: 600}, hasTouch:true })
  p.setDefaultTimeout(60000)
  const errors = []
  p.on('pageerror', e=>errors.push(e.message))
  p.on('console', e=>{ if (e.type()==='error' || /GL_INVALID|GL_FRAMEBUFFER|Shader Error/.test(e.text())) errors.push(e.text()) })
  p.on('response', r=>{ if (r.status()>=400) errors.push(r.status()+' '+r.url()) })
  await p.goto('http://127.0.0.1:'+web.httpServer.address().port)
  const loaded = async () => {
    await p.waitForSelector('#loading',{state:'detached'})
    assert.deepEqual(errors,[])
  }
  const shot = name => p.screenshot({path:'.validation/graphics-'+name+'.png'})
  await loaded()
  for (const level of ['Low','Medium','High','Ultra']) {
    await p.click('#graphics')
    const button = p.locator('#levels button').nth(['Low','Medium','High','Ultra'].indexOf(level))
    if (await button.getAttribute('aria-pressed') === 'true') await p.click('#cancel-level')
    else {
      await button.click()
      await Promise.all([p.waitForEvent('load'),p.click('#apply-level')])
      await loaded()
    }
    await p.click('#graphics')
    assert.equal(await button.getAttribute('aria-pressed'),'true')
    await p.keyboard.press('Escape')
    await p.waitForSelector('#quality',{state:'hidden'})
    const image = await shot(level)
    assert.ok(image.length>60000, 'Empty arena at '+level)
    console.log(level+' rendered and persisted')
  }
  // Every arena has to compile its own shaders and survive a drive.
  const venues = ['Garden Yard','Molten Foundry','Frost Dock','Neon Circuit','Scrap Canyon','Orbital Relay','Tidal Mill','Steel Box']
  for (const venue of venues) {
    await p.click('#venues')
    await p.click('#maps [data-value="'+venue+'"]')
    await p.waitForFunction(v=>document.querySelector('#venue-choice').textContent===v && !document.querySelector('#transition[open]'),venue)
    if (venue==='Garden Yard') {
      await p.reload()
      await loaded()
      assert.equal(await p.textContent('#venue-choice'),venue)
    }
    await p.click('#free')
    await p.keyboard.down('w')
    await p.waitForFunction(()=>Number(document.querySelector('#speed').textContent)>8)
    await p.keyboard.up('w')
    const image = await shot(venue.split(' ')[0])
    assert.ok(image.length>60000,'Empty '+venue)
    await p.click('#practice')
    assert.deepEqual(errors,[])
  }
  console.log('Eight arenas selected and driven, saved venue restored')
  const robots = ['Sweeper','Roller','Chopper','Buzzsaw','Flipjack','Warhammer','Scorch','Mantis','Bulwark','Cyclone']
  const pictures = new Set()
  for (const name of robots) {
    await p.click('#p-pick')
    await p.click('#robots [data-value="'+name+'"]')
    await p.click('#p-inspect')
    assert.equal(await p.textContent('#inspect-name'),name)
    assert.match(await p.textContent('#specs'),/km\/h/)
    const before = await shot(name)
    pictures.add(before.toString('base64'))
    if (name === 'Buzzsaw') {
      await p.mouse.move(400,320)
      await p.mouse.down()
      await p.mouse.move(527,380)
      await p.mouse.up()
      await p.click('#zoom-in')
      const after = await shot('rotated')
      assert.ok(!before.equals(after))
      await p.click('#home-angle')
    }
    await p.keyboard.press('Escape')
    assert.ok(await p.isVisible('#selection'))
  }
  assert.equal(pictures.size,10)
  await p.setViewportSize({width:390,height:844})
  await p.tap('#p-inspect')
  await p.waitForSelector('#inspect-name:visible')
  assert.equal(await p.textContent('#inspect-name'),'Cyclone')
  await p.tap('#zoom-out')
  await shot('phone')
  await p.tap('#back-lineup')
  await p.waitForSelector('#selection:visible')
  await p.tap('#fight')
  await p.waitForFunction(()=>document.querySelector('#clock').textContent !== '03:00')
  await shot('match')
  assert.deepEqual(errors,[])
  console.log('Ten models, rotation, zoom, mobile and live match passed without WebGL errors')
} finally {
  await browser?.close()
  await web.close()
}
