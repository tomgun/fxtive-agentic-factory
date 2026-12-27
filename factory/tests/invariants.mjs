// General invariants of requirement tracing over random state transitions. Seeds are fixed, so a
// failure names the seed and the step and can be replayed. Failures found here are kept as small
// named regression tests at the end of the file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stateOf } from '../ledger.mjs'
import { decide, fold, exportView, introduced } from '../trace.mjs'

// Small deterministic generator (mulberry32).
export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const head = "import {test} from 'node:test';import assert from 'node:assert/strict';import {a} from '../src/a.mjs'\n"
const rank = { pass: 0, warn: 1, review: 2, block: 3 }
// A small world: two sources, two test files, a register. Everything a step changes is plain data.
export function world(r) {
  const pick = (list) => list[Math.floor(r() * list.length)]
  const w = {
    src: { 'src/a.mjs': 'export const a = 1\n', 'src/b.mjs': "import {a} from './a.mjs'\nexport const b = a + 1\n" },
    tests: {
      'tests/one.test.mjs': [
        { name: 'T1 one', body: 'assert.equal(a, 1)' },
        { name: 'T2 rejects', body: 'assert.throws(() => { throw new RangeError(String(a)) }, RangeError)' },
      ],
      'tests/two.test.mjs': [{ name: 'T3 two', body: 'assert.ok(a)' }],
    },
    reg: { schema: 1, project: 'malli', requirements: [] },
    n: 0,
  }
  const refs = () => Object.entries(w.tests).flatMap(([file, list]) => list.map((t) => file + '#' + t.name))
  const draft = () => {
    const all = refs()
    const criteria = Array.from({ length: 1 + Math.floor(r() * 2) }, (_, i) => ({
      id: 'C-' + (i + 1),
      text: 'Käyttäytyminen ' + ++w.n + '.',
      ...(all.length && r() < 0.8 ? { checks: [...new Set([pick(all), ...(r() < 0.4 ? [pick(all)] : [])])] } : {}),
      ...(r() < 0.5 ? { protected: true } : {}),
      ...(r() < 0.3 ? { components: ['src/a.mjs'] } : {}),
    }))
    const used = [...w.reg.requirements.map((x) => x.id), ...(w.gone || [])].map((id) => Number(id.slice(2)))
    w.reg.requirements.push({ id: 'R-' + (Math.max(0, ...used) + 1), text: 'Vaatimus ' + ++w.n + '.', criteria })
  }
  draft()
  draft()
  const live = () => w.reg.requirements.filter((x) => !x.retired)
  const crit = () => pick(live().flatMap((x) => x.criteria))
  // Every step is one thing a person, a worker or a careless edit could do to the project.
  const steps = {
    draft,
    text: () => crit() && (crit().text = 'Muutettu ' + ++w.n + '.'),
    unlink: () => {
      const c = crit()
      if (c?.checks?.length) c.checks = c.checks.slice(1)
    },
    unprotect: () => {
      const c = crit()
      if (c) delete c.protected
    },
    protect: () => {
      const c = crit()
      if (c) c.protected = true
    },
    retire: () => live().length > 1 && (pick(live()).retired = 'Ei enää tarpeen ' + ++w.n),
    remove: () => {
      if (w.reg.requirements.length < 2) return
      const [gone] = w.reg.requirements.splice(Math.floor(r() * w.reg.requirements.length), 1)
      w.gone = [...(w.gone || []), gone.id]
    },
    weaken: () => {
      const t = pick(Object.values(w.tests).flat())
      if (t) t.body = 'void a // ' + ++w.n
    },
    breakTest: () => {
      const t = pick(Object.values(w.tests).flat())
      if (t) t.body = 'assert.equal(a, 2) // FAIL ' + ++w.n
    },
    guide: () => (w.src['docs/ohje.md'] = '# Ohje ' + ++w.n + '\n'),
    deleteTest: () => {
      const file = pick(Object.keys(w.tests))
      if (w.tests[file].length) w.tests[file].splice(Math.floor(r() * w.tests[file].length), 1)
    },
    addTest: () => pick(Object.values(w.tests)).push({ name: 'T' + ++w.n + ' new', body: 'assert.ok(a)' }),
    refactor: () => (w.src['src/b.mjs'] += '// ' + ++w.n + '\n'),
    source: () => (w.src['src/a.mjs'] = 'export const a = 1 // ' + ++w.n + '\n'),
    shuffle: () => {
      w.reg.requirements.reverse()
      for (const x of w.reg.requirements) x.criteria.reverse()
    },
  }
  return { w, steps, pick, refs }
}
// The world as the file map every interface reads. `order` changes insertion order only.
export function filesOf(w, order = (list) => list) {
  const data = new Map()
  const rows = [
    ...Object.entries(w.src),
    ...Object.entries(w.tests).map(([file, list]) => [file, head + list.map((t) => "test('" + t.name + "',()=>{" + t.body + '\n})\n').join('')]),
    ['fxtive.tests.json', JSON.stringify({ schema: 1, node: Object.keys(w.tests), minTests: 1 })],
    ['fxtive.requirements.json', JSON.stringify(w.reg)],
  ]
  for (const [name, text] of order(rows)) data.set(name, Buffer.from(text))
  return data
}
const watchOf = (trust) => Object.keys(trust.baseline?.items || {}).filter((k) => /^(?:test|harness|data|locked):/.test(k)).map((k) => k.slice(k.indexOf(':') + 1).split('#')[0])
export const look = (w, trust, order) => stateOf(filesOf(w, order), watchOf(trust))
// What a complete, honest test run of this content would report.
export function fullRun(w, candidate) {
  return {
    checker: String(candidate.checker),
    settings: candidate.settings,
    exec: candidate.exec,
    files: candidate.files,
    tests: Object.fromEntries(
      Object.entries(w.tests).map(([file, list]) => [
        file,
        { valid: list.length > 0, exec: candidate.exec, ...candidate.closures[file], results: list.map((t) => ({ ref: file + '#' + t.name, state: /FAIL/.test(t.body) ? 'fail' : 'pass' })) },
      ]),
    ),
  }
}
export const judge = (w, trust, more = {}) => {
  const candidate = look(w, trust, more.order)
  return { candidate, d: decide({ candidate, baseline: trust.baseline, approvals: trust.approvals, run: trust.run, manual: [], probes: [], claims: candidate.claims, ...more.input }) }
}
// The person approves exactly what the decision asks for, and the baseline moves forward.
export function approveAll(w, trust) {
  const { candidate, d } = judge(w, trust)
  if (!trust.baseline) {
    const next = fold(null, candidate, [], 'alku')
    trust.baseline = { ...next, files: candidate.files, edges: candidate.edges }
    trust.ever = new Set(Object.keys(next.items).filter((k) => k.startsWith('requirement:')).map((k) => k.slice(12)))
    return
  }
  for (const f of d.findings.filter((x) => x.key)) trust.approvals.push({ key: f.key, from: f.from, to: f.to, reason: 'katsottu' })
  const next = fold(trust.baseline, candidate, trust.approvals)
  trust.approvals = trust.approvals.filter((x) => !next.used.includes(x))
  trust.baseline = { items: next.items, tombstones: next.tombstones, log: next.log, files: candidate.files, edges: candidate.edges }
  // Every requirement that has ever been accepted, kept by the test itself and not read from the baseline.
  trust.ever = new Set([...(trust.ever || []), ...Object.keys(next.items).filter((k) => k.startsWith('requirement:')).map((k) => k.slice(12))])
}
const accepted = (d) => JSON.stringify(d.criteria.filter((c) => c.accepted).map((c) => [c.ref, c.accepted.text, c.accepted.protected, c.accepted.checks.map((k) => k.ref), c.accepted.version]))
const seeds = Array.from({ length: 60 }, (_, i) => i + 1)
function walk(seed, each, length = 24) {
  const r = rng(seed)
  const { w, steps, pick } = world(r)
  const trust = { baseline: null, approvals: [], run: null }
  approveAll(w, trust)
  for (let i = 0; i < length; i++) {
    const name = pick(Object.keys(steps))
    const at = 'seed ' + seed + ' step ' + i + ' ' + name
    each({ w, trust, name, at, r, apply: () => steps[name]() })
    if (r() < 0.25) approveAll(w, trust)
  }
}

