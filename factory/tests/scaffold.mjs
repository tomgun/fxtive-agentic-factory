import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { create } from '../scaffold.mjs'
import { project } from '../project.mjs'
import { profile } from '../verify.mjs'
import { createEngine } from '../commands.mjs'

test('fxtive new makes the smallest project the engine accepts, invents nothing and never writes into a folder that has content', async (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-new-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const entry = fileURLToPath(new URL('../scaffold.mjs', import.meta.url))
  const dir = path.join(home, 'Oma Peli')
  const r = spawnSync(process.execPath, [entry, dir], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Luotu .*Oma Peli: README\.md, AGENTS\.md, package\.json, fxtive\.tests\.json\nSeuraavaksi:/)
  // Since 29.12.2026 a new project is also a Git repository. Nothing else is added.
  assert.deepEqual(fs.readdirSync(dir).sort(), ['.git', 'AGENTS.md', 'README.md', 'fxtive.tests.json', 'package.json'])
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name, 'oma-peli')
  // The same readers the engine uses take it as it is, and the start view asks for the first request.
  const p = project(dir)
  assert.doesNotThrow(() => profile(p))
  assert.deepEqual([profile(p).node, profile(p).minTests], [[], 1])
  const engine = createEngine({ projects: [p] })
  const view = await engine.execute({ v: 1, project: p.id, op: 'home' })
  await engine.close()
  assert.match(view.next.text, /^Kerro omin sanoin, mitä haluat rakentaa/)
  // A folder with content is someone's work: nothing is written and nothing is replaced.
  fs.writeFileSync(path.join(dir, 'README.md'), 'oma teksti')
  const again = spawnSync(process.execPath, [entry, dir], { encoding: 'utf8' })
  assert.equal(again.status, 1)
  assert.match(again.stderr, /Kansio ei ole tyhjä/)
  assert.equal(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), 'oma teksti')
  assert.throws(() => create(path.join(dir, 'README.md')), /Kansio ei ole tyhjä/)
  assert.throws(() => create('--help'), /Käyttö: fxtive new KANSIO/)
  // An empty folder that exists is taken.
  fs.mkdirSync(path.join(home, 'tyhja'))
  assert.equal(create(path.join(home, 'tyhja')).files.length, 4)
})
