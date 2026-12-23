import { test } from 'node:test'
import assert from 'node:assert/strict'
import { graph, checkModule } from './architecture.mjs'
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
