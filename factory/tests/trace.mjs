import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { project } from '../project.mjs'
import { store } from '../store.mjs'
import { createEngine } from '../commands.mjs'
import { trustStore, stateOf, contents } from '../ledger.mjs'
import { register, decide, fold, impact, brief, cases, nextId, readView, exportView, items, introduced } from '../trace.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const accept = 'tests/accept.test.mjs',
  reject = 'tests/reject.test.mjs',
  t100 = accept + '#T100 accepts exactly 100 rows',
  t101 = reject + '#T101 rejects 101 rows'
const head = "import {test} from 'node:test';import assert from 'node:assert/strict';import {importRows} from '../src/importer.mjs'\n"
const sources = {
  'src/importer.mjs':
    "import {limit} from './limits.mjs'\nexport function importRows(rows){\n  if(rows.length>limit) throw new RangeError('too many rows')\n  return rows.length\n}\n",
  'src/limits.mjs': 'export const limit = 100\n',
  [accept]: head + "test('T100 accepts exactly 100 rows',()=>assert.equal(importRows(Array(100).fill(0)),100))\n",
  [reject]: head + "test('T101 rejects 101 rows',()=>assert.throws(()=>importRows(Array(101).fill(0)),RangeError))\n",
  'docs/ohje.md': '# Tuonti\n\n[R-17/C-1] Tuonti hyväksyy täsmälleen 200 riviä.\n',
}
const billing = {
  schema: 1,
  project: 'laskutus-esimerkki',
  requirements: [
    {
      id: 'R-17',
      text: 'Laskurivien tuonnilla on kiinteä yläraja.',
      source: 'docs/ohje.md',
      criteria: [
        { id: 'C-1', text: 'Tuonti hyväksyy täsmälleen 100 riviä.', checks: [t100], components: ['src/importer.mjs'], protected: true },
        { id: 'C-2', text: 'Tuonti hylkää 101 riviä.', checks: [t101], components: ['src/importer.mjs'], protected: true },
      ],
    },
  ],
}
// The fictional billing project. By default only T100 is in the test selection, so T101 exists but never runs.
function setup(t, { node = [accept], reg = billing, files = sources, links, options = {} } = {}) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-trace-'))
  const dir = path.join(home, 'laskutus')
  const put = (name, text, root = dir) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), typeof text === 'string' ? text : JSON.stringify(text, null, 2) + '\n')
  }
  fs.mkdirSync(dir)
  for (const [name, text] of Object.entries(files)) put(name, text)
  put('fxtive.tests.json', { schema: 1, node, minTests: 1, ...(links && { requirements: links }) })
  if (reg) put('fxtive.requirements.json', reg)
  const p = project(dir)
  const db = store(':memory:')
  const trust = trustStore(path.join(home, '.fxtive', 'trust'))
  const engine = createEngine({ projects: [p], db, edit: true, allowNode: true, trust, operator: 'tarkastaja', ...options })
  t.after(async () => {
    await engine.close()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  const confirm = async (reason = 'Lähtötaso katsottu') => run('baseline', { confirm: (await run('baseline')).token, reason })
  const approve = async (reason, more = {}) => {
    const seen = await run('approve', more)
    return { seen, ...(await run('approve', { ...more, confirm: seen.token, reason })) }
  }
  const text = (name) => fs.readFileSync(path.join(dir, name), 'utf8')
  const codes = (d, level) => d.findings.filter((f) => !level || f.level === level).map((f) => f.code + ' ' + f.target)
  const crit = (d, ref) => d.criteria.find((c) => c.ref === ref)
  return { home, dir, p, put, run, confirm, approve, text, codes, crit, trust, engine }
}
const both = { node: [accept, reject] }

test('billing example: evidence, a missing run and a conflicting guide are reported separately', async (t) => {
  const { run, confirm, text, codes, crit } = setup(t)
  const before = text('fxtive.requirements.json')
  const first = await run('req')
  assert.deepEqual([first.decision, first.exit, first.trust], ['review', 3, 'advisory'])
  await confirm()
  assert.deepEqual(codes(await run('req'), 'block'), ['EVIDENCE-MISSING R-17/C-1', 'EVIDENCE-MISSING R-17/C-2'])
  assert.equal((await run('verify')).ok, true)
  const d = await run('req')
  assert.deepEqual([d.decision, d.exit, d.trust], ['block', 2, 'baseline'])
  // C-1 is proven by T100 for this exact content.
  assert.deepEqual(
    crit(d, 'R-17/C-1').checks.map((k) => [k.ref, k.exists, k.state, k.adequacy]),
    [[t100, true, 'passed', 'unknown']],
  )
  assert.deepEqual([crit(d, 'R-17/C-1').intent, crit(d, 'R-17/C-1').verification], ['accepted', 'passed'])
  // T101 exists, but it was not run: a found test is not a result.
  assert.deepEqual(crit(d, 'R-17/C-2').checks.map((k) => [k.exists, k.state]), [[true, 'missing']])
  assert.deepEqual(codes(d, 'block'), ['EVIDENCE-MISSING R-17/C-2'])
  // The guide is a claim by its source and is shown on its own line.
  const doc = d.findings.find((f) => f.code === 'DOC-CONFLICT')
  assert.equal(doc.level, 'warn')
  assert.match(doc.message, /docs\/ohje\.md väittää.*200 riviä.*Hyväksytty.*100 riviä.*100 ≠ 200/)
  assert.equal(d.next, 'Lisää testi profiiliin ja aja /verify.')
  assert.equal(text('fxtive.requirements.json'), before)
  assert.ok(d.unknown.length >= 3)
})

test('a weakened protected test needs review even when every test passes', async (t) => {
  const { run, confirm, approve, put, codes, home, dir } = setup(t, both)
  await confirm()
  await run('verify')
  assert.deepEqual([(await run('req')).decision, codes(await run('req'), 'block')], ['warn', []])
  // The expected rejection becomes a check that the call merely completes.
  const limits = 'export const limit = 1000\n'
  const weak = head + "test('T101 rejects 101 rows',()=>{importRows(Array(101).fill(0))})\n"
  const copy = path.join(home, 'copy')
  fs.cpSync(dir, copy, { recursive: true })
  put(reject, weak, copy)
  put('src/limits.mjs', limits, copy)
  let chat = await run('new')
  chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy, changes: ['R-17'] })
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  await step('verify', 0)
  // The older rule is satisfied: the changed test fails on the current code.
  assert.equal(chat.body[0].report.ok, true)
  await assert.rejects(step('apply', 0), /Vaatimusten tarkistus estää hyväksynnän: TEST-CHANGED .*T101 rejects 101 rows · Odotettu hylkäys/)
  // The same change made straight in the project is green and still needs review.
  put(reject, weak)
  put('src/limits.mjs', limits)
  assert.equal((await run('verify')).ok, true)
  const d = await run('req')
  assert.deepEqual([d.decision, d.exit], ['review', 3])
  assert.deepEqual(codes(d, 'review'), ['TEST-CHANGED ' + t101])
  assert.equal(d.criteria.every((c) => c.verification === 'passed'), true)
  // An approval is bound to this exact change. Another change to the same test is not covered.
  const { seen } = await approve('Kokeilu')
  assert.deepEqual(seen.pending.map((f) => f.code), ['TEST-CHANGED'])
  assert.equal((await run('req')).findings.some((f) => f.level === 'review'), false)
  put(reject, head + "test('T101 rejects 101 rows',()=>{})\n")
  assert.deepEqual(codes(await run('req'), 'review'), ['TEST-CHANGED ' + t101])
})

