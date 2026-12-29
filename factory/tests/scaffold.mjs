import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { create, createIn } from '../scaffold.mjs'
import { addProject, readSettings } from '../settings.mjs'
import { store } from '../store.mjs'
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

test('a new project from an interface goes only into the named root under a plain name, appears at once and is written into the settings', async (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-new-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'code')
  fs.mkdirSync(root)
  fs.mkdirSync(path.join(root, 'vanha'))
  fs.writeFileSync(path.join(root, 'vanha/oma.txt'), 'x')
  // Only a plain name: no path, no dot, no space, nothing that leaves the root.
  for (const bad of ['', '..', '../ulos', 'a/b', '/abs', '.piilo', 'kaksi sanaa', 'x'.repeat(41), '-alku', 'a.b', 7, undefined])
    assert.throws(() => createIn(root, bad), /Anna nimi/, String(bad))
  assert.throws(() => createIn(root, 'vanha'), /on jo olemassa/)
  assert.throws(() => createIn(path.join(home, 'puuttuu'), 'uusi'), /Juurikansiota ei ole/)
  fs.symlinkSync(root, path.join(home, 'linkki'))
  assert.throws(() => createIn(path.join(home, 'linkki'), 'uusi'), /Juurikansiota ei ole/)
  assert.deepEqual(fs.readdirSync(root), ['vanha'])
  const made = createIn(root, 'Uusi-peli_2')
  assert.equal(made.dir, path.join(fs.realpathSync(root), 'Uusi-peli_2'))
  assert.deepEqual(fs.readdirSync(made.dir).sort(), ['.git', 'AGENTS.md', 'README.md', 'fxtive.tests.json', 'package.json'])
  assert.match(made.repo.id, /^[0-9a-f]{7,}$/)
  // The settings gain exactly the new folder. A full list or a folder that is there already changes nothing.
  const before = JSON.stringify({ projects: ['~/code/vanha'], root: '~/code', allow: { edit: true } }, null, 2) + '\n'
  const after = JSON.parse(addProject(before, path.join(home, 'code/Uusi-peli_2'), home))
  assert.deepEqual(after, { projects: ['~/code/vanha', '~/code/Uusi-peli_2'], root: '~/code', allow: { edit: true } })
  assert.deepEqual(JSON.parse(addProject(before, '/muualla/x', home)).projects, ['~/code/vanha', '/muualla/x'])
  assert.throws(() => addProject(before, path.join(home, 'code/vanha'), home), /on jo asetuksissa/)
  const full = JSON.stringify({ projects: Array.from({ length: 12 }, (_, i) => '/p' + i) })
  assert.throws(() => addProject(full, '/p12', home), /enintään 12/)
  assert.equal(readSettings(before, { home, has: () => false }).root, path.join(home, 'code'))
  assert.equal(readSettings('{"projects":["/p"]}', { home, has: () => false }).root, undefined)
  for (const bad of ['', '--x', 5, ['a']]) assert.throws(() => readSettings(JSON.stringify({ projects: ['/p'], root: bad }), { home, has: () => false }), /root/)
  // The engine offers the command only with the permission to write and a way to create, takes the
  // project into the running list, and leaves the list as it was when the creation is refused.
  const first = project(path.join(root, 'vanha'))
  const db = store(':memory:')
  const projects = [first]
  const calls = []
  const engine = createEngine({ projects, db, edit: true, create: (name) => (calls.push(name), createIn(root, name)), root: '~/code' })
  const closed = createEngine({ projects: [first], db, edit: false, create: () => assert.fail() })
  t.after(async () => {
    await engine.close()
    await closed.close()
    db.close()
  })
  const run = (op, args = {}) => engine.execute({ v: 1, op, ...args })
  assert.deepEqual([(await run('init')).operations.includes('create'), (await run('init')).root], [true, '~/code'])
  assert.equal((await closed.execute({ v: 1, op: 'init' })).operations.includes('create'), false)
  await assert.rejects(closed.execute({ v: 1, op: 'create', name: 'x' }), /Tuntematon tai estetty/)
  await assert.rejects(run('create', { name: '../ulos' }), /Anna nimi/)
  await assert.rejects(run('create', { name: 'vanha' }), /on jo olemassa/)
  assert.deepEqual(projects.map((p) => p.name), ['vanha'])
  const out = await run('create', { name: 'toinen' })
  assert.deepEqual([out.warnings, /^[0-9a-f]{7,}$/.test(out.commit)], [[], true])
  assert.deepEqual([out.project.name, out.project.root, projects.map((p) => p.name), (await run('init')).projects.map((p) => p.name)], ['toinen', path.join(fs.realpathSync(root), 'toinen'), ['vanha', 'toinen'], ['vanha', 'toinen']])
  // The new project works like any other from the first moment.
  assert.equal((await run('home', { project: out.project.id })).name, 'toinen')
  while (projects.length < 12) projects.push({ id: 'x' + projects.length, name: 'x', root: '/x' })
  await assert.rejects(run('create', { name: 'kolmastoista' }), /enintään 12/)
  assert.equal(fs.existsSync(path.join(root, 'kolmastoista')), false)
})
