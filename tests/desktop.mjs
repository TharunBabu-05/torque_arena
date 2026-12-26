// The laptop experience: mouse camera, galleries, workshop and house rules.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  await mkdir('.validation', { recursive: true })
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=' + (process.env.ANGLE || 'swiftshader'), '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  page.on('response', r => { if (!r.ok()) errors.push(r.url() + ' ' + r.status()) })
  page.setDefaultTimeout(25000)
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (Math.abs(this.buffer?.duration - 180) < 0.1) window.songEntry = args[1]
      return start.apply(this, args)
    }
  })
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
  await page.waitForSelector('#loading', { state: 'detached' })
  await page.evaluate(() => document.fonts.ready)
  const click = selector => page.locator(selector).click()
  const shot = name => page.screenshot({ path: '.validation/' + name + '.png' })
  const key = page.keyboard
  await click('#free')

  // The mouse turns the view while the robot stays parked.
  await page.waitForTimeout(2500)
  const view = async () => (await page.locator('#arena').screenshot({ animations: 'disabled' })).toString('base64')
  // Share of pixels that changed between two pictures of the arena.
  const change = (a, b) => page.evaluate(async images => {
    const [x, y] = await Promise.all(images.map(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = new OffscreenCanvas(160, 100), context = canvas.getContext('2d')
      context.drawImage(image, 0, 0, 160, 100)
      return context.getImageData(0, 0, 160, 100).data
    }))
    let count = 0
    for (let i = 0; i < x.length; i += 4) count += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) > 24
    return count / (x.length / 4)
  }, [a, b])
  const front = await view()
  await page.mouse.move(520, 300)
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction(() => document.pointerLockElement?.id === 'arena')
  for (let i = 1; i <= 12; i++) await page.mouse.move(520 + i * 25, 300 + i * 3)
  await page.waitForTimeout(400)
  const turned = await view()
  assert.ok(await change(front, turned) > .2, 'the mouse turned the view')
  await page.mouse.wheel(0, 500)
  await page.waitForTimeout(400)
  assert.ok(await change(turned, await view()) > .1, 'the wheel zoomed')
  await key.press('v')
  await page.waitForTimeout(900)
  assert.ok(await change(front, await view()) < .08, 'V returned the view')
  assert.equal(await page.textContent('#speed'), '00')
  await page.evaluate(() => document.exitPointerLock())
  await page.waitForSelector('#menu[open]')
  await page.check('#drag-look')
  await click('#resume')
  await page.mouse.move(300, 300)
  await page.mouse.down()
  await page.mouse.move(560, 320, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  assert.equal(await page.evaluate(() => document.pointerLockElement), null)
  assert.ok(await change(front, await view()) > .2, 'dragging turned the view')
  await key.press('v')
  console.log('Mouse look, zoom, recenter, releasing the pointer and drag mode passed')

  // Eight robots, a new arena and house rules in a solo fight.
  await click('#practice')
  await click('#venues')
  await page.waitForFunction(() => [...document.querySelectorAll('#maps img')].every(i => i.complete && i.naturalWidth))
  assert.equal(await page.locator('#maps .card').count(), 6)
  await shot('maps')
  await click('#maps [data-value="Frost Dock"]')
  await page.waitForFunction(() => document.querySelector('#venue-choice').textContent === 'Frost Dock' && !document.querySelector('#transition[open]'))
  await click('#p-pick')
  await page.waitForFunction(() => [...document.querySelectorAll('#robots img')].filter(i => i.complete && i.naturalWidth).length >= 6)
  assert.equal(await page.locator('#robots .card').count(), 10)
  await shot('robots')
  await click('#robots [data-value="Warhammer"]')
  await click('#p-inspect')
  const plain = await view()
  await click('#looks [data-paint="4"]')
  await click('#looks [data-pattern="2"]')
  await page.fill('#look-number', '88')
  await page.waitForTimeout(400)
  assert.ok(await change(plain, await view()) > .02, 'the new paint is visible')
  await shot('workshop')
  await click('#back-lineup')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('torque-profile')))
  assert.deepEqual([saved.model, saved.venue, saved.looks.Warhammer.paint, saved.looks.Warhammer.pattern, saved.looks.Warhammer.number],
    ['Warhammer', 'Frost Dock', 4, 2, 88])
  await click('#setup-rules')
  await page.selectOption('#solo-rules [data-rule=mode]', { label: 'Deathmatch' })
  await page.selectOption('#solo-rules [data-rule=cpus]', { label: '7' })
  await page.selectOption('#solo-rules [data-rule=charge]', { label: 'Double' })
  await page.selectOption('#solo-rules [data-rule=minutes]', { label: '5 minutes' })
  await shot('rules')
  await click('#rules-done')
  await click('#fight')
  // Five minutes: the score enters one minute in and ends with the match.
  await page.waitForFunction(() => window.songEntry >= 60 && window.songEntry < 70)
  assert.equal(await page.locator('#others li').count(), 8)
  await page.waitForSelector('#charge.ready', { timeout: 60000 })
  await key.press('x')
  await page.waitForFunction(() => !document.querySelector('#charge').classList.contains('ready'))
  await page.waitForFunction(() => document.querySelector('#feed').textContent.includes('Quake'))
  await shot('eight')
  await key.press('Escape')
  await click('#change')
  assert.deepEqual(errors, [])
  console.log('Arena and robot galleries, workshop, house rules, eight-robot fight and charged power passed')

} finally {
  await browser?.close()
  await server.close()
}
