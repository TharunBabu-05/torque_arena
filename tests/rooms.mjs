import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { PeerServer } from 'peer'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

const errors = []
const pages = []
let browser, web
try {
  await mkdir('.validation', { recursive: true })
  const signal = await new Promise(resolve => PeerServer({ host: '127.0.0.1', port: 0 }, resolve))
  process.env.VITE_PEER_SERVER = 'http://127.0.0.1:' + signal.address().port
  const options = { logLevel: 'error', build: { outDir: '.validation/online-build' } }
  await build(options)
  web = await preview({ ...options, preview: { host: '127.0.0.1', port: 0, open: false } })
  const url = 'http://127.0.0.1:' + web.httpServer.address().port
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  })
  async function player(address = url) {
    const p = await browser.newPage({ viewport: { width: 720, height: 460 }, deviceScaleFactor: 0.55 })
    // Observe the host's outgoing state without exposing a debug API in the game.
    if (!pages.length) await p.addInitScript(() => {
      const send = RTCDataChannel.prototype.send
      const decoder = new TextDecoder()
      RTCDataChannel.prototype.send = function (data) {
        const packet = JSON.parse(typeof data === 'string' ? data : decoder.decode(data))
        if (packet.kind === 'frame' && packet.ack > 0 && packet.frame.bots[1].pose[2] < -5.6) {
          window.guestReversed = true
        }
        return send.call(this, data)
      }
    })
    pages.push(p)
    p.on('pageerror', e => { console.error(e); errors.push(String(e)) })
    p.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
    p.setDefaultTimeout(45000)
    await p.goto(address)
    await p.waitForSelector('#loading', { state: 'detached' })
    return p
  }
  const host = await player()
  const venue = process.env.VENUE || 'Garden Yard'
  if (venue === 'Garden Yard') await host.click('#garden')
  await host.click('#online')
  await host.click('#create-room')
  await host.waitForSelector('#lobby:visible')
  const code = await host.textContent('#code')
  assert.match(code, /^[A-Z2-9]{6}$/)
  const link = await host.inputValue('#link')
  assert.ok(link.endsWith('?room=' + code))
  const guest = await player(link)
  assert.equal(await guest.inputValue('#room-code'), code)
  await guest.click('#join-room')
  await guest.waitForSelector('#lobby:visible')
  assert.equal(await guest.textContent('#room-venue'),venue)
  await guest.selectOption('#model', 'Buzzsaw')
  await guest.click('#ready')
  await host.waitForSelector('#ready:enabled')
  assert.match(await host.textContent('#drivers'), /Buzzsaw/)
  console.log('Room created and invite link joined, robot selection synchronized')
  for (const model of ['Roller', 'Sweeper']) {
    const p = await player()
    await p.click('#online')
    await p.fill('#room-code', code.toLowerCase())
    await p.click('#join-room')
    await p.waitForSelector('#lobby:visible')
    await p.selectOption('#model', model)
    await p.click('#ready')
    await host.waitForSelector('#ready:enabled')
  }
  assert.equal(await host.locator('#drivers > div').count(), 4)
  await host.screenshot({ path: '.validation/room.png', scale: 'css' })
  await host.click('#ready')
  await Promise.all(pages.map(p => p.waitForSelector('main.fight')))
  await Promise.all(pages.map(p => p.waitForFunction(() => document.querySelector('#clock').textContent !== '03:00')))
  console.log('Four browsers joined, countdown completed, clocks advancing')
  for (const [i, p] of pages.entries()) {
    assert.equal(await p.textContent('#venue-name'),venue)
    assert.match(await p.textContent('#p-label'), new RegExp('P' + (i + 1)))
    assert.match(await p.textContent('#others'), /P4/)
  }
  // Reverse into clear space so the guest stays alive for the forfeit test.
  await guest.keyboard.down('s')
  await host.waitForFunction(() => window.guestReversed)
  await guest.keyboard.up('s')
  await guest.screenshot({ path: '.validation/guest.png', scale: 'css' })
  await host.screenshot({ path: '.validation/host.png', scale: 'css' })
  console.log('Guest steering acknowledged and simulated by host')
  await pages[3].close()
  console.log('Fourth driver closed the tab')
  await guest.waitForFunction(() => document.querySelector('#others').textContent.includes('P4 OUT'))
  await pages[2].close()
  console.log('Third driver closed the tab')
  await host.waitForFunction(() => document.querySelector('#others').textContent.includes('P3 OUT'))
  await guest.click('#pause')
  await guest.click('#change')
  await host.waitForSelector('#result[open]')
  assert.equal(await guest.textContent('#venue-name'),'Steel Box')
  assert.equal(await host.textContent('#outcome'), 'Victory')
  assert.match(await host.textContent('#reason'), /Forfeit/)
  await host.click('#rematch')
  await host.waitForSelector('#lobby:visible')
  assert.equal(await host.locator('#drivers > div').count(), 1)
  assert.ok(await host.isDisabled('#ready'))
  await host.click('#leave')
  assert.deepEqual(errors, [])
  console.log('Forfeit, victory, lobby reset and room closure passed')
} catch (err) {
  console.error(err, errors)
  for (const p of pages) if (!p.isClosed()) console.log((await p.locator('body').innerText()).slice(-400))
  process.exitCode = 1
} finally {
  await browser?.close()
  await web?.close()
  // PeerServer's background expiry checks retain timers even after server.close.
  process.exit(process.exitCode || 0)
}