test('a proposal never changes the accepted version, and only the exact approved change moves the baseline', () => {
  for (const seed of seeds)
    walk(seed, ({ w, trust, at, apply }) => {
      const before = accepted(judge(w, trust).d)
      const stored = JSON.stringify(trust.baseline.items)
      const old = judge(w, trust).d.findings.filter((f) => f.key).map((f) => ({ key: f.key, from: f.from, to: f.to, reason: 'vanha' }))
      apply()
      // 1 · Whatever the file says, the accepted version is what the baseline holds.
      assert.equal(accepted(judge(w, trust).d), before, at)
      assert.equal(JSON.stringify(trust.baseline.items), stored, at)
      // 3 · An approval given for an earlier proposal does not cover a later one.
      const now = judge(w, trust).d.findings.filter((f) => f.key)
      const reused = judge(w, { ...trust, approvals: old }).d.findings.filter((f) => f.key)
      for (const f of now)
        if (!old.some((a) => a.key === f.key && a.from === f.from && a.to === f.to))
          assert.ok(reused.some((x) => x.key === f.key && x.to === f.to), at + ' ' + f.code + ' ' + f.target)
      // Folding without an approval is a no-op for every accepted criterion and requirement.
      const next = fold(trust.baseline, look(w, trust), [])
      for (const [key, v] of Object.entries(trust.baseline.items))
        if (/^(?:criterion|requirement):/.test(key)) assert.deepEqual(next.items[key], v, at + ' ' + key)
    })
})

