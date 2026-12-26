import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import assert from 'node:assert/strict'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const archive = 'torque-arena-' + version + '.zip'
const files = {}
// Package only the output of the clean Vite build, with index.html at the
// root. Fixed timestamps make rebuilding the same directory reproducible.
async function collect(dir) {
  for (const entry of (await readdir(join('dist', dir), { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
    const path = dir + entry.name
    if (entry.isDirectory()) await collect(path + '/')
    else if (entry.isFile()) {
      assert.ok(!path.startsWith('downloads/'), 'Run npm run release to start from a clean build')
      const compressed = /\.(jpg|png|mp3|woff2?)$/i.test(path)
      files[path] = [await readFile(join('dist', path)), { level: compressed ? 0 : 6 }]
    }
  }
}
await collect('')
for (const path of ['index.html','manifest.webmanifest','licenses.txt','audio/Redline.mp3',
  'materials/garden_nook_1k.hdr','materials/steel-box.sh.bin','thumbs/orbital.jpg','thumbs/tidal.jpg'])
  assert.ok(files[path], 'Missing ' + path)
const data = zipSync(files, { mtime: new Date(2000,0,1) })
const unpacked = unzipSync(data)
for (const [path, [bytes]] of Object.entries(files)) {
  assert.ok(bytes.equals(unpacked[path]), 'Archive content mismatch for ' + path)
}
for (const dir of ['releases', 'dist/downloads']) {
  await mkdir(dir, {recursive: true})
  await writeFile(join(dir, archive), data)
}
console.log('Verified ' + Object.keys(files).length + ' files in releases/' + archive + ' (' + (data.length / 1e6).toFixed(2) + ' MB)')