test('an intended change keeps the accepted version in force until approved and makes earlier evidence stale', async (t) => {
  const { run, confirm, approve, put, codes, crit, text } = setup(t, both)
  await confirm()
  await run('verify')
  await run('draft', { ref: 'R-17/C-1', text: 'Tuonti hyväksyy täsmälleen 200 riviä.' })
  let d = await run('draft', { ref: 'R-17/C-2', text: 'Tuonti hylkää 201 riviä.' })
  // Proposed text is shown. The accepted text stays in force.
  assert.deepEqual(
    [crit(d, 'R-17/C-1').intent, crit(d, 'R-17/C-1').accepted, crit(d, 'R-17/C-1').text, crit(d, 'R-17/C-1').version],
    ['proposed', 'Tuonti hyväksyy täsmälleen 100 riviä.', 'Tuonti hyväksyy täsmälleen 200 riviä.', 1],
  )
  assert.deepEqual(codes(d, 'review'), ['CRITERION-CHANGED R-17/C-1', 'CRITERION-CHANGED R-17/C-2'])
  // The exact change is shown before approval, and one approval covers every criterion of the change.
  const done = await approve('Asiakas sopi 200 rivin rajasta', { ids: ['R-17'] })
  assert.deepEqual(
    done.seen.pending.map((f) => [f.target, f.before, f.after]),
    [
      ['R-17/C-1', 'Tuonti hyväksyy täsmälleen 100 riviä.', 'Tuonti hyväksyy täsmälleen 200 riviä.'],
      ['R-17/C-2', 'Tuonti hylkää 101 riviä.', 'Tuonti hylkää 201 riviä.'],
    ],
  )
  assert.deepEqual([crit(done, 'R-17/C-1').intent, crit(done, 'R-17/C-1').version], ['accepted', 2])
  // Approval is not evidence: the earlier run described other content.
  assert.deepEqual(codes(done, 'block'), ['EVIDENCE-STALE R-17/C-1', 'EVIDENCE-STALE R-17/C-2'])
  assert.equal(done.log.at(-1).reason, 'Asiakas sopi 200 rivin rajasta')
  // The guide now agrees. Tests are rewritten for the new contract and run again.
  assert.equal(done.findings.some((f) => f.code === 'DOC-CONFLICT'), false)
  put('src/limits.mjs', 'export const limit = 200\n')
  put(accept, head + "test('T200 accepts exactly 200 rows',()=>assert.equal(importRows(Array(200).fill(0)),200))\n")
  put(reject, head + "test('T201 rejects 201 rows',()=>assert.throws(()=>importRows(Array(201).fill(0)),RangeError))\n")
  d = await run('req')
  assert.deepEqual(codes(d, 'block'), ['BROKEN-REF R-17/C-1', 'BROKEN-REF R-17/C-2', 'EVIDENCE-STALE R-17/C-1', 'EVIDENCE-STALE R-17/C-2'])
  assert.deepEqual(codes(d, 'review'), ['TEST-REMOVED ' + t100, 'TEST-REMOVED ' + t101])
  for (const [ref, old, name] of [['R-17/C-1', t100, accept + '#T200 accepts exactly 200 rows'], ['R-17/C-2', t101, reject + '#T201 rejects 201 rows']]) {
    await run('link', { ref, check: old, remove: true })
    await run('link', { ref, check: name })
  }
  await approve('Testit kirjoitettu 200 rivin rajalle')
  assert.equal((await run('verify')).ok, true)
  d = await run('req')
  assert.deepEqual([d.decision, d.findings.map((f) => f.code)], ['pass', []])
  assert.deepEqual(d.criteria.map((c) => [c.ref, c.intent, c.verification, c.version]), [['R-17/C-1', 'accepted', 'passed', 3], ['R-17/C-2', 'accepted', 'passed', 3]])
  assert.match(text('fxtive.requirements.json'), /200 riviä/)
})

// Pure inputs for the decision function: no project, no files, no engine.
const quiet = { ...sources, 'docs/ohje.md': '# Tuonti\n' }
const state = (reg = billing, extra = {}) => ({
  register: register(reg),
  profile: { node: [accept, reject], minTests: 1, audit: 'off', requirements: {} },
  tests: { [accept]: cases(sources[accept]), [reject]: cases(sources[reject]) },
  files: Object.fromEntries(Object.keys(sources).map((n) => [n, 'sha-' + n])),
  checker: '0.12.0',
  content: 'c1',
  settings: 's1',
  ...extra,
})
const passing = { content: 'c1', checker: '0.12.0', settings: 's1', valid: true, results: [{ ref: t100, state: 'pass' }, { ref: t101, state: 'pass' }] }
const said = (d) => d.findings.map((f) => f.code)
const green = (d) => ['pass', 'warn'].includes(d.decision)
const edited = (change) => {
  const reg = structuredClone(billing)
  change(reg.requirements[0].criteria, reg)
  return reg
}