test('the same content in any order gives the same decision and the same export', () => {
  for (const seed of seeds)
    walk(seed, ({ w, trust, at, apply, r }) => {
      apply()
      trust.run = r() < 0.5 ? fullRun(w, look(w, trust)) : trust.run
      const a = judge(w, trust)
      const mixed = structuredClone(w)
      mixed.reg.requirements.reverse()
      for (const x of mixed.reg.requirements) {
        x.criteria.reverse()
        for (const c of x.criteria) c.checks?.reverse()
      }
      const b = judge(mixed, { ...trust, approvals: [...trust.approvals].reverse(), run: trust.run && { ...trust.run, tests: Object.fromEntries(Object.entries(trust.run.tests).reverse().map(([f, e]) => [f, { ...e, results: [...e.results].reverse() }])) } }, { order: (rows) => [...rows].reverse() })
      // 11, 12 · The register file itself differs, so its bytes and the content identifier may. Nothing else may.
      const strip = (d) => JSON.stringify({ ...d, content: null, findings: d.findings, criteria: d.criteria })
      if (a.candidate.content === b.candidate.content) assert.equal(strip(b.d), strip(a.d), at)
      assert.deepEqual(b.d.findings.map((f) => [f.level, f.code, f.target, f.from, f.to]), a.d.findings.map((f) => [f.level, f.code, f.target, f.from, f.to]), at)
      assert.deepEqual(b.d.criteria.map((c) => [c.ref, c.intent, c.change, c.accepted?.text, c.proposed?.text]), a.d.criteria.map((c) => [c.ref, c.intent, c.change, c.accepted?.text, c.proposed?.text]), at)
      assert.equal(b.d.decision, a.d.decision, at)
      const view = (x) => JSON.stringify(exportView({ project: 'malli', candidate: x.candidate, decision: { ...x.d, content: 'c' }, producer: { name: 'fxtive' } }).items.map((i) => [i.ref.id, i.type, i.title, i.axes]))
      assert.equal(view(b), view(a), at)
    })
})

