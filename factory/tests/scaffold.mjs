import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { create, createIn, retireDir } from '../scaffold.mjs'
import { addProject, removeProject, readSettings } from '../settings.mjs'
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
  // The project's own instructions do not forbid the browser the isolated worker is given for looking at its result.
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), /browser/i)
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

test('a project is removed only after its name is given: its conversations, plan and accepted state go, the folder is kept under a new name and nothing else is touched', async (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-remove-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const make = (name) => {
    const dir = path.join(home, name)
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'README.md'), '# ' + name + '\n')
    return project(dir)
  }
  const first = make('eka'),
    second = make('toka')
  // The folder gets the next free name beside it and keeps every file.
  fs.mkdirSync(path.join(home, 'vanha-DELETED'))
  const old = make('vanha')
  assert.equal(retireDir(old.root), old.root + '-DELETED-2')
  assert.deepEqual([fs.existsSync(old.root), fs.readFileSync(old.root + '-DELETED-2/README.md', 'utf8')], [false, '# vanha\n'])
  assert.throws(() => retireDir(path.join(home, 'puuttuu')), /Kansiota ei ole/)
  // The settings lose exactly that project. The last one is never removed from them.
  const text = JSON.stringify({ projects: ['~/eka', second.root], root: '~/uudet' })
  assert.deepEqual(JSON.parse(removeProject(text, path.join('/h', 'eka'), '/h')), { projects: [second.root], root: '~/uudet' })
  assert.throws(() => removeProject(text, '/muu', '/h'), /ei ole asetuksissa/)
  assert.throws(() => removeProject(JSON.stringify({ projects: ['~/eka'] }), '/h/eka', '/h'), /viimeinen/)
  const db = store(':memory:')
  const dropped = { plan: [], trust: [] }
  const projects = [first, second]
  const retired = []
  const options = {
    projects,
    db,
    edit: true,
    plans: { load: (p) => ({ schema: 1, project: p.id, rev: 3, seq: 0, shared: { areas: [], features: [], ideas: [], offers: {} }, personal: { next: [], skipped: [], view: {} } }), apply: () => assert.fail(), drop: (p) => dropped.plan.push(p.id) },
    trust: { load: () => ({ schema: 1, rev: 0, baseline: null, approvals: [], manual: [], probes: [], covers: [], run: null }), save() {}, update() {}, drop: (p) => dropped.trust.push(p.id) },
    retire: (p) => (retired.push(p.name), { dir: retireDir(p.root) }),
  }
  const engine = createEngine(options)
  const closed = createEngine({ ...options, edit: false })
  t.after(async () => {
    await engine.close()
    await closed.close()
    db.close()
  })
  const run = (op, args = {}) => engine.execute({ v: 1, op, ...args })
  const mine = await run('new', { project: second.id })
  await run('new', { project: second.id })
  const kept = await run('new', { project: first.id })
  assert.equal((await closed.execute({ v: 1, op: 'init' })).operations.includes('remove'), false)
  await assert.rejects(closed.execute({ v: 1, op: 'remove', project: second.id }), /Tuntematon tai estetty/)
  // First what would go, with nothing changed. Then only with the token of that look and the name typed out.
  const seen = await run('remove', { project: second.id })
  assert.deepEqual([seen.name, seen.chats, seen.to, typeof seen.token], ['toka', 2, 'toka-DELETED', 'string'])
  assert.deepEqual([retired, fs.existsSync(second.root)], [[], true])
  await assert.rejects(run('remove', { project: second.id, confirm: seen.token, name: 'Toka' }), /Kirjoita projektin nimi/)
  await assert.rejects(run('remove', { project: second.id, confirm: 'muu', name: 'toka' }), /muuttui/)
  await run('new', { project: second.id })
  await assert.rejects(run('remove', { project: second.id, confirm: seen.token, name: 'toka' }), /muuttui/)
  assert.deepEqual([retired, projects.length, db.list(second).length], [[], 2, 3])
  const again = await run('remove', { project: second.id })
  const done = await run('remove', { project: second.id, confirm: again.token, name: 'toka' })
  assert.deepEqual([done.removed, done.chats, path.basename(done.dir)], ['toka', 3, 'toka-DELETED'])
  assert.deepEqual([fs.existsSync(second.root), fs.readFileSync(second.root + '-DELETED/README.md', 'utf8')], [false, '# toka\n'])
  assert.deepEqual([db.list(second).length, dropped, projects.map((p) => p.name), (await run('init')).projects.map((p) => p.name)], [0, { plan: [second.id], trust: [second.id] }, ['eka'], ['eka']])
  await assert.rejects(run('get', { project: second.id, id: mine.id }))
  // The other project is whole, and the last one cannot be removed.
  assert.deepEqual([db.list(first).map((c) => c.id), fs.existsSync(first.root)], [[kept.id], true])
  await assert.rejects(run('remove', { project: first.id }), /Viimeistä projektia ei voi poistaa/)
  // If the folder cannot be renamed, nothing is removed.
  const third = make('kolmas')
  projects.push(third)
  await run('new', { project: third.id })
  options.retire = () => {
    throw Error('ei onnistu')
  }
  const failing = createEngine(options)
  t.after(() => failing.close())
  const look = await failing.execute({ v: 1, op: 'remove', project: third.id })
  await assert.rejects(failing.execute({ v: 1, op: 'remove', project: third.id, confirm: look.token, name: 'kolmas' }), /ei onnistu/)
  assert.deepEqual([db.list(third).length, projects.map((p) => p.name), dropped.plan.length], [1, ['eka', 'kolmas'], 1])
})
