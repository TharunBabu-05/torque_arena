// Renders the robot and arena cards from the game itself.
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'

const robots = ['Sweeper', 'Roller', 'Chopper', 'Buzzsaw', 'Flipjack', 'Warhammer', 'Scorch', 'Mantis', 'Bulwark', 'Cyclone']
import { layouts } from '../src/venue.ts'
const venues = Object.fromEntries(Object.entries(layouts).map(([name, layout]) => [layout.slug, name]))
const selected = process.argv.slice(2)
const include = name => !selected.length || selected.includes(name.toLowerCase())
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, open: false, hmr: false } })
await server.listen()
const url = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
await mkdir('public/thumbs', { recursive: true })

async function open(profile) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.addInitScript(p => {
    localStorage.setItem('torque-profile', JSON.stringify(p))
    localStorage.setItem('torque-quality', '2')
  }, profile)
  await page.goto(url)
  await page.waitForSelector('#loading', { state: 'detached', timeout: 90000 })
  return page
}

async function save(page, name, width, height, clip) {
  await page.addStyleTag({ content: 'body *:not(canvas):not(:has(canvas)), #radar { visibility: hidden !important }' })
  await page.waitForTimeout(400)
  const shot = (await page.screenshot({ clip })).toString('base64')
  const jpg = await page.evaluate(async ([data, w, h]) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', .82).split(',')[1]
  }, [shot, width, height])
  await writeFile(`public/thumbs/${name}.jpg`, Buffer.from(jpg, 'base64'))
  await page.close()
}

try {
  const jobs = [
    ...robots.filter(include).map(model => async () => {
      const page = await open({ venue: 'Steel Box', model })
      await page.click('#p-inspect')
      await page.waitForTimeout(400)
      await save(page, model.toLowerCase(), 320, 200, { x: 130, y: 60, width: 1000, height: 625 })
    }),
    ...Object.entries(venues).filter(([slug]) => include(slug)).map(([slug, venue]) => async () => {
      const page = await open({ venue, model: 'Buzzsaw' })
      await page.click('#fight')
      await page.waitForTimeout(2200)
      for (let i = 0; i < 3; i++) await page.keyboard.press('c')
      await save(page, slug, 480, 270, { x: 0, y: 40, width: 1280, height: 720 })
    }),
  ]
  const count = jobs.length
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()() }))
  console.log('Saved', count, 'cards')
} finally {
  await browser.close()
  await server.close()
}
