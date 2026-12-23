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
test('dev history compares two reports and flags removed evidence and a changed measurement set', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx history '))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const dev = path.join(dir, 'dev')
  fs.copyFileSync(fileURLToPath(new URL('../../dev', import.meta.url)), dev)
  fs.mkdirSync(path.join(dir, '.fxtive-dev'))
  const row = (id, must, tests, mutations) => ({ id, must, files: ['a.mjs'], tests, mutations: mutations.map((m) => ({ id: m })) })
  const older = {
    schema: 1,
    version: '0.12.0',
    browser: true,
    docker: true,
    python: { quality: 7, checks: 44 },
    requirements: [row('FX-A-01', 'old text', ['t.mjs#one', 't.mjs#two'], ['M-ONE']), row('FX-A-02', 'same', ['t.mjs#three'], ['M-TWO'])],
    tests: ['t.mjs#one', 't.mjs#two', 't.mjs#three'],
    mutations: { 'M-ONE': 'killed', 'M-TWO': 'killed' },
    graph: { 'a.mjs': ['./b.mjs'], 'b.mjs': [] },
    sha256: { 'a.mjs': '1', 'b.mjs': '2', 'gone.mjs': '3' },
  }
  const newer = {
    schema: 1,
    version: '0.12.0',
    browser: false,
    python: { quality: 7, checks: 40 },
    requirements: [row('FX-A-01', 'new text', ['t.mjs#one'], ['M-ONE']), row('FX-A-03', 'added', ['t.mjs#four'], ['M-NEW'])],
    tests: ['t.mjs#one', 't.mjs#four'],
    mutations: { 'M-ONE': 'killed', 'M-NEW': 'killed' },
    graph: { 'a.mjs': ['./c.mjs'], 'c.mjs': [] },
    sha256: { 'a.mjs': '9', 'b.mjs': '2', 'c.mjs': '4' },
  }
  const put = (name, data) => fs.writeFileSync(path.join(dir, '.fxtive-dev', name), JSON.stringify(data))
  const run = (...args) => spawnSync('python3', [dev, 'history', ...args], { encoding: 'utf8' })
  put('quality-20260101-000000.json', older)
  assert.notEqual(run().status, 0)
  assert.match(run().stderr, /kaksi laaturaporttia/)
  put('quality-20260102-000000.json', newer)
  const result = run('--json')
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual(report.requirements, {
    added: ['FX-A-03'],
    removed: ['FX-A-02'],
    changed: [{ id: 'FX-A-01', fields: ['must', 'tests'] }],
  })
  assert.deepEqual(report.tests, { added: ['t.mjs#four'], removed: ['t.mjs#three', 't.mjs#two'] })
  assert.deepEqual(report.mutations, { added: ['M-NEW'], removed: ['M-TWO'], not_killed: [] })
  assert.deepEqual(report.files, { added: ['c.mjs'], removed: ['gone.mjs'], changed: ['a.mjs'] })
  assert.deepEqual(report.graph, { added: ['a.mjs → ./c.mjs'], removed: ['a.mjs → ./b.mjs'] })
  // A stage that one run did not measure is reported as such and never as a result.
  assert.deepEqual(report.scope, [
    { name: 'browser', old: true, new: false },
    { name: 'docker', old: true, new: null },
  ])
  assert.deepEqual(report.counts, [{ name: 'python.checks', old: 44, new: 40 }])
  assert.deepEqual(report.attention, [
    'Mittausjoukko muuttui: browser, docker',
    'Poistuneita vaatimuksia: FX-A-02',
    'Poistuneita testejä: t.mjs#three, t.mjs#two',
    'Poistuneita mutaatioita: M-TWO',
    'Pienentynyt määrä: python.checks 44 → 40',
  ])
  const text = run().stdout
  assert.match(text, /Poistuneita testejä: t\.mjs#three, t\.mjs#two/)
  assert.match(text, /docker: läpäisty → ei mitattu/)
  const same = JSON.parse(run('--json', path.join(dir, '.fxtive-dev', 'quality-20260102-000000.json'), path.join(dir, '.fxtive-dev', 'quality-20260102-000000.json')).stdout)
  assert.deepEqual(same.attention, [])
  put('quality-20260103-000000.json', { ...newer, schema: 2 })
  assert.match(run().stderr, /Tuntematon raporttimuoto/)
})