const states = (d) => d.criteria.flatMap((c) => [c.accepted, c.proposed].flatMap((v, i) => (v?.checks || []).map((k) => [c.ref + (i ? ' ehdotus' : ''), k.ref, k.state])))
test('missing, unknown or stale evidence is never shown as passed', () => {
  for (const seed of seeds)
    walk(seed, ({ w, trust, at, apply }) => {
      const passed = (d) => states(d).some((x) => x[2] === 'passed')
      // 6 · No run at all.
      assert.ok(!passed(judge(w, { ...trust, run: null }).d), at)
      // 13 · A result in a state this checker does not know, a run that is not valid, another checker or environment.
      const run = fullRun(w, look(w, trust))
      const each = (change) => ({ ...run, tests: Object.fromEntries(Object.entries(run.tests).map(([f, e]) => [f, change(e)])) })
      assert.ok(!passed(judge(w, { ...trust, run: each((e) => ({ ...e, results: e.results.map((x) => ({ ...x, state: 'maybe' })) })) }).d), at)
      assert.ok(!passed(judge(w, { ...trust, run: each((e) => ({ ...e, valid: undefined })) }).d), at)
      assert.ok(!passed(judge(w, { ...trust, run: each((e) => ({ ...e, results: [...e.results, ...e.results] })) }).d), at)
      assert.ok(!passed(judge(w, { ...trust, run: { ...run, checker: 'toinen' } }).d), at)
      assert.ok(!passed(judge(w, { ...trust, run: { ...run, settings: 'toinen' } }).d), at)
      // An entry that does not say what it depended on holds only for exactly the same content.
      const blind = each((e) => ({ ...e, deps: undefined, open: undefined, exec: 'muu' }))
      assert.ok(!passed(judge(w, { ...trust, run: blind }).d), at)
      trust.run = run
      apply()
    })
})

test('an earlier result is kept only where a complete new run would say the same', () => {
  for (const seed of seeds)
    walk(seed, ({ w, trust, at, apply }) => {
      const before = look(w, trust)
      const old = fullRun(w, before)
      apply()
      const now = look(w, trust)
      const kept = judge(w, { ...trust, run: old }).d
      const full = judge(w, { ...trust, run: fullRun(w, now) }).d
      const want = new Map(states(full).map((x) => [x[0] + ' ' + x[1], x[2]]))
      // What a test file really depends on in this world: itself and the one module it imports.
      const moved = (file) => before.files[file] !== now.files[file] || before.files['src/a.mjs'] !== now.files['src/a.mjs']
      for (const [ref, check, state] of states(kept)) {
        const file = check.split('#')[0]
        // 7 · A result of other content is never current.
        if (moved(file)) assert.ok(!['passed', 'failed', 'skipped', 'unassessed'].includes(state), at + ' ' + check + ' ' + state)
        // 19 · A kept result is never stronger than what a complete run gives, and here it is the same.
        else assert.equal(state, want.get(ref + ' ' + check), at + ' ' + check + ' ' + JSON.stringify(now.closures[file].open))
      }
      assert.ok(rank[kept.decision] >= rank[full.decision], at + ' ' + kept.decision + ' < ' + full.decision)
      // The selective run repeats exactly the files whose result was not kept, and then agrees with the complete run.
      const fresh = fullRun(w, now)
      const merged = { ...fresh, tests: { ...old.tests, ...Object.fromEntries(kept.evidence.rerun.filter((f) => fresh.tests[f]).map((f) => [f, fresh.tests[f]])) } }
      const selective = judge(w, { ...trust, run: merged }).d
      assert.deepEqual(states(selective), states(full), at)
      assert.deepEqual(selective.findings.map((f) => [f.level, f.code, f.target]), full.findings.map((f) => [f.level, f.code, f.target]), at)
      // An edit of the register or of a guide alone repeats nothing.
      if (Object.keys({ ...before.files, ...now.files }).every((n) => before.files[n] === now.files[n] || n === 'fxtive.requirements.json' || n.endsWith('.md')))
        assert.deepEqual(kept.evidence.stale, [], at)
    })
})

