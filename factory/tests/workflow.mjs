import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { project, read, apply } from '../project.mjs'
import { batch, fromCopy, commitBatch, visible, materialize } from '../batch.mjs'
import { verify, profile } from '../verify.mjs'
import { suggest, workFor, canWrite, stopReason } from '../workflow.mjs'
import { prepare } from '../chat.mjs'

const a = 'score.mjs',
  b = 'units.mjs',
  file = 'fxtive.tests.json',
  spec = 'suite.mjs'
const config = { schema: 1, node: [spec], minTests: 1 }
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx-qa-'))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const p = project(dir)
  const put = (n, s) =>
    fs.writeFileSync(path.join(dir, n), typeof s === 'string' ? s : JSON.stringify(s))
  put(a, "import {multiplier} from './units.mjs'\nexport const score=2*multiplier\n")
  put(b, 'export const multiplier=3\n')
  put(
    spec,
    "import {test} from 'node:test';import assert from 'node:assert/strict';import {score} from './score.mjs';test('points',()=>assert.equal(score,6))",
  )
  put(file, config)
  const build = (...edits) =>
    batch(
      '~~~fxtive\n' +
        JSON.stringify({ edits: edits.map(([file, before, after]) => ({ file, before, after })) }) +
        '\n~~~',
      [a, b, spec, file].map((n) => read(p, n)),
      p,
      profile(p).node,
    )
  const pair = (v = '3') => build([a, '2*', v + '*'], [b, '=3', '=2'])
  return { p, put, build, pair }
}
const args = { model: 'manual', budget: 'small', text: 'PULSE-01', files: [], mode: 'talk' }
test('stable bounded requirement, test, doc and import context, with exclusions', (t) => {
  const { p, put } = fixture(t)
  put('requirements.json', {
    schema: 1,
    requirements: [{ id: 'PULSE-01', code: [a], test: spec, docs: ['rules.md'], fn: 'score' }],
  })
  put('rules.md', 'PULSE-01')
  put('secret.json', 'PULSE-01')
  put('irrelevant.txt', 'unrelated')
  const ctx = () => suggest(p, { body: [] }, args)
  const first = ctx()
  assert.deepEqual(
    first.picks.map((x) => x.name),
    [a, 'requirements.json', spec, 'rules.md', b],
  )
  for (let i = 0; i < 10; i++) assert.deepEqual(ctx(), first)
  assert.ok(first.picks.reduce((n, x) => n + x.bytes, 0) <= first.available)
})
test('long sources use local matching lines, manual attachments never duplicated', (t) => {
  const { p, put } = fixture(t)
  put(a, 'ä'.repeat(60).concat('\n').repeat(400) + 'targetText\n')
  const x = suggest(p, { body: [] }, { ...args, text: 'targetText', files: [{ name: b }] })
  assert.equal(x.picks.length, 1)
  assert.ok(x.picks[0].start > 300 && x.picks[0].end >= 401)
})
test('multi-file apply, literal replacement, undo and private backup', (t) => {
  const { p, build } = fixture(t)
  const d = build([a, '2*', '3*'], [b, '=3', '=2'], [a, 'const', '/* $& */ const'])
  const ready = materialize(p, d)
  ready.forEach((f, i) => (d.changes[i].old = f.old))
  assert.ok(!('old' in visible(d).changes[0]))
  commitBatch(p, d)
  assert.match(read(p, a).text, /\$&/)
  assert.match(read(p, b).text, /=2/)
  commitBatch(p, d, true)
  for (const f of ready) assert.equal(read(p, f.name).text, f.old)
})
test('preflight rejects stale second file before first write', (t) => {
  const { p, put, pair } = fixture(t),
    d = pair(),
    old = read(p, a)
  put(b, 'user edit')
  assert.throws(() => commitBatch(p, d), /muuttunut/)
  assert.deepEqual(read(p, a), old)
})
test('injected second write error rolls back, preserves concurrent user edits', (t) => {
  const { p, put, pair } = fixture(t),
    d = pair(),
    old = read(p, a)
  for (const conflict of [false, true]) {
    assert.throws(
      () =>
        commitBatch(p, d, false, (p, f) => {
          if (f.name === b) {
            if (conflict) put(a, 'concurrent')
            throw Error('disk full')
          }
          apply(p, f)
        }),
      conflict ? /käsintarkistuksen/ : /disk full/,
    )
    assert.equal(read(p, a).text, conflict ? 'concurrent' : old.text)
  }
})
test('overlap, ambiguity, test changes, outside selection and excessive edits rejected', (t) => {
  const { build } = fixture(t)
  for (const edits of [
    [
      [a, 'score=2', 'x'],
      [a, '2*', 'x'],
    ],
    [[a, 'multiplier', 'x']],
    [[file, 'schema', 'x']],
    [[spec, 'score,6', 'score,0']],
    [['other', 'x', 'y']],
    Array(17).fill([a, 'score', 's']),
  ])
    assert.throws(() => build(...edits))
})
test('trusted Node verification requires consent, binds green evidence to files and proposal', async (t) => {
  const { p, pair, put } = fixture(t),
    d = pair(),
    bad = pair('4')
  await assert.rejects(verify(p, d, false), /node-tests/)
  const good = await verify(p, d, true)
  assert.equal(good.ok, true, JSON.stringify(good))
  assert.equal(good.stages[0].count, 1)
  canWrite(p, d, good, false, true)
  assert.throws(() => canWrite(p, bad, good, true, true))
  assert.match(read(p, b).text, /=3/)
  put('rules.md', 'changed')
  assert.throws(() => canWrite(p, d, good, false, true))
})
test('failure is reproducible and repair input excludes history', async (t) => {
  const { p, pair, put } = fixture(t),
    d = pair('4')
  const r = await verify(p, d, true)
  assert.equal(r.ok, false)
  assert.equal(r.signature, (await verify(p, d, true)).signature)
  const c = {
    body: [
      { role: 'note', pinned: true, text: 'unrelated-history' },
      { role: 'user', text: 'Task 27' },
      { role: 'assistant', batch: d, report: r },
    ],
  }
  const repair = () => workFor(p, c, { ...args, repair: 2 })
  const w = repair()
  assert.equal(w.trail.length, 1)
  assert.equal(w.sent, 0)
  assert.match(w.prompt, /Task 27/)
  assert.match(w.prompt, /points/)
  assert.doesNotMatch(w.prompt, /unrelated-history/)
  assert.match(stopReason(r, w.trail), /toistui/)
  put(b, 'user edit')
  assert.throws(repair, /muuttui/)
})
test('stops on plateau, success, missing profile and hard cap', () => {
  const r = { errors: 2, signature: 'new' }
  assert.equal(stopReason(r, [{ errors: 3 }]), '')
  assert.match(stopReason(r, [{ errors: 2 }]), /pienentynyt/)
  assert.match(stopReason(r, [{ errors: 5 }, { errors: 3 }]), /Kaksi/)
  for (const report of [{ ok: true }, { missing: true }, undefined]) assert.ok(stopReason(report))
})
test('skipped and insufficient tests never pass, unknown settings rejected', async (t) => {
  const { p, put } = fixture(t)
  put(file, { ...config, minTests: 2 })
  assert.equal((await verify(p, null, true)).ok, false)
  put(file, config)
  put(spec, "import {test} from 'node:test';test.skip('skip',()=>{})")
  assert.equal((await verify(p, null, true)).ok, false)
  put(file, { schema: 1, command: 'echo' })
  assert.throws(() => profile(p))
})
test('absent profile is explicitly unverified', async (t) => {
  const { p, put, pair } = fixture(t),
    d = pair()
  put(file, { schema: 1, audit: 'off' })
  const r = await verify(p, d, false)
  assert.ok(!r.ok && r.missing)
  assert.throws(() => canWrite(p, d, r, false, false))
  canWrite(p, d, r, true, false)
})
test('same final proposal in opposite file order has the same ID', (t) => {
  const { pair, build } = fixture(t)
  assert.equal(pair().id, build([b, '=3', '=2'], [a, '2*', '3*']).id)
})
test('adding Node tests keeps implicit requirement checks and linked test data protected', (t) => {
  const { put, p } = fixture(t)
  put('requirements.json', { schema: 1, requirements: [{ test: 'oracle.json' }] })
  put('oracle.json', '[1]')
  assert.equal(profile(p).audit, 'strict')
  assert.throws(() =>
    batch(
      '~~~fxtive\n{"file":"oracle.json","before":"1","after":"2"}\n~~~',
      [read(p, 'oracle.json')],
      p,
      profile(p).locked,
    ),
  )
})
test('ranking is independent of enumeration and respects all three bounds', async () => {
  const { rankContext } = await import('../context.mjs')
  const files = Array.from({ length: 450 }, (_, i) => 'module' + String(i).padStart(3, '0') + '.js')
  const run = (names, manual = [], budget = 8000) =>
    rankContext(
      names,
      () => 'needle',
      'needle',
      manual,
      budget,
      (s) => Buffer.byteLength(s),
    )
  const r = run(files)
  assert.equal(r.scanned, 400)
  assert.equal(r.picks.length, 6)
  assert.deepEqual(run([...files].reverse()), r)
  assert.equal(run(files, files.slice(0, 11)).picks.length, 1)
  assert.equal(run(files, [], 100).picks.length, 0)
})
test('context ranks importing tests, imports and direct importers above tests that only mention a target', async () => {
  const { rankContext } = await import('../context.mjs')
  const sources = {
    'src/price.ts': "import { round } from './round'\nexport const price = (n: number) => round(n)",
    'src/round.ts': 'export const round = Math.round',
    'src/cart.ts': "import { price } from './price'\nexport const cart = price(2)",
    'src/view/total.ts': "import { price } from '../price.ts'\nexport const total = price(3)",
    'src/page.ts': "import { cart } from './cart'\nexport const page = cart",
    'src/unrelated.ts': 'export const unrelated = 1',
    'tests/billing.test.ts': "import { price } from '../src/price'\nprice(1)",
    'tests/notes.test.ts': '// price rounding is covered elsewhere',
  }
  const run = (names) =>
    rankContext(names, (n) => sources[n], 'muuta price.ts pyöristys', [], 8000, (s) =>
      Buffer.byteLength(s),
    )
  const r = run(Object.keys(sources))
  assert.deepEqual(
    r.picks.map((x) => [x.name, x.reason]),
    [
      ['src/price.ts', 'Tehtävässä nimetty'],
      ['tests/billing.test.ts', 'Liittyvä testi'],
      ['src/round.ts', 'Tuonti · src/price.ts'],
      ['src/cart.ts', 'Käyttää · src/price.ts'],
      ['src/view/total.ts', 'Käyttää · src/price.ts'],
      ['tests/notes.test.ts', 'Testi mainitsee · price'],
    ],
  )
  assert.deepEqual(run(Object.keys(sources).reverse()), r)
})

