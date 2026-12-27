// Selective verification against an independent observation. Small projects are generated from
// fixed seeds with many ways of depending on a file: plain, commented, multi-line and namespace
// imports, re-export chains, literal and computed dynamic imports, JSON imports, files read from
// disk, CommonJS through createRequire. One file changes at a time. What must then fail is known
// from how the project was built, not from the dependency reader under test, and it is confirmed
// by really running every test. A selective run must reach the same result as the complete run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { project } from '../project.mjs'
import { createEngine } from '../commands.mjs'
import { trustStore } from '../ledger.mjs'
import { spawnSync } from 'node:child_process'
import { rng } from './lib/rng.mjs'

// Each way of using the value of leaf k in test slot i: lines before the test, the expression that
// reads the value, and the files it really depends on.
const leaf = (k) => 'src/v' + k + '.mjs'
const forms = [
  (i, k) => ({ head: "import {v as a" + i + "} from '../src/v" + k + ".mjs'", expr: 'a' + i, deps: [leaf(k)] }),
  (i, k) => ({ head: "import {v as a" + i + "} from /* why */ '../src/v" + k + ".mjs'", expr: 'a' + i, deps: [leaf(k)] }),
  (i, k) => ({ head: 'import {\n  v as a' + i + ', // value\n} from\n  "../src/v' + k + '.mjs"', expr: 'a' + i, deps: [leaf(k)] }),
  (i, k) => ({ head: "import/* x */{v as a" + i + "}from'../src/v" + k + ".mjs'", expr: 'a' + i, deps: [leaf(k)] }),
  (i, k) => ({ head: 'import * as n' + i + " from '../src/v" + k + ".mjs'", expr: 'n' + i + '.v', deps: [leaf(k)] }),
  (i, k) => ({ head: 'import a' + i + " from '../src/v" + k + ".mjs'", expr: 'a' + i, deps: [leaf(k)] }),
  (i, k) => ({ head: "import {v as a" + i + "} from '../src/r" + k + ".mjs'", expr: 'a' + i, deps: ['src/r' + k + '.mjs', leaf(k)] }),
  (i, k) => ({ head: "import {v as a" + i + "} from '../src/rr" + k + ".mjs'", expr: 'a' + i, deps: ['src/rr' + k + '.mjs', 'src/r' + k + '.mjs', leaf(k)] }),
  (i, k) => ({ head: '', expr: "(await import('../src/v" + k + ".mjs')).v", deps: [leaf(k)] }),
  (i, k) => ({ head: '', expr: "(await import('../src/v' + '" + k + "' + '.mjs')).v", deps: [leaf(k)] }),
  (i, k) => ({ head: 'import j' + i + " from '../data/d" + k + ".json' with { type: 'json' }", expr: 'j' + i + '.v', deps: ['data/d' + k + '.json'] }),
  (i, k) => ({ head: 'import fs' + i + " from 'node:fs'", expr: 'Number(fs' + i + ".readFileSync(new URL('../data/t" + k + ".txt', import.meta.url), 'utf8'))", deps: ['data/t' + k + '.txt'] }),
  (i, k) => ({ head: 'import {createRequire as cr' + i + "} from 'node:module'", expr: 'cr' + i + "(import.meta.url)('../src/c" + k + ".cjs').v", deps: ['src/c' + k + '.cjs'] }),
  (i, k) => ({ head: 'const q' + i + ' = 6 / 2 / 1; const re' + i + " = /a\\/b/g; const s" + i + " = 'x / y'\nimport {v as a" + i + "} from '../src/v" + k + ".mjs'", expr: 'a' + i + ' + q' + i + ' - 3', deps: [leaf(k)] }),
  (i, k) => ({ head: 'import {w as a' + i + "} from '../src/x" + k + ".mjs'", expr: 'a' + i, deps: ['src/x' + k + '.mjs', leaf(k)] }),
]
const leaves = 4
function build(seed) {
  const r = rng(seed)
  const pick = (n) => Math.floor(r() * n)
  const value = Array.from({ length: leaves }, (_, k) => 10 + k + pick(50))
  const files = {}
  for (let k = 0; k < leaves; k++) {
    files[leaf(k)] = 'export const v = ' + value[k] + '\nexport default ' + value[k] + '\n'
    files['src/r' + k + '.mjs'] = pick(2) ? "export * from './v" + k + ".mjs'\n" : "export { v } from /* through */ './v" + k + ".mjs'\n"
    files['src/rr' + k + '.mjs'] = "export {\n  v,\n} from\n  './r" + k + ".mjs'\n"
    files['src/x' + k + '.mjs'] = "export { v as w } from './v" + k + ".mjs'\n"
    files['src/c' + k + '.cjs'] = 'module.exports = { v: ' + value[k] + ' }\n'
    files['data/d' + k + '.json'] = JSON.stringify({ v: value[k] }) + '\n'
    files['data/t' + k + '.txt'] = value[k] + '\n'
  }
  const tests = []
  for (let n = 0; n < 3; n++) {
    const uses = Array.from({ length: 1 + pick(3) }, (_, i) => forms[pick(forms.length)](i, pick(leaves)))
    const name = 'tests/t' + n + '.test.mjs'
    files[name] =
      "import { test } from 'node:test'\nimport assert from 'node:assert/strict'\n" +
      uses.map((u) => u.head).filter(Boolean).join('\n') +
      "\ntest('sum " + n + "', async () => {\n  assert.equal(" + uses.map((u) => u.expr).join(' + ') + ', ' + 'EXPECTED' + ')\n})\n'
    tests.push({ name, ref: name + '#sum ' + n, deps: new Set([name, ...uses.flatMap((u) => u.deps)]), uses })
  }
  return { r, pick, value, files, tests }
}