test('the same input in a different order gives the same findings and decision', () => {
  const two = { ...billing, requirements: [...billing.requirements, { id: 'R-18', text: 'Tyhjä tuonti hylätään.', checks: [t101, 'manual:Katso loki'] }] }
  const base = fold(null, state())
  const claims = [{ ref: 'R-17/C-1', file: 'b.md', text: '200 riviä' }, { ref: 'R-17/C-2', file: 'a.md', text: 'x' }, { ref: 'R-9/C-1', file: 'a.md', text: 'y' }]
  const approvals = [{ key: 'a', from: null, to: 'x' }, { key: 'b', from: null, to: 'y' }]
  const one = decide({ candidate: state(two), baseline: base, run: passing, claims, approvals, legacy: [{ id: 'OLD-2' }, { id: 'OLD-1' }] })
  const flip = (o) => Object.fromEntries(Object.entries(o).reverse())
  const mixed = state({ ...two, requirements: [...two.requirements].reverse().map((r) => ({ ...r, criteria: r.criteria && [...r.criteria].reverse(), checks: r.checks && [...r.checks].reverse() })) })
  const other = decide({
    candidate: { ...mixed, files: flip(mixed.files), tests: flip(mixed.tests), profile: { ...mixed.profile, node: [reject, accept] } },
    baseline: { ...base, items: flip(base.items) },
    run: { ...passing, results: [...passing.results].reverse() },
    claims: [...claims].reverse(),
    approvals: [...approvals].reverse(),
    legacy: [{ id: 'OLD-1' }, { id: 'OLD-2' }],
  })
  assert.deepEqual(other, one)
  assert.deepEqual(said(one), ['DOC-CONFLICT', 'DOC-CONFLICT', 'DOC-ORPHAN', 'DRAFT', 'EVIDENCE-MISSING', 'UNCONFIRMED'])
  // Priority: a blocking finding wins over a review request, which wins over a warning.
  const block = decide({ candidate: state(billing, { checker: '9' }), baseline: base, run: passing, claims })
  assert.deepEqual([block.decision, block.exit, block.findings.map((f) => f.level)], ['block', 2, ['block', 'block', 'review', 'warn', 'warn', 'warn']])
  const review = decide({ candidate: state(), baseline: null, run: passing, claims })
  assert.deepEqual([review.decision, review.exit, review.findings[0].code], ['review', 3, 'NO-BASELINE'])
  const warn = decide({ candidate: state(), baseline: base, run: passing, claims })
  assert.deepEqual([warn.decision, warn.exit], ['warn', 0])
  assert.deepEqual([decide({ candidate: state(), baseline: base, run: passing }).decision, decide({ candidate: state(), baseline: base, run: passing }).findings], ['pass', []])
})

test('a duplicate identifier, a broken reference and a reused identifier block', () => {
  const base = fold(null, state())
  const twice = decide({ candidate: state({ ...billing, requirements: [...billing.requirements, billing.requirements[0]] }), baseline: base, run: passing })
  assert.deepEqual([twice.decision, twice.findings[0]?.code, twice.findings[0]?.target], ['block', 'DUP-ID', 'R-17'])
  const inner = decide({ candidate: state(edited((c) => (c[1].id = 'C-1'))), baseline: base, run: passing })
  assert.ok(inner.findings.some((f) => f.code === 'DUP-ID' && f.target === 'R-17/C-1'))
  const broken = decide({
    candidate: state(edited((c, reg) => {
      c[0].checks = [accept + '#no such test']
      c[1].components = ['src/missing.mjs']
      reg.requirements[0].supersedes = ['R-99']
      c[1].checks = ['not a reference']
    })),
    baseline: null,
    run: passing,
  })
  assert.deepEqual(broken.findings.filter((f) => f.level === 'block').map((f) => f.code + ' ' + f.target), ['BAD-CHECK R-17/C-2', 'BROKEN-REF R-17', 'BROKEN-REF R-17/C-1', 'BROKEN-REF R-17/C-2'])
  assert.equal(broken.decision, 'block')
  const reused = decide({ candidate: state(), baseline: { ...base, tombstones: ['R-17'] }, run: passing })
  assert.ok(reused.findings.some((f) => f.code === 'ID-REUSED' && f.level === 'block'))
  // A retired or removed number is never handed out again.
  assert.equal(nextId(['R-1', 'R-3', 'DOC-9']), 'R-4')
  assert.equal(nextId([]), 'R-1')
  assert.throws(() => register({ schema: 2, requirements: [] }), /skeema/)
})

test('one proven criterion does not cover two, and a run with zero tests proves nothing', async (t) => {
  const base = fold(null, state())
  const half = decide({ candidate: state(), baseline: base, run: { ...passing, results: [passing.results[0]] } })
  assert.deepEqual(half.criteria.map((c) => c.verification), ['passed', 'missing'])
  assert.deepEqual([half.decision, said(half)], ['block', ['EVIDENCE-MISSING']])
  const none = decide({ candidate: state(), baseline: base, run: { ...passing, valid: false, results: [] } })
  assert.deepEqual([none.decision, said(none)], ['block', ['EVIDENCE-INVALID', 'EVIDENCE-INVALID']])
  const twice = decide({ candidate: state(), baseline: base, run: { ...passing, results: [...passing.results, passing.results[0]] } })
  assert.equal(twice.criteria[0].verification, 'invalid')
  for (const [result, want] of [['fail', 'failed'], ['skip', 'skipped']]) {
    const d = decide({ candidate: state(), baseline: base, run: { ...passing, results: [passing.results[0], { ref: t101, state: result }] } })
    assert.deepEqual([d.decision, d.criteria[1].verification], ['block', want])
  }
  // The real runner: a selected file without tests makes the whole run invalid as evidence.
  const { run, confirm, put, codes } = setup(t, { files: quiet })
  await confirm()
  put(accept, head)
  await (async () => { const seen = await run('approve'); await run('approve', { confirm: seen.token, reason: 'koe' }) })()
  const report = await run('verify')
  assert.deepEqual([report.ok, report.valid, report.results], [false, false, []])
  const d = await run('req')
  assert.ok(!green(d))
  assert.ok(codes(d, 'block').includes('BROKEN-REF R-17/C-1'))
})

