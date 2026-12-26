// Eight real browsers in one room, connected through a local PeerJS broker.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { PeerServer } from 'peer'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { decode } from '../src/net/codec.ts'

const errors = []
const pages = []
let browser, web
const began = Date.now()
const log = text => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(5) + ' s ', text)
const text = (page, selector) => page.textContent(selector)
const has = (page, selector, value) => page.waitForFunction(
  ([s, v]) => document.querySelector(s)?.textContent.includes(v), [selector, value])
const seats = (page, count) => page.waitForFunction(n => document.querySelectorAll('#drivers .seat:not(.empty)').length === n, count)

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
    args: ['--enable-unsafe-swiftshader', '--use-angle=' + (process.env.ANGLE || (process.platform === 'win32' ? 'd3d11' : 'swiftshader')), '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  })

  async function player(name, model, address = url) {
    // Every driver gets separate storage, as on a separate computer.
    const context = await browser.newContext({ viewport: { width: 1000, height: 620 }, deviceScaleFactor: 0.4 })
    const p = await context.newPage()
    await p.addInitScript(([name, model]) => {
      if (!localStorage.getItem('torque-profile')) localStorage.setItem('torque-profile', JSON.stringify({ name, model }))
      localStorage.setItem('torque-quality', '0')
      // Observe the wire without exposing a debug API in the game.
      const create = RTCPeerConnection.prototype.createDataChannel
      RTCPeerConnection.prototype.createDataChannel = function (...args) {
        const channel = window.channel = create.apply(this, args)
        const transmit = channel.send.bind(channel)
        channel.send = data => {
          if (window.stallUplink) return
          if (window.deferReady && typeof data === 'string' && JSON.parse(data).kind === 'select') {
            window.releaseReady = () => { window.deferReady = false; transmit(data) }
            return
          }
          transmit(data)
        }
        channel.addEventListener('message', e => { if (typeof e.data !== 'string') window.frame = e.data })
        return channel
      }
    }, [name, model])
    p.label = name
    pages.push(p)
    p.on('pageerror', e => { console.error(name, e); errors.push(name + ' ' + e) })
    p.on('console', e => { if (e.type() === 'error') errors.push(name + ' ' + e.text()) })
    p.setDefaultTimeout(25000)
    await p.goto(address)
    await p.waitForSelector('#loading', { state: 'detached', timeout: 90000 })
    return p
  }
  const frame = async page => {
    const bytes = await page.evaluate(() => window.frame && [...new Uint8Array(window.frame)])
    return bytes && decode(new Uint8Array(bytes).buffer).frame
  }
  async function until(page, check, what, limit = 30000) {
    for (const end = Date.now() + limit; Date.now() < end;) {
      const state = await frame(page)
      if (state && check(state)) return state
      await page.waitForTimeout(60)
    }
    assert.fail('Timed out: ' + what)
  }
  async function join(page, code) {
    if (!await page.isVisible('#room')) await page.click('#online')
    await page.fill('#room-code', code)
    await page.click('#join-room')
    await page.waitForSelector('#lobby:visible')
  }
  const rule = (page, key, label) => page.selectOption(`#room-rules [data-rule=${key}]`, { label })

  const host = await player('Asha', 'Buzzsaw')
  await host.click('#online')
  await host.click('#create-room')
  await host.waitForSelector('#lobby:visible')
  const code = await text(host, '#code')
  assert.match(code, /^[A-Z2-7]{6}$/)
  const link = await host.inputValue('#link')
  assert.ok(link.endsWith('?room=' + code))
  assert.ok(await host.isDisabled('#ready'))

  // The invite link, the host's settings, and a guest who cannot change them.
  const guest = await player('Asha', 'Chopper', link)
  assert.equal(await guest.inputValue('#room-code'), code)
  await guest.click('#join-room')
  await guest.waitForSelector('#lobby:visible')
  await has(host, '#drivers', 'Asha 2')
  // The whole room code stays readable on a narrow phone.
  const size = guest.viewportSize()
  await guest.setViewportSize({ width: 360, height: 780 })
  assert.ok(await guest.evaluate(() => {
    const text = document.createRange()
    text.selectNodeContents(document.querySelector('#code'))
    const a = text.getBoundingClientRect(), b = document.querySelector('#copy').getBoundingClientRect()
    return a.right <= b.left || a.bottom <= b.top
  }), 'Copy invite covers the room code')
  await guest.setViewportSize(size)
  // The guest readies for Steel Box, but the host selects a different arena
  // before the packet arrives. A later chat proves the packet was delivered.
  await guest.evaluate(() => { window.deferReady = true })
  await guest.click('#ready')
  await guest.waitForFunction(() => !!window.releaseReady)
  await host.click('#room-arena')
  await host.click('#maps [data-value="Orbital Relay"]')
  await rule(host, 'mode', 'Deathmatch')
  await rule(host, 'minutes', '1 minute')
  await rule(host, 'goal', '20 knockouts')
  await rule(host, 'charge', 'Double')
  await has(guest, '#room-venue', 'Orbital Relay')
  await guest.evaluate(() => window.releaseReady())
  await guest.fill('#room-chat input', 'map changed')
  await guest.keyboard.press('Enter')
  await has(host, '#room-log', 'map changed')
  assert.ok(await host.isDisabled('#ready'), 'old ready packet must not arm the new arena')
  await guest.click('#ready')
  await host.waitForSelector('#ready:enabled')
  log('Delayed Ready was ignored after the arena changed')
  await guest.waitForFunction(() => document.querySelector('#room-rules [data-rule=mode]').selectedOptions[0].text === 'Deathmatch')
  assert.equal(await guest.locator('#room-rules select:enabled').count(), 0)
  assert.ok(await guest.isDisabled('#room-arena'))
  assert.equal(await guest.locator('#drivers .kick').count(), 0)
  log('Room created, invite link joined, duplicate name numbered, host settings mirrored and locked for the guest')

  // Robot and paint chosen from inside the lobby.
  await guest.click('#pick-robot')
  await host.waitForSelector('#ready:disabled')
  await guest.click('#robots [data-value="Mantis"]')
  await has(host, '#drivers', 'Mantis')
  await guest.click('#customize')
  await guest.click('#looks [data-paint="5"]')
  await guest.click('#back-lineup')
  await guest.waitForSelector('#lobby:visible')
  assert.equal(await guest.evaluate(() => JSON.parse(localStorage.getItem('torque-profile')).looks.Mantis.paint), 5)
  await guest.fill('#room-chat input', '<img src=x onerror=alert(1)> hi')
  await guest.keyboard.press('Enter')
  await has(host, '#room-log', '<img src=x onerror=alert(1)> hi')
  assert.equal(await host.locator('#room-log img').count(), 0)
  log('Robot picked, painted and announced from the lobby, chat shown as plain text')

  // Downlink still works, so a guest with a stalled uplink won't redial.
  const channelBefore = await guest.evaluateHandle(() => window.channel)
  await guest.evaluate(() => { window.stallUplink = true })
  await has(host, '#drivers', 'Reconnecting')
  await guest.evaluate(() => { window.stallUplink = false })
  await host.waitForFunction(() => !document.querySelector('#drivers').textContent.includes('Reconnecting'))
  assert.ok(await guest.evaluate(ch => window.channel === ch, channelBefore))
  log('One-way stall recovered without replacing the channel')

  const crew = await Promise.all([['Ravi', 'Sweeper'], ['Mei', 'Roller'], ['Omar', 'Flipjack'], ['Lena', 'Warhammer'], ['Kofi', 'Scorch'], ['Ines', 'Cyclone']]
    .map(entry => player(...entry)))
  await Promise.all(crew.map(p => join(p, code)))
  await Promise.all([host, guest, ...crew].map(p => seats(p, 8)))
  const extra = await player('Ninth', 'Bulwark')
  await extra.click('#online')
  await extra.fill('#room-code', code.toLowerCase())
  await extra.click('#join-room')
  await has(extra, '#room-info', 'Room full')
  log('Six joined at the same moment, a ninth driver was turned away')

  // A connection that drops in the lobby gets the same seat back.
  const [ravi] = crew
  await ravi.evaluate(() => window.channel.close())
  await has(host, '#drivers', 'Reconnecting')
  await host.waitForFunction(() => !document.querySelector('#drivers').textContent.includes('Reconnecting'))
  assert.match(await host.locator('#drivers .seat', { hasText: 'Ravi' }).textContent(), /Sweeper/)
  await seats(host, 8)
  log('Lobby connection dropped and the seat was kept')

  await host.locator('#drivers .seat', { hasText: 'Ines' }).locator('.kick').click()
  const ines = crew.pop()
  await has(ines, '#room-info', 'removed you')
  await seats(guest, 7)
  await join(ines, code)
  await seats(host, 8)
  crew.push(ines)
  assert.ok(await host.isDisabled('#ready'))
  await Promise.all([guest, ...crew].map(p => p.click('#ready')))
  await host.waitForSelector('#ready:enabled')
  await host.screenshot({ path: '.validation/room.png' })
  log('Host removed a driver who then came back, all eight ready')

  const all = [host, guest, ...crew]
  await host.click('#ready')
  await Promise.all(all.map(p => p.waitForSelector('main.fight')))
  await Promise.all(all.map(p => p.waitForFunction(() => !['01:00', '1:00'].includes(document.querySelector('#clock').textContent))))
  for (const p of all) {
    assert.equal(await text(p, '#venue-name'), 'Orbital Relay')
    assert.equal(await p.locator('#others li').count(), 8)
  }
  const clocks = await Promise.all(all.map(p => text(p, '#clock')))
  const seconds = clocks.map(c => Number(c.split(':')[1]))
  assert.ok(Math.max(...seconds) - Math.min(...seconds) <= 1, clocks.join())
  log('Fight started on all eight with matching clocks')

  // Steering, a charged power and chat travel from guest to host and back.
  const [first] = (await frame(guest)).bots.slice(1)
  await guest.keyboard.down('s')
  await until(guest, f => Math.hypot(f.bots[1].pose[0] - first.pose[0], f.bots[1].pose[2] - first.pose[2]) > .8 || f.bots[1].life, 'guest moved on the host')
  await guest.keyboard.up('s')
  await guest.keyboard.press('Enter')
  await guest.keyboard.type('wasd e x')
  await guest.keyboard.press('Enter')
  await has(host, '#chat-log', 'wasd e x')
  await until(guest, f => f.bots[1].power >= 100, 'power charged')
  await guest.waitForFunction(() => !document.querySelector('#clock').textContent.startsWith('01'))
  let fired = false
  for (let i = 0; i < 40 && !fired; i++) {
    await guest.keyboard.press('x')
    await guest.waitForTimeout(150)
    fired = (await frame(guest)).bots[1].power < 90
  }
  assert.ok(fired, 'the guest power reached the host')
  await Promise.all([host.screenshot({ path: '.validation/host.png' }), guest.screenshot({ path: '.validation/guest.png' })])
  log('Guest steering, charged power and match chat reached the host')

  // A dropped connection keeps the seat, autopilot covers, the driver returns.
  await guest.evaluate(() => { window.frame = undefined; window.channel.close() })
  await has(host, '#notice', 'lost connection')
  await until(guest, f => !f.bots[1].left && f.tick > 0, 'guest reconnected to the same robot')
  assert.ok(await guest.isVisible('#clock'))
  log('Guest dropped, autopilot took over, the same seat resumed after reconnecting')

  // One leaves for good, someone else takes the seat for the next round.
  await crew[2].context().close()
  await until(guest, f => f.bots.some(b => b.left), 'departed robot left the fight')
  await extra.fill('#room-code', code)
  await extra.click('#join-room')
  await has(extra, '#ready', 'Fight in progress')
  log('One tab closed mid-fight, a late driver is waiting for the next round')

  const playing = [host, guest, crew[0], crew[1], crew[3], crew[4], ines]
  // Leave one channel open but mute its outgoing traffic through the final
  // bell. Its client must still receive the scorecard after the uplink returns.
  await until(guest, f => f.tick >= 44*60, 'sixteen seconds left', 70000)
  await guest.evaluate(() => { window.stallUplink = true })
  await has(extra, '#drivers', 'Reconnecting')
  await host.waitForSelector('#result[open]', {timeout:45000})
  await guest.evaluate(() => { window.stallUplink = false })
  await guest.waitForSelector('#result[open]')
  log('Guest recovered a missed final scorecard on the original channel')
  await Promise.all(playing.map(p => p.waitForSelector('#result[open]', { timeout: 90000 })))
  const tables = await Promise.all(playing.map(p => p.locator('#scores tr').evaluateAll(rows =>
    // Each screen calls its own driver "You", so compare by robot.
    rows.map(r => [r.querySelector('small').textContent, ...[...r.children].slice(2).map(c => c.textContent)].join(' ')))))
  for (const table of tables) assert.deepEqual(table, tables[0])
  const outcomes = await Promise.all(playing.map(p => text(p, '#outcome')))
  assert.ok(outcomes.filter(o => /victory/i.test(o)).length <= 1, outcomes.join())
  await host.screenshot({ path: '.validation/online-result.png' })
  log('Same final scores on every screen: ' + tables[0].join('  '))

  for (const p of playing) {
    const stats = await p.evaluate(() => JSON.parse(localStorage.getItem('torque-career')))
    assert.equal(stats.friends.played, 1)
    assert.equal(stats.computer.played, 0)
    assert.equal(stats.friends.wins, Number(/victory/i.test(await text(p, '#outcome'))))
  }
  log('One Friends result per driver including the reconnected guest')
  await host.click('#rematch')
  const second = [...playing, extra]
  await Promise.all(second.map(p => p.waitForSelector('#lobby:visible')))
  await Promise.all(second.map(p => seats(p, 8)))
  if (outcomes.some(o => /victory/i.test(o))) await has(extra, '#drivers', '1 win')
  await rule(host, 'mode', 'Team battle')
  await host.click('#room-arena')
  await host.click('#maps [data-value="Tidal Mill"]')
  await has(extra, '#room-venue', 'Tidal Mill')
  await extra.waitForSelector('#team-choice:visible')
  await extra.click('[data-team="1"]')
  await extra.waitForSelector('[data-team="1"][aria-pressed=true]')
  await Promise.all(second.slice(1).map(p => p.waitForSelector('#ready:enabled')))
  await Promise.all(second.slice(1).map(p => p.click('#ready')))
  await host.waitForSelector('#ready:enabled')
  await host.click('#ready')
  await Promise.all(second.map(p => p.waitForSelector('main.fight')))
  await until(extra, f => f.tick > 60, 'second fight running')
  assert.equal(await text(extra, '#venue-name'), 'Tidal Mill')
  log('Second round: new arena and teams, the late driver has a robot')

  // Everyone but the host leaves; the last team standing wins by forfeit.
  await Promise.all(second.slice(1).map(p => p.click('#pause')))
  // When the last opponent leaves, the result replaces the pause menu on
  // surviving teammates. Both buttons leave the room in that state.
  await Promise.all(second.slice(1).map(p => p.click('#menu[open] #change, #result[open] #choose')))
  await host.waitForSelector('#result[open]')
  assert.match(await text(host, '#reason'), /Forfeit/)
  assert.ok(await guest.isVisible('#selection'))
  await host.click('#rematch')
  await seats(host, 1)
  await rule(host, 'cpus', '3')
  await rule(host, 'mode', 'Moving hill')
  await host.waitForSelector('#ready:enabled')
  const late = guest
  await join(late, code)
  await seats(host, 2)
  await late.click('#ready')
  await host.click('#ready')
  await Promise.all([host, late].map(p => p.waitForSelector('main.fight')))
  assert.equal(await late.locator('#others li').count(), 5)
  await until(late, f => f.bots.length === 5 && f.tick > 30, 'fight with computer drivers')
  await has(late, '#goal', 'North in')
  await until(late, f => f.tick > 905, 'hill rotated')
  await has(late, '#goal', 'East in')
  await has(host, '#goal', 'East in')
  assert.ok((await frame(late)).bots.some(b => b.hill > 0), 'at least one driver scored on the hill')
  log('Moving hill relocated on both screens and computer drivers scored')
  await host.click('#pause')
  await host.click('#change')
  await has(late, '#room-info', 'host has left')
  log('Forfeit, computer drivers filling seats, and room closure passed')
  assert.deepEqual(errors, [])
  log('No browser errors')
} catch (err) {
  console.error(err, errors)
  for (const p of pages) if (!p.isClosed()) {
    console.log(p.label, (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-260))
  }
  process.exitCode = 1
} finally {
  await browser?.close()
  await web?.close()
  // PeerServer's background expiry checks retain timers even after server.close.
  process.exit(process.exitCode || 0)
}
