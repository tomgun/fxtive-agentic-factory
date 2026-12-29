import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { start, press, frame, keys, wrap, entries, rows, plain, clean, prose, width, actions } from '../tui.mjs'
import { blocks, spans } from '../web/prose.mjs'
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
  const s = { ...start(), bar: 'projekti · fable · ' + 'x'.repeat(200), log: ['pitkä rivi '.repeat(40), 'toinen'], input: 'k'.repeat(300), cur: 300, chats: Array.from({ length: 50 }, (_, i) => ({ id: i, title: 'Keskustelu ' + i + ' ' + 'y'.repeat(60) })) }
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
  // A yes-or-no question is answered with one key, and neither Enter nor a list can answer it by accident.
  asked = ui.ask('Lähetä kirjoittamalla kyllä > ')
  assert.match(seen(), /Lähetä\?   \[K\] Kyllä   \[E\] Ei/)
  input.emit('data', '\r\t\r')
  input.emit('data', 'e')
  assert.equal(await asked, 'ei')
  asked = ui.ask('Liitä kaikki seuraavaan viestiin? kyllä > ')
  assert.match(seen(), /Liitä kaikki seuraavaan viestiin\?   \[K\] Kyllä/)
  input.emit('data', 'k')
  assert.equal(await asked, 'kyllä')
  // Choosing a conversation does not answer a question in the middle of a command.
  asked = ui.ask('Rikottu versio > ')
  input.emit('data', '\t\r')
  assert.match(seen(), /Vastaa ensin kysymykseen/)
  input.emit('data', 'x\r')
  assert.equal(await asked, 'x')
  asked = ui.ask('[fable] > ')
  input.emit('data', '\t\r')
  assert.equal(await asked, '/open 4')
  // The space bar attaches the file under the cursor, and an action from the menu runs as its command.
  asked = ui.ask('[fable] > ')
  await new Promise((r) => setImmediate(r))
  input.emit('data', '\x1b[C ')
  assert.equal(await asked, '/add a.mjs')
  assert.match(seen(), /Liitetty seuraavaan viestiin: a\.mjs/)
  asked = ui.ask('[fable] > ')
  input.emit('data', '\x1b[C\x1b[B\r')
  assert.equal(await asked, '/new')
  // A file opens beside the conversation.
  asked = ui.ask('[fable] > ')
  await new Promise((r) => setImmediate(r))
  input.emit('data', '\x1b[D\r')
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
test('the message field moves its cursor, edits in place and brings earlier lines back', () => {
  let [s] = run(start(), { text: 'hei maailma' }, 'home', 'right', 'right', 'right', { text: ' sinä' }, 'left', 'backspace', 'delete')
  assert.deepEqual([s.input, s.cur], ['hei si maailma', 6])
  assert.match(frame(s, 80, 12).at(-2), /si\x1b\[0m\x1b\[7m \x1b\[0mmaailma/)
  let effect
  ;[s, effect] = run(s, 'end', 'enter')
  assert.deepEqual([effect, s.input, s.cur, s.past], [{ do: 'submit', text: 'hei si maailma' }, '', 0, ['hei si maailma']])
  ;[s] = run(s, { text: 'toinen' }, 'enter', 'enter', 'up')
  assert.deepEqual([s.input, s.past.length], ['toinen', 2])
  ;[s] = run(s, 'up', 'up')
  assert.equal(s.input, 'hei si maailma')
  ;[s] = run(s, 'down', 'down')
  assert.deepEqual([s.input, s.pick], ['', null])
})
test('a yes-or-no question takes exactly one key, and the menu of actions runs a command or starts one in the message field', () => {
  const q = { ...start(), confirm: true, prompt: 'Tallenna kirjoittamalla kyllä > ' }
  assert.deepEqual(press(q, { text: 'K' })[1], { do: 'submit', text: 'kyllä' })
  assert.deepEqual(press(q, { text: 'e' })[1], { do: 'submit', text: 'ei' })
  assert.deepEqual(press(q, 'esc')[1], { do: 'submit', text: 'ei' })
  for (const key of ['enter', 'tab', { text: 'x' }, { text: ' ' }]) assert.deepEqual(press(q, key), [q])
  assert.match(plain(frame(q, 80, 12).at(-2)), /^Tallenna\?   \[K\] Kyllä   \[E\] Ei/)
  let s = { ...start(), focus: 'side', tab: 'actions' }
  assert.deepEqual(rows(s).map((r) => r.label), actions.map((a) => a.label))
  assert.ok(actions.every((a) => a.text.startsWith('/') && !!a.run === !a.text.endsWith(' ')))
  assert.deepEqual(press(s, 'enter')[1], { do: 'command', text: '/home' })
  const at = actions.findIndex((a) => a.text === '/delegate ')
  let effect
  ;[s, effect] = press({ ...s, at }, 'enter')
  assert.deepEqual([effect, s.input, s.cur, s.focus], [undefined, '/delegate ', 10, 'input'])
  // The space bar attaches a file, not a folder, and elsewhere it is an ordinary space.
  const files = { ...start(), focus: 'side', tab: 'files', files: ['src/a.mjs', 'b.mjs'] }
  assert.deepEqual(press({ ...files, at: 1 }, { text: ' ' })[1], { do: 'attach', name: 'b.mjs' })
  assert.deepEqual([press(files, { text: ' ' })[1], press(files, { text: ' ' })[0].input], [undefined, ' '])
  assert.deepEqual(['right', 'right', 'right', 'left'].map((k) => (s = press({ ...s, focus: 'side' }, k)[0]).tab), ['chats', 'files', 'actions', 'files'])
})
test('a message keeps its shape: headings, lists, bold, code and quotes are read once for the terminal and the browser', () => {
  const text = '# Otsikko\n\n\nTeksti **tärkeä** ja `koodi.mjs` tässä.\n- eka kohta joka on pitkä\n  - sisempi\n2. toinen\n> lainaus\n---\n```js\nconst a = 1\n```\nloppu **kesken'
  assert.deepEqual(blocks(text).map((b) => b.type), ['heading', 'gap', 'para', 'item', 'item', 'item', 'quote', 'rule', 'code', 'para'])
  assert.deepEqual(blocks(text).filter((b) => b.type === 'item').map((b) => [b.depth, b.mark, b.text]), [[0, '•', 'eka kohta joka on pitkä'], [1, '•', 'sisempi'], [0, '2.', 'toinen']])
  assert.deepEqual(blocks('~~~\nx\n  y'), [{ type: 'code', lines: ['x', '  y'] }])
  assert.deepEqual(spans('a **b** `c **d**` e'), [{ text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c **d**', code: true }, { text: ' e' }])
  assert.deepEqual(spans('loppu **kesken ja `auki'), [{ text: 'loppu **kesken ja `auki' }])
  const lines = prose(text, 16)
  const words = lines.map((l) => l.map((x) => x[1]).join(''))
  assert.deepEqual(words, ['Otsikko', '', 'Teksti tärkeä ja', 'koodi.mjs tässä.', '• eka kohta joka', '  on pitkä', '  • sisempi', '2. toinen', '│ lainaus', '─'.repeat(16), '  const a = 1', 'loppu **kesken'])
  assert.ok(words.every((w) => width(w) <= 16))
  assert.deepEqual([lines[0][0][0], lines[2].find((x) => x[1] === 'tärkeä')[0], lines[3][0][0], lines[10][1][0]], ['h', 'b', 'c', 'c'])
  // In the conversation a message has its writer and number on a line of its own, and no marks of the notation.
  const shown = frame({ ...start(), log: [{ kind: 'assistant', who: 'fable', n: 2, text }, '− vanha\n+ uusi\nVirhe: ei käy'] }, 80, 30)
  const all = shown.map(plain).join('\n')
  assert.match(all, /● fable · 2/)
  assert.doesNotMatch(all, /\*\*tärkeä|`koodi|^# /m)
  assert.ok(shown.some((l) => l.includes('\x1b[1;36m● fable')) && shown.some((l) => l.includes('\x1b[31m− vanha')) && shown.some((l) => l.includes('\x1b[32m+ uusi')) && shown.some((l) => l.includes('\x1b[1;31mVirhe: ei käy')))
})
test('wide characters and emoji take two columns, joining marks none, and the screen keeps its width with them', () => {
  assert.deepEqual([width('abc'), width('日本語'), width('🙂'), width('e\u0301'), width('👍🏽')], [3, 6, 2, 1, 2])
  assert.deepEqual(wrap('日本語のテキスト', 6), ['日本語', 'のテキ', 'スト'])
  const s = { ...start(), bar: '日本語 🙂', input: '漢字🙂'.repeat(30), cur: 90, chats: [{ id: 1, title: '会議のメモ 🙂 '.repeat(8) }], log: ['混在 text 🙂 '.repeat(30), { kind: 'user', text: '**太字** と `コード` '.repeat(12) }] }
  for (const cols of [100, 61, 33]) for (const focus of ['input', 'side']) for (const row of frame({ ...s, focus }, cols, 14)) assert.equal(width(plain(row)), cols, plain(row))
})
