// The full-screen terminal view as pure functions: raw input to keys, a key to the next state, and a
// state to the lines of the screen. Nothing here reads, writes or calls the engine.
const reverse = (s) => '\x1b[7m' + s + '\x1b[0m'
/** Text that cannot move the cursor or change the terminal. */
export const clean = (s) =>
  String(s)
    .replace(/\t/g, '  ')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '�')
/** A drawn line without its highlighting. */
export const plain = (line) => line.replace(/\x1b\[[0-9;]*m/g, '')
// Exactly n columns: cut with an ellipsis or filled with spaces.
const fit = (s, n) => {
  const a = Array.from(s)
  if (n <= 0) return ''
  return a.length > n ? a.slice(0, n - 1).join('') + '…' : s + ' '.repeat(n - a.length)
}
/** Lines of at most n columns, broken at a space where there is one. */
export function wrap(text, n) {
  const out = []
  for (const para of clean(text).split('\n')) {
    let rest = Array.from(para)
    while (rest.length > n) {
      let at = rest.lastIndexOf(' ', n)
      if (at <= 0) at = n
      out.push(rest.slice(0, at).join(''))
      rest = rest.slice(rest[at] === ' ' ? at + 1 : at)
    }
    out.push(rest.join(''))
  }
  return out
}
const named = {
  '\r': 'enter',
  '\n': 'enter',
  '\t': 'tab',
  '\x7f': 'backspace',
  '\b': 'backspace',
  '\x03': 'ctrl-c',
  '\x1b[A': 'up',
  '\x1b[B': 'down',
  '\x1b[C': 'right',
  '\x1b[D': 'left',
  '\x1bOA': 'up',
  '\x1bOB': 'down',
  '\x1bOC': 'right',
  '\x1bOD': 'left',
  '\x1b[5~': 'pgup',
  '\x1b[6~': 'pgdn',
  '\x1b[H': 'home',
  '\x1b[F': 'end',
  '\x1b[1~': 'home',
  '\x1b[4~': 'end',
  '\x1b[Z': 'backtab',
}
/** Raw terminal input as keys: a name for a control key, { text } for what was typed. An unknown sequence is dropped. */
export function keys(raw) {
  const out = []
  let i = 0,
    text = ''
  const flush = () => {
    if (text) out.push({ text })
    text = ''
  }
  while (i < raw.length) {
    const seq = /^\x1b(?:\[[0-9;]*[A-Za-z~]|O[A-Za-z])/.exec(raw.slice(i))?.[0]
    const ch = String.fromCodePoint(raw.codePointAt(i))
    if (seq) {
      flush()
      if (named[seq]) out.push(named[seq])
      i += seq.length
    } else if (ch === '\x1b') {
      flush()
      out.push('esc')
      i += 1
    } else if (ch < ' ' || ch === '\x7f') {
      flush()
      if (named[ch]) out.push(named[ch])
      i += 1
    } else {
      text += ch
      i += ch.length
    }
  }
  flush()
  return out
}
export const start = () => ({
  focus: 'input',
  tab: 'chats',
  chats: [],
  files: [],
  dir: '',
  at: 0,
  log: [],
  back: 0,
  input: '',
  prompt: '> ',
  view: null,
  bar: '',
  note: '',
  open: undefined,
})
/** The folders and files directly inside dir ('' or 'a/b/'), folders first, from a flat list of project files. */
export function entries(files, dir) {
  const dirs = new Set(),
    own = []
  for (const f of files) {
    if (!f.startsWith(dir)) continue
    const rest = f.slice(dir.length),
      cut = rest.indexOf('/')
    if (cut < 0) own.push(rest)
    else dirs.add(rest.slice(0, cut))
  }
  return [...[...dirs].sort().map((name) => ({ name, dir: true, path: dir + name + '/' })), ...own.sort().map((name) => ({ name, dir: false, path: dir + name }))]
}
/** What the side pane lists now. */
export const rows = (s) =>
  s.tab === 'chats'
    ? s.chats.map((c) => ({ label: (c.id === s.open ? '• ' : '') + (c.title || 'Nimetön'), chat: c.id }))
    : [...(s.dir ? [{ label: '..', up: true }] : []), ...entries(s.files, s.dir).map((e) => ({ label: e.name + (e.dir ? '/' : ''), ...e }))]
const parent = (dir) => dir.replace(/[^/]+\/$/, '')
// Sizes of the panes for a screen. A narrow screen shows one pane at a time.
const layout = (s, cols, rows_) => {
  cols = Math.max(20, cols)
  rows_ = Math.max(6, rows_)
  const wide = cols >= 60
  const left = wide ? Math.min(36, Math.max(22, Math.floor(cols * 0.3))) : s.focus === 'side' ? cols : 0
  const right = wide ? cols - left - 1 : cols - left
  return { cols, rows: rows_, wide, left, right, body: rows_ - 3 }
}
const content = (s, width) => (s.view ? s.view.lines : s.log.flatMap((t) => wrap(t, Math.max(1, width))))
/** The state after one key, and what the key asks of the outside: [state, effect]. */
export function press(s, key, cols = 80, rows_ = 24) {
  const g = layout(s, cols, rows_)
  const height = g.body - 1
  const most = Math.max(0, content(s, g.right || g.cols).length - height)
  // The file view counts from its top, the conversation from its end.
  const scroll = (by) => (s.view ? { ...s, view: { ...s.view, top: Math.min(most, Math.max(0, s.view.top - by)) } } : { ...s, back: Math.min(most, Math.max(0, s.back + by)) })
  if (key === 'ctrl-c') return [s, { do: 'quit' }]
  if (typeof key === 'object') return [{ ...s, focus: 'input', input: s.input + key.text, note: '' }]
  const order = ['input', 'side', 'main']
  if (key === 'tab' || key === 'backtab') return [{ ...s, focus: order[(order.indexOf(s.focus) + (key === 'tab' ? 1 : 2)) % 3], note: '' }]
  if (key === 'esc') return [s.view ? { ...s, view: null, focus: s.focus === 'main' ? 'side' : s.focus } : { ...s, focus: 'input' }]
  if (key === 'pgup') return [scroll(height)]
  if (key === 'pgdn') return [scroll(-height)]
  if (s.focus === 'input') {
    if (key === 'backspace') return [{ ...s, input: Array.from(s.input).slice(0, -1).join('') }]
    if (key === 'enter') return [{ ...s, input: '', back: 0 }, { do: 'submit', text: s.input }]
    if (key === 'up') return [scroll(1)]
    if (key === 'down') return [scroll(-1)]
    return [s]
  }
  if (s.focus === 'main') {
    if (key === 'up') return [scroll(1)]
    if (key === 'down') return [scroll(-1)]
    if (key === 'home') return [scroll(most)]
    if (key === 'end') return [scroll(-most)]
    return [s]
  }
  const list = rows(s)
  if (key === 'up') return [{ ...s, at: Math.max(0, s.at - 1) }]
  if (key === 'down') return [{ ...s, at: Math.min(Math.max(0, list.length - 1), s.at + 1) }]
  if (key === 'home') return [{ ...s, at: 0 }]
  if (key === 'end') return [{ ...s, at: Math.max(0, list.length - 1) }]
  if (key === 'left' || key === 'right') return [{ ...s, tab: s.tab === 'chats' ? 'files' : 'chats', at: 0 }]
  if (key === 'backspace' && s.tab === 'files' && s.dir) return [{ ...s, dir: parent(s.dir), at: 0 }]
  if (key === 'enter') {
    const row = list[s.at]
    if (!row) return [s]
    if (row.chat !== undefined) return [s, { do: 'open', id: row.chat }]
    if (row.up) return [{ ...s, dir: parent(s.dir), at: 0 }]
    if (row.dir) return [{ ...s, dir: row.path, at: 0 }]
    return [s, { do: 'read', name: row.path }]
  }
  return [s]
}
const hints = {
  input: 'Enter: lähetä · Tab: listat · PgUp/PgDn: vieritä · /help · Ctrl-C: lopeta',
  side: '↑↓: liiku · Enter: avaa · ←→: vaihda listaa · ⌫: ylempi kansio · Tab: seuraava',
  main: '↑↓ PgUp/PgDn: vieritä · Esc: sulje tiedosto · Tab: seuraava · Ctrl-C: lopeta',
}
/** The whole screen: exactly `rows` lines, each exactly `cols` columns wide when its highlighting is removed. */
export function frame(s, cols = 80, rows_ = 24) {
  const g = layout(s, cols, rows_)
  const out = [reverse(fit(' Fxtive' + (s.bar ? ' · ' + clean(s.bar) : ''), g.cols))]
  const side = []
  if (g.left) {
    const tab = (id, label) => (s.tab === id ? '[' + label + ']' : ' ' + label + ' ')
    side.push(fit(tab('chats', 'Keskustelut') + tab('files', 'Tiedostot'), g.left))
    const list = rows(s)
    side.push(fit(s.tab === 'files' ? ' /' + clean(s.dir) : ' ' + list.length + ' kpl', g.left))
    const room = g.body - 2
    const first = Math.min(Math.max(0, s.at - Math.floor(room / 2)), Math.max(0, list.length - room))
    for (let i = first; i < first + room; i++) {
      const row = list[i]
      const text = fit(row ? (i === s.at ? '▸ ' : '  ') + clean(row.label) : '', g.left)
      side.push(row && i === s.at && s.focus === 'side' ? reverse(text) : text)
    }
  }
  const main = []
  if (g.right) {
    const all = content(s, g.right),
      height = g.body - 1
    const most = Math.max(0, all.length - height)
    const top = s.view ? Math.min(most, s.view.top) : most - Math.min(most, s.back)
    const title = s.view ? 'Tiedosto ' + clean(s.view.name) + ' · rivit ' + (top + 1) + '–' + Math.min(all.length, top + height) + '/' + all.length + ' · Esc sulkee' : 'Keskustelu' + (top < most ? ' · vieritetty, PgDn palaa loppuun' : '')
    main.push(s.focus === 'main' ? reverse(fit(' ' + title, g.right)) : fit(' ' + title, g.right))
    const digits = String(all.length).length
    for (let i = top; i < top + height; i++) main.push(fit(i < all.length ? (s.view ? String(i + 1).padStart(digits) + ' ' + clean(all[i]) : all[i]) : '', g.right))
  }
  for (let i = 0; i < g.body; i++) out.push((side[i] || '') + (g.wide ? '│' : '') + (main[i] || ''))
  // The end of a long line stays in sight, where the typing happens.
  const typed = Array.from(clean(s.prompt) + clean(s.input)),
    room = g.cols - 1
  const shown = typed.length > room ? '…' + typed.slice(typed.length - room + 1).join('') : typed.join('')
  out.push(shown + (s.focus === 'input' ? reverse(' ') : ' ') + ' '.repeat(room - Array.from(shown).length))
  out.push(fit(s.note ? clean(s.note) : hints[s.focus], g.cols))
  return out
}
