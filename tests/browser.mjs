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
  const page = await browser.newPage({ viewport: { width: 1000, height: 625 }, hasTouch: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  page.on('response', response => {
    if (!response.ok()) errors.push(response.url() + ' ' + response.status())
  })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port
  // Tap the final mix after the limiter, before the physical output device.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    const decode = AudioContext.prototype.decodeAudioData
    const start = AudioBufferSourceNode.prototype.start
    window.scoreOffsets = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (Math.abs(this.buffer?.duration - 180) < 0.1) window.scoreOffsets.push(args[1])
      return start.apply(this, args)
    }
    window.decoded = 0
    AudioContext.prototype.decodeAudioData = async function (...args) {
      const buffer = await decode.apply(this, args)
      if (buffer.duration > 10) window.decoded++
      return buffer
    }
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser()
        const samples = new Float32Array(meter.fftSize)
        connect.call(this, meter)
        window.peak = () => {
          meter.getFloatTimeDomainData(samples)
          return Math.max(...samples.map(Math.abs))
        }
      }
      return connect.call(this, destination, ...args)
    }
  })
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
  await click('#sound')
  await page.waitForFunction(() => window.decoded === 3 && window.peak() > 0.005)
  await page.focus('#music')
  await key.press('ArrowRight')
  assert.equal(await page.inputValue('#music'), '51')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('torque-audio')).values[1]), 51)
  await key.press('m')
  assert.equal(await page.textContent('#mute'), 'Unmute')
  await page.waitForFunction(() => window.peak() < 0.0001)
  await click('#mute')
  await page.waitForFunction(() => window.peak() > 0.005)
  await click('#audio-done')
  console.log('All three audio files decoded, output audible, mixer saved, mute and unmute passed')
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
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Weapon off')
  await page.waitForFunction(() => window.scoreOffsets.length === 1)
  await page.waitForFunction(() => document.querySelector('#clock').textContent !== '03:00')
  await key.press('Escape')
  const atPause = await page.textContent('#clock')
  await page.waitForTimeout(1100)
  assert.equal(await page.textContent('#clock'), atPause)
  await click('#resume')
  await page.waitForFunction(() => window.scoreOffsets.length === 2)
  const [begin, resume] = await page.evaluate(() => window.scoreOffsets)
  assert.ok(begin < 1 && resume >= 1 && resume < 4)
  console.log('Three-minute score started and resumed in sync with the match')
  await page.waitForFunction(() => document.querySelector('#p-hp').innerText !== '100%')
  await page.waitForSelector('#count:not(:empty)', { timeout: 60000 })
  await page.waitForSelector('#result[open]', { timeout: 90000 })
  assert.match(await page.textContent('#reason'), /Knockout/)
  assert.equal(await page.locator('#scores tr').count(), 2)
  const scores = await page.textContent('#scores')
  await click('#watch')
  await page.waitForFunction(() => document.querySelector('#timeline').style.transform.startsWith('scaleX(0.'))
  await shot('replay')
  await key.press('Escape')
  await page.waitForSelector('#result[open]')
  assert.equal(await page.textContent('#scores'),scores)
  assert.ok(await page.isHidden('#replay'))
  const career = await page.evaluate(() => JSON.parse(localStorage.getItem('torque-career')))
  assert.equal(career.computer.played, 1)
  assert.equal(career.friends.played, 0)
  assert.equal(career.recent.length, 1)
  console.log('Slow-motion replay, skip, preserved scorecard and one saved result passed')
  await click('#rematch')
  await page.waitForFunction(() => document.querySelector('#p-hp').textContent === '100%')
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Weapon on')
  await key.press('e')
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Weapon off')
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

  for (const view of ['High chase', 'Overhead', 'Broadcast', 'Chase']) {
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
  await page.waitForFunction(() => document.querySelector('#power').textContent === 'Weapon off')
  await page.tap('#pause')
  await page.tap('#change')
  assert.equal(await page.textContent('#p-name'), 'Buzzsaw')
  assert.deepEqual(errors, [])
  console.log('Mobile multi-touch drive, brake and release passed. No browser errors.')
} finally {
  await browser?.close()
  await server.close()
}