test('a message without attachments still tells the model which project files exist, names only and bounded', (t) => {
  const { p, put } = fixture(t)
  const ask = () => prepare(p, { body: [] }, { model: 'fable', files: [], text: 'jatka', mode: 'talk' })
  const data = (w) => JSON.parse(w.prompt.slice(w.prompt.indexOf('{"project"')))
  const small = ask()
  assert.deepEqual(data(small).paths, [file, a, spec, b])
  assert.equal(data(small).morePaths, 0)
  assert.match(small.prompt, /paths lists project file names/)
  assert.doesNotMatch(small.prompt, /multiplier=3/)
  fs.mkdirSync(path.join(p.root, 'deep/er'), { recursive: true })
  for (let i = 0; i < 300; i++) put('deep/er/module-with-a-long-name-' + i + '.mjs', '')
  const large = data(ask())
  assert.deepEqual(large.paths.slice(0, 4), [file, a, spec, b])
  assert.ok(Buffer.byteLength(JSON.stringify(large.paths)) <= 1500)
  assert.equal(large.paths.length + large.morePaths, 304)
  assert.ok(large.morePaths > 200)
})

const created = 'lib/bonus.mjs'
const proposal = (p, ...edits) =>
  batch(
    '~~~fxtive\n' + JSON.stringify({ edits }) + '\n~~~',
    [a, b].map((n) => read(p, n)),
    p,
    profile(p).locked,
  )
