import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { start, press, frame, keys, wrap, entries, rows, plain, clean } from '../tui.mjs'
import { screen } from '../screen.mjs'

const run = (s, ...ks) => ks.reduce(([state], k) => press(state, k, 80, 12), [s])
test('raw terminal input becomes named keys and typed text, and an unknown sequence is dropped', () => {
  assert.deepEqual(keys('hei\r'), [{ text: 'hei' }, 'enter'])
  assert.deepEqual(keys('\x1b[A\x1b[B\x1b[C\x1b[D\x1b[5~\x1b[6~\x1b[H\x1b[F\t\x1b[Z\x7f\x03'), ['up', 'down', 'right', 'left', 'pgup', 'pgdn', 'home', 'end', 'tab', 'backtab', 'backspace', 'ctrl-c'])
  assert.deepEqual(keys('\x1b'), ['esc'])
  assert.deepEqual(keys('a\x1b[99;5uö\x01b'), [{ text: 'a' }, { text: 'ö' }, { text: 'b' }])
})
test('text wraps at spaces to the given width, and control characters never reach the screen', () => {
  assert.deepEqual(wrap('yksi kaksi kolme', 10), ['yksi kaksi', 'kolme'])
  assert.deepEqual(wrap('abcdefghijkl', 5), ['abcde', 'fghij', 'kl'])
  assert.deepEqual(wrap('a\n\nb', 5), ['a', '', 'b'])
  assert.equal(clean('a\x1b[2Jb\tc'), 'a�[2Jb  c')
  const s = { ...start(), log: ['paha \x1b[2J rivi'], bar: 'x\x07', input: '\x1b]0;t', chats: [{ id: 1, title: 'o\x1b[H' }] }
  for (const line of frame(s, 80, 10)) assert.doesNotMatch(plain(line), /[\x00-\x1f\x7f]/)
})
test('the screen is always exactly its size, on a wide and a narrow terminal and with long content', () => {
  const s = { ...start(), bar: 'projekti · fable · ' + 'x'.repeat(200), log: ['pitkä rivi '.repeat(40), 'toinen'], input: 'k'.repeat(300), chats: Array.from({ length: 50 }, (_, i) => ({ id: i, title: 'Keskustelu ' + i + ' ' + 'y'.repeat(60) })) }
  for (const [cols, lines] of [[120, 40], [80, 24], [60, 8], [40, 10], [20, 6], [5, 2]])
    for (const focus of ['input', 'side', 'main']) {
      const out = frame({ ...s, focus }, cols, lines)
      assert.equal(out.length, Math.max(6, lines))
      for (const line of out) assert.equal(Array.from(plain(line)).length, Math.max(20, cols), JSON.stringify(plain(line)))
    }
  // The end of a long typed line stays in sight, with the cursor after it.
  assert.match(plain(frame(s, 40, 10).at(-2)), /^…k+ $/)
  // A narrow screen shows the side pane only when it has the focus.
  assert.doesNotMatch(frame(s, 40, 10).map(plain).join('\n'), /Keskustelut/)
  assert.match(frame({ ...s, focus: 'side' }, 40, 10).map(plain).join('\n'), /\[Keskustelut\]/)
})
test('typing always goes to the message field, Enter submits it, and Tab moves between the field, the lists and the conversation', () => {
  let [s, effect] = run({ ...start(), focus: 'side' }, { text: 'he' }, { text: 'i' }, 'backspace')
  assert.deepEqual([s.focus, s.input, effect], ['input', 'he', undefined])
  ;[s, effect] = press(s, 'enter')
  assert.deepEqual([s.input, effect], ['', { do: 'submit', text: 'he' }])
  assert.deepEqual(['tab', 'tab', 'tab', 'backtab'].map((k) => (s = press(s, k)[0]).focus), ['side', 'main', 'input', 'main'])
  assert.equal(press(s, 'esc')[0].focus, 'input')
  assert.deepEqual(press(s, 'ctrl-c')[1], { do: 'quit' })
})
test('the lists open a conversation, walk folders like a file manager and open a file to read', () => {
  const files = ['README.md', 'src/b.mjs', 'src/a.mjs', 'src/lib/x.mjs', 'tests/t.mjs']
  assert.deepEqual(entries(files, '').map((e) => e.name + (e.dir ? '/' : '')), ['src/', 'tests/', 'README.md'])
  assert.deepEqual(entries(files, 'src/').map((e) => e.path), ['src/lib/', 'src/a.mjs', 'src/b.mjs'])
  let s = { ...start(), focus: 'side', files, chats: [{ id: 7, title: 'Eka' }, { id: 9, title: 'Toka' }], open: 9 }
  assert.deepEqual(rows(s).map((r) => r.label), ['Eka', '• Toka'])
  let effect
  ;[s, effect] = run(s, 'down', 'down', 'enter')
  assert.deepEqual([s.at, effect], [1, { do: 'open', id: 9 }])
  ;[s] = run(s, 'right')
  assert.deepEqual([s.tab, s.at, rows(s).map((r) => r.label)], ['files', 0, ['src/', 'tests/', 'README.md']])
  ;[s] = run(s, 'enter')
  assert.deepEqual([s.dir, rows(s).map((r) => r.label)], ['src/', ['..', 'lib/', 'a.mjs', 'b.mjs']])
  ;[s, effect] = run(s, 'down', 'down', 'enter')
  assert.deepEqual(effect, { do: 'read', name: 'src/a.mjs' })
  ;[s] = run(s, 'home', 'down', 'enter')
  assert.equal(s.dir, 'src/lib/')
  ;[s] = run(s, 'backspace')
  assert.equal(s.dir, 'src/')
  ;[s] = run(s, 'home', 'enter')
  assert.equal(s.dir, '')
  assert.equal(run(s, 'up', 'up')[0].at, 0)
  assert.equal(run(s, 'end')[0].at, 2)
  // The selected row is marked, and highlighted only while the lists have the focus.
  const line = (state) => frame(state, 80, 12).find((l) => plain(l).startsWith('▸ '))
  assert.match(line(s), /^\x1b\[7m▸ src\//)
  assert.match(line({ ...s, focus: 'input' }), /^▸ src\//)
})
test('the conversation scrolls back from its end and a file from its top, and neither goes past its content', () => {
  let s = { ...start(), log: Array.from({ length: 30 }, (_, i) => 'rivi ' + (i + 1)) }
  const body = (state) => frame(state, 80, 12).slice(2, 10).map((l) => plain(l).split('│')[1].trim())
  assert.deepEqual(body(s), ['rivi 23', 'rivi 24', 'rivi 25', 'rivi 26', 'rivi 27', 'rivi 28', 'rivi 29', 'rivi 30'])
  ;[s] = run(s, 'pgup')
  assert.equal(body(s)[0], 'rivi 15')
  ;[s] = run(s, 'pgup', 'pgup', 'pgup', 'pgup')
  assert.deepEqual([s.back, body(s)[0]], [22, 'rivi 1'])
  ;[s] = run(s, 'pgdn', 'pgdn', 'pgdn', 'pgdn')
  assert.deepEqual([s.back, body(s).at(-1)], [0, 'rivi 30'])
  ;[s] = run({ ...s, view: { name: 'a.mjs', top: 0, lines: Array.from({ length: 20 }, (_, i) => 'koodi ' + (i + 1)) }, focus: 'main' }, 'down', 'down')
  assert.deepEqual([s.view.top, body(s)[0]], [2, '3 koodi 3'])
  assert.match(plain(frame(s, 80, 12)[1]), /Tiedosto a\.mjs · rivit 3–10\/20 · Esc sulkee/)
  ;[s] = run(s, 'end')
  assert.deepEqual([s.view.top, body(s).at(-1)], [12, '20 koodi 20'])
  ;[s] = run(s, 'home', 'up')
  assert.equal(s.view.top, 0)
  ;[s] = run(s, 'esc')
  assert.deepEqual([s.view, s.focus], [null, 'side'])
})
test('the full screen gives typed lines to the question in wait, changes the conversation only between commands, and gives the terminal back', async () => {
  const input = Object.assign(new EventEmitter(), { raw: null, setRawMode: (x) => (input.raw = x), resume() {}, pause() {} })
  const output = Object.assign(new EventEmitter(), { columns: 80, rows: 12, text: '', write: (x) => (output.text += x) })
  const ui = screen({ input, output })
  assert.equal(input.raw, true)
  assert.match(output.text, /^\x1b\[\?1049h/)
  const seen = () => plain(output.text.slice(output.text.lastIndexOf('\x1b[H')))
  let quit = 0
  ui.attach({ quit: () => quit++, read: async (name) => 'sisältö\n' + name, refresh: async () => ({ chats: [{ id: 4, title: 'Tehtävä' }], files: ['a.mjs'], bar: 'peli · fable · claude: 5 h 34 % käytetty', open: undefined }) })
  ui.say('Tervetuloa')
  let asked = ui.ask('[fable] > ')
  await new Promise((r) => setImmediate(r))
  assert.match(seen(), /Fxtive · peli · fable · claude: 5 h 34 % käytetty/)
  assert.match(seen(), /Tervetuloa/)
  assert.match(seen(), /Tehtävä/)
  input.emit('data', 'moi\r')
  assert.equal(await asked, 'moi')
  assert.match(seen(), /\[fable\] > moi/)
  // A line typed while a command runs waits for the next question.
  input.emit('data', 'kyllä\r')
  assert.equal(await ui.ask('Tallenna kirjoittamalla kyllä > '), 'kyllä')
  // Choosing a conversation does not answer a question in the middle of a command.
  asked = ui.ask('Lähetä kirjoittamalla kyllä > ')
  input.emit('data', '\t\r')
  assert.match(seen(), /Vastaa ensin kysymykseen/)
  input.emit('data', 'ei\r')
  assert.equal(await asked, 'ei')
  asked = ui.ask('[fable] > ')
  input.emit('data', '\t\r')
  assert.equal(await asked, '/open 4')
  // A file opens beside the conversation.
  asked = ui.ask('[fable] > ')
  await new Promise((r) => setImmediate(r))
  input.emit('data', '\x1b[C\r')
  await new Promise((r) => setImmediate(r))
  assert.match(seen(), /Tiedosto a\.mjs/)
  assert.match(seen(), /1 sisältö/)
  // New output closes the file, so an answer is never hidden behind it.
  ui.say('Vastaus tuli')
  assert.doesNotMatch(seen(), /Tiedosto a\.mjs/)
  assert.match(seen(), /Vastaus tuli/)
  input.emit('data', '\x03')
  assert.equal(await asked, null)
  assert.equal(quit, 1)
  ui.close()
  assert.equal(input.raw, false)
  assert.match(output.text, /\x1b\[\?25h\x1b\[\?1049l$/)
  assert.equal(await ui.ask('[fable] > '), null)
})