test('selective verification agrees with a complete run and with what really fails, over generated projects and dependency forms', async (t) => {
  let checked = 0,
    kept = 0,
    repeated = 0
  const used = new Set()
  for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
    const g = build(seed)
    for (const x of g.tests) for (const u of x.uses) used.add(u.head.replace(/\d+/g, '').slice(0, 24) + u.expr.replace(/\d+/g, '').slice(0, 24))
    const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-oracle-'))
    const dir = path.join(home, 'gen')
    const put = (name, text) => {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.writeFileSync(path.join(dir, name), text)
    }
    // The expected sum is found by running the test once, so the generator does not predict values either.
    for (const [name, text] of Object.entries(g.files)) put(name, text.replace('EXPECTED', '0'))
    put('fxtive.tests.json', JSON.stringify({ schema: 1, node: g.tests.map((x) => x.name), minTests: 1 }))
    put('fxtive.requirements.json', JSON.stringify({ schema: 1, project: 'gen', requirements: g.tests.map((x, i) => ({ id: 'R-' + (i + 1), text: 'Summa ' + i + ' täsmää.', checks: [x.ref] })) }))
    const p = project(dir)
    const engine = createEngine({ projects: [p], edit: true, allowNode: true, trust: trustStore(path.join(home, '.fxtive', 'trust')) })
    t.after(async () => {
      await engine.close()
      fs.rmSync(home, { recursive: true, force: true })
    })
    const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
    // Learn each expected value from a real run of the test alone, then write it in.
    const { NODE_TEST_CONTEXT, ...env } = process.env
    for (const x of g.tests) {
      const res = spawnSync(process.execPath, ['--test', '--test-reporter=tap', x.name], { cwd: dir, encoding: 'utf8', env })
      const actual = /actual: (-?\d+)/.exec(res.stdout)?.[1]
      assert.ok(actual, 'seed ' + seed + ' ' + x.name + ' ' + res.stdout.slice(0, 300) + res.stderr.slice(0, 300))
      g.files[x.name] = g.files[x.name].replace('EXPECTED', actual)
      put(x.name, g.files[x.name])
    }
    const start = await run('baseline')
    await run('baseline', { confirm: start.token })
    assert.equal((await run('verify')).ok, true, 'seed ' + seed)
    const states = async () => Object.fromEntries((await run('req')).criteria.map((c) => [(c.accepted || c.proposed).checks[0].ref, (c.accepted || c.proposed).verification]))
    const targets = Object.keys(g.files).filter((n) => /^(?:src\/[vc]|data\/)/.test(n))
    for (let step = 0; step < 2; step++) {
      const target = targets[g.pick(targets.length)]
      const before = g.files[target]
      const at = 'seed ' + seed + ' change ' + target
      put(target, before.replace(/\d+(?!.*\d)/s, (n) => String(Number(n) + 1)).replace(/(const v = )(\d+)/, (m, a, n) => a + (Number(n) + 1)))
      // Ground truth from construction: exactly the tests built on this file must fail.
      const hit = new Set(g.tests.filter((x) => x.deps.has(target)).map((x) => x.ref))
      const partial = await run('verify', { only: 'stale' })
      const selective = { ok: partial.ok, states: await states(), decision: (await run('req')).decision }
      const full = await run('verify')
      const complete = { ok: full.ok, states: await states(), decision: (await run('req')).decision }
      // Independent of the reader: a complete real run fails exactly what was built on the changed file.
      for (const x of g.tests) assert.equal(complete.states[x.ref], hit.has(x.ref) ? 'failed' : 'passed', at + ' complete ' + x.name + '\n' + g.files[x.name])
      // The selective run is never stronger than the complete one. Here it must be the same.
      assert.deepEqual(selective, complete, at + '\n' + g.tests.map((x) => g.files[x.name]).join('\n'))
      // No result of a test that really depends on the changed file was kept.
      for (const x of g.tests) if (hit.has(x.ref)) assert.ok(!partial.reused.includes(x.name), at + ' kept ' + x.name + '\n' + g.files[x.name])
      checked++
      kept += partial.reused.length
      repeated += partial.ran.length
      put(target, before)
      assert.equal((await run('verify')).ok, true, at + ' restore')
    }
  }
  // The trial exercised the forms, kept some results and repeated others: it is not vacuous in either direction.
  t.diagnostic('oracle ' + JSON.stringify({ changes: checked, kept, repeated, forms: used.size }))
  assert.ok(checked === 16 && kept > 0 && repeated > 0 && used.size >= 10, JSON.stringify({ checked, kept, repeated, forms: used.size }))
})
