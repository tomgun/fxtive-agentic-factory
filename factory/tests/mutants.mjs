import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mutants } from '../mutants.mjs'

test('automatic breaks change one operator, boundary or constant of real code, and are the same every time', () => {
  const src = [
    "import { a } from './a.mjs'",
    '// if (x === 1) return',
    'export const LIMIT = 100',
    "const label = 'a < b && c'",
    'export function f(x, y) {',
    '  if (x <= LIMIT && y !== 0) return x + y',
    '  return items.map((i) => i > 2)',
    '  return true',
    '}',
    'const twice = 1',
    'const twice = 1',
  ].join('\n')
  const all = mutants(src, 40)
  assert.deepEqual(
    all.map((m) => [m.line, m.kind, m.after]),
    [
      [3, '100 → 101', 'export const LIMIT = 101'],
      [6, '!== → ===', '  if (x <= LIMIT && y === 0) return x + y'],
      [6, '<= → <', '  if (x < LIMIT && y !== 0) return x + y'],
      [6, '&& → ||', '  if (x <= LIMIT || y !== 0) return x + y'],
      [6, '+ → -', '  if (x <= LIMIT && y !== 0) return x - y'],
      [6, '0 → 1', '  if (x <= LIMIT && y !== 1) return x + y'],
      [7, '> → >=', '  return items.map((i) => i >= 2)'],
      [7, '2 → 3', '  return items.map((i) => i > 3)'],
      [8, 'true → false', '  return false'],
    ],
  )
  // Each names its place by a line that occurs once, so it can be applied as an exact replacement.
  for (const m of all) assert.equal(src.split(m.before).length, 2)
  // A smaller run takes a spread of the same list, first to last, and repeats exactly.
  const few = mutants(src, 3)
  assert.deepEqual(few.map((m) => m.kind), ['100 → 101', '&& → ||', '> → >='])
  assert.deepEqual(mutants(src, 3), few)
  assert.deepEqual(mutants('', 5), [])
})
