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
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1000, height: 625 }, hasTouch: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  page.on('response', response => {
    if (!response.ok()) errors.push(response.url() + ' ' + response.status())
  })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port
  await page.goto(url)
  await page.waitForSelector('#loading', { state: 'detached' })
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(errors, [])
  const gear = value => page.waitForFunction(v => document.querySelector('#gear').textContent === v, value)
  const moving = () => page.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 3)
  const stopped = () => page.waitForFunction(() => document.querySelector('#speed').textContent === '00')
  const click = selector => page.locator(selector).click()
  const shot = name => page.screenshot({ path: '.validation/' + name + '.png' })
  const key = page.keyboard
  assert.equal(await page.textContent('#p-name'), 'Chopper')
  assert.equal(await page.textContent('#b-name'), 'Roller')
  await click('#p-next')
  await click('#b-prev')
  assert.equal(await page.textContent('#p-name'), 'Buzzsaw')
  assert.equal(await page.textContent('#b-name'), 'Sweeper')
  await key.press('a')
  await key.press('ArrowRight')
  // Coast the player's weapon down before the CPU closes, making this a
  // repeatable count-out across machines with very different render rates.
  await page.evaluate(() => {
    document.querySelector('#fight').click()
    document.querySelector('#weapon').click()
  })
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Spin off')
  await key.press('Escape')
  const atPause = await page.textContent('#clock')
  await page.waitForTimeout(1100)
  assert.equal(await page.textContent('#clock'), atPause)
  await click('#resume')
  await page.waitForFunction(() => document.querySelector('#p-hp').innerText !== '100%')
  await page.waitForSelector('#count:not(:empty)', { timeout: 60000 })
  await page.waitForSelector('#result[open]', { timeout: 90000 })
  assert.match(await page.textContent('#reason'), /Knockout/)
  assert.equal(await page.locator('#scores tr').count(), 5)
  await click('#rematch')
  await page.waitForFunction(() => document.querySelector('#p-hp').textContent === '100%')
  await page.waitForFunction(() => document.querySelector('#power').textContent.includes('%'))
  await key.press('e')
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Spin off')
  await key.press('Escape')
  await click('#change')
  await click('#free')
  console.log('Robot selection, combat, pause clock, knockout, scorecard and rematch passed')
  await stopped()
  await key.down('w')
  await gear('D')
  await moving()
  await key.up('w')
  await key.down('Space')
  await gear('B')
  await stopped()
  await key.up('Space')
  await key.down('ArrowDown')
  await gear('R')
  await moving()
  await key.up('ArrowDown')
  await key.press('r')
  await stopped()
  console.log('Keyboard acceleration, brake, reverse and reset passed')

  for (const view of ['High chase', 'Overhead', 'Chase']) {
    await key.press('c')
    assert.equal(await page.textContent('#notice'), view + ' camera')
    if (view === 'Overhead') await shot('overhead')
  }
  await key.press('Escape')
  assert.equal(await page.locator('#menu').isVisible(), true)
  await click('#help')
  assert.equal(await page.locator('#instructions').isVisible(), true)
  await click('#resume')
  await click('#controls')
  await click('#restart')
  await page.waitForSelector('#menu', { state: 'hidden' })
  console.log('Camera cycle, pause, controls, restart and resume passed')

  // Use the standard mapping without assuming a physical controller is connected.
  await page.evaluate(() => {
    const pad = {
      mapping: 'standard', connected: true, axes: [0, -0.9],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
  })
  await gear('D')
  await moving()
  await page.evaluate(() => { navigator.getGamepads()[0].buttons[0].pressed = true })
  await gear('B')
  await stopped()
  await page.evaluate(() => { delete navigator.getGamepads })
  await key.press('r')
  await gear('N')
  console.log('Simulated standard gamepad drive and brake passed')

  await page.setViewportSize({ width: 390, height: 844 })
  const client = await page.context().newCDPSession(page)
  const stick = await page.locator('#stick').boundingBox()
  const point = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2, id: 1 }
  const touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', [point])
  point.y -= stick.height * 0.32
  await touch('touchMove', [point])
  await gear('D')
  await moving()
  const button = await page.locator('#brake').boundingBox()
  await touch('touchStart', [point, { x: button.x + 24, y: button.y + 24, id: 2 }])
  await gear('B')
  await stopped()
  await touch('touchEnd', [])
  await gear('N')
  await click('#reset')
  await page.waitForSelector('#notice.visible', { state: 'hidden' })
  await shot('mobile')
  await page.tap('#practice')
  await page.tap('#p-next')
  await page.tap('#fight')
  await page.tap('#weapon')
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Spin off')
  await page.tap('#pause')
  await page.tap('#change')
  assert.equal(await page.textContent('#p-name'), 'Buzzsaw')
  assert.deepEqual(errors, [])
  console.log('Mobile multi-touch drive, brake and release passed. No browser errors.')
} finally {
  await browser?.close()
  await server.close()
}