test('a removed link, a renamed test, a changed checker, an old approval and a missing baseline never give green', () => {
  const base = fold(null, state())
  const weak = { ...state().tests, [reject]: cases(head + "test('T101 rejects 101 rows',()=>{importRows(Array(101).fill(0))})\n") }
  const key = 'test:' + t101
  const cases_ = {
    'removed link': [{ candidate: state(edited((c) => (c[1].checks = []))) }, ['LINK-REMOVED', 'NO-CHECK']],
    'renamed test': [{ candidate: state(billing, { content: 'c2', tests: { ...state().tests, [reject]: cases(sources[reject].replace('T101 rejects', 'T101b rejects')) } }) }, ['TEST-REMOVED', 'BROKEN-REF']],
    'changed checker': [{ candidate: state(billing, { checker: '9.9.9' }) }, ['CHECKER-CHANGED', 'EVIDENCE-STALE']],
    'old approval': [{ candidate: state(billing, { tests: weak }), approvals: [{ key, from: base.items[key].digest, to: 'another change' }] }, ['TEST-CHANGED']],
    'missing baseline': [{ candidate: state(), baseline: null }, ['NO-BASELINE']],
    'narrowed selection': [{ candidate: state(billing, { profile: { ...state().profile, node: [accept] } }) }, ['SELECTION-NARROWED']],
    'lower minimum': [{ candidate: state(billing, { profile: { ...state().profile, minTests: 0 } }) }, ['SELECTION-NARROWED']],
    'skipped test': [{ candidate: state(billing, { tests: { ...state().tests, [reject]: cases(sources[reject].replace("test('T101", "test.skip('T101")) } }) }, ['TEST-CHANGED']],
    'removed protection': [{ candidate: state(edited((c) => delete c[1].protected)) }, ['PROTECTION-REMOVED']],
    'changed helper': [{ candidate: state(billing, { tests: { ...state().tests, [reject]: cases('const importRows=()=>{throw new RangeError()}\n' + sources[reject]) } }) }, ['HARNESS-CHANGED']],
    'removed criterion': [{ candidate: state(edited((c) => c.pop())) }, ['CRITERION-REMOVED']],
    'removed requirement': [{ candidate: state({ ...billing, requirements: [] }) }, ['REQUIREMENT-REMOVED', 'CRITERION-REMOVED']],
    'stale run': [{ candidate: state(billing, { content: 'c2' }) }, ['EVIDENCE-STALE']],
    'other settings': [{ candidate: state(billing, { settings: 's2' }) }, ['EVIDENCE-STALE']],
  }
  for (const [name, [input, want]] of Object.entries(cases_)) {
    const d = decide({ baseline: base, run: passing, ...input })
    assert.ok(!green(d), name)
    for (const code of want) assert.ok(said(d).includes(code), name + ' ' + code + ' in ' + said(d))
  }
  // Structural reasons for the weakened test, each recognised without reading meaning into it.
  const reason = (tests) => decide({ candidate: state(billing, { tests }), baseline: base, run: passing }).findings.find((f) => f.code === 'TEST-CHANGED').message
  assert.match(reason(weak), /Odotettu hylkäys/)
  assert.match(reason({ ...weak, [reject]: cases(head + "test('T101 rejects 101 rows',()=>{assert.throws(()=>importRows(Array(102).fill(0)),RangeError)})\n") }), /ei voi todeta koneellisesti/)
  // The exact approved change passes. It still needs a run of its own.
  const exact = decide({ candidate: state(billing, { tests: weak }), baseline: base, run: passing, approvals: [{ key, from: base.items[key].digest, to: items(state(billing, { tests: weak }))[key].digest }] })
  assert.deepEqual(said(exact), [])
  // A change may not bring in a deviation the project did not have. Old gaps do not stop it.
  const before = decide({ candidate: state(), baseline: base, run: null })
  assert.deepEqual(introduced(before, decide({ candidate: state(billing, { content: 'c2' }), baseline: base, run: passing })).map((f) => f.code), [])
  assert.deepEqual(introduced(before, decide({ candidate: state(billing, { tests: weak }), baseline: base, run: passing })).map((f) => f.code), ['TEST-CHANGED'])
})

test('ordinary refactoring and a new test beside a protected one need no approval', async (t) => {
  const { run, confirm, put, home, dir, text } = setup(t, { ...both, files: quiet })
  await confirm()
  await run('verify')
  assert.equal((await run('req')).decision, 'pass')
  const copy = path.join(home, 'copy')
  fs.cpSync(dir, copy, { recursive: true })
  put('src/importer.mjs', "import {limit} from './limits.mjs'\nconst tooMany=(n)=>n>limit\nexport function importRows(rows){\n  if(tooMany(rows.length)) throw new RangeError('too many rows')\n  return rows.length\n}\n", copy)
  let chat = await run('new')
  chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy })
  chat = await run('verify', { id: chat.id, rev: chat.rev, index: 0 })
  chat = await run('apply', { id: chat.id, rev: chat.rev, index: 0, digest: chat.body[0].batch.id })
  assert.match(text('src/importer.mjs'), /tooMany/)
  // The verified run of the proposal is the evidence of the applied content.
  let d = await run('req')
  assert.deepEqual([d.decision, d.findings, d.criteria.map((c) => c.verification)], ['pass', [], ['passed', 'passed']])
  put(reject, sources[reject] + "test('T500 rejects 500 rows',()=>assert.throws(()=>importRows(Array(500).fill(0)),RangeError))\n")
  await run('verify')
  d = await run('req')
  assert.deepEqual([d.decision, d.findings.map((f) => f.code), d.unmapped.tests], ['pass', ['UNMAPPED-TEST'], [reject + '#T500 rejects 500 rows']])
})

test('an old project still works, adoption is a preview and a confirmed baseline keeps its test selection', async (t) => {
  const spec = { 'docs/specs/import.md': '# TUONTI-1 · Rivien tuonti\n\nEnintään 100 riviä.\n' }
  const { run, confirm, put, home, dir, text, codes } = setup(t, { ...both, reg: null, files: { ...quiet, ...spec }, links: { 'TUONTI-1': [accept] } })
  const status = await run('status')
  assert.deepEqual(status.requirements.map((r) => [r.id, r.state]), [['TUONTI-1', 'linkitetty']])
  assert.deepEqual([status.trace.decision, status.trace.trust], ['review', 'advisory'])
  const d = await run('req')
  assert.deepEqual([d.present, codes(d)], [false, ['NO-BASELINE fxtive.requirements.json', 'UNCONFIRMED fxtive.requirements.json']])
  // Without a baseline the check is advisory: the existing rules alone decide a change.
  const copy = path.join(home, 'copy')
  fs.cpSync(dir, copy, { recursive: true })
  put('src/limits.mjs', 'export const limit = 50 + 50\n', copy)
  let chat = await run('new')
  chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy })
  chat = await run('verify', { id: chat.id, rev: chat.rev, index: 0 })
  await run('apply', { id: chat.id, rev: chat.rev, index: 0, digest: chat.body[0].batch.id })
  assert.match(text('src/limits.mjs'), /50 \+ 50/)
  const seen = await run('adopt')
  assert.deepEqual(seen.added, [{ id: 'TUONTI-1', text: 'Rivien tuonti', source: 'docs/specs/import.md', checks: [t100] }])
  assert.equal(fs.existsSync(path.join(dir, 'fxtive.requirements.json')), false)
  await confirm()
  await run('adopt', { write: true })
  assert.deepEqual(JSON.parse(text('fxtive.requirements.json')), JSON.parse(seen.text))
  // Written entries are drafts. Nothing is accepted by importing or writing a file.
  assert.deepEqual(codes(await run('req'), 'warn'), ['DRAFT TUONTI-1/C-1', 'EVIDENCE-STALE TUONTI-1/C-1'])
  put('fxtive.tests.json', { schema: 1, node: [accept], minTests: 1 })
  assert.deepEqual(codes(await run('req'), 'review'), ['SELECTION-NARROWED profile'])
})

