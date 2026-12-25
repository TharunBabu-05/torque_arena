import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'

// Publish the verified archive as a regular fast-forward commit. The game
// repository stays on its source branch throughout the deployment.
const root = process.cwd()
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const name = 'torque-arena-' + version + '.zip'
const archive = await readFile(join('releases', name))
const entries = unzipSync(archive)
assert.ok(entries['index.html'] && entries['licenses.txt'], 'Missing site files')
const work = await mkdtemp(join(tmpdir(), 'torque-pages-'))
const git = (cwd, ...args) => execFileSync('git', ['-c','safe.directory=' + cwd.replaceAll('\\','/'),
  '-c','core.autocrlf=false', ...args], { cwd, encoding:'utf8' }).trim()
const run = (...args) => git(work, ...args)
try {
  const remote = git(root, 'remote', 'get-url', '--push', 'origin')
  run('init', '--quiet', '--initial-branch=gh-pages')
  run('remote','add','origin',remote)
  if (run('ls-remote','origin','refs/heads/gh-pages')) {
    run('fetch','--depth=1','origin','gh-pages')
    // Refuse to replace a pre-existing site managed outside this script.
    assert.equal(run('show','FETCH_HEAD:.torque-pages'), 'Torque Arena')
    run('reset','--mixed','FETCH_HEAD')
  }
  for (const [path, bytes] of Object.entries(entries)) {
    assert.ok(/^[a-zA-Z0-9._/-]+$/.test(path) && !path.startsWith('/') && !path.split('/').some(p=>p.startsWith('.')))
    const original = await readFile(join(root,'dist',path))
    assert.ok(original.equals(bytes), 'Rebuild before deploying ' + path)
    await mkdir(dirname(join(work,path)), { recursive: true })
    await writeFile(join(work,path),bytes)
  }
  await mkdir(join(work,'downloads'),{ recursive:true })
  await writeFile(join(work,'downloads',name), archive)
  await writeFile(join(work,'.nojekyll'), '')
  await writeFile(join(work,'.torque-pages'), 'Torque Arena\n')
  run('add','--all')
  if (run('status','--porcelain')) {
    run('-c','user.name=' + git(root,'config','user.name'),'-c','user.email=' + git(root,'config','user.email'),
      'commit','--quiet','-m','Publish Torque Arena ' + version)
    run('push','origin','HEAD:refs/heads/gh-pages')
  }
  console.log('GitHub Pages branch is at ' + run('rev-parse','--short','HEAD'))
} finally {
  await rm(work, {recursive:true, force:true, maxRetries:3})
}
