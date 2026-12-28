import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { project } from '../project.mjs'
import { store } from '../store.mjs'
import { createEngine } from '../commands.mjs'
import { fileURLToPath } from 'node:url'

function setup(t, options = {}) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-commands-'))
  const dir = path.join(home, 'project')
  fs.mkdirSync(dir)
  const file = path.join(dir, 'example.js')
  fs.writeFileSync(file, 'const number = 42')
  const p = project(dir)
  const db = options.history ? store(':memory:') : undefined
  const engine = createEngine({ projects: [p], db, ...options })
  t.after(async () => {
    await engine.close()
    db?.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  return { run, file, home, p, engine }
}
test('commands default to local project reads without storage', async (t) => {
  const { run, engine } = setup(t)
  assert.deepEqual((await run('init')).operations, [
    'init',
    'list',
    'read',
    'profile',
    'context',
    'verify',
    'status',
    'home',
    'req',
    'impact',
    'brief',
    'export',
    'adopt',
    'propose',
  ])
  assert.deepEqual((await run('list')).files, ['example.js'])
  // The start view is a read like the others: without storage it has no tasks and still names a next step.
  assert.deepEqual((({ name, waiting, next }) => [name, waiting, next.action])(await run('home')), ['project', [], { do: 'write' }])
  assert.equal((await run('context', { text: 'example.js' })).picks[0].name, 'example.js')
  for (const op of ['auth', 'apply', 'new', 'shell', 'send', 'draft', 'link', 'approve', 'baseline', 'manual', 'probe', 'covers', 'scope', 'done'])
    await assert.rejects(run(op, { edit: true, history: true }), /estetty/)
  await assert.rejects(run('init', { v: 2 }), /versio/)
  await assert.rejects(run('list', { project: 'elsewhere' }))
  await engine.close()
  await assert.rejects(run('init'), /suljettu/)
})
test('commands reject stale revision, replaced preview and changed files', async (t) => {
  const { run, file } = setup(t, { history: true })
  const { id, rev } = await run('new')
  const data = {
    id,
    rev,
    model: 'manual',
    mode: 'talk',
    files: [{ name: 'example.js' }],
    text: 'why',
    answer: 'yes',
  }
  const { digest } = await run('preview', data)
  await assert.rejects(run('send', { ...data, digest, text: 'other' }), /Esikatsele/)
  fs.appendFileSync(file, ';')
  await assert.rejects(run('send', { ...data, digest }), /Esikatsele/)
  await run('rename', { id, rev, title: 'updated' })
  await assert.rejects(run('rename', { id, rev, title: 'lost update' }), /muuttui/)
  assert.equal((await run('get', { id })).title, 'updated')
})
test('commands enforce quota before a provider invocation', async (t) => {
  let calls = 0
  const { run } = setup(t, {
    history: true,
    models: ['manual', 'fake'],
    invoke: async () => {
      calls++
      return { text: 'test' }
    },
  })
  const c = await run('new')
  const { id, rev } = await run('quota', { id: c.id, rev: c.rev, amount: 0 })
  const args = { id, rev, model: 'fake', mode: 'talk', files: [], text: 'question' }
  const { digest } = await run('preview', args)
  await assert.rejects(run('send', { ...args, digest }), /Kutsuraja/)
  assert.equal(calls, 0)
})
test('commands bind approval to proposal, opt-in and explicit untested confirmation', async (t) => {
  const { run, file } = setup(t, { history: true, edit: true })
  const { id, rev } = await run('new')
  const args = {
    id,
    rev,
    model: 'manual',
    mode: 'edit',
    text: 'change',
    files: [{ name: 'example.js' }],
  }
  const { digest } = await run('preview', args)
  const sent = await run('send', {
    ...args,
    digest,
    answer: '~~~fxtive\n{"file":"example.js","before":"42","after":"43"}\n~~~',
  })
  const tested = await run('verify', { id, index: 1, rev: sent.rev })
  const accept = { id, index: 1, rev: tested.rev, digest: tested.body[1].batch.id }
  await assert.rejects(run('apply', { ...accept, digest: 'wrong', untested: true }), /ehdotus/)
  await assert.rejects(run('apply', accept), /Vahvista/)
  const applied = await run('apply', { ...accept, untested: true })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 43')
  assert.equal(applied.body[1].batch.changes[0].old, undefined)
  await run('undo', { ...accept, rev: applied.rev })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
})
test('stdio frames are bounded, versioned and recover after errors', async (t) => {
  const { home, p, run } = setup(t)
  const cli = fileURLToPath(new URL('../stdio.mjs', import.meta.url))
  const input = [
    '{',
    '{"op":"init"}',
    ' '.repeat(650001) + '{}',
    '{"v":1,"op":"new"}',
    '{"v":1,"op":"context","request":"42","text":"example.js"}',
  ].join('\n')
  const r = spawnSync(process.execPath, [cli, p.root], {
    env: { HOME: home },
    input,
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(r.status, 0, r.stderr)
  const replies = r.stdout
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.deepEqual(
    replies.map((x) => x.ok),
    [false, false, false, false, true],
  )
  assert.equal(replies.at(-1).request, '42')
  assert.deepEqual(replies.at(-1).result, await run('context', { text: 'example.js' }))
  assert.ok(!fs.existsSync(path.join(home, '.fxtive')))
})
test('history access does not imply write permission or remote model access', async (t) => {
  const { run } = setup(t, { history: true })
  const { id, rev } = await run('new')
  const info = await run('init')
  assert.equal(info.edit, false)
  assert.ok(!info.operations.includes('apply'))
  await assert.rejects(run('apply', { id, rev, edit: true }), /estetty/)
  await assert.rejects(run('preview', { id, rev, model: 'fable', files: [], mode: 'talk', text: 'hi' }))
  const chat = await run('import', {
    data: {
      format: 'fxtive-chat-v1',
      title: 'safe',
      messages: [{ role: 'assistant', at: 10, text: 'x', batch: { id: 'fake' }, report: { ok: true } }],
    },
  })
  assert.equal(chat.body[0].batch, undefined)
  assert.equal(chat.body[0].report, undefined)
})
test('a change set from another working copy enters the same verify and approval path, protected files rejected', async (t) => {
  const { run, file, home, p } = setup(t, { history: true, edit: true })
  const copy = path.join(home, 'copy'),
    extra = path.join(p.root, 'lib/extra.js')
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
  }
  fresh()
  fs.writeFileSync(path.join(copy, 'example.js'), 'const number = 43')
  fs.mkdirSync(path.join(copy, 'lib'))
  fs.writeFileSync(path.join(copy, 'lib/extra.js'), 'export const extra = 1\n')
  fs.writeFileSync(path.join(copy, 'notes.bin'), 'ignored')
  const { id, rev } = await run('new')
  const taken = await run('candidate', { id, rev, dir: copy })
  const d = taken.body.at(-1).batch
  assert.match(taken.body.at(-1).text, /on 1 uutta tiedostoa, joita Fxtive ei lue/)
  assert.deepEqual(d.changes.map((f) => [f.name, f.created === true]), [['example.js', false], ['lib/extra.js', true]])
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  const accept = { id, index: 0, digest: d.id }
  await assert.rejects(run('apply', { ...accept, rev: taken.rev }), /Vahvista/)
  const tested = await run('verify', { id, index: 0, rev: taken.rev })
  const applied = await run('apply', { ...accept, rev: tested.rev, untested: true })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 43')
  assert.equal(fs.readFileSync(extra, 'utf8'), 'export const extra = 1\n')
  const undone = await run('undo', { ...accept, rev: applied.rev })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  assert.equal(fs.existsSync(extra), false)
  const refuse = (pattern) => assert.rejects(run('candidate', { id, rev: undone.rev, dir: copy }), pattern)
  fs.writeFileSync(path.join(copy, 'example.test.js'), 'export {}\n')
  await refuse(/Uusi tiedosto ei kelpaa/)
  fresh()
  await refuse(/ei sisällä muutoksia/)
  await assert.rejects(run('candidate', { id, rev: undone.rev, dir: p.root }), /eri kansio/)
  assert.equal((await run('get', { id })).body.length, 1)
  const reader = setup(t, { history: true })
  await assert.rejects(reader.run('candidate', { dir: copy }), /estetty/)
})
test('an existing test changes only for a named requirement, is approved separately and must fail on the old code', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true, allowNode: true })
  const write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text)
  const check = (name, call, want) =>
    `import {test} from 'node:test';import assert from 'node:assert/strict';import {${name}} from './${name}.mjs';test('${name}',()=>assert.equal(${call},${want}))\n`
  write(p.root, 'score.mjs', 'export const score = (n) => n * 2\n')
  write(p.root, 'other.mjs', 'export const other = 1\n')
  write(p.root, 'score.test.mjs', check('score', 'score(2)', 4))
  write(p.root, 'other.test.mjs', check('other', 'other', 1))
  const links = { 'REQ-1': ['score.test.mjs'], 'REQ-2': ['other.test.mjs'] }
  write(p.root, 'fxtive.tests.json', JSON.stringify({ schema: 1, node: ['score.test.mjs', 'other.test.mjs'], requirements: links }))
  const copy = path.join(home, 'copy')
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    write(copy, 'score.mjs', 'export const score = (n) => n * 3\n')
  }
  const text = (name) => fs.readFileSync(path.join(p.root, name), 'utf8')
  let chat = await run('new')
  const take = (changes) => run('candidate', { id: chat.id, rev: chat.rev, dir: copy, changes })
  fresh()
  write(copy, 'score.test.mjs', check('score', 'score(2)', 6))
  await assert.rejects(take(), /toteutustiedosto/)
  await assert.rejects(take(['REQ-2']), /toteutustiedosto/)
  await assert.rejects(take(['REQ-9']), /Tuntematon vaatimus/)
  chat = await take(['REQ-1'])
  assert.deepEqual(
    chat.body.map((m) => [m.batch.accept, m.batch.changes.map((f) => f.name)]),
    [[['REQ-1'], ['score.test.mjs']], [undefined, ['score.mjs']]],
  )
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  await step('verify', 1)
  assert.equal(chat.body[1].report.ok, false)
  await assert.rejects(step('apply', 1), /Aja testit/)
  await assert.rejects(step('apply', 0), /Aja testit/)
  await step('verify', 0)
  assert.equal(chat.body[0].report.ok, true)
  assert.equal(chat.body[0].report.red, true)
  assert.deepEqual(chat.body[0].report.stages.map((s) => [s.name, s.ok]), [['Muut testit', true], ['Muutetut testit epäonnistuvat vanhalla koodilla', true]])
  await step('apply', 0)
  assert.match(text('score.test.mjs'), /score\(2\),6/)
  assert.match(text('score.mjs'), /n \* 2/)
  await step('verify', 1)
  assert.equal(chat.body[1].report.ok, true)
  await step('apply', 1)
  assert.match(text('score.mjs'), /n \* 3/)
  fresh()
  write(copy, 'score.test.mjs', check('score', 'score(2)', 'score(2)'))
  chat = await take(['REQ-1'])
  await step('verify', 2)
  assert.equal(chat.body[2].report.ok, false)
  await assert.rejects(step('apply', 2), /Aja testit/)
  assert.match(text('score.test.mjs'), /score\(2\),6/)
})
test('a named new requirement may add its own test file and widen the profile, never remove, relink or weaken existing checks', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true, allowNode: true })
  const write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text)
  const check = (name, want) =>
    `import {test} from 'node:test';import assert from 'node:assert/strict';import {${name}} from './${name}.mjs';test('${name}',()=>assert.equal(${name},${want}))\n`
  const base = { schema: 1, node: ['other.test.mjs'], minTests: 1, requirements: { 'REQ-2': ['other.test.mjs'] } }
  write(p.root, 'other.mjs', 'export const other = 1\n')
  write(p.root, 'other.test.mjs', check('other', 1))
  write(p.root, 'fxtive.tests.json', JSON.stringify(base))
  const copy = path.join(home, 'copy')
  const fresh = (profile) => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    write(copy, 'bonus.mjs', 'export const bonus = 5\n')
    write(copy, 'bonus.test.mjs', check('bonus', 5))
    write(copy, 'fxtive.tests.json', JSON.stringify({ ...base, ...profile }))
  }
  const wider = { node: ['other.test.mjs', 'bonus.test.mjs'], requirements: { ...base.requirements, 'REQ-3': ['bonus.test.mjs'] } }
  let chat = await run('new')
  const take = (changes) => run('candidate', { id: chat.id, rev: chat.rev, dir: copy, changes })
  fresh(wider)
  await assert.rejects(take())
  await assert.rejects(take(['REQ-2']), /laajentaa/)
  for (const attack of [
    { ...wider, node: ['bonus.test.mjs'] },
    { ...wider, minTests: 0 },
    { ...wider, requirements: { 'REQ-3': ['bonus.test.mjs'] } },
    { ...wider, requirements: { ...base.requirements, 'REQ-3': ['bonus.test.mjs', 'other.test.mjs'] } },
    { ...wider, requirements: { 'REQ-2': ['other.test.mjs', 'bonus.test.mjs'], 'REQ-3': ['bonus.test.mjs'] } },
  ]) {
    fresh(attack)
    await assert.rejects(take(['REQ-3']), /Testiprofiili|testiprofiili/, JSON.stringify(attack))
  }
  fresh(wider)
  write(copy, 'other.test.mjs', check('other', 'other'))
  await assert.rejects(take(['REQ-3']), /toteutustiedosto/)
  fresh(wider)
  chat = await take(['REQ-3'])
  assert.deepEqual(
    chat.body.map((m) => [m.batch.accept, m.batch.changes.map((f) => f.name)]),
    [[['REQ-3'], ['bonus.test.mjs', 'fxtive.tests.json']], [undefined, ['bonus.mjs']]],
  )
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  await step('verify', 0)
  assert.deepEqual(chat.body[0].report.stages.map((s) => s.ok), [true, true])
  await step('apply', 0)
  await step('verify', 1)
  await step('apply', 1)
  const whole = await run('verify')
  assert.equal(whole.ok, true)
  assert.equal(whole.stages[0].count, 2)
})
test('a work copy holds only the files Fxtive reads and its changes return through the candidate path', async (t) => {
  const { run, file, home, p } = setup(t, { history: true, edit: true })
  fs.writeFileSync(path.join(p.root, 'secret.js'), 'key')
  fs.writeFileSync(path.join(p.root, '.env'), 'TOKEN=1')
  fs.mkdirSync(path.join(p.root, '.git'))
  fs.writeFileSync(path.join(p.root, '.git/config'), 'x')
  const dir = path.join(home, 'work')
  const made = await run('workcopy', { dir })
  assert.equal(made.files, 1)
  assert.deepEqual(fs.readdirSync(dir), ['example.js'])
  await assert.rejects(run('workcopy', { dir }), /uusi kansio/)
  await assert.rejects(run('workcopy', { dir: path.join(p.root, 'inside') }), /ulkopuolelta/)
  await assert.rejects(run('workcopy', { dir: 'relative' }), /uusi kansio/)
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  const { id, rev } = await run('new')
  const taken = await run('candidate', { id, rev, dir })
  const tested = await run('verify', { id, index: 0, rev: taken.rev })
  await run('apply', { id, index: 0, rev: tested.rev, digest: taken.body[0].batch.id, untested: true })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 7')
  const reader = setup(t, { history: true })
  await assert.rejects(reader.run('workcopy', { dir: path.join(home, 'other') }), /estetty/)
})
test('status lists requirements with their spec, linked tests and gaps, and says whether the last test run still describes the project', async (t) => {
  const { run, p } = setup(t, { allowNode: true })
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(p.root, name)), { recursive: true })
    fs.writeFileSync(path.join(p.root, name), text)
  }
  const pass = "import {test} from 'node:test';test('ok',()=>{})\n"
  write('docs/specs/a.md', '# REQ-1 · Ensimmäinen sääntö\n\nteksti\n\n## REQ-10 · Kymmenes\n\n# REQ-2: Toinen\n')
  write('docs/notes.md', '# REQ-1 · Kaksoiskappale\n\nRivin sisällä REQ-7 · ei otsikko\n')
  write('one.test.mjs', pass)
  write('loose.test.mjs', pass)
  write('fxtive.tests.json', JSON.stringify({ schema: 1, node: ['one.test.mjs', 'loose.test.mjs'], requirements: { 'REQ-1': ['one.test.mjs'], 'REQ-3': ['one.test.mjs'] } }))
  const before = await run('status')
  assert.deepEqual(
    before.requirements.map((r) => [r.id, r.title, r.spec, r.tests, r.state]),
    [
      ['REQ-1', 'Ensimmäinen sääntö', 'docs/specs/a.md', ['one.test.mjs'], 'linkitetty'],
      ['REQ-2', 'Toinen', 'docs/specs/a.md', [], 'ei testiä'],
      ['REQ-3', undefined, undefined, ['one.test.mjs'], 'speksi puuttuu'],
      ['REQ-10', 'Kymmenes', 'docs/specs/a.md', [], 'ei testiä'],
    ],
  )
  assert.deepEqual(before.loose, ['loose.test.mjs'])
  assert.equal(before.last, undefined)
  await run('verify')
  const after = await run('status')
  assert.deepEqual([after.last.ok, after.last.current], [true, true])
  write('one.test.mjs', pass + '\n')
  assert.deepEqual((await run('status')).last.current, false)
})
test('a work copy may remove an implementation file with undo and bring a larger bounded set, never remove a protected file', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true })
  const at = (name) => path.join(p.root, name)
  fs.writeFileSync(at('old.js'), 'export const old = 1\n')
  fs.writeFileSync(at('keep.test.js'), 'export {}\n')
  const copy = path.join(home, 'copy')
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
  }
  let chat = await run('new')
  const take = async () => (chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy }))
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  fresh()
  fs.rmSync(path.join(copy, 'old.js'))
  await take()
  assert.deepEqual(chat.body[0].batch.changes.map((f) => [f.name, f.removed]), [['old.js', true]])
  await step('verify', 0)
  await step('apply', 0, { untested: true })
  assert.equal(fs.existsSync(at('old.js')), false)
  await step('undo', 0)
  assert.equal(fs.readFileSync(at('old.js'), 'utf8'), 'export const old = 1\n')
  await take()
  fs.writeFileSync(at('old.js'), 'export const old = 2\n')
  await step('verify', 1)
  await assert.rejects(step('apply', 1, { untested: true }), /muuttunut/)
  assert.equal(fs.readFileSync(at('old.js'), 'utf8'), 'export const old = 2\n')
  fresh()
  fs.rmSync(path.join(copy, 'keep.test.js'))
  await assert.rejects(take(), /toteutustiedosto/)
  fresh()
  for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(copy, 'part' + i + '.js'), 'export {}\n')
  await take()
  assert.equal(chat.body.at(-1).batch.changes.length, 20)
  for (let i = 20; i < 65; i++) fs.writeFileSync(path.join(copy, 'part' + i + '.js'), 'export {}\n')
  await assert.rejects(take(), /1–64/)
})
test('tests added by a work copy never run without the explicit permission to run project code', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true })
  const copy = path.join(home, 'copy')
  fs.cpSync(p.root, copy, { recursive: true })
  const marker = path.join(home, 'ran')
  fs.writeFileSync(path.join(copy, 'bonus.test.mjs'), `import fs from 'node:fs';fs.writeFileSync(${JSON.stringify(marker)},'x')\n`)
  fs.writeFileSync(path.join(copy, 'fxtive.tests.json'), JSON.stringify({ schema: 1, node: ['bonus.test.mjs'], requirements: { 'REQ-3': ['bonus.test.mjs'] } }))
  const { id, rev } = await run('new')
  const taken = await run('candidate', { id, rev, dir: copy, changes: ['REQ-3'] })
  assert.deepEqual(taken.body[0].batch.changes.map((f) => f.name), ['bonus.test.mjs', 'fxtive.tests.json'])
  await assert.rejects(run('verify', { id, index: 0, rev: taken.rev }), /--node-tests/)
  assert.equal(fs.existsSync(marker), false)
})
test('a work copy remembers its starting point, so later project edits are neither reverted nor removed and overlapping edits stop the import', async (t) => {
  const { run, file, home, p } = setup(t, { history: true, edit: true })
  const at = (name) => path.join(p.root, name)
  fs.writeFileSync(at('keep.js'), 'export const keep = 1\n')
  const dir = path.join(home, 'work')
  await run('workcopy', { dir })
  fs.writeFileSync(at('keep.js'), 'export const keep = 2\n')
  fs.writeFileSync(at('mine.js'), 'export const mine = 1\n')
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  let chat = await run('new')
  const take = async () => (chat = await run('candidate', { id: chat.id, rev: chat.rev, dir }))
  await take()
  assert.deepEqual(chat.body[0].batch.changes.map((f) => f.name), ['example.js'])
  assert.match(chat.body[0].text, /lähtötilaan/)
  fs.writeFileSync(path.join(dir, 'keep.js'), 'export const keep = 3\n')
  await assert.rejects(take(), /muuttunut työkopion teon jälkeen: keep\.js/)
  fs.writeFileSync(at('keep.js'), 'export const keep = 3\n')
  await take()
  assert.deepEqual(chat.body[1].batch.changes.map((f) => f.name), ['example.js'])
  fs.rmSync(dir + '.fxtive-base.json')
  await take()
  assert.deepEqual(chat.body[2].batch.changes.map((f) => [f.name, f.removed]), [['example.js', undefined], ['mine.js', true]])
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
})
test('a Git worktree serves as a work copy on its own branch and returns only its own changes', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true })
  const git = (...args) =>
    assert.equal(spawnSync('git', ['-C', p.root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args]).status, 0)
  const dir = path.join(home, 'tree')
  await assert.rejects(run('worktree', { dir, branch: 'try' }), /Git/)
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'start')
  fs.writeFileSync(path.join(p.root, 'mine.js'), 'export const mine = 1\n')
  await assert.rejects(run('worktree', { dir, branch: '--force' }), /haaran nimi/)
  const made = await run('worktree', { dir, branch: 'try' })
  assert.deepEqual([made.files, made.branch], [1, 'try'])
  assert.ok(fs.existsSync(path.join(dir, '.git')))
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  const { id, rev } = await run('new')
  const chat = await run('candidate', { id, rev, dir })
  assert.deepEqual(chat.body[0].batch.changes.map((f) => [f.name, f.removed]), [['example.js', undefined]])
})
test('a second process cannot start another model call in a chat while a recent call is still pending', async (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-pending-'))
  fs.writeFileSync(path.join(home, 'example.js'), 'const number = 42')
  const p = project(home),
    db = store(':memory:')
  let calls = 0
  const make = (invoke) => createEngine({ projects: [p], db, models: ['manual', 'fake'], invoke })
  const first = make(() => new Promise(() => calls++)),
    second = make(async () => (calls++, { text: 'second' }))
  t.after(() => {
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (engine, op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  const chat = await run(first, 'new')
  const args = { id: chat.id, model: 'fake', mode: 'talk', files: [], text: 'question' }
  const ask = async (engine) => {
    const { rev } = await run(engine, 'get', { id: chat.id })
    const { digest } = await run(engine, 'preview', { ...args, rev })
    return run(engine, 'send', { ...args, rev, digest })
  }
  await ask(first)
  assert.equal(calls, 1)
  await assert.rejects(ask(second), /kesken toisessa ikkunassa/)
  assert.equal(calls, 1)
  const stale = db.get(p, chat.id)
  stale.body.at(-1).at = Date.now() - 16 * 60000
  db.save(stale)
  await ask(second)
  assert.equal(calls, 2)
})
test('delegated work runs in a fresh copy within limits and comes back only as proposals to verify and approve', async (t) => {
  const seen = []
  let act = (dir) => fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir, limits) => {
      seen.push({ model, prompt, dir, limits })
      act(dir)
      return { ok: true, stopped: '', summary: 'Muutin luvun.' }
    },
  })
  let chat = await run('new')
  const give = async (extra = {}) =>
    (chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', dir: path.join(home, 'w' + seen.length), ...extra }))
  await assert.rejects(give({ turns: 41 }), /Rajat/)
  await assert.rejects(give({ minutes: 0 }), /Rajat/)
  await assert.rejects(give({ model: 'manual' }), /virtuaalikone/)
  assert.equal(seen.length, 0)
  await give({ changes: ['REQ-1'] })
  assert.deepEqual([seen[0].model, seen[0].limits], ['fable', { turns: 20, minutes: 15 }])
  assert.match(seen[0].prompt, /Vaihda luku/)
  assert.match(seen[0].prompt, /REQ-1/)
  assert.deepEqual(chat.body.map((m) => [m.role, m.model, !!m.batch]), [
    ['user', 'vm-fable', false],
    ['assistant', 'vm-fable', false],
    ['assistant', 'työkopio', true],
  ])
  assert.match(chat.body[1].text, /Muutin luvun/)
  assert.equal(chat.used, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  assert.ok(!fs.existsSync(path.join(seen[0].dir, '.git')))
  act = (dir) => fs.writeFileSync(path.join(dir, 'example.test.js'), 'export {}\n')
  await give()
  assert.match(chat.body.at(-1).text, /Tuonti ei onnistunut/)
  assert.equal(chat.body.at(-1).batch, undefined)
  act = () => {
    throw Error('VM ei vastaa')
  }
  await give()
  assert.deepEqual([chat.body.at(-1).role, chat.used], ['error', 3])
  await run('quota', { id: chat.id, rev: chat.rev, amount: 0 }).then((c) => (chat = c))
  await assert.rejects(give(), /Kutsuraja/)
  const plain = setup(t, { history: true, edit: true, models: ['manual', 'vm-fable'] })
  await assert.rejects(plain.run('delegate', {}), /estetty/)
})
