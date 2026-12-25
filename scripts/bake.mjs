// Offline Steel Box irradiance bake. Only the 3D atlas ships to browsers.
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error',
  plugins: [{ name: 'bake-three', resolveId: id => id === 'bake-three' ? id : null,
    load: id => id === 'bake-three' ? 'export * from "three"' : null }],
})
await server.listen()
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/baker', r => r.fulfill({ contentType: 'text/html', body: '<link rel="stylesheet" href="/src/style.css">' }))
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/baker')
  const values = await page.evaluate(async () => {
    const T = await import('/@id/bake-three')
    const { arena } = await import('/src/graphics/arena.ts')
    const { loadSurfaces } = await import('/src/graphics/finish.ts')
    const { sky, probeVolume, keyTint, keyDirection, keyPower } = await import('/src/graphics/probes.ts')
    await Promise.all([loadSurfaces(), document.fonts.load('800 28px "Barlow Condensed"')])
    const renderer = new T.WebGLRenderer()
    const scene = new T.Scene()
    sky(scene)
    arena(scene)
    const light = new T.DirectionalLight(keyTint, keyPower)
    light.position.copy(keyDirection).negate()
    const volume = probeVolume()
    scene.add(light, volume)
    volume.bake(renderer, scene, { cubemapSize: 16, near: 0.04, far: 56, bounces: 1 })
    const gl = renderer.getContext()
    const { width, height, depth } = volume.texture.image
    const texture = renderer.properties.get(volume.texture).__webglTexture
    const framebuffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    const out = new Uint16Array(width * height * depth * 4)
    for (let z = 0; z < depth; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, z)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Missing atlas')
      const slice = new Float32Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, slice)
      if (!slice.every(Number.isFinite)) throw new Error('Invalid probe values')
      out.set(Uint16Array.from(slice, T.DataUtils.toHalfFloat), z * slice.length)
    }
    return Array.from(out)
  })
  assert.deepEqual(errors, [])
  assert.equal(values.length, 6 * 2 * 8 * 7 * 4)
  assert.ok(values.filter(Boolean).length > values.length / 2)
  await writeFile('public/materials/steel-box.sh.bin', new Uint16Array(values))
  console.log('Baked 72 Steel Box probes with a bounce pass')
} finally {
  await browser.close()
  await server.close()
}
