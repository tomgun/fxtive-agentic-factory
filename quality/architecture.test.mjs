import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { graph, checkModule, dependents } from './architecture.mjs'
test('architecture classifies production modules and routes adapters through commands', () => {
  let edges
  assert.doesNotThrow(() => { edges = graph() })
  for (const entry of ['server.mjs', 'stdio.mjs', 'verify-cli.mjs', 'terminal.mjs'])
    assert.ok(edges[entry].includes('./commands.mjs'))
})
test('architecture rejects storage, provider, re-export, dynamic imports and new files', () => {
  for (const bad of [
    "import './store.mjs'",
    "export * from './provider.mjs'",
    "import('node:sqlite')",
    'import(name)',
    "require('node:fs')",
    "process.getBuiltinModule('sqlite')",
    "fetch('/api')",
  ]) {
    assert.throws(() => checkModule('commands.mjs', bad), /dependency|loading|global/)
  }
  assert.throws(() => checkModule('new.mjs', ''), /Unclassified/)
  assert.throws(() => checkModule('context.mjs', "import './project.mjs'"), /dependency/)
  assert.throws(() => checkModule('web/app.js', "import '../store.mjs'"), /dependency/)
  assert.deepEqual(checkModule('commands.mjs', "// import './store.mjs'\nconst s='require()'"), [])
})
test('impact follows reverse imports once with stable shortest paths through cycles and missing files', () => {
  const edges = {
    'z.mjs': ['./a.mjs', 'node:fs'],
    'b.mjs': ['./a.mjs', './d.mjs'],
    'c.mjs': ['./b.mjs', './z.mjs'],
    'd.mjs': ['./c.mjs'],
    'web/app.js': ['../c.mjs'],
    fs: [],
    'gone-user.mjs': ['./gone.mjs'],
  }
  const expected = [
    { module: 'b.mjs', path: ['a.mjs', 'b.mjs'] },
    { module: 'z.mjs', path: ['a.mjs', 'z.mjs'] },
    { module: 'c.mjs', path: ['a.mjs', 'b.mjs', 'c.mjs'] },
    { module: 'd.mjs', path: ['a.mjs', 'b.mjs', 'c.mjs', 'd.mjs'] },
    { module: 'web/app.js', path: ['a.mjs', 'b.mjs', 'c.mjs', 'web/app.js'] },
  ]
  assert.deepEqual(dependents(edges, 'a.mjs'), expected)
  const reversed = Object.fromEntries(Object.entries(edges).reverse())
  assert.deepEqual(dependents(reversed, 'a.mjs'), expected)
  assert.deepEqual(dependents(edges, 'c.mjs'), [
    { module: 'd.mjs', path: ['c.mjs', 'd.mjs'] },
    { module: 'web/app.js', path: ['c.mjs', 'web/app.js'] },
    { module: 'b.mjs', path: ['c.mjs', 'd.mjs', 'b.mjs'] },
  ])
  assert.deepEqual(dependents(edges, 'gone.mjs'), [
    { module: 'gone-user.mjs', path: ['gone.mjs', 'gone-user.mjs'] },
  ])
  assert.deepEqual(dependents(edges, 'fs'), [])
  assert.deepEqual(dependents(edges, 'node:fs'), [])
  assert.deepEqual(
    dependents(graph(), 'context.mjs').find((row) => row.module === 'terminal.mjs').path,
    ['context.mjs', 'workflow.mjs', 'commands.mjs', 'terminal.mjs'],
  )
})
test('dev impact separates direct links from possible impact in text and JSON', () => {
  const dev = fileURLToPath(new URL('../dev', import.meta.url))
  const run = (...args) => {
    const p = spawnSync('python3', [dev, 'impact', ...args], { encoding: 'utf8' })
    assert.equal(p.status, 0, p.stderr)
    return p.stdout
  }
  const report = JSON.parse(run('--json', 'factory/gone.mjs', 'factory/context.mjs'))
  assert.equal(report.schema, 1)
  assert.equal(report.graph_error, null)
  const [context, gone] = report.files
  assert.deepEqual([context.path, context.exists], ['factory/context.mjs', true])
  assert.deepEqual(context.direct.map((row) => row.id), ['FX-CTX-01', 'FX-CTX-02', 'FX-CTX-04'])
  assert.deepEqual(context.possible[0], {
    module: 'factory/workflow.mjs',
    path: ['factory/context.mjs', 'factory/workflow.mjs'],
    requirements: context.possible[0].requirements,
  })
  assert.ok(context.possible[0].requirements.includes('FX-CTX-01'))
  const modules = context.possible.map((row) => row.module)
  assert.equal(new Set(modules).size, modules.length)
  assert.ok(!modules.includes('factory/context.mjs'))
  assert.deepEqual(context.possible.find((row) => row.module === 'factory/terminal.mjs').path, [
    'factory/context.mjs',
    'factory/workflow.mjs',
    'factory/commands.mjs',
    'factory/terminal.mjs',
  ])
  assert.deepEqual(gone, { path: 'factory/gone.mjs', exists: false, direct: [], possible: [] })
  const text = run('factory/gone.mjs', 'factory/context.mjs')
  assert.ok(text.startsWith('factory/context.mjs\n  FX-CTX-01 '))
  assert.match(text, /\n  Mahdollinen vaikutus tuontien kautta\n    factory\/workflow\.mjs · context\.mjs → workflow\.mjs · /)
  assert.match(text, /context\.mjs → workflow\.mjs → commands\.mjs → terminal\.mjs/)
  assert.match(text, /\nfactory\/gone\.mjs\n  Tiedosto puuttuu työpuusta\.\n  Ei suoraa linkkiä\. Arvioi vaikutus käsin\.\n/)
})
