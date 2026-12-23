import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
test('maintainer launchers use the same local handoff and preserve a task literally', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx maintainer '))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const dev = path.join(dir, 'dev')
  fs.copyFileSync(fileURLToPath(new URL('../../dev', import.meta.url)), dev)
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0)
  const task = 'korjaa pisteet $(echo hello) && exit'
  for (const [name, cli] of [
    ['fable', 'claude'],
    ['codex', 'codex'],
  ]) {
    const mock = path.join(dir, cli)
    fs.writeFileSync(mock, '#!/usr/bin/env python3\nimport sys,json\nprint(json.dumps(sys.argv[1:]))', {
      mode: 0o700,
    })
    const result = spawnSync('python3', [dev, name, task], {
      encoding: 'utf8',
      env: { HOME: dir, PATH: dir + ':' + process.env.PATH },
    })
    assert.equal(result.status, 0, result.stderr)
    const args = JSON.parse(result.stdout.trim().split('\n').at(-1))
    assert.match(args.at(-1), /AGENTS.md ja NEXT.md/)
    assert.ok(args.at(-1).endsWith(task))
    assert.deepEqual(
      args.slice(0, -1),
      name === 'fable'
        ? ['--model', 'fable']
        : ['--sandbox', 'workspace-write', '--ask-for-approval', 'on-request'],
    )
  }
})