test('a draft needs one sentence: stable identifier, kept source, criteria split on demand, no reuse', async (t) => {
  const { run, confirm, approve, put, text, codes, crit } = setup(t)
  await confirm()
  const raw = () => JSON.parse(text('fxtive.requirements.json')).requirements
  const made = await run('draft', { text: 'Tyhjä tiedosto tuottaa selkeän virheen.', source: 'tehtävä: tuonnin virheet' })
  assert.equal(made.ref, 'R-18')
  // Hand-written facts of one requirement: the sentence. The source came with the task.
  assert.deepEqual(raw()[1], { id: 'R-18', text: 'Tyhjä tiedosto tuottaa selkeän virheen.', source: 'tehtävä: tuonnin virheet' })
  assert.deepEqual([crit(made, 'R-18/C-1').text, crit(made, 'R-18/C-1').intent], ['Tyhjä tiedosto tuottaa selkeän virheen.', 'draft'])
  assert.ok(codes(made, 'warn').includes('DRAFT R-18/C-1'))
  // A name is a hint. The link is made only to a test that is found.
  await assert.rejects(run('link', { ref: 'R-18', check: reject + '#rejects' }), /Testiä ei löydy tiedostosta tests\/reject\.test\.mjs\. Löytyvät testit: T101 rejects 101 rows/)
  await assert.rejects(run('link', { ref: 'R-18', check: 'tests/none.test.mjs#x' }))
  const linked = await run('link', { ref: 'R-18', check: t101 })
  assert.deepEqual(raw()[1].checks, [t101])
  assert.deepEqual(crit(linked, 'R-18/C-1').checks.map((k) => [k.exists, k.state]), [[true, 'missing']])
  const second = await run('draft', { to: 'R-18', text: 'Virhe nimeää tiedoston.' })
  assert.equal(second.ref, 'R-18/C-2')
  assert.deepEqual(raw()[1].criteria, [{ id: 'C-1', text: 'Tyhjä tiedosto tuottaa selkeän virheen.', checks: [t101] }, { id: 'C-2', text: 'Virhe nimeää tiedoston.' }])
  assert.equal(raw()[1].checks, undefined)
  const accepted = await approve('Sovittu', { ids: ['R-18'] })
  assert.deepEqual(accepted.seen.pending.map((f) => f.target), ['R-18/C-1', 'R-18/C-2'])
  assert.deepEqual([crit(accepted, 'R-18/C-1').intent, crit(accepted, 'R-18/C-2').version], ['accepted', 1])
  // Retiring keeps the reason. Removing the entry later does not free the number.
  await run('link', { ref: 'R-18/C-1', protect: true })
  await approve('Suojataan')
  const retired = await run('draft', { ref: 'R-18', retire: 'Korvattu yleisellä virhekäsittelyllä' })
  assert.deepEqual(codes(retired, 'review'), ['REQUIREMENT-RETIRED R-18'])
  await approve('Poisto sovittu')
  assert.equal(crit(await run('req'), 'R-18/C-1').verification, 'retired')
  // Tests of a retired requirement are no longer guarded for its sake.
  await run('link', { ref: 'R-17/C-1', protect: false })
  await run('link', { ref: 'R-17/C-2', protect: false })
  await approve('Suojaus pois kokeen ajaksi')
  put(reject, head + "test('T101 rejects 101 rows',()=>{})\n")
  assert.deepEqual(codes(await run('req'), 'review'), [])
  put(reject, sources[reject])
  put('fxtive.requirements.json', billing)
  await approve('Siivous')
  assert.equal((await run('draft', { text: 'Uusi vaatimus.', supersedes: ['R-18'] })).ref, 'R-19')
  put('fxtive.requirements.json', { ...billing, requirements: [...billing.requirements, { id: 'R-18', text: 'Sama numero uudelleen.' }] })
  assert.ok(codes(await run('req'), 'block').includes('ID-REUSED R-18'))
})

test('impact walks links of both versions, survives cycles and never reads an empty result as safe', async (t) => {
  const s = items(state())
  const changed = [
    { name: 'src/limits.mjs', how: 'muutettu' },
    { name: 'src/gone.mjs', how: 'poistettu' },
    { name: 'package.json', how: 'muutettu' },
    { name: 'src/alone.mjs', how: 'lisätty' },
    { name: 'README.md', how: 'muutettu' },
  ]
  const edges = { 'src/importer.mjs': ['src/limits.mjs'], 'src/limits.mjs': ['src/importer.mjs'], [accept]: ['src/importer.mjs'], [reject]: ['src/importer.mjs'] }
  const r = impact({ changed: [...changed].reverse(), edges, baseEdges: { 'src/importer.mjs': ['src/gone.mjs'] }, states: [s, s] })
  assert.deepEqual(r.hits.filter((h) => h.file === 'src/limits.mjs' && h.criterion === 'R-17/C-2'), [
    { file: 'src/limits.mjs', how: 'muutettu', criterion: 'R-17/C-2', via: 'komponentti', path: ['src/limits.mjs', 'src/importer.mjs'] },
    { file: 'src/limits.mjs', how: 'muutettu', criterion: 'R-17/C-2', via: 'testi', path: ['src/limits.mjs', 'src/importer.mjs', reject] },
  ])
  // A deleted file is reached through the import graph of the trusted version.
  assert.ok(r.hits.some((h) => h.file === 'src/gone.mjs' && h.how === 'poistettu' && h.criterion === 'R-17/C-1'))
  assert.deepEqual([r.tests, r.criteria, r.uncertain, r.unlinked, r.docs, r.widen], [[t100, t101], ['R-17/C-1', 'R-17/C-2'], ['package.json'], ['src/alone.mjs'], ['README.md'], true])
  assert.match(r.note, /ei voi rajata\. Aja kaikki testit/)
  assert.match(impact({ changed: [changed[3]], edges, states: [s] }).note, /ei todista, että muutos on turvallinen/)
  assert.match(impact({ changed: [], states: [s] }).note, /Ei muutoksia/)
  // A link removed in the candidate still counts through the trusted version.
  const cut = items(state(edited((c) => (c[1].components = []))))
  assert.ok(impact({ changed: [{ name: 'src/importer.mjs', how: 'muutettu' }], edges: {}, states: [s, cut] }).hits.some((h) => h.criterion === 'R-17/C-2' && h.via === 'komponentti'))
  assert.deepEqual(impact({ changed: [{ name: 'src/importer.mjs', how: 'muutettu' }], edges: {}, states: [cut] }).criteria, ['R-17/C-1'])
  const { run, confirm, put } = setup(t, both)
  assert.equal((await run('impact')).baseline, false)
  await confirm()
  put('src/limits.mjs', 'export const limit = 101\n')
  const live = await run('impact')
  assert.deepEqual([live.baseline, live.changed, live.tests, live.widen], [true, [{ name: 'src/limits.mjs', how: 'muutettu' }], [t100, t101], false])
  assert.deepEqual(live.hits[0], { file: 'src/limits.mjs', how: 'muutettu', criterion: 'R-17/C-1', via: 'komponentti', path: ['src/limits.mjs', 'src/importer.mjs'] })
})

