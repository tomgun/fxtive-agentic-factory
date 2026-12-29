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
