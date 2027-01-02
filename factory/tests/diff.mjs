import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lineDiff } from '../diff.mjs'

const brief = (d) => d.rows.map((r) => (r.kind === 'hunk' ? r.text : (r.kind === 'plus' ? '+' : r.kind === 'minus' ? '-' : ' ') + (r.old ?? '') + '/' + (r.now ?? '') + ' ' + r.text))
const text = (n, change = {}) => Array.from({ length: n }, (_, i) => change[i + 1] ?? 'rivi ' + (i + 1)).join('\n') + '\n'

test('a change is shown line by line: what goes and what comes, with a few unchanged lines around and the line numbers of both sides', () => {
  const d = lineDiff(text(12), text(12, { 6: 'uusi kuusi' }), 2)
  assert.deepEqual([d.added, d.removed], [1, 1])
  assert.deepEqual(brief(d), ['@@ rivi 4 @@', ' 4/4 rivi 4', ' 5/5 rivi 5', '-6/ rivi 6', '+/6 uusi kuusi', ' 7/7 rivi 7', ' 8/8 rivi 8'])
  // Two changes far apart are two runs, each under its own place; lines added in between shift the numbers of the new side only.
  const far = lineDiff(text(20), text(20, { 2: 'toinen\nlisätty', 18: 'kahdeksastoista' }), 1)
  assert.deepEqual(brief(far), ['@@ rivi 1 @@', ' 1/1 rivi 1', '-2/ rivi 2', '+/2 toinen', '+/3 lisätty', ' 3/4 rivi 3', '@@ rivi 18 @@', ' 17/18 rivi 17', '-18/ rivi 18', '+/19 kahdeksastoista', ' 19/20 rivi 19'])
  assert.deepEqual([far.added, far.removed], [3, 2])
  // A line that stays between two changed ones is kept as it is, not shown as removed and added again.
  assert.deepEqual(brief(lineDiff('a\nb\nc\n', 'A\nb\nC\n', 0)), ['@@ rivi 1 @@', '-1/ a', '+/1 A', '@@ rivi 3 @@', '-3/ c', '+/3 C'])
  // A new file is all coming, a removed one all going, and the same text has nothing to show.
  assert.deepEqual(brief(lineDiff(null, 'yksi\nkaksi\n')), ['@@ rivi 1 @@', '+/1 yksi', '+/2 kaksi'])
  assert.deepEqual(brief(lineDiff('yksi\n', null)), ['@@ rivi 1 @@', '-1/ yksi'])
  assert.deepEqual(lineDiff('sama\n', 'sama\n'), { added: 0, removed: 0, rows: [] })
})