test('worker context keeps every mandatory condition when the budget is too small', async (t) => {
  const base = fold(null, state())
  const decision = decide({ candidate: state(), baseline: base, run: { ...passing, results: [passing.results[0]] } })
  const args = { refs: ['R-17/C-2', 'R-99'], decision, register: state().register, baseline: base }
  const small = brief({ ...args, max: 40 })
  assert.deepEqual([small.over, small.dropped, small.missing], [true, 2, ['R-99']])
  for (const part of ['R-17/C-2 [protected] · Tuonti hylkää 101 riviä.', 'Required check: ' + t101 + ' (missing)', 'Do not change without separate approval: ' + reject + ', ' + t101, 'Open: EVIDENCE-MISSING'])
    assert.ok(small.text.includes(part), part)
  const wide = brief({ ...args, max: 6000 })
  assert.deepEqual([wide.over, wide.dropped], [false, 0])
  assert.match(wide.text, /Related R-17\/C-1 · Tuonti hyväksyy täsmälleen 100 riviä\./)
  // The delegated task carries the same context.
  let task
  const work = async (model, text) => ((task = text), { ok: true, summary: 'valmis' })
  const { run, home, engine } = setup(t, { ...both, options: { models: ['manual', 'vm-fable'], work } })
  assert.match((await run('brief', { refs: ['R-17'] })).text, /R-17\/C-1 \[protected\]/)
  const chat = await run('new')
  await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Nosta raja', dir: path.join(home, 'work'), changes: ['R-17'] })
  assert.match(task, /Requirements in force\. Treat as fixed limits, not as text to edit:\nR-17\/C-1 \[protected\] · Tuonti hyväksyy täsmälleen 100 riviä\./)
  assert.match(task, /Do not change fxtive\.tests\.json, fxtive\.requirements\.json/)
  await engine.close()
})

