// The browser code is not run by the unit tests, so a few mistakes that are easy to make there and
// hard to see in review are read from its source. The browser check in capture/ then uses the page
// the way a person does.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const dir = fileURLToPath(new URL('../web/', import.meta.url))
const sources = readdirSync(dir).filter((n) => /\.m?js$/.test(n))

// An on-handler that returns false cancels the event. An arrow written as "e.key === 'Enter' && go()"
// returns false for every other key, so nothing can be typed in the field.
test('a browser event handler never cancels a key or a click by what it returns', () => {
  const keys = /^(key\w+|beforeinput|paste)$/
  const cancelable = /^(key\w+|beforeinput|paste|click|dblclick|submit|contextmenu|wheel|drop|dragover|dragstart|mouse\w+|pointer\w+|touch\w+)$/
  const bad = []
  let handlers = 0
  for (const name of sources) {
    readFileSync(join(dir, name), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const m = line.match(/\.on([a-z]+) = (async )?(\([^)]*\)|[a-z_$][\w$]*) => (.*)$/i)
        if (!m || !cancelable.test(m[1])) return
        handlers++
        const [, event, isAsync, , body] = m
        // An async handler returns a promise, and a block returns what it says. Both are safe.
        if (isAsync || body.startsWith('{')) return
        if (keys.test(event) || /&&|\|\||\?|^!|^false\b/.test(body)) bad.push(name + ':' + (i + 1) + ' on' + event + ' ' + body.trim())
      })
  }
  assert.ok(handlers > 20, 'the handlers were found: ' + handlers)
  assert.deepEqual(bad, [])
})

test('a conversation is outlined by the person\'s own messages, and one that changed since it was last opened is marked unseen', async () => {
  const { outline, unseen } = await import('../web/prose.mjs')
  const long = 'Miten esikatselu toimii, kun projektissa on palvelin ja sen pitää näkyä kännykältä asti ilman että avaan mitään portteja itse käsin?'
  const body = [
    { role: 'user', text: 'Ensimmäinen kysymys\ntoinen rivi', at: 10 },
    { role: 'assistant', text: 'Vastaus 1' },
    { role: 'assistant', text: 'Lisäys' },
    { role: 'note', text: 'muistiinpano' },
    { role: 'user', text: '  ' + long, at: 20 },
    { role: 'error', text: 'virhe' },
    { role: 'user', text: 'Kolmas', at: 30 },
    { role: 'assistant', model: 'työkopio', text: 'Muutosjoukko', batch: { changes: [] } },
  ]
  // Each of the person's messages by its place, its first line cut to fit, and how many answers follow before the next one.
  assert.deepEqual(outline(body), [
    { index: 0, text: 'Ensimmäinen kysymys', at: 10, answers: 2 },
    { index: 4, text: long.slice(0, 117) + '…', at: 20, answers: 0 },
    { index: 6, text: 'Kolmas', at: 30, answers: 1 },
  ])
  assert.deepEqual(outline([]), [])
  // Unseen: a revision newer than the one the person last had open. One never opened here is not flagged.
  const chats = [{ id: 'a', rev: 5 }, { id: 'b', rev: 2 }, { id: 'c', rev: 9 }, { id: 'd', rev: 1 }]
  assert.deepEqual([...unseen(chats, { a: [3, 4], b: [2, 6], d: [7, 1] })], ['a'])
  assert.deepEqual([...unseen(chats, {})], [])
  assert.deepEqual([...unseen(chats, { a: 'rikki', c: [null] })], [])
})
