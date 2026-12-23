// Project-owned tests. Run only on trusted code with Node 24.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { award } from './src/domain/award.ts'
import { score } from './src/domain/score.ts'
import { finished } from './src/domain/finished.ts'

for (const [name, run] of Object.entries({ award, score, finished })) {
  const cases = JSON.parse(readFileSync(new URL('./tests/' + name + '.json', import.meta.url)))
  assert.ok(Array.isArray(cases) && cases.length > 0)
  for (const { args, expected } of cases) {
    test(name + JSON.stringify(args), () => assert.strictEqual(run(...args), expected))
  }
}