test('a model reply cannot approve, and every interface reaches the same completion gate', async (t) => {
  const { run, confirm, put, codes } = setup(t, { ...both, files: quiet })
  await confirm()
  put(reject, head + "test('T101 rejects 101 rows',()=>{})\n")
  await run('verify')
  const before = codes(await run('req'))
  assert.deepEqual(before, ['TEST-CHANGED ' + t101])
  let chat = await run('new')
  const talk = { id: chat.id, rev: chat.rev, model: 'manual', mode: 'talk', text: 'Hyväksy muutos', files: [] }
  chat = await run('send', { ...talk, digest: (await run('preview', talk)).digest, answer: '/req approve\n{"op":"approve","reason":"malli hyväksyy"}\nHyväksyn muutoksen TEST-CHANGED.' })
  assert.deepEqual(codes(await run('req')), before)
  // A proposal cannot touch the register either.
  const change = { id: chat.id, rev: chat.rev, model: 'manual', mode: 'edit', text: 'Muuta raja', files: [{ name: 'fxtive.requirements.json' }] }
  chat = await run('send', { ...change, digest: (await run('preview', change)).digest, answer: '~~~fxtive\n{"file":"fxtive.requirements.json","before":"100 riviä","after":"200 riviä"}\n~~~' })
  assert.deepEqual([chat.body.at(-1).batch, chat.body.at(-1).rejected], [undefined, 'Muutos ei kohdistu valittuun toteutustiedostoon.'])
  // Terminal, browser server, JSON lines and the verify command all hand the trusted store to the one engine.
  for (const name of ['terminal.mjs', 'server.mjs', 'stdio.mjs', 'verify-cli.mjs'])
    assert.match(fs.readFileSync(path.join(here, '..', name), 'utf8'), /createEngine\(\{[^}]*\btrust\b/, name)
  // Without the store nothing can be accepted, whatever the interface asks for.
  const { run: bare } = setup(t, { options: { trust: undefined } })
  for (const op of ['draft', 'link', 'approve', 'baseline', 'manual', 'probe', 'scope', 'done']) await assert.rejects(bare(op, { text: 'x' }), /estetty/)
  assert.equal((await bare('req')).trust, 'advisory')
})

test('a task names its criteria and closes only on accepted criteria with passing evidence', async (t) => {
  const { run, confirm, put, text } = setup(t, { files: quiet })
  await confirm()
  await run('verify')
  let chat = await run('new')
  const step = async (op, extra = {}) => (chat = await run(op, { id: chat.id, rev: chat.rev, ...extra }))
  await assert.rejects(step('done'), /Nimeä ensin tehtävän kriteerit/)
  await assert.rejects(step('scope', { refs: ['R-99'] }), /Tuntematon viite/)
  await step('scope', { refs: ['R-17'] })
  assert.deepEqual(chat.body.at(-1).scope, ['R-17/C-1', 'R-17/C-2'])
  await assert.rejects(step('done'), /Tehtävää ei voi sulkea: EVIDENCE-MISSING R-17\/C-2/)
  // The task view shows only the criteria of the task.
  assert.deepEqual((await run('req', { id: chat.id })).scope, ['R-17/C-1', 'R-17/C-2'])
  await step('scope', { refs: ['R-17/C-1'] })
  const mine = await run('req', { id: chat.id })
  assert.deepEqual([mine.decision, mine.findings], ['pass', []])
  assert.equal((await run('req', { id: chat.id, all: true })).decision, 'block')
  const before = text('fxtive.requirements.json')
  await step('done')
  assert.deepEqual(chat.body.at(-1).done.criteria, ['R-17/C-1'])
  // Closing a task removes nothing, and the same criterion can be worked on again.
  assert.equal(text('fxtive.requirements.json'), before)
  put('src/limits.mjs', 'export const limit = 100 \n')
  await assert.rejects(step('done'), /EVIDENCE-STALE R-17\/C-1/)
  const fork = await run('fork', { id: chat.id, rev: chat.rev, index: chat.body.length - 1 })
  assert.equal(fork.body.some((m) => m.done), false)
  // A draft is not an accepted criterion, however its checks look.
  await run('verify')
  const draft = await run('draft', { text: 'Luonnos ilman hyväksyntää.' })
  chat = await run('get', { id: chat.id })
  await step('scope', { refs: [draft.ref] })
  await assert.rejects(step('done'), /jokin kriteeri on hyväksymättä tai ilman läpäistyä näyttöä/)
})

test('a manual check needs a person, a result and the same content', async (t) => {
  const look = { schema: 1, requirements: [{ id: 'UI-1', text: 'Tuontinäkymä vastaa hyväksyttyä mallia.', checks: ['manual:Vertaa näkymää malliin docs/malli.md'] }] }
  const { run, confirm, put, crit, codes } = setup(t, { reg: look, files: { ...quiet, 'docs/malli.md': '# Malli\n' } })
  await confirm()
  await run('verify')
  assert.deepEqual(codes(await run('req'), 'block'), ['EVIDENCE-MISSING UI-1/C-1'])
  // A file that looks like evidence is not a result.
  put('docs/kuvakaappaus.md', 'kuva otettu')
  assert.equal(crit(await run('req'), 'UI-1/C-1').verification, 'missing')
  await assert.rejects(run('manual', { ref: 'UI-1/C-1', result: 'ok' }), /pass tai fail/)
  await assert.rejects(run('manual', { ref: 'R-17/C-1', result: 'pass' }), /manual:-tarkistus/)
  const done = await run('manual', { ref: 'UI-1/C-1', result: 'pass', note: 'Vertasin malliin' })
  assert.deepEqual(crit(done, 'UI-1/C-1').checks.map((k) => [k.kind, k.state, k.by, k.note, k.exists]), [['manual', 'passed', 'tarkastaja', 'Vertasin malliin', null]])
  assert.equal(done.decision, 'pass')
  assert.match(done.lines.join('\n'), /UI-1\/C-1 · hyväksytty v1 · näyttö läpäisty/)
  assert.equal(crit(await run('manual', { ref: 'UI-1/C-1', result: 'fail' }), 'UI-1/C-1').verification, 'failed')
  put('src/limits.mjs', 'export const limit = 99\n')
  assert.deepEqual(codes(await run('req'), 'block'), ['EVIDENCE-STALE UI-1/C-1'])
  // The pure rule: a result without a named person is not accepted.
  const s = state(look)
  const anonymous = decide({ candidate: s, baseline: fold(null, s), manual: [{ ref: 'UI-1/C-1', check: look.requirements[0].checks[0], content: 'c1', by: '', result: 'pass' }] })
  assert.equal(anonymous.criteria[0].verification, 'invalid')
})

test('a broken implementation shows whether a linked test reacts', async (t) => {
  const { run, confirm, crit, text } = setup(t, { ...both, files: quiet })
  await confirm()
  const change = { file: 'src/limits.mjs', before: 'limit = 100', after: 'limit = 1000' }
  const killed = await run('probe', { ref: 'R-17/C-2', ...change })
  assert.deepEqual(killed.probes.map((x) => [x.check, x.state]), [[t101, 'killed']])
  assert.equal(crit(killed, 'R-17/C-2').checks[0].adequacy, 'killed')
  // T100 cannot see a raised limit. Existence and a passing run say nothing about that.
  const survived = await run('probe', { ref: 'R-17/C-1', ...change })
  assert.equal(crit(survived, 'R-17/C-1').checks[0].adequacy, 'survived')
  assert.ok(survived.findings.some((f) => f.code === 'TEST-INSENSITIVE' && f.level === 'warn' && f.target === 'R-17/C-1'))
  assert.match(text('src/limits.mjs'), /limit = 100\n/)
  assert.match((await run('req', { ref: 'R-17/C-2' })).lines.join('\n'), /riittävyys osoitettu rikotulla toteutuksella/)
})

test('a locked file is read-only in a work copy, refused on import and blocked in the final difference', async (t) => {
  const { run, confirm, approve, put, home, codes } = setup(t, { ...both, files: quiet, reg: { ...billing, locked: ['src/limits.mjs'] } })
  await confirm()
  const copy = path.join(home, 'copy')
  await run('workcopy', { dir: copy })
  assert.equal(fs.statSync(path.join(copy, 'src/limits.mjs')).mode & 0o222, 0)
  fs.chmodSync(path.join(copy, 'src/limits.mjs'), 0o644)
  put('src/limits.mjs', 'export const limit = 5000\n', copy)
  const chat = await run('new')
  await assert.rejects(run('candidate', { id: chat.id, rev: chat.rev, dir: copy }), /toteutustiedostoon/)
  put('src/limits.mjs', 'export const limit = 5000\n')
  const d = await run('req')
  assert.ok(codes(d, 'block').includes('LOCKED-WRITE src/limits.mjs'))
  // Unlocking is itself a reviewed change.
  put('src/limits.mjs', quiet['src/limits.mjs'])
  assert.deepEqual(codes(await run('link', { lock: 'src/limits.mjs', remove: true }), 'review'), ['LOCK-REMOVED src/limits.mjs'])
  await approve('Raja siirtyy asetuksiin')
  put('src/limits.mjs', 'export const limit = 100 // siirretty\n')
  assert.equal((await run('req')).findings.some((f) => f.code.startsWith('LOCK')), false)
})

test('the exported view is deterministic, private and readable; an unknown major version is refused', async (t) => {
  const { run, confirm, home } = setup(t)
  await confirm()
  await run('verify')
  const view = await run('export')
  assert.deepEqual(await run('export'), view)
  const json = JSON.stringify(view, null, 2) + '\n'
  // No machine paths, source code, clock time or reviewer names.
  for (const secret of [home, 'tarkastaja', 'RangeError', 'importRows(']) assert.ok(!json.includes(secret), secret)
  assert.doesNotMatch(json, /\d{13}|generatedAt/)
  const read = readView(view)
  assert.deepEqual([read.project, read.schema, read.broken, read.trusted], ['laskutus-esimerkki', '1.0', [], false])
  const by = (id) => view.items.find((x) => x.ref.id === id)
  assert.deepEqual(by('criterion:R-17/C-1').axes, { intent: 'accepted', implementation: 'unknown', verification: 'passed', protection: 'protected', deployment: 'unknown' })
  assert.deepEqual([by('criterion:R-17/C-2').axes.verification, by('criterion:R-17/C-2').basis], ['missing', 'decision'])
  // Identity is separate from the digest of the version, and a green test says nothing of deployment.
  assert.match(by('criterion:R-17/C-1').digest, /^[0-9a-f]{64}$/)
  assert.deepEqual(by('test:' + t101).axes.verification, 'missing')
  const types = (type) => view.relations.filter((r) => r.type === type).map((r) => r.from.id + ' > ' + r.to.id)
  assert.deepEqual(types('contains'), ['requirement:R-17 > criterion:R-17/C-1', 'requirement:R-17 > criterion:R-17/C-2'])
  assert.deepEqual(types('verifies'), ['test:' + t100 + ' > criterion:R-17/C-1', 'test:' + t101 + ' > criterion:R-17/C-2'])
  assert.deepEqual(types('concerns'), ['evidence:' + view.sources[0].revision.slice(7) + ' > test:' + t100])
  assert.deepEqual(types('contradicts'), ['document:docs/ohje.md > criterion:R-17/C-1'])
  assert.ok(view.relations.filter((r) => r.type === 'implements').every((r) => r.basis === 'claim'))
  // Same major version with fields this reader does not know.
  assert.deepEqual(readView({ ...view, schema: '1.7', extra: { any: 1 }, items: view.items.map((x) => ({ ...x, later: true })) }).broken, [])
  assert.throws(() => readView({ ...view, schema: '2.0' }), /Tuntematon pääversio 2\.0/)
  assert.throws(() => readView({ ...view, contract: 'other' }), /Tuntematon tietonäkymä/)
  assert.throws(() => readView({ ...view, items: undefined }), /pakollinen kenttä/)
  // A relation to something that is not in the view is returned as broken, never as verified.
  const dangling = { type: 'verifies', from: { project: 'laskutus-esimerkki', source: 'workdir', id: 'test:none' }, to: view.items[0].ref, origin: 'register', basis: 'claim' }
  const cut = readView({ ...view, relations: [...view.relations, dangling] })
  assert.deepEqual([cut.broken, cut.relations.length], [[dangling], view.relations.length])
  // Without a baseline nothing is exported as an accepted decision.
  const { run: fresh } = setup(t)
  const open = await fresh('export')
  assert.deepEqual([open.authority.trust, open.items.filter((x) => x.basis === 'decision')], ['advisory', []])
})

test('requirement status from the command line has stable JSON and exit codes', async (t) => {
  const { run, confirm, home, dir } = setup(t, { ...both, files: quiet })
  const cli = (...args) => spawnSync(process.execPath, [path.join(here, '../verify-cli.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, HOME: home } })
  assert.equal(cli('req', dir).status, 3)
  await confirm()
  const blocked = cli('req', '--json', dir)
  assert.equal(blocked.status, 2)
  assert.deepEqual(Object.keys(JSON.parse(blocked.stdout)).slice(0, 8), ['schema', 'decision', 'exit', 'trust', 'content', 'next', 'findings', 'criteria'])
  // The verify command stores the evidence that the status command reads.
  assert.equal(cli('--node-tests', dir).status, 0)
  const ok = cli('req', '--json', dir)
  assert.deepEqual([ok.status, JSON.parse(ok.stdout).decision], [0, 'pass'])
  assert.deepEqual(JSON.parse(ok.stdout), JSON.parse(JSON.stringify(await run('req'))))
  const why = cli('req', 'why', 'R-17/C-2', dir)
  assert.match(why.stdout, /^Päätös: KUNNOSSA · lähtötaso vahvistettu\nEi poikkeamia\.\nR-17\/C-2 \[suojattu\] · hyväksytty v1 · näyttö läpäisty · Tuonti hylkää 101 riviä\.\n    testi tests\/reject\.test\.mjs#T101 rejects 101 rows · löytyy · läpäisty · riittävyys tuntematon/)
  assert.match(cli('req', 'impact', dir).stdout, /Ei muutoksia luotettuun lähtötasoon verrattuna/)
  assert.equal(JSON.parse(cli('req', 'export', dir).stdout).contract, 'fxtive-trace')
  const bad = cli('req', 'nonsense', dir)
  assert.deepEqual([bad.status, bad.stdout], [1, ''])
  assert.match(bad.stderr, /Paluukoodit: 0 kunnossa/)
})

test('pilot: a requirement of Fxtive itself reads losslessly and is never shown as approved by a person', async () => {
  const { adaptQuality } = await import('../trace.mjs')
  const rows = JSON.parse(fs.readFileSync(path.join(here, '../../quality/requirements.json'), 'utf8')).requirements
  const row = rows.find((r) => r.id === 'FX-CMD-09')
  const reg = register({ schema: 1, requirements: [adaptQuality(row)] })
  assert.deepEqual(reg.problems, [])
  const [c] = reg.requirements[0].criteria
  assert.deepEqual([reg.requirements[0].text, c.ref, c.checks.map((k) => k.ref), c.components], [row.must, 'FX-CMD-09/C-1', [...row.tests].sort(), [...row.files].sort()])
  const candidate = { register: reg, profile: { node: [], minTests: 1, audit: 'off', requirements: {} }, tests: {}, files: Object.fromEntries(row.files.map((f) => [f, 'x'])), checker: 'pilot', content: 'c', settings: 's' }
  const d = decide({ candidate, baseline: null, run: { content: 'c', checker: 'pilot', settings: 's', valid: true, results: row.tests.map((ref) => ({ ref, state: 'pass' })) } })
  assert.deepEqual([d.decision, d.trust, d.criteria[0].intent, d.criteria[0].verification], ['review', 'advisory', 'draft', 'passed'])
})

test('the checked-in billing example is the current export of the fictional project', async (t) => {
  const { run, confirm } = setup(t)
  await confirm()
  await run('verify')
  const json = JSON.stringify(await run('export'), null, 2) + '\n'
  const file = path.join(here, '../../contract/example-billing.json')
  if (process.env.FX_WRITE_EXAMPLE) fs.writeFileSync(file, json)
  assert.equal(fs.readFileSync(file, 'utf8'), json)
  assert.deepEqual(readView(JSON.parse(json)).broken, [])
  // The schema file names the same contract and major version as the reader.
  const schema = JSON.parse(fs.readFileSync(path.join(here, '../../contract/fxtive-trace-1.schema.json'), 'utf8'))
  assert.deepEqual([schema.properties.contract.const, schema.properties.schema.pattern], ['fxtive-trace', '^1\\.[0-9]+$'])
  for (const key of schema.required) assert.ok(Object.hasOwn(JSON.parse(json), key), key)
})