const withBonus = (p) =>
  proposal(
    p,
    { file: created, create: 'export const bonus=1\n' },
    { file: a, before: 'import {multiplier}', after: "import {bonus} from './lib/bonus.mjs'\nimport {multiplier}" },
    { file: a, before: '2*', after: '(1+bonus)*' },
  )
test('a proposal creates a new implementation file that is verified, written without overwriting and removed on undo', async (t) => {
  const { p } = fixture(t)
  const at = (n) => path.join(p.root, n)
  const before = fs.readFileSync(at(a), 'utf8')
  const d = withBonus(p)
  assert.deepEqual(d.changes.map((f) => [f.name, f.created === true]), [[created, true], [a, false]])
  assert.equal((await verify(p, d, true)).ok, true)
  assert.equal(fs.existsSync(at(created)), false)
  materialize(p, d).forEach((f, i) => (d.changes[i].old = f.old))
  commitBatch(p, d)
  assert.equal(fs.readFileSync(at(created), 'utf8'), 'export const bonus=1\n')
  assert.match(fs.readFileSync(at(a), 'utf8'), /\(1\+bonus\)\*multiplier/)
  commitBatch(p, d, true)
  assert.equal(fs.existsSync(at(created)), false)
  assert.equal(fs.readFileSync(at(a), 'utf8'), before)
  const failing = proposal(
    p,
    { file: created, create: 'export const bonus=2\n' },
    { file: a, before: '2*', after: '4*' },
  )
  const report = await verify(p, failing, true)
  assert.equal(report.ok, false)
  const c = { body: [{ role: 'user', text: 'Task 31' }, { role: 'assistant', batch: failing, report }] }
  const w = workFor(p, c, { ...args, repair: 1 })
  assert.match(w.prompt, /"create\\":\\"export const bonus=2/)
  assert.deepEqual(w.files.map((f) => f.name), [a])
})
test('creation never replaces or deletes a file the user wrote and stays inside unprotected project paths', (t) => {
  const { p, put } = fixture(t)
  const at = (n) => path.join(p.root, n)
  const before = fs.readFileSync(at(a), 'utf8')
  for (const name of [a, 'tests/new.mjs', 'new.test.mjs', 'package.json', '../out.mjs', '/tmp/out.mjs', '.hidden/x.mjs', 'x.bin', 'secret.mjs', 'node_modules/x.mjs'])
    assert.throws(() => proposal(p, { file: name, create: 'export const x=1\n' }), name)
  assert.throws(() => proposal(p, { file: created, create: ' \n' }))
  assert.throws(() => proposal(p, { file: created, create: 'x\n' }, { file: created, create: 'y\n' }))
  assert.throws(() => proposal(p, { file: created, create: 'x\n', before: 'x', after: 'y' }))
  const raced = withBonus(p)
  fs.mkdirSync(at('lib'))
  put(created, 'mine\n')
  assert.throws(() => commitBatch(p, raced), /olemassa/)
  assert.equal(fs.readFileSync(at(created), 'utf8'), 'mine\n')
  assert.equal(fs.readFileSync(at(a), 'utf8'), before)
  fs.rmSync(at(created))
  const d = withBonus(p)
  materialize(p, d).forEach((f, i) => (d.changes[i].old = f.old))
  commitBatch(p, d)
  put(created, 'export const bonus=1\n// mine\n')
  assert.throws(() => commitBatch(p, d, true), /muuttunut/)
  assert.match(fs.readFileSync(at(created), 'utf8'), /mine/)
  assert.match(fs.readFileSync(at(a), 'utf8'), /bonus/)
})
test('a changed file from a copy becomes one unambiguous replacement that reproduces the copy exactly', (t) => {
  const { p, put } = fixture(t)
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx-copy-'))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const base = 'a\n}\nb\n}\nc\n}\n'
  for (const next of ['a\n}\nb\nc\n}\n', 'a\n}\nb\n}\n}\nc\n}\n', '}\n', 'a\n}\nb\n}\nc\n}\nd', 'x' + base, 'a\n}\nB\n}\nc\n}\n']) {
    put('shape.mjs', base)
    fs.cpSync(p.root, dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'shape.mjs'), next)
    const d = fromCopy(p, project(dir), profile(p).locked).work
    assert.deepEqual(d.changes.map((f) => [f.name, f.parts.length]), [['shape.mjs', 1]])
    commitBatch(p, d)
    assert.equal(fs.readFileSync(path.join(p.root, 'shape.mjs'), 'utf8'), next)
  }
  put('shape.mjs', 'a\nb\nc\n')
  fs.cpSync(p.root, dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'shape.mjs'), 'a\nc\n')
  commitBatch(p, fromCopy(p, project(dir)).work)
  assert.equal(fs.readFileSync(path.join(p.root, 'shape.mjs'), 'utf8'), 'a\nc\n')
  put('shape.mjs', 'a\nb\nc\nd\ne\nf\ng\n')
  fs.cpSync(p.root, dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'shape.mjs'), 'a\nb\nc\nD\ne\nf\ng\n')
  assert.deepEqual(fromCopy(p, project(dir)).work.changes[0].parts.map((e) => [e.before, e.after, e.line]), [['d', 'D', 4]])
})