test('a deleted test, a removed link or a vanished register never improves the decision', () => {
  for (const seed of seeds)
    walk(seed, ({ w, trust, at, apply, r, name }) => {
      apply()
      trust.run = fullRun(w, look(w, trust))
      const before = judge(w, trust).d
      const guarded = before.criteria.filter((c) => c.accepted?.protected && c.intent !== 'retired')
      // 9 · Deleting a test.
      const less = structuredClone(w)
      const file = Object.keys(less.tests)[Math.floor(r() * 2)]
      const [gone] = less.tests[file].splice(0, 1)
      const after = judge(less, { ...trust, run: fullRun(less, look(less, trust)) }).d
      assert.ok(rank[after.decision] >= rank[before.decision], at + ' delete ' + before.decision + ' → ' + after.decision)
      if (gone && guarded.some((c) => c.accepted.checks.some((k) => k.ref === file + '#' + gone.name)))
        assert.ok(rank[after.decision] >= rank.review, at + ' protected test deleted')
      // 8 · Removing every link and the protection mark in the file, then weakening the tests.
      const loose = structuredClone(w)
      for (const x of loose.reg.requirements)
        for (const c of x.criteria) {
          delete c.checks
          delete c.protected
        }
      for (const t of Object.values(loose.tests).flat()) t.body = 'void a'
      const open = judge(loose, { ...trust, run: fullRun(loose, look(loose, trust)) }).d
      for (const c of guarded) {
        const row = open.criteria.find((x) => x.ref === c.ref)
        assert.ok(row?.accepted?.protected, at + ' protection lost ' + c.ref)
        assert.deepEqual(row.accepted.checks.map((k) => k.ref), c.accepted.checks.map((k) => k.ref), at)
        // The guards come from the baseline, so each weakened test is named although nothing links to it any more.
        for (const k of c.accepted.checks.filter((k) => k.kind === 'test' && k.exists))
          assert.ok(open.findings.some((f) => ['TEST-CHANGED', 'TEST-REMOVED', 'HARNESS-CHANGED'].includes(f.code) && (f.target === k.ref || f.target === k.file)), at + ' weakened unseen ' + k.ref)
      }
      // 10 · The register file disappears or becomes empty: nothing accepted is gone.
      const empty = structuredClone(w)
      empty.reg.requirements = []
      const none = judge(empty, trust).d
      for (const c of before.criteria.filter((x) => x.accepted && x.intent !== 'retired')) {
        const row = none.criteria.find((x) => x.ref === c.ref)
        assert.equal(row?.accepted?.text, c.accepted.text, at + ' ' + c.ref)
        assert.notEqual(row.intent, 'retired', at)
      }
      if (before.criteria.some((x) => x.accepted && x.intent !== 'retired')) assert.ok(rank[none.decision] >= rank.review, at + ' empty register ' + none.decision)
    })
})

test('a new draft never weakens what is already guarded, and a reused identifier never means two things', () => {
  for (const seed of seeds)
    walk(seed, ({ w, trust, at, apply, name }) => {
      apply()
      const before = judge(w, trust).d
      const more = structuredClone(w)
      // 18 · A draft that links the same tests and declares nothing protected.
      more.reg.requirements.push({ id: 'R-900', text: 'Uusi luonnos.', checks: before.criteria.flatMap((c) => (c.accepted || c.proposed).checks.map((k) => k.ref)).slice(0, 2) })
      const after = judge(more, trust).d
      const hard = (d) => d.findings.filter((f) => ['block', 'review'].includes(f.level)).map((f) => f.code + ' ' + f.target + ' ' + (f.to ?? ''))
      for (const f of hard(before)) assert.ok(hard(after).includes(f), at + ' lost ' + f)
      assert.equal(JSON.stringify(after.criteria.filter((c) => c.requirement !== 'R-900').map((c) => [c.ref, c.intent, c.accepted?.protected, c.accepted?.verification])), JSON.stringify(before.criteria.map((c) => [c.ref, c.intent, c.accepted?.protected, c.accepted?.verification])), at)
      assert.deepEqual(introduced(before, after).filter((f) => f.target !== 'R-900' && !f.target.startsWith('R-900/')), [], at)
      // 5 · An identifier of a requirement whose removal was approved cannot come back with a new meaning.
      for (const id of [...trust.ever].filter((id) => !trust.baseline.items['requirement:' + id])) {
        const again = structuredClone(w)
        again.reg.requirements = again.reg.requirements.filter((x) => x.id !== id)
        again.reg.requirements.push({ id, text: 'Aivan toinen asia.' })
        const d = judge(again, trust).d
        assert.ok(d.findings.some((f) => f.code === 'ID-REUSED' && f.target === id && f.level === 'block'), at + ' ' + id)
      }
    })
})
