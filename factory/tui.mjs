// The full-screen terminal view as pure functions: raw input to keys, a key to the next state, and a
// state to the lines of the screen. Nothing here reads, writes or calls the engine.
import { blocks, spans } from './web/prose.mjs'
const reverse = (s) => '\x1b[7m' + s + '\x1b[0m'
// The few looks a piece of text can have, as terminal attributes.
const looks = { b: '1', c: '36', h: '1;4', d: '2', q: '3;2', user: '1;32', assistant: '1;36', error: '1;31', note: '1;33', pending: '1;33', bar: '1;97;44', key: '1', add: '32', cut: '31' }
const paint = (look, text) => (look && looks[look] ? '\x1b[' + looks[look] + 'm' + text + '\x1b[0m' : text)
/** Text that cannot move the cursor or change the terminal. */
export const clean = (s) =>
  String(s)
    .replace(/\t/g, '  ')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '�')
/** A drawn line without its highlighting. */
export const plain = (line) => line.replace(/\x1b\[[0-9;]*m/g, '')
// Columns a character takes: two for East Asian wide characters and emoji, none for marks that join the one before.
const cell = (ch) => {
  const cp = ch.codePointAt(0)
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x1f3fb && cp <= 0x1f3ff)) return 0
  return cp >= 0x1100 && (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd)) ? 2 : 1
}
/** The columns a text takes on the screen. */
export const width = (s) => Array.from(s).reduce((n, ch) => n + cell(ch), 0)
// As many whole characters from the start as fit in n columns: [how many, columns used].
const take = (chars, n) => {
  let k = 0,
    used = 0
  while (k < chars.length && used + cell(chars[k]) <= n) used += cell(chars[k++])
  return [k, used]
}
// Exactly n columns: cut with an ellipsis or filled with spaces.
const fit = (s, n) => {
  if (n <= 0) return ''
  const total = width(s)
  if (total <= n) return s + ' '.repeat(n - total)
  const a = Array.from(s),
    [k, used] = take(a, n - 1)
  return a.slice(0, k).join('') + '…' + ' '.repeat(n - 1 - used)
}
// A drawn line is plain text or a list of [look, text] runs. Exactly n columns either way.
const line = (runs, n) => {
  if (typeof runs === 'string') return fit(runs, n)
  let used = 0,
    out = ''
  for (const [look, text] of runs) {
    const a = Array.from(clean(text)),
      size = width(a.join(''))
    if (used + size > n) {
      const [k, got] = take(a, Math.max(0, n - used - 1))
      out += paint(look, a.slice(0, k).join('')) + (n > used + got ? '…' : '')
      used += got + (n > used + got ? 1 : 0)
      break
    }
    out += paint(look, a.join(''))
    used += size
  }
  return out + ' '.repeat(Math.max(0, n - used))
}
// Runs flowed into lines of at most n columns. The first line starts with `first`, the others with `rest`.
const flow = (runs, n, first = '', rest = first) => {
  const out = []
  let now = first ? [['d', first]] : [],
    used = width(first),
    filled = false,
    wrapped = false
  const turn = () => {
    while (now.length && now.at(-1)[1].trim() === '' && now.at(-1)[1] !== first && now.at(-1)[1] !== rest) now.pop()
    out.push(now)
    now = rest ? [['', rest]] : []
    used = width(rest)
    filled = false
    wrapped = true
  }
  for (const [look, text] of runs)
    for (const word of clean(text).split(/( +)/)) {
      if (!word) continue
      if (word.trim() === '') {
        // Spaces are kept where the writer put them, except where a line was broken.
        if ((filled || !wrapped) && used + word.length <= n) {
          now.push([look, word])
          used += word.length
          filled = true
        }
        continue
      }
      let a = Array.from(word)
      if (filled && used + width(word) > n) turn()
      // A word longer than the line is cut where the line ends.
      while (width(a.join('')) > n - used) {
        let [k, got] = take(a, n - used)
        if (!k) {
          if (filled) {
            turn()
            continue
          }
          k = 1
          got = cell(a[0])
        }
        now.push([look, a.slice(0, k).join('')])
        used += got
        a = a.slice(k)
        turn()
      }
      if (a.length) {
        now.push([look, a.join('')])
        used += width(a.join(''))
        filled = true
      }
    }
  out.push(now)
  return out
}
/** Lines of at most n columns, broken at a space where there is one. */
export function wrap(text, n) {
  return clean(text)
    .split('\n')
    .flatMap((para) => flow([['', para]], n).map((l) => l.map((x) => x[1]).join('')))
}
/** A written message as drawn lines: headings, lists, quotes and code keep their shape at any width. */
export function prose(text, n) {
  const out = []
  const runs = (t, base = '') => spans(t).map((x) => [x.code ? 'c' : x.bold ? 'b' : base, x.text])
  for (const b of blocks(text)) {
    if (b.type === 'gap') out.push([])
    else if (b.type === 'heading') out.push(...flow([['h', spans(b.text).map((x) => x.text).join('')]], n))
    else if (b.type === 'rule') out.push([['d', '─'.repeat(Math.min(n, 40))]])
    else if (b.type === 'item') out.push(...flow(runs(b.text), n, '  '.repeat(b.depth) + b.mark + ' ', '  '.repeat(b.depth) + ' '.repeat(b.mark.length + 1)))
    else if (b.type === 'quote') out.push(...flow(runs(b.text, 'q'), n, '│ ', '│ '))
    else if (b.type === 'code')
      for (const row of b.lines) {
        let a = Array.from(clean(row)),
          again = false
        do {
          const [k] = take(a, Math.max(1, n - 2))
          out.push([['d', again ? '↪ ' : '  '], ['c', a.slice(0, Math.max(1, k)).join('')]])
          a = a.slice(Math.max(1, k))
          again = true
        } while (a.length)
      }
    else out.push(...flow(runs(b.text), n))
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
  '\x1b[3~': 'delete',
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
    const seq = /^\x1b(?:\[<\d+;\d+;\d+[Mm]|\[[0-9;]*[A-Za-z~]|O[A-Za-z])/.exec(raw.slice(i))?.[0]
    // A mouse report: the button, then the column and the row counted from one. Only a press and the wheel matter.
    const mouse = seq && /^\x1b\[<(\d+);(\d+);(\d+)(M|m)$/.exec(seq)
    const ch = String.fromCodePoint(raw.codePointAt(i))
    if (seq) {
      flush()
      if (mouse) {
        const b = Number(mouse[1])
        if (mouse[4] === 'M' && (b === 0 || b === 64 || b === 65)) out.push({ mouse: b === 0 ? 'press' : b === 64 ? 'up' : 'down', x: Number(mouse[2]), y: Number(mouse[3]) })
      } else if (named[seq]) out.push(named[seq])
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
// What a person most often does, in plain words. A row that needs more words puts its start in the message field.
export const actions = [
  { label: 'Aloitusnäkymä: mitä seuraavaksi', text: '/home', run: true },
  { label: 'Projekti: ominaisuudet ja suunnitelma', text: '/plan', run: true },
  { label: 'Kirjaa idea…', text: '/idea ' },
  { label: 'Seuraavaksi-lista', text: '/next', run: true },
  { label: 'Uusi keskustelu', text: '/new', run: true },
  { label: 'Aja projektin testit', text: '/verify', run: true },
  { label: 'Katselmoi ja yhdistä muutokset päähaaraan', text: '/land', run: true },
  { label: 'Näytä muutokset Git-haarana', text: '/branch', run: true },
  { label: 'Kommentoi agentin ehdotusta…', text: '/review ' },
  { label: 'Lähetä kommentit agentille', text: '/review send', run: true },
  { label: 'Anna työ agentille…', text: '/delegate ' },
  { label: 'Vaatimusten tila', text: '/req', run: true },
  { label: 'Projektin tilanne', text: '/status', run: true },
  { label: 'Viestit numeroineen', text: '/log', run: true },
  { label: 'Vaihda mallia…', text: '/model ' },
  { label: 'Kaikki komennot', text: '/help', run: true },
]
const tabs = ['chats', 'files', 'actions'],
  titles = { chats: 'Keskustelut', files: 'Tiedostot', actions: 'Toiminnot' }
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
  cur: 0,
  past: [],
  pick: null,
  prompt: '> ',
  confirm: false,
  menu: null,
  color: true,
  view: null,
  bar: '',
  limits: '',
  busy: null,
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
    : s.tab === 'actions'
      ? actions.map((a) => ({ label: a.label, action: a }))
      : [...(s.dir ? [{ label: '..', up: true }] : []), ...entries(s.files, s.dir).map((e) => ({ label: e.name + (e.dir ? '/' : ''), ...e }))]
const parent = (dir) => dir.replace(/[^/]+\/$/, '')
// Sizes of the panes for a screen. A narrow screen shows one pane at a time.
const layout = (s, cols, rows_) => {
  cols = Math.max(20, cols)
  rows_ = Math.max(6, rows_)
  const wide = cols >= 60
  const left = wide ? Math.min(40, Math.max(24, Math.floor(cols * 0.3))) : s.focus === 'side' && !s.menu ? cols : 0
  const right = wide ? cols - left - 1 : cols - left
  return { cols, rows: rows_, wide, left, right, body: rows_ - 3 }
}
// Text is easiest to read in lines of moderate length, however wide the terminal is.
const readable = (width_) => Math.max(1, Math.min(width_, 100))
const who = { user: 'Sinä', assistant: 'Malli', error: 'Virhe', note: 'Muistiinpano', pending: 'Kesken' }
// A plain line of output keeps its words. A removed and an added line of a change, and an error, get a colour.
const tone = (text) => (/^[−-] ?\S/.test(text) && !/^- /.test(text) ? 'cut' : /^\+/.test(text) ? 'add' : /^Virhe:/.test(text) ? 'error' : '')
const content = (s, width_) =>
  s.view
    ? s.view.lines
    : s.log.flatMap((t) =>
        typeof t === 'string'
          ? t.split('\n').flatMap((row) => wrap(row, readable(width_ - 1)).map((l) => (tone(row) ? [[tone(row), l]] : l)))
          : [[], [[looks[t.kind] ? t.kind : 'note', '● ' + (t.who || who[t.kind] || t.kind)], ['d', (t.n ? ' · ' + t.n : '') + (t.pinned ? ' · ★' : '')]], ...prose(t.text, readable(width_ - 1) - 2).map((l) => [['', '  '], ...l])],
      )
// The message field with the typed text changed, the cursor after the change.
const typed = (s, chars, cur) => ({ ...s, input: chars.join(''), cur, pick: null, note: '' })
/** The state after one key, and what the key asks of the outside: [state, effect]. */
export function press(s, key, cols = 80, rows_ = 24) {
  const g = layout(s, cols, rows_)
  const height = g.body - 1
  const most = Math.max(0, content(s, g.right || g.cols).length - height)
  // The file view counts from its top, the conversation from its end.
  const scroll = (by) => (s.view ? { ...s, view: { ...s.view, top: Math.min(most, Math.max(0, s.view.top - by)) } } : { ...s, back: Math.min(most, Math.max(0, s.back + by)) })
  if (key === 'ctrl-c') return [s, { do: 'quit' }]
  if (key === 'pgup') return [scroll(height)]
  if (key === 'pgdn') return [scroll(-height)]
  // The wheel scrolls what is read. A press chooses the pane, and in the lists the row: a second press on it opens it.
  if (key?.mouse) {
    if (key.mouse !== 'press') return [scroll(key.mouse === 'up' ? 3 : -3)]
    if (s.menu || s.confirm) return [s]
    if (key.y >= g.rows - 1) return [{ ...s, focus: 'input' }]
    if (key.y < 2 || key.y > g.body + 1) return [s]
    if (!g.left || key.x > g.left) return [{ ...s, focus: 'main' }]
    if (key.y === 2) return [{ ...s, focus: 'side', tab: tabs[(tabs.indexOf(s.tab) + 1) % 3], at: 0 }]
    const list = rows(s),
      room = g.body - 2
    const at = Math.min(Math.max(0, s.at - Math.floor(room / 2)), Math.max(0, list.length - room)) + key.y - 4
    if (key.y < 4 || !list[at]) return [{ ...s, focus: 'side' }]
    return at === s.at && s.focus === 'side' ? press(s, 'enter', cols, rows_) : [{ ...s, focus: 'side', at }]
  }
  // A question with named answers is a menu: the arrows or a number choose, Enter takes, Esc leaves it.
  if (s.menu) {
    const options = s.menu.options
    const pick = (i) => {
      const o = options[i]
      // An answer that needs more words continues in the message field, under the same question.
      if (o.fill) return [{ ...typed(s, Array.from(o.value), Array.from(o.value).length), menu: null, focus: 'input', prompt: s.menu.title + ' > ' }]
      return [{ ...s, menu: null }, { do: 'submit', text: o.value, shown: o.label }]
    }
    if (key === 'up') return [{ ...s, menu: { ...s.menu, at: Math.max(0, s.menu.at - 1) } }]
    if (key === 'down') return [{ ...s, menu: { ...s.menu, at: Math.min(options.length - 1, s.menu.at + 1) } }]
    if (key === 'enter') return pick(s.menu.at)
    if (key === 'esc') return [{ ...s, menu: null }, { do: 'submit', text: '', shown: 'Peruttu' }]
    if (typeof key === 'object' && /^[1-9]$/.test(key.text) && Number(key.text) <= options.length) return pick(Number(key.text) - 1)
    return [s]
  }
  // A yes-or-no question takes one key. Nothing else can answer it by accident, Enter included.
  if (s.confirm) {
    const ch = typeof key === 'object' ? key.text[0].toLowerCase() : key === 'esc' ? 'e' : ''
    if ('kyj'.includes(ch) && ch) return [{ ...s, confirm: false }, { do: 'submit', text: 'kyllä' }]
    if ('en'.includes(ch) && ch) return [{ ...s, confirm: false }, { do: 'submit', text: 'ei' }]
    return [s]
  }
  const row = s.focus === 'side' ? rows(s)[s.at] : undefined
  // In the file list the space bar attaches the file to the next message.
  if (typeof key === 'object' && key.text === ' ' && row && row.path && !row.dir) return [s, { do: 'attach', name: row.path }]
  if (typeof key === 'object') {
    const a = Array.from(s.input),
      add = Array.from(key.text)
    return [{ ...typed(s, [...a.slice(0, s.cur), ...add, ...a.slice(s.cur)], s.cur + add.length), focus: 'input' }]
  }
  const order = ['input', 'side', 'main']
  if (key === 'tab' || key === 'backtab') return [{ ...s, focus: order[(order.indexOf(s.focus) + (key === 'tab' ? 1 : 2)) % 3], note: '' }]
  if (key === 'esc') return [s.view ? { ...s, view: null, focus: s.focus === 'main' ? 'side' : s.focus } : { ...s, focus: 'input' }]
  if (s.focus === 'input') {
    const a = Array.from(s.input)
    if (key === 'backspace') return [s.cur ? typed(s, [...a.slice(0, s.cur - 1), ...a.slice(s.cur)], s.cur - 1) : s]
    if (key === 'delete') return [typed(s, [...a.slice(0, s.cur), ...a.slice(s.cur + 1)], s.cur)]
    if (key === 'left') return [{ ...s, cur: Math.max(0, s.cur - 1) }]
    if (key === 'right') return [{ ...s, cur: Math.min(a.length, s.cur + 1) }]
    if (key === 'home') return [{ ...s, cur: 0 }]
    if (key === 'end') return [{ ...s, cur: a.length }]
    if (key === 'enter') return [{ ...s, input: '', cur: 0, pick: null, back: 0, past: s.input.trim() && s.past.at(-1) !== s.input ? [...s.past, s.input].slice(-100) : s.past }, { do: 'submit', text: s.input }]
    // Earlier lines come back with the arrows, newest first.
    if (key === 'up' || key === 'down') {
      const at = key === 'up' ? (s.pick === null ? s.past.length - 1 : Math.max(0, s.pick - 1)) : s.pick === null ? null : s.pick + 1 >= s.past.length ? null : s.pick + 1
      if (key === 'up' && !s.past.length) return [s]
      const text = at === null ? '' : s.past[at]
      return [{ ...s, input: text, cur: Array.from(text).length, pick: at }]
    }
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
  if (key === 'left' || key === 'right') return [{ ...s, tab: tabs[(tabs.indexOf(s.tab) + (key === 'right' ? 1 : 2)) % 3], at: 0 }]
  if (key === 'backspace' && s.tab === 'files' && s.dir) return [{ ...s, dir: parent(s.dir), at: 0 }]
  if (key === 'enter') {
    if (!row) return [s]
    if (row.chat !== undefined) return [s, { do: 'open', id: row.chat }]
    // An action that is complete runs. One that needs more words waits for them in the message field.
    if (row.action) return row.action.run ? [s, { do: 'command', text: row.action.text }] : [{ ...typed(s, Array.from(row.action.text), Array.from(row.action.text).length), focus: 'input' }]
    if (row.up) return [{ ...s, dir: parent(s.dir), at: 0 }]
    if (row.dir) return [{ ...s, dir: row.path, at: 0 }]
    return [s, { do: 'read', name: row.path }]
  }
  return [s]
}
const hints = {
  input: 'Enter: lähetä · Tab: keskustelut, tiedostot ja toiminnot · ↑↓: aiemmat rivit · PgUp/PgDn: vieritä · Ctrl-C: lopeta',
  side: '↑↓: liiku · Enter: avaa · ←→: vaihda listaa · Tab: seuraava ruutu',
  files: '↑↓: liiku · Enter: avaa · Välilyönti: liitä viestiin · Askelpalautin: ylempi kansio · ←→: vaihda listaa',
  main: '↑↓ PgUp/PgDn: vieritä · Esc: sulje tiedosto · Tab: seuraava ruutu · Ctrl-C: lopeta',
  confirm: 'K: kyllä · E tai Esc: ei · PgUp/PgDn: vieritä ja lue ennen kuin vastaat',
  menu: '↑↓: valitse · Enter tai numero: ota · Esc: peru · PgUp/PgDn: vieritä ja lue ennen kuin vastaat',
}
// Without colour only weight, underline and reverse are left, so the cursor and the selection stay visible.
const colourless = (text) => text.replace(/\x1b\[([0-9;]*)m/g, (_, codes) => '\x1b[' + codes.split(';').filter((c) => ['0', '1', '2', '3', '4', '7'].includes(c)).join(';') + 'm')
/** The whole screen: exactly `rows` lines, each exactly `cols` columns wide when its highlighting is removed. */
export function frame(s, cols = 80, rows_ = 24) {
  const out = draw(s, cols, rows_)
  return s.color === false ? out.map(colourless) : out
}
function draw(s, cols, rows_) {
  const g = layout(s, cols, rows_)
  // The top bar: where we are on the left, the latest limits on the right when there is room.
  const where = ' Fxtive' + (s.bar ? ' · ' + clean(s.bar) : ''),
    limits = clean(s.limits || '')
  const gap = g.cols - width(where) - width(limits) - 1
  const out = [paint('bar', fit(gap >= 2 && limits ? where + ' '.repeat(gap) + limits + ' ' : where, g.cols))]
  const side = []
  if (g.left) {
    side.push(paint(s.focus === 'side' ? 'b' : 'd', fit('◂ [' + titles[s.tab] + '] ▸', g.left)))
    const list = rows(s)
    side.push(paint('d', fit(s.tab === 'files' ? ' /' + clean(s.dir) : s.tab === 'chats' ? ' ' + list.length + ' kpl' : ' Enter tekee valitun', g.left)))
    const room = g.body - 2
    const first = Math.min(Math.max(0, s.at - Math.floor(room / 2)), Math.max(0, list.length - room))
    for (let i = first; i < first + room; i++) {
      const row = list[i]
      const text = fit(row ? (i === s.at ? '▸ ' : '  ') + clean(row.label) : '', g.left)
      side.push(row && i === s.at ? (s.focus === 'side' ? reverse(text) : text) : row?.dir ? paint('b', text) : text)
    }
  }
  const main = []
  if (g.right) {
    const all = content(s, g.right),
      height = g.body - 1
    const most = Math.max(0, all.length - height)
    const top = s.view ? Math.min(most, s.view.top) : most - Math.min(most, s.back)
    const title = s.view ? 'Tiedosto ' + clean(s.view.name) + ' · rivit ' + (top + 1) + '–' + Math.min(all.length, top + height) + '/' + all.length + ' · Esc sulkee' : 'Keskustelu' + (top < most ? ' · vieritetty, PgDn palaa loppuun' : '')
    main.push(s.focus === 'main' ? reverse(fit(' ' + title, g.right)) : paint('d', fit(' ' + title, g.right)))
    const digits = String(all.length).length
    for (let i = top; i < top + height; i++) main.push(i >= all.length ? fit('', g.right) : s.view ? line([['d', String(i + 1).padStart(digits) + ' '], ['', all[i]]], g.right) : line(typeof all[i] === 'string' ? [['', ' '], ['', all[i]]] : [['', ' '], ...all[i]], g.right))
  }
  if (s.menu && g.right) {
    // The answers lie over the end of the conversation, with as many in sight as fit around the chosen one.
    const options = s.menu.options,
      room = Math.max(1, Math.min(options.length, g.body - 3))
    const first = Math.min(Math.max(0, s.menu.at - Math.floor(room / 2)), options.length - room)
    const box = [paint('d', fit(' ' + '─'.repeat(Math.max(0, g.right - 2)), g.right))]
    for (let i = first; i < first + room; i++) {
      const text = fit(' ' + (i < 9 ? i + 1 : ' ') + '  ' + clean(options[i].label), g.right)
      box.push(i === s.menu.at ? reverse(text) : text)
    }
    main.splice(main.length - box.length, box.length, ...box)
  }
  for (let i = 0; i < g.body; i++) out.push((side[i] || '') + (g.wide ? paint('d', '│') : '') + (main[i] || ''))
  if (s.menu && !s.busy) {
    out.push(paint('note', fit(clean(s.menu.title), g.cols)))
    out.push(paint('d', fit(hints.menu, g.cols)))
    return out
  }
  if (s.confirm && !s.busy) {
    // The question in the person's words, and the two keys that answer it.
    out.push(paint('note', fit(clean(s.prompt).replace(/\s*(?:kirjoittamalla )?kyllä > $/, '').replace(/\?$/, '') + '?   [K] Kyllä   [E] Ei', g.cols)))
    out.push(paint('d', fit(hints.confirm, g.cols)))
    return out
  }
  // While a command runs there is no question to answer: a moving mark and the elapsed time show it.
  const working = s.busy ? '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[s.busy.tick % 10] + ' Työskentelee… ' + s.busy.seconds + ' s' + (s.input ? ' · ' : '') : null
  const lead = Array.from(working ?? clean(s.prompt)),
    text = Array.from(clean(s.input))
  const chars = [...lead, ...text, ' '],
    at = lead.length + Math.min(s.cur, text.length)
  // The cursor is always in sight: a long line shows the part around it.
  let from = 0
  while (width(chars.slice(from, at + 1).join('')) > g.cols - (from ? 1 : 0)) from++
  const [k] = take(chars.slice(from), g.cols - (from ? 1 : 0))
  const shown = chars.slice(from, from + k)
  const before = shown.slice(0, at - from).join(''),
    under = shown[at - from] ?? ' ',
    after = shown.slice(at - from + 1).join('')
  const used = (from ? 1 : 0) + width(before) + width(under) + width(after)
  out.push((from ? '…' : '') + paint(working ? 'note' : 'key', before) + (s.focus === 'input' ? reverse(under) : under) + after + ' '.repeat(Math.max(0, g.cols - used)))
  out.push(s.note ? paint('note', fit(clean(s.note), g.cols)) : paint('d', fit(s.focus === 'side' && s.tab === 'files' ? hints.files : hints[s.focus], g.cols)))
  return out
}
