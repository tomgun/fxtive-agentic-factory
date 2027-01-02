'use strict'
const $ = (id) => document.getElementById(id)
const shapes = {
  plus: 'M12 5v14M5 12h14',
  search: 'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l5 5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  panel: 'M3 4h18v16H3zM14 4v16',
  archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  arrow: 'M12 20V4m-7 7 7-7 7 7',
  folder: 'M2 6v14h20V7H11L9 4H2Z',
  plan: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h3',
  pen: 'M4 16 17 3l4 4L8 20H4zM14 6l4 4',
  check: 'M4 12l5 5L20 6',
  clip: 'M20 11 11 20a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l9-9',
  refresh: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
  settings: 'M4 7h6m4 0h6M4 17h10m4 0h2M10 4v6M16 14v6',
  chat: 'M3 5h18v13H9l-6 4z',
  spark: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  down: 'M12 4v16m-7-7 7 7 7-7',
  cross: 'M6 6l12 12M18 6 6 18',
  fork: 'M5 4v16M5 15c10 0 13-3 13-10m-4 4 4-4 4 4',
}
const icons = () =>
  document.querySelectorAll('i[data-i]:empty').forEach((e) => {
    e.innerHTML =
      '<svg fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="' +
      shapes[e.dataset.i] +
      '"/></svg>'
  })
const el = (tag, text, cls) => {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  if (cls) e.className = cls
  return e
}
function btn(label, fn, cls) {
  const b = el('button', label, cls)
  b.onclick = fn
  return b
}
function option(id, name) {
  return new Option(name, id)
}
const names = {
  manual: 'Käsin',
  fable: 'Fable',
  codex: 'Codex',
  claude: 'Claude · oletusmalli',
  opus: 'Opus',
  web: 'Verkkohaku · Haiku',
  local: 'Paikallinen',
  'vm-fable': 'Fable · VM',
  'vm-claude': 'Claude · VM',
  'vm-codex': 'Codex · VM',
}
// The address carries two different things. A link from the program carries the key once: it is
// kept for this tab and taken out of the address. After that the address says where the person is
// (project, conversation, project view), so a reload returns to the same place. The key is never
// put back there.
const hashed = location.hash.slice(1)
const arrived = /^\/([\w-]{1,64})(?:\/c\/([\w-]{1,64}))?(?:\/plan(?:\/((?:feature|requirement|idea):[\w.-]{1,80}))?)?$/.exec(hashed)
const key = (hashed && !hashed.startsWith('/') ? hashed : '') || sessionStorage.getItem('fx')
if (key) {
  sessionStorage.setItem('fx', key)
  if (!arrived) history.replaceState(null, '', location.pathname)
}
// Where the person is now, written to the address without adding a step to the browser's history.
let planAt = null
let shownWait = ''
let boardTimer
function place() {
  if (!p) return
  history.replaceState(null, '', location.pathname + '#/' + p.id + (c ? '/c/' + c.id : '') + (planAt === null ? '' : '/plan' + (planAt ? '/' + planAt : '')))
}
let conf,
  p,
  c,
  items = [],
  rows = [],
  opened = new Set(),
  chats = [],
  arch = false,
  selected = new Set(),
  timer,
  queryID = 0,
  waiting = false
const drafts = new Map()
// The reader of message text, shared with the terminal. Until it has loaded, text is shown as before.
let prose
import('/prose.mjs').then(
  (m) => {
    prose = m
    if (c) render()
  },
  () => {},
)
// What the person has seen, per conversation: [revision, message count]. Kept in this browser only.
const seenAll = () => {
  try {
    const o = JSON.parse(localStorage.getItem('fx-seen') || '{}')
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {}
  } catch {
    return {}
  }
}
const markSeen = (chat) => {
  const all = seenAll()
  all[chat.id] = [chat.rev, chat.body.length]
  // Only the latest few hundred are remembered.
  const keys = Object.keys(all)
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete all[k]
  localStorage.setItem('fx-seen', JSON.stringify(all))
}
// The first message that is new since the conversation was last open, while it is being looked at.
let freshFrom = null,
  freshFor = null
// Review comments on the agent's open proposal, per conversation, until they are sent as one round.
const reviews = new Map()
let ranges = new Map(),
  historyMode = 'recent',
  budget = 'small'
function limits() {
  const history = el('select'),
    size = el('select'),
    quota = el('input')
  for (const [id, title] of [
    ['none', 'Ei historiaa'],
    ['pinned', 'Vain kiinnitetyt'],
    ['recent', 'Kiinnitetyt + 4 viimeistä (enintään 4 kt)'],
    ['extended', 'Kiinnitetyt + enintään 24 viestiä'],
  ])
    history.add(option(id, title))
  for (const [id, title] of [
    ['small', 'Pieni · 12 kt'],
    ['normal', 'Vakio · 32 kt'],
    ['large', 'Laaja · 96 kt (VM 36 kt)'],
  ])
    size.add(option(id, title))
  history.value = historyMode
  size.value = budget
  quota.type = 'number'
  quota.min = 0
  quota.max = 12
  quota.value = c ? c.quota - c.used : 4
  dialog(
    'Konteksti ja kutsuraja',
    el('b', 'Historia'),
    history,
    el(
      'p',
      'Kiinnitä vain tarvittavat päätökset. Aiemmat tiedostoliitteet ja muutosehdotusten koodilohkot jäävät pois. Pitkä viesti voi katkaista lähihistorian. Kun vaihdat mallia, oletustila välittää vain kiinnitetyt viestit.',
    ),
    el('b', 'Koko syötteen yläraja'),
    size,
    el(
      'p',
      'Historiavalinta ja koko koskevat tätä keskustelua tässä ikkunassa. Tiedostosta voi liittää vain valitut rivit.',
    ),
  )
  if (c) $('body').append(el('b', 'Jäljellä olevat suorat mallikutsut (0–12)'), quota)
  $('body').append(
    el(
      'p',
      'Yksi lähetys, yksi kutsu. Epäonnistuminenkin lasketaan. Oletus on 4 kutsua keskustelua kohden. Käsin-tila ja paikalliset tarkistukset eivät kuluta rajaa. Raja ei mittaa palvelun laskutusta.',
    ),
  )
  action(
    'Tallenna',
    async () => {
      if (c && Number(quota.value) !== c.quota - c.used)
        c = await api('quota', { amount: Number(quota.value) })
      budget = size.value
      historyMode = history.value
      close()
      render()
      hint()
    },
    true,
  )
}
$('limits').onclick = limits

async function api(op, args = {}) {
  const r = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Fxtive': key || '' },
    body: JSON.stringify({ v: 1, op, project: p?.id, id: c?.id, rev: c?.rev, ...args }),
  })
  if (r.status === 403) throw Error('Avaa koko käynnistysosoite terminaalista.')
  const data = await r.json()
  if (!r.ok) throw Error(data.error || 'Pyyntö epäonnistui')
  return data
}
let timerToast
function toast(s) {
  clearTimeout(timerToast)
  if ($('modal').open) {
    $('notice')?.remove()
    const n = el('p', s, 'warning')
    n.id = 'notice'
    $('body').prepend(n)
  } else {
    $('toast').textContent = s
    $('toast').hidden = false
    timerToast = setTimeout(() => ($('toast').hidden = true), 5500)
  }
}
window.addEventListener('unhandledrejection', (e) => {
  e.preventDefault()
  toast(
    e.reason.message === 'Failed to fetch'
      ? 'Yhteys katkesi. Tarkista paikallinen palvelin.'
      : e.reason.message,
  )
})
// The preview has another address than this view: the named remote one when this view was opened remotely.
const previewBase = () => (location.protocol === 'https:' && conf.preview.origin ? conf.preview.origin : 'http://127.0.0.1:' + conf.preview.port)
function dialog(title, ...children) {
  $('heading').textContent = title
  $('body').replaceChildren(...children)
  $('buttons').replaceChildren()
  $('modal').classList.remove('wide', 'review', 'full')
  planAt = null
  clearInterval(boardTimer)
  if (!$('modal').open) $('modal').showModal()
}
const close = () => $('modal').close()
$('modal').addEventListener('close', () => {
  clearInterval(boardTimer)
  planAt = null
  place()
})
$('close').onclick = close
function action(label, fn, primary = false) {
  const b = btn(
    label,
    async () => {
      b.disabled = true
      try {
        await fn()
      } finally {
        b.disabled = false
      }
    },
    primary ? 'primary' : '',
  )
  $('buttons').append(b)
  return b
}
async function copy(text) {
  await navigator.clipboard.writeText(text)
  toast('Kopioitu')
}
function drawer(side) {
  $('left').hidden = innerWidth <= 760 && side !== 'left'
  $('right').hidden = innerWidth <= 1100 && side !== 'right'
  $('shade').hidden = !(
    (side === 'left' && innerWidth <= 760) ||
    (side === 'right' && innerWidth <= 1100)
  )
}
$('shade').onclick = () => drawer()
$('menu').onclick = () => drawer('left')
$('panel').onclick = () => {
  if (innerWidth > 1100) $('right').hidden = !$('right').hidden
  else drawer('right')
}
$('attach').onclick = () => {
  drawer('right')
  $('filter').focus()
}
window.addEventListener('resize', () => drawer())
// One file in the dialog, as it is on disk. Marked parts show a change in its place: lines that
// go are red, lines that come are green. Reading a file is the same read the file tree uses.
function shutReader() {
  $('reader').hidden = true
  $('reader').replaceChildren()
}
async function viewFile(name, marks = [], applied = false, proposed = false) {
  // A file of the open change is read as the change would leave it, and the view says it is not saved yet.
  const data = await api('read', proposed ? { name, proposed: true } : { name })
  const lines = data.text.split('\n'),
    range = el('input'),
    pre = el('pre', null, 'source')
  const row = (n, text, cls) => {
    const r = el('div', null, cls)
    r.append(el('span', n, 'no'), el('span', text))
    pre.append(r)
    return r
  }
  let first
  for (let i = 0; i < lines.length; i++) {
    const m = marks.find((x) => x.line === i + 1)
    if (!m) {
      row(i + 1, lines[i])
      continue
    }
    const now = (applied ? m.after : m.before) || '',
      other = (applied ? m.before : m.after) || ''
    const span = now ? now.replace(/\n$/, '').split('\n').length : 0
    if (applied) for (const l of other ? other.replace(/\n$/, '').split('\n') : []) first ??= row('−', l, 'minus')
    for (let k = 0; k < span && i + k < lines.length; k++) first ??= row(i + k + 1, lines[i + k], applied ? 'plus' : 'minus')
    for (let k = 0; k < span && i + k < lines.length; k++) if (k) row(i + k + 1, lines[i + k], applied ? 'plus' : 'minus')
    if (!applied) for (const l of other ? other.replace(/\n$/, '').split('\n') : []) row('+', l, 'plus')
    if (!span) row(i + 1, lines[i])
    else i += span - 1
  }
  range.placeholder = 'Rivit, esim. 5-18'
  range.setAttribute('aria-label', 'Viestiin liitettävät rivit')
  // The field does one thing, and says so: it picks the lines that go to the model with the next message.
  // Attaching by hand is an extra the person asks for in the settings. Otherwise the worker reads the
  // project itself and a model without tools gets the files Fxtive picks, so nothing is attached here.
  const byHand = !proposed && document.body.classList.contains('advanced')
  const pick = el('div', null, 'attachrow')
  pick.append(el('small', 'Liitä tiedosto seuraavaan viestiin mallin luettavaksi. Vain osa tiedostosta: kirjoita rivit ja paina Liitä rivit.'), range)
  if (ranges.has(name)) range.value = ranges.get(name).start + '-' + ranges.get(name).end
  // A Markdown file is shown in its shape, and its source is one press away. With a change marked in it the source is shown, since the marks are its lines.
  const shaped = /\.(md|markdown)$/i.test(name) && !marks.length && prose ? el('div', null, 'bubble mdfile') : null
  const flip = btn('Näytä lähde', () => {
    pre.hidden = !pre.hidden
    shaped.hidden = !pre.hidden
    flip.textContent = pre.hidden ? 'Näytä lähde' : 'Näytä muotoiltuna'
  }, 'quiet')
  if (shaped) {
    shapeInto(shaped, data.text)
    pre.hidden = true
  }
  const parts = [...(shaped ? [flip, shaped] : []), ...(marks.length ? [el('small', applied ? 'Vihreät rivit tulivat yhdistetystä muutoksesta, punaiset poistuivat.' : 'Punaiset rivit poistuvat ja vihreät tulevat tilalle, jos muutos yhdistetään.')] : []), ...(proposed ? [el('p', 'Tämä tiedosto on vasta keskustelun ehdotuksessa. Se siirtyy päähaaraan, kun yhdistät muutoksen.', 'warning')] : []), pre, ...(byHand ? [pick] : [])]
  // On a wide screen the file stays open beside the conversation until it is closed or another
  // file is opened. On a narrow one, and from inside a dialog, it is a dialog as before.
  const docked = innerWidth >= 1400 && !$('modal').open
  let act = action,
    shut = close
  if (docked) {
    const head = el('div', null, 'row'),
      body = el('div', null, 'rbody'),
      bar = el('div', null, 'rbuttons'),
      x = btn('✕', shutReader)
    x.setAttribute('aria-label', 'Sulje tiedosto')
    head.append(el('h2', name), x)
    body.append(...parts)
    $('reader').replaceChildren(head, body, bar)
    $('reader').hidden = false
    act = (label, fn, primary) => {
      const b = btn(
        label,
        async () => {
          b.disabled = true
          try {
            await fn()
          } finally {
            b.disabled = false
          }
        },
        primary ? 'primary' : '',
      )
      bar.append(b)
    }
    shut = () => viewFile(name, marks, applied, proposed)
  } else dialog(name, ...parts)
  first?.scrollIntoView({ block: 'center' })
  // A file that is not saved yet cannot be attached or broken on purpose: there is nothing in the project to point at.
  if (proposed) return
  // How well the tests guard this file: small deliberate breaks on a private copy, no model involved.
  if (conf.edit && conf.allowNode && conf.operations.includes('probe') && /\.(?:[cm]?jsx?|tsx?)$/.test(name) && !/(^|\/)tests?\/|\.test\./.test(name))
    act('Rikkomiskoe', async () => {
      dialog('Rikkomiskoe · ' + name, el('p', 'Ajetaan enintään 12 pientä rikkomusta yksityisessä kopiossa ja koko testivalinta jokaiselle. Projektia ei muuteta. Tämä voi kestää hetken.'))
      const x = await api('probe', { auto: true, file: name })
      dialog('Rikkomiskoe · ' + name, ...x.lines.slice(0, 40).map((l) => el('p', l)), el('small', 'Huomaamatta jäänyt rikkomus tarkoittaa, ettei mikään testi vahdi sitä riviä. Kaikki rikkomukset eivät muuta käytöstä, joten katso rivi ennen kuin pyydät testiä.'))
    })
  if (!byHand) return
  act('Liitä rivit', () => {
    const match = range.value.trim().match(/^(\d+)[-–](\d+)$/)
    if (!match || +match[1] < 1 || +match[1] > +match[2] || +match[2] > lines.length)
      throw Error('Anna kelvollinen riviväli.')
    if (!selected.has(name) && selected.size >= 12) throw Error('Enintään 12 tiedostoa')
    ranges.set(name, { start: +match[1], end: +match[2] })
    selected.add(name)
    drawFiles()
    shut()
  })
  act(
    selected.has(name) ? 'Poista valinta' : 'Liitä viestiin',
    () => {
      toggle(name)
      shut()
    },
    true,
  )
}
// A word of a reply that names a project file opens that file.
// A written text in its shape: headings, lists, quotes and code, with bold, code and file names
// inside a line. The same reading as in the terminal, for a message and for a Markdown file alike.
function shapeInto(content, text) {
  // Bold, code and file names inside one line. A file name opens the file.
  const inline = (to, chunk) => {
    for (const [i, bold] of chunk.split('**').entries())
      for (const [k, t] of bold.split('`').entries())
        if (!t) continue
        else if (k % 2) to.append(fileOf(t) ? fileLink(t, fileOf(t)) : el('code', t))
        else if (i % 2) to.append(el('strong', t))
        else for (const word of t.split(/(\s+)/)) if (word) to.append(fileOf(word) ? fileLink(word, fileOf(word)) : el('span', word))
    return to
  }
  if (prose)
    // The same reading of the text as in the terminal: headings, lists, quotes and code keep their shape.
    for (const b of prose.blocks(text)) {
      if (b.type === 'code') content.append(el('pre', b.lines.join('\n')))
      else if (b.type === 'gap') content.append(el('div', null, 'gap'))
      else if (b.type === 'rule') content.append(el('hr'))
      else if (b.type === 'heading') content.append(inline(el('div', null, 'h h' + Math.min(b.level, 3)), b.text))
      else if (b.type === 'quote') content.append(inline(el('div', null, 'quote'), b.text))
      else if (b.type === 'item') {
        const row = el('div', null, 'li d' + b.depth)
        row.append(el('span', b.mark, 'mark'), inline(el('div'), b.text))
        content.append(row)
      } else content.append(inline(el('div', null, 'p'), b.text))
    }
  else
    for (const [j, chunk] of text.split('```').entries()) {
      if (j % 2) content.append(el('pre', chunk.replace(/^\w*\n/, '')))
      else inline(content, chunk)
    }
}
function fileOf(word) {
  const w = word.replace(/^[(\[«"']+|[)\]»"'.,;:!?]+$/g, '').replace(/^\.\//, '')
  if (!w || !/[./]/.test(w)) return
  if (items.includes(w)) return w
  const hits = items.filter((n) => n.endsWith('/' + w))
  return hits.length === 1 ? hits[0] : undefined
}
function fileLink(text, name) {
  const b = btn(text, () => viewFile(name), 'flink')
  b.title = 'Näytä ' + name
  return b
}
function drawFiles() {
  const q = $('filter').value.toLowerCase(),
    all = items.filter((x) => x.toLowerCase().includes(q))
  $('tree').replaceChildren()
  $('count').textContent =
    (document.body.classList.contains('advanced') ? selected.size + ' valittu · ' : '') +
    all.length +
    ($('count').dataset.limited === 'true' ? '+' : '') +
    ' tiedostoa'
  const fileLine = (name, label, depth = 0) => {
    const line = el('div', null, 'file'),
      box = el('input')
    box.type = 'checkbox'
    box.checked = selected.has(name)
    box.setAttribute('aria-label', name)
    box.onchange = () => toggle(name)
    const view = btn(null, () => viewFile(name))
    view.title = name
    view.append(el('span', label, 'fname'))
    line.append(box, view)
    line.style.paddingLeft = depth * 14 + 'px'
    $('tree').append(line)
  }
  // Without a search the files are a folder tree, as the engine gives it: a folder opens and closes
  // in place. A search gives the matching files of every folder as one list.
  let prev
  if (q)
    for (const name of all.slice(0, 250)) {
      const parent = name.slice(0, name.lastIndexOf('/') + 1)
      if (parent !== prev) $('tree').append(el('div', parent || p.name + '/', 'path'))
      prev = parent
      fileLine(name, name.slice(parent.length))
    }
  else
    for (const r of rows.slice(0, 400)) {
      if (r.kind === 'file') {
        fileLine(r.path, r.name, r.depth)
        continue
      }
      const b = btn(
        null,
        () => {
          if (r.open) opened.delete(r.path)
          else opened.add(r.path)
          loadTree()
        },
        'folder',
      )
      b.setAttribute('aria-expanded', String(r.open))
      b.title = r.path + '/'
      b.append(el('span', (r.open ? '▾ ' : '▸ ') + r.name, 'fname'), el('small', String(r.files)))
      b.style.paddingLeft = 4 + r.depth * 14 + 'px'
      $('tree').append(b)
    }
  const many = q ? all.length > 250 : rows.length > 400
  if (!all.length || many) $('tree').append(el('div', !all.length ? 'Ei tiedostoja.' : q ? 'Rajaa hakua. Näytetään 250 ensimmäistä.' : 'Sulje kansioita tai etsi nimellä. Näytetään 400 ensimmäistä riviä.', 'empty'))
  // The list above is the saved state of the project. What waits unsaved in this conversation is
  // shown apart, so that nobody takes the list for everything there is.
  const open = (c?.body || []).filter((m) => m.batch && !m.batch.applied && !m.superseded)
  const waits = new Map(open.flatMap((m) => m.batch.changes.map((f) => [f.name, f.removed ? 'poistuu' : f.created || f.asset ? 'uusi' : 'muuttuu'])))
  if (waits.size && !q) {
    const box = el('div', null, 'unsaved')
    box.append(el('b', 'Ehdotus, ei vielä päähaarassa · ' + waits.size + (waits.size === 1 ? ' tiedosto' : ' tiedostoa')), el('small', 'Yllä on päähaaran tila. Nämä ovat vasta ehdotuksessa ja siirtyvät päähaaraan, kun yhdistät muutoksen.'))
    for (const [name, what] of [...waits].sort().slice(0, 60)) {
      const line = el('div', null, 'file')
      // What would come or change opens as the change would leave it. A file that goes has nothing to show.
      if (what === 'poistuu' || open.some((m) => m.batch.changes.some((f) => f.name === name && f.asset))) line.append(el('span', name, 'fname'), el('small', what))
      else {
        const view = btn(null, () => viewFile(name, [], false, true))
        view.title = 'Näytä ' + name + ' sellaisena kuin ehdotus sen jättäisi'
        view.append(el('span', name, 'fname'))
        line.append(view, el('small', what))
      }
      box.append(line)
    }
    if (waits.size > 60) box.append(el('small', 'ja ' + (waits.size - 60) + ' muuta'))
    $('tree').append(box)
  }
  $('files').replaceChildren(
    ...[...selected].map((n) =>
      btn(n + (ranges.has(n) ? ' · ' + ranges.get(n).start + '–' + ranges.get(n).end : '') + '  ×', () =>
        toggle(n),
      ),
    ),
  )
}
function toggle(name) {
  const pos = $('tree').scrollTop
  if (selected.has(name)) {
    selected.delete(name)
    ranges.delete(name)
  } else if (selected.size < 12) selected.add(name)
  else toast('Enintään 12 tiedostoa')
  drawFiles()
  $('tree').scrollTop = pos
}
$('clear').onclick = () => {
  selected.clear()
  ranges.clear()
  drawFiles()
}
$('filter').oninput = drawFiles
// The folder tree with the folders the person has opened. The place in the list is kept.
async function loadTree() {
  const id = p.id,
    pos = $('tree').scrollTop,
    x = await api('tree', { open: [...opened] })
  if (id !== p.id) return
  rows = x.rows
  drawFiles()
  $('tree').scrollTop = pos
}
async function refresh() {
  const id = p.id,
    data = await api('list')
  if (id !== p.id) return
  chats = data.chats
  items = data.files
  $('count').dataset.limited = data.limited
  await loadTree()
  await sidebar()
}
$('refresh').onclick = refresh
async function sidebar() {
  const token = ++queryID,
    q = $('find').value.trim(),
    hits = q ? await api('find', { query: q }) : null
  if (token !== queryID) return
  const visible = chats.filter((t) => Boolean(t.archived) === arch && (!hits || hits.includes(t.id)))
  const news = prose ? prose.unseen(chats, seenAll()) : new Set()
  $('archiveList').textContent = arch ? 'Aktiiviset' : 'Arkisto'
  $('chats').replaceChildren()
  for (const t of visible) {
    const b = btn(null, () => openChat(t.id), c?.id === t.id ? 'current' : '')
    b.title = t.title + ' · ' + new Date(t.updated).toLocaleString('fi')
    const i = el('i')
    i.dataset.i = 'chat'
    b.append(i, el('span', t.title))
    if (news.has(t.id) && c?.id !== t.id) {
      const dot = el('b', '● uutta', 'unread')
      dot.title = 'Keskustelussa on jotain, mitä et ole nähnyt'
      b.append(dot)
    }
    $('chats').append(b)
  }
  if (!visible.length)
    $('chats').append(
      el(
        'div',
        q ? 'Ei hakutuloksia' : arch ? 'Arkisto on tyhjä.' : 'Keskustelusi näkyvät täällä.',
        'empty',
      ),
    )
  icons()
}
$('find').oninput = sidebar
$('archiveList').onclick = () => {
  arch = !arch
  sidebar()
}
function remember() {
  if (p) drafts.set(c?.id || p.id, [$('text').value, [...selected], ranges, historyMode, budget])
}
function show(chat) {
  remember()
  c = chat
  clearTimeout(timer)
  const [text, files, parts, hist, cap] = drafts.get(c?.id || p.id) || ['', []]
  $('text').value = text
  selected = new Set(files)
  ranges = parts || new Map()
  historyMode = hist || 'recent'
  budget = cap || 'small'
  drawer()
  drawFiles()
  render()
  sidebar()
  trace()
  if (!c) homeView()
}
// One step of the start view, opened. Opening shows the thing: every decision about it is asked where it is made.
const step = (a) => async () => {
  if (a.chat) await openChat(a.chat)
  if (a.do === 'proposal') return proposalDialog({ index: a.index })
  if (a.do === 'land') return conf.operations.includes('land') ? landDialog() : undefined
  if (a.do === 'approve' || a.do === 'baseline') return $('overview').click()
  if (a.do === 'work') return workDialog(a.criteria)
  if (a.do === 'adopt') return adoptDialog()
  if (a.do === 'write' && a.text) $('text').value = a.text
  $('text').focus()
}
// The project view: what the project can do, what is planned and the person's own Next list. The
// engine computes all of it. What is typed in the search, what is open and how far the list is
// scrolled are kept per project, so coming back shows the same place.
const planSeen = new Map()
const statusWord = { attention: 'Huomiota', unverified: 'Osoittamatta', verified: 'Osoitettu', planned: 'Suunniteltu', retired: 'Poistettu', gone: 'Kohde puuttuu', idea: 'Idea', open: 'Idea', later: 'Myöhemmin', dropped: 'Hylätty', done: 'Tehty vaatimukseksi' }
async function planDialog() {
  const pid = p.id
  if (!planSeen.has(pid)) planSeen.set(pid, { find: '', open: null, scroll: 0 })
  const seen = planSeen.get(pid)
  let x
  const load = async () => (x = await api('plan', { ...(seen.open ? { open: seen.open } : {}), ...(seen.find ? { find: seen.find } : {}) }))
  try {
    await load()
  } catch (e) {
    // The thing that was open may be gone. The overview is always there.
    seen.open = null
    await load()
  }
  // A change is made on the revision that is on the screen. If another window changed the plan
  // meanwhile, nothing is written over: the view is read again and the person repeats the change.
  const alter = async (change, keep) => {
    try {
      x = await api('plan', { rev: x.rev, change, ...(seen.open ? { open: seen.open } : {}), ...(seen.find ? { find: seen.find } : {}) })
    } catch (e) {
      toast(e.message)
      if (keep) keep()
      try {
        await load()
      } catch {}
    }
    draw()
  }
  const chip = (st, working) => el('span', (statusWord[st] || st) + (working ? ' · työn alla' : ''), 'chip ' + st)
  const ico = (name) => {
    const i = el('i')
    i.dataset.i = name
    return i
  }
  const openIt = (ref) => async () => {
    seen.open = ref
    seen.scroll = 0
    try {
      await load()
    } catch (e) {
      toast(e.message)
      seen.open = null
      await load()
    }
    draw()
  }
  const short = (ref) => ref.slice(ref.indexOf(':') + 1)
  // One row: a dot for how the thing stands, its name, why it stands so, and what can be done to it.
  const row = (title, st, reason, onOpen, working, ...more) => {
    const r = el('div', null, 'prow ' + st)
    const text = el('div', null, 'ptext')
    text.append(onOpen ? btn(title, onOpen, 'plink') : el('b', title), ...(reason ? [el('small', reason)] : []))
    r.append(el('span', null, 'pdot'), text, chip(st, working), ...more)
    return r
  }
  const tools = (...b) => {
    const t = el('span', null, 'ptools')
    t.append(...b)
    return t
  }
  const section = (title, count, ...rows) => {
    const s = el('section', null, 'psec')
    const h = el('h3', title)
    if (count != null) h.append(el('span', String(count), 'pcount'))
    s.append(h, ...rows)
    return s
  }
  const featureRow = (f) => row(f.name, f.status, (f.whole ? '' : f.reason) + (f.requirements ? (f.whole ? '' : ' · ') + f.requirements + (f.requirements === 1 ? ' vaatimus' : ' vaatimusta') : '') + (f.ideas ? ' · ' + f.ideas + (f.ideas === 1 ? ' idea' : ' ideaa') : '') + (f.broken.length ? ' · viite katkennut: ' + f.broken.join(', ') : ''), openIt(f.ref), f.working)
  const reqRow = (r) => row(r.id + ' · ' + r.text, r.status, r.status === 'verified' ? '' : r.reason + (r.waits.length ? ' · odottaa: ' + r.waits.join(', ') : ''), openIt(r.ref), r.working)
  const all = () => [...x.areas.flatMap((a) => a.features), ...x.loose]
  const toChat = (text) => () => {
    close()
    if (text) $('text').value = text
    $('dock').classList.add('open')
    $('text').focus()
  }
  const ideaTools = (i) =>
    tools(
      ...(i.state === 'open' && !x.next.some((n) => n.ref === i.ref) ? [btn('Seuraavaksi', () => alter({ do: 'next-add', ref: i.ref }))] : []),
      // The idea goes to the one message field as a request. What comes back is a proposal to decide on, as always.
      ...(i.state === 'open' ? [btn('Tee vaatimusehdotus', toChat(i.text))] : []),
      ...(i.state === 'open' ? [btn('Myöhemmin', () => alter({ do: 'idea-state', id: i.id, state: 'later' })), btn('Hylkää', () => alter({ do: 'idea-state', id: i.id, state: 'dropped' }))] : i.state === 'done' ? [] : [btn('Avaa uudelleen', () => alter({ do: 'idea-state', id: i.id, state: 'open' }))]),
    )
  const ideaRow = (i) => row(i.text, i.state, i.source?.kind === 'agent' ? 'agentin yhteenvedosta' : '', openIt(i.ref), false, ideaTools(i))
  function draw() {
    planAt = seen.open || ''
    place()
    const t = x.totals
    const body = $('body')
    const inFeature = seen.open?.startsWith('feature:')
    // How the whole project stands, as one bar, and one field for finding anything, finished work included.
    const head = el('div', null, 'phead')
    const stand = el('div', null, 'pstand')
    const kinds = [
      ['verified', 'osoitettu'],
      ['attention', 'vaatii huomiota'],
      ['unverified', 'osoittamatta'],
      ['planned', 'suunniteltu'],
    ].filter(([k]) => t[k])
    if (t.requirements) {
      const meter = el('div', null, 'pmeter')
      meter.setAttribute('role', 'img')
      meter.setAttribute('aria-label', kinds.map(([k, w]) => t[k] + ' ' + w).join(', '))
      for (const [k] of kinds) meter.append(Object.assign(el('span', null, 'seg ' + k), { style: 'flex:' + t[k] }))
      stand.append(meter)
    }
    const legend = el('div', null, 'plegend')
    for (const [k, w] of kinds) legend.append(el('span', t[k] + ' ' + w, 'pleg ' + k))
    if (t.ideas) legend.append(el('span', t.ideas + (t.ideas === 1 ? ' avoin idea' : ' avointa ideaa'), 'pleg open'))
    if (!t.requirements && !t.ideas) legend.append(el('span', 'Ei vielä vaatimuksia', 'pleg'))
    stand.append(legend)
    const find = el('input')
    find.id = 'planfind'
    find.type = 'search'
    find.placeholder = 'Hae, myös valmiista'
    find.setAttribute('aria-label', 'Hae ominaisuuksista, vaatimuksista ja ideoista, myös valmiista')
    find.value = seen.find
    const search = async (text) => {
      seen.find = text.trim()
      await load()
      draw()
      $('planfind').focus()
    }
    // A handler that returns false cancels the key, so these return nothing.
    find.onkeydown = (e) => {
      if (e.key === 'Enter') search(find.value)
    }
    // Emptying the field, by hand or with its own cross, ends the search at once.
    find.oninput = () => {
      if (!find.value && seen.find) search('')
    }
    const finder = el('label', null, 'pfield pfind')
    finder.append(ico('search'), find)
    head.append(stand, finder)
    // One line for an idea. It lands in the inbox, or in the feature that is open.
    const idea = el('input')
    idea.id = 'planidea'
    idea.placeholder = inFeature ? 'Kirjaa idea tähän ominaisuuteen…' : 'Kirjaa idea yhdellä rivillä…'
    idea.setAttribute('aria-label', 'Kirjaa idea yhdellä rivillä ja paina Enter')
    const save = () => {
      if (!idea.value.trim()) return idea.focus()
      const text = idea.value
      alter({ do: 'idea', text, ...(inFeature ? { feature: short(seen.open) } : {}) }, () => (seen.typed = text))
    }
    idea.onkeydown = (e) => {
      if (e.key === 'Enter') save()
    }
    if (seen.typed) idea.value = seen.typed
    seen.typed = ''
    const cap = el('div', null, 'pfield pcap')
    cap.append(ico('plus'), idea, btn('Kirjaa idea', save, 'primary'))
    const page = el('div', null, 'plan')
    if (x.detail) {
      const d = x.detail
      // Where we are, and the way back to the overview with its search and place kept.
      const crumb = el('div', null, 'pcrumb')
      crumb.append(btn('Projekti', openIt(null), 'plink'), el('span', '›'), el('span', d.kind === 'feature' ? d.name : d.kind === 'requirement' ? d.id : 'Idea'))
      const nextBtn = (ref) => (x.next.some((n) => n.ref === ref) ? [] : [btn('Seuraavaksi', () => alter({ do: 'next-add', ref }))])
      const reqDetail = (r) => {
        const box = el('div', null, 'pbox')
        box.append(row(r.id + ' · ' + r.text, r.status, r.reason + (r.also.length > 1 ? ' · myös: ' + r.also.join(', ') : '') + (r.waits.length ? ' · odottaa: ' + r.waits.join(', ') : ''), openIt(r.ref), r.working, tools(...nextBtn(r.ref))))
        if (r.wording) box.append(el('small', r.wording + ' Hyväksyntä on eri asia.', 'pword'))
        for (const c of r.criteria) {
          const line = el('div', null, 'pcrit ' + (c.verification === 'passed' ? 'ok' : ''))
          line.append(el('span', c.ref, 'pref'), el('span', c.text), el('small', c.says + (c.because && !c.says.includes(c.because) ? ' (' + c.because + ')' : '')))
          box.append(line)
        }
        for (const f of r.findings) {
          const line = el('div', null, 'pcrit warn')
          line.append(el('span', f.code, 'pref'), el('span', f.message))
          box.append(line)
        }
        for (const k of r.tasks) box.append(tools(el('small', 'Tehtävä: ' + k.title + ' · ' + k.label), btn('Avaa keskustelu', () => (close(), openChat(k.chat)))))
        // Which feature this belongs to is the person's arrangement. It changes nothing about the requirement itself.
        const pick = el('select')
        pick.append(option('', 'Liitä ominaisuuteen…'), ...all().filter((f) => !r.also.includes(f.name)).map((f) => option(f.id, f.name)))
        pick.onchange = () => pick.value && alter({ do: 'link', feature: pick.value, requirement: r.id })
        const foot = el('div', null, 'pfoot')
        if (pick.options.length > 1) foot.append(pick)
        box.append(foot)
        return box
      }
      const parts = []
      if (d.kind === 'feature') {
        const top = el('div', null, 'ptop')
        const title = el('div', null, 'ptitle')
        title.append(el('h3', d.name), chip(d.status, d.working))
        top.append(title, el('small', d.reason), tools(...nextBtn(d.ref)))
        parts.push(top)
        if (d.requirementRows.length)
          parts.push(
            section(
              'Vaatimukset',
              d.requirementRows.length,
              ...d.requirementRows.map((r) => {
                const box = reqDetail(r)
                box.lastChild.append(btn('Poista tästä ominaisuudesta', () => alter({ do: 'unlink', feature: d.id, requirement: r.id }), 'quiet'))
                return box
              }),
            ),
          )
        for (const id of d.broken) parts.push(tools(el('small', 'Viite katkennut: vaatimusta ' + id + ' ei ole enää rekisterissä.'), btn('Poista viite', () => alter({ do: 'unlink', feature: d.id, requirement: id }))))
        if (d.ideaRows.length) parts.push(section('Ideat', d.ideaRows.length, ...d.ideaRows.map(ideaRow)))
        if (!d.requirementRows.length && !d.ideaRows.length) parts.push(el('p', 'Tässä ominaisuudessa ei ole vielä mitään. Kirjaa idea yllä, tai avaa vaatimus ja liitä se tähän.', 'pnone'))
      } else if (d.kind === 'requirement') parts.push(reqDetail(d))
      else {
        const pick = el('select')
        pick.append(option('', 'Siirrä…'), option('inbox', 'Saapuneet'), ...all().map((f) => option(f.id, f.name)))
        pick.onchange = () => pick.value && alter({ do: 'idea-move', id: d.id, feature: pick.value === 'inbox' ? null : pick.value })
        const box = el('div', null, 'pbox')
        const foot = el('div', null, 'pfoot')
        foot.append(pick)
        box.append(row(d.text, d.state, d.place + (d.became ? ' · syntyi: ' + d.became.join(', ') : ''), null, false, ideaTools(d)), foot)
        parts.push(box)
      }
      page.append(head, crumb, ...(d.kind === 'feature' ? [cap] : []), ...parts)
    } else if (x.found) {
      // What was searched, and a plain way back to the whole project.
      const crumb = el('div', null, 'pcrumb')
      crumb.append(btn('‹ Takaisin projektiin', () => search(''), 'ghost'), el('span', 'Haku: ' + seen.find))
      const hits = section(x.found.length ? 'Löytyi ' + (x.found.length + x.more) + (x.more ? ', näytetään ' + x.found.length + '. Tarkenna hakua.' : '') : 'Ei osumia', null, ...x.found.map((f) => row(f.title, f.status, f.where, openIt(f.ref))))
      if (!x.found.length) hits.append(el('p', 'Millään ominaisuudella, vaatimuksella tai idealla ei ole tekstiä "' + seen.find + '". Kokeile toista sanaa tai palaa projektiin.', 'pnone'))
      page.append(head, crumb, hits)
    } else {
      const side = el('div', null, 'pside')
      if (x.suggestion) {
        const s = x.suggestion
        const card = el('div', null, 'pcard')
        const label = el('span', null, 'plabel')
        label.append(ico('spark'), 'Ehdotus seuraavaksi')
        card.append(label, el('b', s.text), ...(s.why ? [el('small', s.why)] : []))
        card.append(tools(btn('Avaa', s.action ? () => (close(), step(s.action)()) : openIt(s.ref), 'primary'), ...(s.ref ? [btn('Nosta listalle', () => alter({ do: 'next-add', ref: s.ref }))] : []), btn('Ohita', () => alter({ do: 'skip', key: s.key }))))
        side.append(card)
      }
      // The person's own short list. Ordering it starts nothing, approves nothing and changes no protection.
      const next = section('Seuraavaksi', x.next.length || null)
      next.classList.add('pnext')
      if (!x.next.length) next.append(el('p', 'Lista on tyhjä. Nosta tähän asioita painikkeella Seuraavaksi. Järjestys on sinun.', 'pnone'))
      x.next.forEach((n, i) => {
        const tool = (label, shape, change) => {
          const b = btn('', () => alter(change), 'picon')
          b.append(ico(shape))
          b.title = label
          b.setAttribute('aria-label', label)
          return b
        }
        const r = row(n.title, n.status, n.status === 'verified' ? (n.settled ? 'Valmis, voit poistaa listalta.' : '') : n.reason, n.status === 'gone' ? null : openIt(n.ref), n.working, tools(
          ...(i ? [tool('Siirrä ylemmäs', 'arrow', { do: 'next-move', ref: n.ref, to: i - 1 })] : []),
          ...(i < x.next.length - 1 ? [tool('Siirrä alemmas', 'down', { do: 'next-move', ref: n.ref, to: i + 1 })] : []),
          tool('Poista listalta', 'cross', { do: 'next-remove', ref: n.ref }),
        ))
        r.firstChild.replaceWith(el('span', String(i + 1), 'pnum'))
        next.append(r)
      })
      side.append(next)
      const main = el('div', null, 'pmain')
      if (x.inbox.length) main.append(section('Saapuneet ideat', x.inbox.length, ...x.inbox.map(ideaRow)))
      for (const a of x.areas) {
        const bad = a.features.filter((f) => f.status === 'attention').length
        const s = section(a.name, a.features.length, ...a.features.map(featureRow))
        if (bad) s.firstChild.append(el('span', bad + ' vaatii huomiota', 'chip attention'))
        if (!a.features.length) s.append(el('p', 'Alueessa ei ole vielä ominaisuuksia.', 'pnone'))
        main.append(s)
      }
      if (x.loose.length) main.append(section(x.areas.length ? 'Ominaisuudet ilman aluetta' : 'Ominaisuudet', x.loose.length, ...x.loose.map(featureRow)))
      if (x.unsorted.length) main.append(section(x.areas.length || x.loose.length ? 'Vaatimukset ilman ominaisuutta' : 'Vaatimukset', x.unsorted.length, ...x.unsorted.map(reqRow)))
      if (!main.children.length) {
        // Nothing yet: say what will be here and offer the two ways to begin.
        const none = el('div', null, 'pempty')
        none.append(ico('plan'), el('b', 'Tähän kertyy, mitä projekti osaa ja mitä on suunnitteilla'), el('p', 'Kirjaa idea yllä olevalle riville, tai kerro keskustelussa, mitä haluat rakentaa. Vaatimukset ilmestyvät tänne, kun hyväksyt ne.'), btn('Kirjoita keskusteluun', toChat(), 'ghost'))
        main.append(none)
      }
      if (t.later) main.append(el('small', 'Myöhemmäksi siirrettyjä ideoita on ' + t.later + '. Ne löytyvät haulla.', 'pnote'))
      // Arranging is optional. A project works without any of this.
      const name = el('input'),
        where = el('select')
      name.id = 'planname'
      name.placeholder = 'Nimi'
      name.setAttribute('aria-label', 'Uuden ominaisuuden tai alueen nimi')
      where.setAttribute('aria-label', 'Mihin lisätään')
      where.append(option('', 'Ominaisuus ilman aluetta'), ...x.areas.map((a) => option(a.id, 'Ominaisuus alueeseen ' + a.name)), option('area', 'Alue'))
      const add = () => name.value.trim() && alter(where.value === 'area' ? { do: 'area', name: name.value } : { do: 'feature', name: name.value, ...(where.value ? { area: where.value } : {}) })
      name.onkeydown = (e) => {
        if (e.key === 'Enter') add()
      }
      const make = el('details', null, 'padd')
      make.open = !!seen.adding
      make.ontoggle = () => (seen.adding = make.open)
      const form = el('div', null, 'pform')
      form.append(name, where, btn('Lisää', add, 'ghost'))
      make.append(el('summary', 'Jäsennä: lisää ominaisuus tai alue'), el('small', 'Vapaaehtoista. Ominaisuus kokoaa vaatimuksia ja ideoita yhden nimen alle, alue kokoaa ominaisuuksia.'), form)
      main.append(make)
      const grid = el('div', null, 'pgrid')
      grid.append(cap, side, main)
      page.append(head, grid)
    }
    // The person's own map program, when their settings name one. Its address is on this machine
    // only, so it is offered only to a browser on this machine.
    if (map !== undefined && !x.found) {
      const aim = x.detail && !seen.open.startsWith('idea:') ? seen.open : undefined
      const ask = async (what) => {
        try {
          map = (await api('atlas', what)).running
        } catch (e) {
          toast(e.message)
        }
        draw()
      }
      const line = el('div', null, 'patlas')
      if (map) {
        const a = el('a', 'Avaa Atlas uuteen välilehteen')
        a.href = map.url
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        line.append(el('small', 'Atlas on auki tämän projektin tietonäkymällä. Se ei päivity itsestään: avaa uudelleen, kun haluat tuoreen tilanteen.'), tools(a, btn(aim ? 'Avaa tästä kohteesta' : 'Päivitä näkymä', () => ask({ open: true, ...(aim ? { focus: aim } : {}) })), btn('Sulje Atlas', () => ask({ stop: true }), 'quiet')))
      } else line.append(el('small', 'Sama tilanne karttana toisessa työkalussa. Atlas lukee vain tietonäkymän, ei projektin tiedostoja, eikä tee analyysia.'), tools(btn(aim ? 'Avaa tämä Atlaksessa' : 'Avaa Atlaksessa', () => ask({ open: true, ...(aim ? { focus: aim } : {}) }))))
      page.append(line)
    }
    body.replaceChildren(page)
    icons()
    body.scrollTop = seen.scroll
    body.onscroll = () => (seen.scroll = body.scrollTop)
  }
  let map
  if (conf.operations.includes('atlas') && ['127.0.0.1', 'localhost'].includes(location.hostname)) map = (await api('atlas')).running
  dialog('Projekti · ' + x.name)
  $('modal').classList.add('wide')
  draw()
}
// What goes and what does not, as two plain lists in the engine's own words, so nothing is left to guess.
function fate(x) {
  const list = (title, rows, cls) => {
    const box = el('div', null, 'fate ' + cls)
    const ul = el('ul')
    ul.append(...rows.map((r) => el('li', r)))
    box.append(el('b', title), ul)
    return box
  }
  return [list('Poistetaan', x.removes, 'goes'), list('Ei poisteta', x.keeps, 'stays')]
}
// How the project differs from a branch: the files first, then one file's lines. Read from Git by
// the engine; nothing here changes anything.
async function compareDialog(base, file) {
  let x
  try {
    x = await api('compare', { ...(base ? { base } : {}), ...(file ? { file } : {}) })
  } catch (e) {
    return toast(e.message)
  }
  const pick = el('select')
  pick.setAttribute('aria-label', 'Haara, johon verrataan')
  pick.append(...x.branches.map((b) => option(b, b)))
  pick.value = x.base
  pick.onchange = () => compareDialog(pick.value)
  const head = el('div', null, 'cmphead')
  head.append(el('span', 'Projektin kansio nyt verrattuna haaraan'), pick)
  const parts = [head]
  if (x.lines) {
    const pre = el('pre', null, 'source')
    for (const l of x.lines) pre.append(el('div', l.text || ' ', l.kind === 'plus' ? 'plus' : l.kind === 'minus' ? 'minus' : l.kind === 'hunk' ? 'hunk' : ''))
    parts.push(btn('‹ Kaikki muuttuneet tiedostot', () => compareDialog(x.base), 'ghost'), el('b', x.file), x.lines.length ? pre : el('p', 'Ei eroja tässä tiedostossa.', 'pnone'), ...(x.more ? [el('small', 'Ero jatkuu. Näytetään 2000 ensimmäistä riviä.')] : []))
  } else if (!x.files.length) parts.push(el('p', 'Ei eroja: projektin kansio vastaa haaraa ' + x.base + '.', 'pnone'))
  else
    for (const f of x.files) {
      const row = el('div', null, 'cmprow')
      row.append(btn(f.name, () => compareDialog(x.base, f.name), 'plink'), el('small', '+' + f.added + ' −' + f.removed))
      parts.push(row)
    }
  parts.push(el('small', 'Vertailu lukee Gitiä eikä muuta mitään. Mukana ovat commitoidut muutokset ja seurattujen tiedostojen tallentamattomat muokkaukset, eivät uudet seuraamattomat tiedostot.'))
  dialog('Vertaile muutoksia · ' + p.name, ...parts)
  $('modal').classList.add('wide')
}
// Throwing an agent's change away: first exactly what goes, then one confirmation. The conversation stays.
async function discardDialog() {
  const x = await api('discard')
  // What may go with the change is chosen here, each in the engine's own words: the pushed branch with
  // its pull request, and the conversation out of the way.
  const ticks = (x.options || []).map((o) => {
    const row = el('label', null, 'check'),
      box = el('input')
    box.type = 'checkbox'
    box.checked = o.on
    box.dataset.key = o.key
    row.append(box, el('span', ' ' + o.label))
    return { row, box, key: o.key }
  })
  dialog('Hylkää muutos', el('p', 'Muutos suljetaan yhdistämättä.'), ...fate(x), ...ticks.map((t) => t.row))
  action(
    'Hylkää muutos',
    async () => {
      const chat = await api('discard', { confirm: x.token, ...Object.fromEntries(ticks.map((t) => [t.key, t.box.checked])) })
      close()
      show(chat)
    },
    true,
  )
}
// The work board: every requirement that still needs work and every task as a card in the column
// where its work stands. A card is moved with its button or by dragging it; both do the same two
// things (into the queue, out of it) and start nothing. The run of the queue is confirmed apart.
// While the board is open it follows the work, and a card that changed column is shown moving.
async function boardDialog() {
  const pid = p.id
  let x = await api('board'),
    drawn = '',
    held = null,
    lastSize = ''
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const change = async (what) => {
    try {
      x = await api('board', what)
    } catch (e) {
      toast(e.message)
      x = await api('board')
    }
    draw()
  }
  const startRun = async () => seriesDialog(await api('series'))
  // What a card dropped on a column does there, if anything.
  const dropped = (from, to, k) => (from === 'todo' && to === 'queued' && x.can.queue ? () => change({ queue: k.key }) : from === 'queued' && to === 'todo' && x.can.queue ? () => change({ unqueue: k.chat }) : from === 'queued' && to === 'running' && x.can.start ? startRun : null)
  function draw() {
    drawn = JSON.stringify(x)
    const body = $('body')
    const was = new Map([...body.querySelectorAll('.bcard')].map((n) => [n.dataset.key, n.getBoundingClientRect()]))
    const queued = x.columns[1].cards.length
    const head = el('div', null, 'bhead')
    head.append(
      el('small', x.run?.active ? 'Jono on käynnissä: ' + x.run.done + ' tehtävää tehty.' : (x.run?.stopped ? x.run.stopped + ' ' : '') + 'Siirrä vaatimus jonoon painikkeella tai vetämällä. Jono käynnistyy vasta, kun aloitat sen, ja valmis työ jää odottamaan katselmointiasi.' + (x.drafts ? ' Luonnoksia, joita ei voi vielä toteuttaa: ' + x.drafts + '.' : '')),
    )
    if (x.run?.active) head.append(btn('Pysäytä jono', async () => (await api('series', { stop: true }), change())))
    else if (x.can.start && queued) head.append(btn('Aloita jono (' + queued + ')', startRun, 'primary'))
    const grid = el('div', null, 'bgrid')
    for (const col of x.columns) {
      const box = el('section', null, 'bcol')
      box.dataset.col = col.id
      const h = el('h3', col.title)
      h.append(el('span', String(col.cards.length), 'pcount'))
      box.append(h)
      box.ondragover = (e) => {
        if (held && dropped(held.from, col.id, held.k)) {
          e.preventDefault()
          box.classList.add('over')
        }
      }
      box.ondragleave = () => box.classList.remove('over')
      box.ondrop = (e) => {
        e.preventDefault()
        box.classList.remove('over')
        const go = held && dropped(held.from, col.id, held.k)
        held = null
        if (go) go()
      }
      for (const k of col.cards) {
        const a = el('article', null, 'bcard')
        a.dataset.key = k.key
        a.append(el('b', k.ids.length ? k.ids.join(', ') : 'Muutos'), el('span', k.title))
        const tools = el('div', null, 'btools')
        const open = (label, cls) => btn(label, () => (close(), openChat(k.chat)), cls)
        if (col.id === 'todo') {
          a.append(el('small', k.open + (k.open === 1 ? ' kriteeri osoittamatta' : ' kriteeriä osoittamatta')))
          if (x.can.queue) tools.append(btn('Jonoon', () => change({ queue: k.key }), 'primary'))
        } else if (col.id === 'queued') tools.append(...(x.can.queue ? [btn('Pois jonosta', () => change({ unqueue: k.chat }))] : []), open('Avaa'))
        else if (col.id === 'running') a.append(el('small', 'Agentti työskentelee.')), tools.append(open('Seuraa'))
        else if (col.id === 'review') a.append(el('small', 'Odottaa katselmointiasi.')), tools.append(open('Avaa ja katselmoi', 'primary'))
        else tools.append(open('Avaa'))
        if ((col.id === 'todo' || col.id === 'queued') && x.can.queue) {
          a.draggable = true
          a.ondragstart = (e) => {
            held = { from: col.id, k }
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', k.key)
          }
          a.ondragend = () => (held = null)
        }
        a.append(tools)
        box.append(a)
      }
      if (!col.cards.length) box.append(el('p', col.id === 'todo' ? 'Ei aloittamatonta hyväksyttyä vaatimusta.' : 'Tyhjä', 'pnone'))
      grid.append(box)
    }
    const page = el('div', null, 'board')
    page.append(head, grid)
    body.replaceChildren(page)
    icons()
    // A card that is somewhere else than it was slides there from its old place. A new one fades in.
    // Not after the window changed size: then every card is somewhere else and nothing moved.
    const sized = innerWidth + 'x' + innerHeight
    const same = sized === lastSize
    lastSize = sized
    if (!calm && same)
      for (const n of body.querySelectorAll('.bcard')) {
        const old = was.get(n.dataset.key),
          now = n.getBoundingClientRect()
        if (!old) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 })
        else if (Math.abs(old.left - now.left) > 1 || Math.abs(old.top - now.top) > 1) n.animate([{ transform: 'translate(' + (old.left - now.left) + 'px,' + (old.top - now.top) + 'px)' }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' })
      }
  }
  dialog('Työtaulu · ' + p.name)
  $('modal').classList.add('wide')
  draw()
  // The board follows the work while it is open: a look every few seconds, drawn again only when something moved.
  boardTimer = setInterval(async () => {
    if (p.id !== pid || held) return
    try {
      const next = await api('board')
      if (JSON.stringify(next) !== drawn) {
        x = next
        draw()
      }
    } catch {}
  }, 3000)
}
// The start view: what this project is, the one next step, what else waits, what runs and how
// things stand. The engine computes it; a button here only opens the thing it names.
async function homeView() {
  const pid = p.id
  let x
  try {
    x = await api('home')
  } catch {
    return $('home').replaceChildren()
  }
  // The tasks that wait for agent work, and the latest run of them in a row.
  let s
  try {
    if (conf.operations.includes('series')) s = await api('series')
  } catch {}
  if (c || p.id !== pid) return
  clearTimeout(seriesTimer)
  $('homeName').textContent = x.name
  $('subtitle').textContent = x.about || (x.tasks.length ? '' : 'Kerro omin sanoin, mitä haluat rakentaa.')
  const go = step
  const label = { proposal: 'Lue ehdotus', land: 'Avaa muutos', approve: 'Avaa päätökset', baseline: 'Avaa vahvistus', work: 'Toteuta agentilla', adopt: 'Näytä löydetyt', open: 'Avaa tehtävä', write: 'Kirjoita' }
  const names = ['Pyyntö', 'Vaatimus', 'Toteutus', 'Katselmointi', 'Valmis']
  // Where a task is on its way from a request to finished work.
  const track = (stage) => {
    const t = el('ol', null, 'track')
    t.setAttribute('aria-label', 'Vaihe: ' + names[stage])
    names.forEach((n, i) => t.append(el('li', n, i < stage ? 'done' : i === stage ? 'now' : '')))
    return t
  }
  const glyph = { adopt: 'folder', proposal: 'plan', land: 'check', approve: 'check', baseline: 'check', work: 'fork', open: 'chat', write: 'pen' }
  const icon = (name) => {
    const i = el('i')
    i.dataset.i = name
    return i
  }
  const next = el('section', null, 'next')
  const head = el('div', null, 'lead')
  const words = el('div')
  words.append(el('small', 'Seuraavaksi'), el('b', x.next.text))
  head.append(icon(glyph[x.next.action.do]), words)
  next.append(head)
  if (x.waiting[0]?.stage) next.append(track(x.waiting[0].stage))
  next.append(btn(label[x.next.action.do], go(x.next.action), 'primary'))
  const parts = [next]
  if (x.finished) parts.unshift(el('small', 'Viimeksi valmistui: ' + x.finished, 'finished'))
  // The state of the project as three figures: what is proven, how the tests stand, what waits.
  const h = x.health
  const tile = (value, name, cls, ring) => {
    const t = el('div', null, 'tile ' + (cls || ''))
    if (ring != null) {
      const r = el('span', null, 'ring')
      r.style.setProperty('--part', ring)
      t.append(r)
    }
    const w = el('div')
    w.append(el('b', value), el('small', name))
    t.append(w)
    return t
  }
  const tiles = el('div', null, 'tiles')
  tiles.append(
    tile(h.criteria ? h.proven + ' / ' + h.criteria : '–', h.criteria ? 'kriteeriä osoitettu testillä' : 'ei vielä vaatimuksia', '', h.criteria ? h.proven / h.criteria : 0),
    tile({ ok: 'Läpi', failed: 'Rikki', stale: 'Vanhentunut', none: 'Ei ajettu' }[h.tests], 'testit', 'tests ' + h.tests),
    tile(String(x.waiting.length), x.waiting.length === 1 ? 'asia odottaa sinua' : 'asiaa odottaa sinua', x.waiting.length ? 'due' : ''),
  )
  parts.push(tiles)
  const others = x.waiting.slice(1)
  if (others.length) {
    const list = el('section', null, 'waiting')
    list.append(el('small', 'Odottaa myös sinua'))
    for (const w of others) {
      const row = el('div', null, 'row')
      const text = el('span')
      text.append(el('b', w.title || w.text), el('small', w.title ? w.text : ''))
      row.append(icon(glyph[w.action.do]), text, btn(label[w.action.do], go(w.action)))
      list.append(row)
    }
    parts.push(list)
  }
  if (x.running.length) parts.push(el('p', 'Käynnissä: ' + x.running.map((r) => r.title).join(', '), 'running'))
  // Waiting tasks in a row: one start the person confirms. While it runs the view follows it.
  if (s?.run?.active) {
    const row = el('p', 'Peräkkäinen ajo käynnissä: tehtävä ' + (s.run.done.length + 1) + ', enintään ' + s.run.max + '. ', 'running series')
    row.append(
      btn('Pysäytä ajo', async () => {
        await api('series', { stop: true })
        homeView()
      }),
    )
    parts.push(row)
    seriesTimer = setTimeout(() => !c && p.id === pid && homeView(), 5000)
  } else {
    if (s?.run) {
      const row = el('p', 'Edellinen peräkkäinen ajo: agentille annettiin ' + s.run.done.length + (s.run.done.length === 1 ? ' tehtävä. ' : ' tehtävää. ') + s.run.stopped + ' ', 'running series')
      for (const d of s.run.done) row.append(btn((d.ok ? 'Ehdotus: ' : 'Kesken: ') + d.title, () => openChat(d.chat)), ' ')
      parts.push(row)
    }
    if (s?.queue.length >= 2) parts.push(btn('Tee odottavat tehtävät peräkkäin (' + s.queue.length + ')', () => seriesDialog(s), 'resume'))
  }
  // Picking up where the person left off, when that is not already named above.
  const last = chats.find((t) => !t.archived)
  if (last && !x.waiting.some((w) => w.action.chat === last.id)) parts.push(btn('Jatka keskustelua: ' + last.title, () => openChat(last.id), 'resume'))
  // The files of the latest saved change open from here, and the change itself is one press away.
  if (x.changed) {
    const row = el('p', 'Viimeksi yhdistetty muutos: ', 'changed')
    for (const name of x.changed.files) row.append(fileLink(name, name), ' ')
    if (x.changed.count > x.changed.files.length) row.append('ja ' + (x.changed.count - x.changed.files.length) + ' muuta ')
    row.append(
      btn('Näytä muutos', async () => {
        await openChat(x.changed.chat)
        $('messages').children[x.changed.index]?.scrollIntoView({ block: 'start' })
      }),
    )
    parts.push(row)
  }
  const notes = x.facts.filter((f) => /^(Este|Tilaus|Vaatimuksia ei ole vielä vahvistettu)/.test(f))
  if (notes.length) parts.push(el('small', notes.join(' '), 'notes'))
  // The latest the services have told of their limits. It is only as new as the last call to each.
  if (x.limits?.length) parts.push(el('small', 'Tilausten rajat, uusin tieto: ' + x.limits.join(' | '), 'notes'))
  $('home').replaceChildren(...parts)
  icons()
}
$('brand').onclick = () => $('new').click()
$('brand').onkeydown = (e) => {
  if (e.key === 'Enter') $('new').click()
}
// Requirement summary of the task. The decision and its wording come from the engine as they are.
async function trace() {
  const id = c?.id,
    pid = p.id
  let x
  try {
    x = await api('req')
  } catch {
    $('trace').hidden = true
    return
  }
  if (c?.id !== id || p.id !== pid) return
  $('trace').hidden = !x.present && x.trust !== 'baseline'
  $('traceHead').textContent =
    'Vaatimukset · ' + x.lines[0].replace('Päätös: ', '') + (x.scope ? ' · tehtävän kriteerit ' + x.scope.join(', ') : '')
  $('traceBody').replaceChildren(...traceRows(x))
}
function traceRows(x) {
  const chain = (k) => {
    const d = el('details'),
      body = el('div')
    d.append(el('summary', k.ref + ' · jäljitysketju'), body)
    d.ontoggle = async () => {
      if (d.open) body.replaceChildren(...(await api('req', { ref: k.ref, all: true })).lines.slice(1).map((l) => el('p', l)))
    }
    return d
  }
  return [...x.lines.slice(1).map((l) => el('p', l, /^[✖?]/.test(l) ? 'warning' : '')), ...x.criteria.map(chain)]
}
async function openChat(id) {
  const project = p.id,
    chat = await api('get', { id })
  if (p.id !== project) return
  // What arrived while the person was elsewhere is marked once, on opening.
  const before = seenAll()[id]
  freshFrom = Array.isArray(before) && Number.isInteger(before[1]) && before[1] < chat.body.length ? before[1] : null
  freshFor = id
  show(chat)
}
$('new').onclick = () => {
  arch = false
  $('find').value = ''
  show(null)
  $('text').focus()
}
async function projectChange() {
  remember()
  clearTimeout(timer)
  c = null
  ranges = new Map()
  historyMode = 'recent'
  budget = 'small'
  p = conf.projects.find((x) => x.id === $('projects').value)
  selected.clear()
  opened = new Set()
  rows = []
  shutReader()
  $('text').value = ''
  $('projects').title = p.root
  // The project's own pages open from another address than this view, also from another device.
  if (conf.preview) $('tryout').href = previewBase() + '/' + encodeURIComponent(p.name) + '/'
  arch = false
  $('filter').value = ''
  $('find').value = ''
  await refresh()
  // Every visit starts from the start view. The latest conversation is one press away on it.
  show(null)
}
$('projects').onchange = projectChange
// The project's own server, for an application that needs one to be tried. It runs in a virtual
// machine from a copy of the files, on a port of its own.
async function serverDialog(x, pick) {
  x ||= await api('server')
  if (x.running) {
    const r = x.running
    const local = el('a', 'Avaa tällä koneella: http://127.0.0.1:' + r.port + '/', 'tryout')
    local.href = 'http://127.0.0.1:' + r.port + '/'
    local.target = '_blank'
    local.rel = 'noopener'
    const rows = [el('p', 'Palvelin on käynnissä: ' + (r.from ? 'työkopio ' + r.from + ', muutoksia ei ole yhdistetty.' : 'päähaaran tila.') + ' Se pysyy käynnissä, kunnes pysäytät sen tai Fxtive suljetaan, enintään ' + (r.minutes >= 2880 ? Math.round(r.minutes / 1440) + ' vuorokautta.' : r.minutes + ' minuuttia.')), local]
    if (r.remote) {
      const far = el('a', 'Avaa etänä: ' + r.remote, 'tryout')
      far.href = r.remote
      far.target = '_blank'
      far.rel = 'noopener'
      rows.push(el('br'), far)
    }
    dialog('Kehityspalvelin · ' + p.name, ...rows, ...r.notes.map((n) => el('small', n)), ...(r.log.length ? [el('small', 'Palvelimen viimeisin tuloste'), el('pre', r.log.join('\n'))] : []))
    action('Päivitä', async () => serverDialog())
    action('Pysäytä palvelin', async () => serverDialog(await api('server', { stop: true })), true)
    return
  }
  const command = el('input')
  command.maxLength = 500
  command.value = x.saved?.command || ''
  command.placeholder = 'esimerkiksi node server.mjs'
  command.setAttribute('aria-label', 'Käynnistyskomento')
  const port = el('input')
  port.type = 'number'
  port.min = 1
  port.max = 65535
  port.value = x.saved?.port || 3000
  port.setAttribute('aria-label', 'Portti, jota palvelin kuuntelee')
  const source = el('select')
  source.setAttribute('aria-label', 'Mikä versio käynnistetään')
  source.add(option('', 'Päähaaran tila'))
  for (const name of x.copies) source.add(option(name, 'Työkopio ' + name + ' (ei vielä yhdistetty)'))
  if (pick && x.copies.includes(pick)) source.value = pick
  else if (x.copies.length) source.value = x.copies.at(-1)
  dialog(
    'Kehityspalvelin · ' + p.name,
    el('p', 'Käynnistä projektin oma palvelin kokeiltavaksi. Se ajetaan virtuaalikoneessa projektin kopiosta, eikä projektiin kirjoiteta mitään. Pelkkiä sivuja varten riittää Kokeile selaimessa.'),
    el('small', 'Käynnistyskomento. Ympäristömuuttuja PORT kertoo portin.'),
    command,
    el('small', 'Portti, jota palvelin kuuntelee virtuaalikoneessa'),
    port,
    el('small', 'Mikä versio käynnistetään'),
    source,
    el('small', 'Käynnistys kestää noin puoli minuuttia. Komento ja portti muistetaan tälle projektille.'),
  )
  action(
    'Käynnistä palvelin',
    async () => serverDialog(await api('server', { start: true, command: command.value, port: Number(port.value), ...(source.value ? { copy: source.value } : {}) })),
    true,
  )
}
$('devserver').onclick = () => serverDialog()
// The conversation as a list of the person's own messages. Choosing one goes to it and its answer.
$('outline').onclick = () => {
  if (!c || !prose) return
  const list = el('div', null, 'qlist')
  for (const item of prose.outline(c.body)) {
    const when = item.at ? new Date(item.at).toLocaleString('fi', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' : ''
    list.append(
      btn(when + item.text + (item.answers ? '' : ' · ei vastausta'), () => {
        close()
        const node = $('messages').children[item.index]
        if (!node) return
        node.scrollIntoView({ block: 'start' })
        node.classList.add('found')
        setTimeout(() => node.classList.remove('found'), 2500)
      }),
    )
  }
  dialog('Kysymykset · ' + (c.title || 'keskustelu'), el('small', 'Omat viestisi tässä keskustelussa. Valitse yksi, niin näkymä siirtyy siihen ja sen vastaukseen.'), list)
}
// A server that keeps running old code says so. Asked when the window is returned to, and now and then.
const ageCheck = async () => {
  try {
    $('stale').hidden = !(await api('init')).stale
  } catch {}
}
window.addEventListener('focus', ageCheck)
setInterval(ageCheck, 300000)
// An idea about Fxtive itself, written down while it is fresh. It goes to the maintainer's list, not to the project.
$('feedback').onclick = () => {
  const field = el('textarea')
  field.rows = 5
  field.maxLength = 4000
  field.setAttribute('aria-label', 'Idea Fxtiven kehittämiseen')
  dialog('Idea Fxtiven kehittämiseen', el('p', 'Kirjoita, mikä Fxtivessä hankaloitti tai mitä siitä puuttuu. Idea tallentuu omalle koneellesi Fxtiven ylläpidon luettavaksi, ei tähän projektiin.'), field)
  action(
    'Kirjaa idea',
    async () => {
      const done = await api('feedback', { text: field.value })
      dialog('Idea kirjattu', el('p', 'Kirjattu. Ylläpitoa odottaa nyt ' + done.waiting + (done.waiting === 1 ? ' idea.' : ' ideaa.')))
    },
    true,
  )
  field.focus()
}
// Removing a project shows first what goes, and asks for the project's name before anything happens.
$('dropproject').onclick = async () => {
  const seen = await api('remove')
  const field = el('input')
  field.maxLength = 100
  field.setAttribute('aria-label', 'Poistettavan projektin nimi')
  dialog(
    'Poista projekti ' + seen.name,
    el('p', 'Poistetaan pysyvästi: ' + seen.chats + (seen.chats === 1 ? ' keskustelu' : ' keskustelua') + ', projektin suunnitelma ja vaatimusten hyväksytty tila. Näitä ei saa takaisin.'),
    el('p', 'Tiedostot säilyvät: kansio nimetään uudelleen nimelle ' + seen.to + '.'),
    el('small', 'Vahvista kirjoittamalla projektin nimi: ' + seen.name),
    field,
  )
  action(
    'Poista projekti',
    async () => {
      const done = await api('remove', { confirm: seen.token, name: field.value.trim() })
      conf.projects = conf.projects.filter((x) => x.id !== p.id)
      $('projects').remove($('projects').selectedIndex)
      $('projects').value = conf.projects[0].id
      close()
      await projectChange()
      if (done.warnings.length) dialog('Projekti poistettu', ...done.warnings.map((w) => el('p', w)))
    },
    true,
  )
  field.focus()
}
// How the work of one project is carried out: the person's own choice, the same fields when the
// project is made and when the choice is changed later.
function policyFields(now) {
  const mode = el('select')
  mode.setAttribute('aria-label', 'Git-työtapa')
  mode.add(option('review', 'Katselmoitu: ehdotus omalle haaralleen ennen yhdistämistä'))
  mode.add(option('direct', 'Kokeileva: suoraan päähaaraan ilman haaraa'))
  mode.value = now.mode
  const push = el('input')
  push.type = 'checkbox'
  push.checked = now.push
  const label = el('label', null, 'check')
  label.append(push, ' Push etärepoon sallittu (jokainen kerta vahvistetaan erikseen)')
  return { mode, push, nodes: [el('p', 'Git-työtapa'), mode, label], value: () => ({ mode: mode.value, push: push.checked }) }
}
// What would leave is shown first, and exactly that is sent when confirmed.
async function pushDialog(whole) {
  const x = await api('push', whole ? { id: undefined, rev: undefined } : {})
  const none = !x.fresh && !x.commits.length
  dialog(
    'Push etärepoon',
    el('p', 'Haara ' + x.branch + ' → ' + x.remote + ' (' + x.url + ')' + (x.fresh ? ' · uusi haara etärepossa' : '')),
    ...(x.rewrite ? [el('p', 'Haara on rakennettu uudelleen päähaaran päälle, joten etärepon haara korvataan. Korvaus tehdään vain, jos etärepossa on yhä se tila, joka täällä viimeksi nähtiin.', 'warning')] : []),
    none ? el('p', 'Ei puskettavaa: etärepossa on jo sama tila.') : el('pre', x.commits.map((k) => k.id + '  ' + k.subject).join('\n') + (x.more ? '\n…' : '')),
    ...(x.pr ? [el('p', 'Samalla avataan PR GitHubiin, ellei se ole jo auki (oma gh-kirjautumisesi).')] : []),
    el('small', 'Fxtive ei koskaan pakota pushia eikä poista haaroja. Käytössä ovat oman Git-asennuksesi tunnukset.'),
  )
  if (none && !x.pr) return action('Sulje', close)
  action(
    none ? 'Avaa PR' : 'Puske ' + (x.commits.length || 'haara') + (x.pr ? ' ja avaa PR' : ''),
    async () => {
      const done = await api('push', { ...(whole ? { id: undefined, rev: undefined } : {}), confirm: x.token })
      const more = []
      if (done.pr) {
        const a = el('a', done.pr.url)
        a.href = done.pr.url
        a.target = '_blank'
        a.rel = 'noopener'
        const row = el('p', done.pr.existing ? 'PR on jo auki: ' : 'PR avattu: ')
        row.append(a)
        more.push(row)
      } else if (done.prNote) more.push(el('p', 'PR:ää ei avattu: ' + done.prNote))
      dialog('Pushattu', el('p', 'Haara ' + done.branch + ' on etärepossa ' + done.remote + '.'), ...more, ...(done.lines.length ? [el('pre', done.lines.join('\n'))] : []))
      action('Sulje', close)
    },
    true,
  )
}
$('policy').onclick = async () => {
  const f = policyFields(await api('policy'))
  dialog('Työtapa: ' + p.name, ...f.nodes, el('small', 'Asetus on omalla koneellasi projektin ulkopuolella, joten mikään muutosjoukko ei voi muuttaa sitä.'))
  action(
    'Tallenna',
    async () => {
      const saved = await api('policy', f.value())
      close()
      toast('Työtapa: ' + (saved.mode === 'direct' ? 'kokeileva' : 'katselmoitu') + (saved.push ? ', push sallittu' : ', ei pushia'))
    },
    true,
  )
  if (conf.operations.includes('push')) action('Puske nykyinen haara…', async () => (f.push.checked ? (await api('policy', f.value()), pushDialog(true)) : toast('Salli ensin push tälle projektille.')))
}
// A new project is made by name into the one folder the settings allow, and opened at once.
$('newproject').onclick = () => {
  const field = el('input')
  field.maxLength = 40
  field.placeholder = 'esimerkiksi retkipeli'
  field.setAttribute('aria-label', 'Projektin nimi')
  const how = conf.operations.includes('policy') ? policyFields({ mode: 'review', push: false }) : undefined
  dialog('Uusi projekti', el('p', 'Projekti luodaan kansioon ' + conf.root + '. Siihen tulee README, AGENTS.md, package.json, tyhjä testiprofiili ja Git-repo.'), field, el('small', 'Nimessä saa olla kirjaimia a–z, numeroita, väliviivoja ja alaviivoja.'), ...(how ? how.nodes : []))
  action(
    'Luo projekti',
    async () => {
      const made = await api('create', { name: field.value.trim(), ...(how ? how.value() : {}) })
      conf.projects.push(made.project)
      $('projects').add(option(made.project.id, made.project.name))
      $('projects').value = made.project.id
      close()
      await projectChange()
      // The open project is the confirmation. Only what did not go as asked is said.
      if (made.warnings.length) dialog('Projekti luotu', ...made.warnings.map((w) => el('p', w)))
    },
    true,
  )
  field.focus()
}
function message(m, index) {
  const a = el('article', null, m.role)
  const h = el('div', null, 'who')
  h.append(
    el(
      'b',
      { user: 'Sinä', note: 'Muistiinpano', pending: 'Kesken', error: 'Virhe' }[m.role] ||
        m.actual ||
        names[m.model] ||
        'Vastaus',
    ),
    el('span', new Date(m.at).toLocaleString('fi', { dateStyle: 'short', timeStyle: 'short' })),
  )
  if (!c.busy && ['user', 'assistant', 'note'].includes(m.role))
    h.append(
      btn(m.pinned ? 'Irrota' : 'Kiinnitä', async () => {
        const pos = $('scroll').scrollTop
        c = await api('pin', { index })
        render()
        $('scroll').scrollTop = pos
      }),
    )
  h.append(btn('Kopioi', () => copy(m.text)))
  if (!c.busy)
    h.append(
      btn('Haarauta', async () => {
        const chat = await api('fork', { index })
        arch = false
        show(chat)
        await refresh()
      }),
    )
  a.append(h)
  if (m.files?.length) a.append(el('small', m.files.join(' · ')))
  const content = el('div', null, 'bubble')
  let text = m.batch || m.proposal ? m.text.split('~~~fxtive')[0] : m.text
  if (m.role === 'pending' && c.busy) text = 'Vastaus on tekeillä…'
  shapeInto(content, text)
  a.append(content)
  if (m.usage) {
    const u = m.usage
    a.append(
      el(
        'small',
        'CLI · tokenit sisään ' +
          u.input +
          ' · ulos ' +
          u.output +
          (Number.isSafeInteger(u.read) ? ' · välimuistista ' + u.read : '') +
          (Number.isSafeInteger(u.created) ? ' · välimuistiin ' + u.created : ''),
      ),
    )
  }

  if (m.rejected)
    a.append(el('p', typeof m.rejected === 'string' ? m.rejected : 'Tarkista muutos.', 'warning'))
  // Web research in steps the person takes: the brief is read before it leaves, the search result
  // is marked as what it is, and the interpretation is an ordinary message about the project.
  if (m.brief && !c.busy && conf.models.includes('web'))
    a.append(
      el('small', 'Vain tämä toimeksianto lähtee verkkohakua tekevälle mallille ja sen tekemiin hakuihin. Lue se ja varmista, ettei siinä ole mitään luottamuksellista.'),
      btn('Hae verkosta tällä toimeksiannolla', () => submit(null, { mode: 'search', model: 'web', text: m.text }), 'primary'),
    )
  if (m.research) {
    a.append(el('small', 'Verkkohaun tulos: muiden kirjoittamaa, tarkistamatonta tietoa. Lähteet ovat tekstissä.'))
    if (!c.busy) a.append(btn('Tulkitse projektin kannalta', () => submit(null, { mode: 'auto', research: index, text: 'Tulkitse mukana oleva verkkohaun tulos tämän projektin kannalta. Mitä siitä seuraa meille, mikä jää epävarmaksi ja mitä suosittelet? Älä ehdota vaatimusmuutosta, ellen pyydä.' }), 'primary'))
  }
  if (m.proposal)
    a.append(
      m.taken?.length ? el('small', 'Vaatimusehdotus, kirjattu: ' + m.taken.map((x) => x.ref).join(', ')) : el('span'),
      btn('Tarkista vaatimusehdotus', () => proposalDialog({ index })),
    )
  // Accepted criteria can be handed to the agent from here. The start is confirmed in its own dialog.
  if (m.scope?.length && !c.busy && !c.archived && conf.operations.includes('delegate') && index === c.body.findLastIndex((x) => x.scope?.length))
    a.append(btn('Toteuta agentilla', () => workDialog(m.scope), 'primary'))
  // A change set that is still in the worker's copy can be tried in the browser before it is saved.
  if (m.copy && conf.preview && m.batch && !m.batch.applied && !m.superseded) {
    // Said plainly where the change is and where it is tried, so nobody has to look for a folder.
    const row = el('div', null, 'tryrow')
    const link = el('a', 'Kokeile tätä ehdotusta selaimessa', 'tryout')
    link.href = previewBase() + '/' + encodeURIComponent(m.copy) + '/'
    link.target = '_blank'
    link.rel = 'noopener'
    row.append(el('b', 'Missä kokeilen?'), el('small', 'Muutos on vasta työkopiossa, ei vielä projektissa. Avaa se tästä ennen yhdistämistä:'), link)
    // An application that needs its own server is started from the same copy.
    if (conf.operations.includes('server')) row.append(btn('Käynnistä tämä ehdotus palvelimena', () => serverDialog(undefined, m.copy), 'flink'))
    a.append(row)
  }
  if (m.role === 'user' && m.review) a.append(el('small', 'Lähti kommenttina avoimeen muutokseen: agentti jatkaa samassa työkopiossa.'))
  // What the worker says the change is for. It becomes a draft requirement when the change is saved,
  // with the wording the person leaves here, and is never accepted by that.
  if (m.draft && m.batch && !m.batch.applied && !m.superseded) {
    const box = el('div', null, 'draftreq')
    box.append(el('b', 'Tämä muutos toteuttaa: '), el('span', m.draft.text), el('small', 'Luonnos, ei vielä hyväksytty vaatimus. Kirjataan luonnoksena, kun yhdistät muutoksen.'))
    if (m.draft.criteria.length) {
      const more = el('details')
      more.append(el('summary', 'Kriteerit (' + m.draft.criteria.length + ')'), ...m.draft.criteria.map((k) => el('p', k.text + (k.checks.length ? ' · testit: ' + k.checks.map((x) => x.slice(x.indexOf('#') + 1)).join(', ') : ' · ei testiä'))))
      box.append(more)
    }
    if (!c.busy && !c.archived && conf.operations.includes('redraft'))
      box.append(
        btn('Muokkaa', () => draftDialog(index, m.draft), 'flink'),
        btn('Älä kirjaa', async () => {
          c = await api('redraft', { index, drop: true })
          render()
        }, 'flink'),
      )
    a.append(box)
  }
  // Pictures of the result, such as a worker's screenshots. Each is fetched when the message is drawn.
  if (m.shots?.length) {
    const strip = el('div', null, 'shots')
    for (const s of m.shots) {
      const img = el('img')
      img.alt = 'Kuvakaappaus ' + s.name
      img.loading = 'lazy'
      const fig = el('figure')
      fig.append(img, el('figcaption', s.name + ' · ' + Math.ceil(s.size / 1024) + ' kt'))
      strip.append(fig)
      api('shot', { index, name: s.name }).then((x) => {
        img.src = 'data:' + x.type + ';base64,' + x.data
        // The whole picture opens in the wide dialog.
        img.onclick = () => {
          const big = el('img')
          big.src = img.src
          big.alt = img.alt
          dialog(s.name, big)
          $('modal').classList.add('wide')
        }
      })
    }
    a.append(strip)
  }
  if (m.batch) {
    const d = m.batch,
      r = m.report
    const canComment = m.model === 'työkopio' && !d.applied && !m.superseded && !c.busy && !c.archived && conf.operations.includes('delegate')
    const diff = (comment = false) =>
      d.changes.flatMap((f) => {
        // A comment names the line in the proposed file, which is what the agent has in its copy.
        let shift = 0
        // An asset has no lines: its name, size and where the bytes are until they are saved.
        if (f.asset) return [el('b', f.name + (d.applied ? ' · resurssi yhdistetty · ' : ' · uusi resurssi · ') + Math.ceil(f.asset.size / 1024) + ' kt'), el('pre', d.applied ? f.name : f.asset.root + '/' + f.name, 'plus')]
        return f.parts
          .map((e) => {
            const at = e.line + shift
            shift += (e.after ? e.after.split('\n').length : 0) - (e.before ? e.before.split('\n').length : 0)
            return [
            // The name opens the whole file with this change shown in its place, when the file is there.
            (f.created && !d.applied) || (f.removed && d.applied)
              ? el('b', f.name + (f.created ? ' · uusi tiedosto' : ' · poistettu'))
              : btn(f.name + (f.created ? ' · uusi tiedosto' : f.removed ? ' · poistetaan' : ' · rivi ' + e.line) + ' · näytä tiedostossa', () => viewFile(f.name, f.created || f.removed ? [] : f.parts, !!d.applied), 'flink head'),
            el('pre', (d.applied ? e.after : e.before) || '(tyhjä)', 'minus'),
            el('pre', (d.applied ? e.before : e.after) || '(poista)', 'plus'),
            ...(comment && canComment ? [btn('Kommentoi tätä kohtaa', () => commentDialog(c.id, f.name, f.removed ? undefined : at), 'flink')] : []),
          ]})
          .flat()
      })
    a.append(
      el(
        'p',
        d.changes.length +
          ' tiedostoa · korjauksia ' +
          (m.trail?.length || 0) +
          '/2' +
          (d.applied ? ' · yhdistetty, alla kumoaminen' : ''),
      ),
      ...(m.round ? [el('small', 'Katselmointikierros ' + m.round.n + ' · ' + (m.round.changed.length ? 'edellisestä muuttui: ' + m.round.changed.join(', ') : 'ei muutoksia edelliseen'))] : []),
      ...diff(true),
    )
    if (canComment) {
      const rows = reviews.get(c.id) || []
      a.append(btn('Kommentoi koko ehdotusta', () => commentDialog(c.id)))
      if (rows.length) a.append(btn('Lähetä ' + rows.length + (rows.length === 1 ? ' kommentti' : ' kommenttia') + ' agentille korjattavaksi', () => reviewDialog(), 'primary'))
    }
    if (r) a.append(...testResult(r))
    if (m.superseded) a.append(el('small', m.discarded ? 'Hylätty. Tätä muutosta ei yhdistetty.' : m.merged ? 'Jo päähaarassa: yhdistetty muualla, esimerkiksi yhdistetyn pull requestin kautta.' : 'Korvattu uudella kierroksella.'))
    else if (!c.busy) {
      if (!d.applied) {
        const test = btn('Testaa ehdotus', async () => {
          const id = c.id
          test.disabled = true
          test.textContent = 'Testataan…'
          try {
            const next = await api('verify', { index })
            if (c?.id === id) {
              c = next
              render()
            }
          } finally {
            test.disabled = false
            test.textContent = 'Testaa ehdotus'
          }
        })
        a.append(test)
        // One review of the whole result: the same gates as the single steps, in order.
        if (conf.edit && conf.operations.includes('land'))
          a.append(btn('Katselmoi ja yhdistä päähaaraan', () => landDialog(), 'primary'))
          if (conf.operations.includes('discard')) a.append(btn('Hylkää muutos', () => discardDialog(), 'quiet'))
        if (conf.operations.includes('branch')) a.append(btn('Näytä Git-haarana', () => branchDialog()))
        if (conf.allowNode)
          a.append(
            el('small', 'Testit voivat suorittaa ehdotettua koodia. Tarkista muutos ennen testiä.'),
          )
        if (r && !r.ok && !r.missing) {
          if (m.stop) a.append(el('p', m.stop, 'warning'))
          else a.append(btn('Korjaa rajatusti', () => submit(index)))
        }
      }
      if (!conf.edit) a.append(el('small', 'Kirjoitus vaatii --edit-valinnan käynnistyksessä.'))
      else if (d.applied || r?.ok || r?.missing)
        a.append(
          btn(d.applied ? 'Kumoa muutos' : 'Tarkista ja hyväksy', () => {
            dialog(
              d.applied ? 'Kumotaanko muutos?' : 'Kirjoitetaanko muutos?',
              el('p', p.root),
              ...diff(),
              el(
                'p',
                r?.missing && !d.applied
                  ? 'Testiprofiili puuttuu. Hyväksyt muutoksen ilman testejä.'
                  : 'Tämä muuttaa paikallisia tiedostoja.',
                r?.missing ? 'warning' : '',
              ),
            )
            action('Peruuta', close)
            action(
              'Vahvista kirjoitus',
              async () => {
                const next = await api(d.applied ? 'undo' : 'apply', {
                  index,
                  digest: d.id,
                  untested: r?.missing === true,
                })
                if (next.id === c?.id) {
                  c = next
                  close()
                  render()
                  toast('Tallennettu')
                }
              },
              true,
            )
          }),
        )
    }
  }
  // The worker's latest answer says where its unsaved change is tried, in the conversation itself:
  // the address is Fxtive's to give, from the copy it made, and the worker is told not to guess one.
  if (m.role === 'assistant' && String(m.model).startsWith('vm-') && conf.preview && index === c.body.findLastIndex((x) => x.role === 'assistant' && String(x.model).startsWith('vm-'))) {
    const open = c.body.findLast((x) => x.copy && x.batch && !x.batch.applied && !x.superseded)
    if (open) {
      const line = el('p', 'Fxtive: muutos on työkopiossa, ei vielä projektissa. Kokeile sitä tästä: ', 'tryline')
      const link = el('a', previewBase() + '/' + encodeURIComponent(open.copy) + '/', 'tryout')
      link.href = previewBase() + '/' + encodeURIComponent(open.copy) + '/'
      link.target = '_blank'
      link.rel = 'noopener'
      line.append(link)
      a.append(line)
    }
  }
  return a
}
function render() {
  clearTimeout(timer)
  hint()
  $('limits').textContent = c ? 'Rajat · ' + (c.quota - c.used) : 'Rajat'
  place()
  $('messages').replaceChildren(...(c?.body || []).map(message))
  // The file panel shows what waits unsaved here, so it follows when a change arrives or is saved.
  const waitKey = (c?.body || []).filter((m) => m.batch && !m.batch.applied && !m.superseded).map((m) => m.batch.id).join()
  if (waitKey !== shownWait) {
    shownWait = waitKey
    drawFiles()
  }
  if (c) {
    if (freshFrom !== null && freshFor === c.id) [...$('messages').children].forEach((node, i) => i >= freshFrom && c.body[i].role !== 'user' && node.classList.add('fresh'))
    markSeen(c)
  }
  $('outline').hidden = !c || !c.body.some((m) => m.role === 'user')
  $('welcome').hidden = !!c?.body.length
  $('title').textContent = c?.title || 'Uusi keskustelu'
  $('status').textContent = c?.busy
    ? 'Käynnissä'
    : c?.archived
      ? 'Arkistoitu'
      : c
        ? 'Tallennettu'
        : 'Paikallinen'
  for (const id of ['rename', 'archive', 'export']) $(id).hidden = !c || c.busy
  $('archiveWord').textContent = c?.archived ? 'Palauta' : 'Arkistoi'
  $('erase').hidden = !c || c.busy || !conf.operations.includes('erase')
  $('busy').hidden = !c?.busy
  // An unsaved change of this conversation can always be tried from the foot of the view, where the
  // person is when they ask about it, and not only from its card further up.
  const unsaved = conf.preview && c?.body.findLast((m) => m.copy && m.batch && !m.batch.applied && !m.superseded)
  $('trynow').hidden = !unsaved
  if (unsaved) {
    const link = el('a', 'Kokeile muutosta selaimessa', 'tryout')
    link.href = previewBase() + '/' + encodeURIComponent(unsaved.copy) + '/'
    link.target = '_blank'
    link.rel = 'noopener'
    $('trynow').replaceChildren(el('span', 'Tässä keskustelussa on yhdistämätön muutos.'), link)
  }
  $('send').disabled = !!(c?.busy || c?.archived || waiting)
  $('scroll').scrollTop = $('scroll').scrollHeight
  if (c?.busy) {
    const id = c.id
    timer = setTimeout(async () => {
      const next = await api('get')
      if (c?.id !== id) return
      if (next.busy) {
        timer = setTimeout(() => {
          if (c?.id === id) render()
        }, 900)
        return
      }
      c = next
      render()
      await refresh()
    }, 650)
  }
}
$('stop').onclick = () => api('stop')
$('rename').onclick = () => {
  const field = el('input')
  field.value = c.title
  field.maxLength = 100
  dialog('Keskustelun nimi', field)
  action(
    'Tallenna',
    async () => {
      c = await api('rename', { title: field.value })
      close()
      render()
      await refresh()
    },
    true,
  )
}
$('archive').onclick = async () => {
  c = await api('archive')
  arch = !!c.archived
  render()
  await refresh()
}
// A conversation goes for good only after the person saw what goes with it.
$('erase').onclick = async () => {
  const x = await api('erase')
  dialog('Poista keskustelu', el('p', 'Keskustelu ”' + x.title + '” poistetaan pysyvästi. Poistoa ei voi kumota. Jos haluat vain piilottaa keskustelun, arkistoi se.'), ...fate(x))
  action(
    'Poista pysyvästi',
    async () => {
      await api('erase', { confirm: x.token })
      close()
      arch = false
      show(null)
      await refresh()
      toast('Keskustelu poistettu.')
    },
    true,
  )
}
$('export').onclick = () => {
  dialog(
    'Vie keskustelu',
    el(
      'p',
      'Tallenna luettava kopio tai siirrä viestit toiseen Fxtive-työtilaan. Tarkista yksityiset tiedot ennen jakamista.',
    ),
  )
  action('Siirrettävä JSON', () => {
    const messages = c.body
      .filter((m) => ['note', 'user', 'assistant'].includes(m.role))
      .map(({ role, text, at }) => ({ role, text, at }))
    const file = new Blob([JSON.stringify({ format: 'fxtive-chat-v1', title: c.title, messages })], {
      type: 'application/json',
    })
    if (file.size > 550000) throw Error('Keskustelu on liian suuri siirtoon. Käytä Markdown-vientiä.')
    const link = el('a')
    link.href = URL.createObjectURL(file)
    link.download = 'fxtive-' + c.id + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  })
  action(
    'Markdown',
    () => {
      const a = el('a')
      a.href = URL.createObjectURL(
        new Blob(
          [
            '# ' +
              c.title +
              '\n\n' +
              c.body.map((m) => '## ' + m.role + ' · ' + names[m.model] + '\n\n' + m.text).join('\n\n'),
          ],
          { type: 'text/markdown' },
        ),
      )
      a.download = 'fxtive-' + c.id + '.md'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    },
    true,
  )
}
// By default there is one field: a question gets an answer and a request for a change becomes a
// proposal for the requirements. The other ways of working are shown only when asked for.
function advanced(on) {
  if (on !== undefined) localStorage.setItem('fx-advanced', on ? '1' : '0')
  const shown = localStorage.getItem('fx-advanced') === '1'
  document.body.classList.toggle('advanced', shown)
  if (!shown) $('mode').value = 'auto'
  // Without the asked-for extras nothing is picked by hand: whatever was attached is let go.
  if (on === false) {
    selected.clear()
    ranges = new Map()
    drawFiles()
  }
  hint()
  return shown
}
function hint() {
  const note = $('mode').value === 'note'
  $('model').disabled = note
  $('hint').textContent = note
    ? 'Tallennetaan vain tälle koneelle.'
    : !document.body.classList.contains('advanced')
      ? typeof conf === 'object' && conf?.operations?.includes('delegate')
        ? 'Kysy tai pyydä muutosta. Agentti lukee projektin itse, mitään ei tarvitse liittää. Enter lähettää, Shift+Enter tekee rivinvaihdon.'
        : 'Kysy tai pyydä muutosta. Näet ennen lähetystä, mitä mallille lähtee. Enter lähettää, Shift+Enter tekee rivinvaihdon.'
      : 'Syöte ≤ ' +
      { small: 12, normal: 32, large: 96 }[budget] +
      ' kt · Esikatselu ennen lähetystä · ⌘ / Ctrl + Enter'
}
$('mode').onchange = hint
advanced()
// Research starts with a brief written by the model that knows the project. Nothing leaves for the
// web before the person has read the brief and pressed the search.
$('research').onclick = () => {
  const text = $('text').value.trim()
  if (!text) {
    $('text').placeholder = 'Kirjoita, mitä haluat selvittää verkosta, ja paina Tutki verkosta uudelleen…'
    return $('text').focus()
  }
  submit(null, { mode: 'brief', text })
}
document.querySelectorAll('[data-start]').forEach(
  (b) =>
    (b.onclick = () => {
      $('text').value = b.dataset.start
      // Planning and review go to the model named for them. The menu shows it and can change it.
      const role = conf.roles?.[b.dataset.role]
      if (role && conf.models.includes(role)) $('model').value = role
      $('text').focus()
    }),
)
// Enter sends and Shift+Enter makes a new line, as in other places where people write messages.
// On a touch keyboard Enter stays a new line, since there is no Shift to hold, and the button sends.
// A key that only finishes a composed character (as in Japanese input) sends nothing.
$('text').onkeydown = (e) => {
  if (e.key !== 'Enter' || e.isComposing) return
  const touch = matchMedia('(pointer: coarse)').matches
  if (e.ctrlKey || e.metaKey || (!e.shiftKey && !e.altKey && !touch)) {
    e.preventDefault()
    if (!$('send').disabled) $('send').click()
  }
}

function testResult(r) {
  return [
    el(
      'b',
      r.red
        ? r.ok
          ? 'Näyttö kunnossa'
          : 'Näyttö puuttuu: muutetun testin pitää epäonnistua vanhalla koodilla'
        : r.missing
          ? 'Testiprofiili puuttuu'
          : r.ok
            ? 'Testit läpi'
            : 'Testi epäonnistui',
    ),
    ...r.stages.flatMap((t) => [
      el(
        'p',
        t.name +
          ' · ' +
          (t.ok ? 'läpi' : 'hylätty') +
          ' · ' +
          t.count +
          ' hyväksyttyä tai tarkistettua syötettä',
      ),
      ...(t.detail ? [el('pre', t.detail, 'minus')] : []),
    ]),
  ]
}
$('context').onclick = async () => {
  const text = $('text').value.trim()
  if (!text) return toast('Kuvaile ensin tehtävä viestikentässä.')
  const id = c?.id,
    project = p.id
  const x = await api('context', {
    text,
    files: [...selected].map((name) => ({ name, ...ranges.get(name) })),
    model: $('model').value,
    history: historyMode,
    budget,
  })
  if (id !== c?.id || p.id !== project) return
  dialog(
    'Kokoa konteksti',
    el(
      'p',
      'Paikallinen haku · ' +
        x.scanned +
        ' tiedostoa tutkittu. ' +
        (x.limited ? 'Hakua rajattiin. ' : '') +
        (x.picks.length
          ? 'Tarkista ehdotukset. Omat valintasi säilyvät.'
          : 'Ei lisäehdotuksia. Valitse tiedostot itse tai muuta rajaa.'),
    ),
  )
  const options = x.picks.map((f) => {
    const label = el('label'),
      box = el('input')
    box.type = 'checkbox'
    box.checked = true
    label.className = 'suggestion'
    label.append(
      box,
      el('b', f.name + (f.start ? ' · ' + f.start + '–' + f.end : '')),
      el('small', f.reason + ' · noin ' + f.bytes + ' tavua'),
    )
    $('body').append(label)
    return { f, box }
  })
  action('Peruuta', close)
  if (options.length)
    action(
      'Liitä valitut',
      () => {
        for (const { box, f } of options)
          if (box.checked) {
            selected.add(f.name)
            if (f.start) ranges.set(f.name, { start: f.start, end: f.end })
          }
        drawFiles()
        close()
      },
      true,
    )
}
// stage names a step of web research: its own mode, model and text, whatever the fields hold.
async function submit(repair = null, stage) {
  const mode = stage?.mode ?? (repair == null ? $('mode').value : 'edit')
  const model = stage?.model ?? $('model').value

  const text = stage?.text ?? (repair == null ? $('text').value.trim() : 'Korjaa ehdotus')
  if (!text) {
    $('text').focus()
    return
  }
  if (waiting) return
  waiting = true
  $('send').disabled = true
  const project = p.id
  try {
    if (c && c.used >= c.quota && mode !== 'note' && model !== 'manual') {
      limits()
      return
    }
    if (!c) {
      const fresh = await api('new')
      if (p.id !== project) return
      c = fresh
      drafts.delete(p.id)
    }
    // With an isolated worker at hand the message goes straight to it: it reads the project itself,
    // answers or proposes a change, and nothing is picked, attached or previewed here. A message
    // written while its proposal is open is a comment on that proposal, in the same copy.
    const worker = conf.operations.includes('delegate') && (conf.models.includes(conf.roles?.work) && conf.roles.work.startsWith('vm-') ? conf.roles.work : conf.models.find((x) => x.startsWith('vm-')))
    if (worker && repair == null && !stage && mode === 'auto' && !selected.size) {
      const review = text.length <= 1000 && c.body.some((m) => m.batch && !m.batch.applied && !m.superseded && m.model === 'työkopio')
      const go = async (leave) => {
        const chat = await api('delegate', { model: worker, background: true, ...(review ? { comments: [{ text }] } : { text, talk: true }), ...leave })
        $('text').value = ''
        $('dock').classList.remove('open')
        drafts.delete(chat.id)
        if ($('modal').open) close()
        show(chat)
      }
      const attempt = async (leave = {}) => {
        try {
          await go(leave)
        } catch (e) {
          if (/raja on täynnä/.test(e.message)) {
            // A full subscription: the person may still start this one work.
            dialog('Tilauksen raja', el('p', e.message, 'warning'))
            action('Lähetä silti', () => attempt({ ...leave, over: true }), true)
          } else if (/on yhdistämätön muutos/.test(e.message)) {
            // Work that waits unsaved elsewhere: the new work would not see it. The person decides.
            let waits = []
            try {
              waits = (await api('home')).waiting.filter((w) => w.action?.do === 'land' && w.action.chat !== c.id).slice(0, 3)
            } catch {}
            dialog(
              'Yhdistämätön työ odottaa',
              el('p', e.message, 'warning'),
              el('p', 'Kolme tapaa jatkaa: yhdistä odottava muutos ensin, jatka sen päältä (uusi ehdotus sisältää silloin myös sen muutokset), tai aloita päähaaran tilasta erikseen.'),
            )
            action('Näytä odottavat muutokset', () => (close(), show(null)), true)
            for (const w of waits) action('Jatka muutoksen päältä: ' + w.title, () => attempt({ ...leave, onto: w.action.chat }))
            action('Aloita erikseen päähaaran tilasta', () => attempt({ ...leave, apart: true }))
          } else throw e
        }
      }
      await attempt()
      return
    }
    // Without a selection of their own the user still expects the model to read the project:
    // the local search picks the files and the preview shows them, each one removable.
    const own = repair != null || mode === 'search' ? [] : [...selected].map((name) => ({ name, ...ranges.get(name) }))
    let auto = []
    if (repair == null && ['auto', 'talk', 'req', 'edit'].includes(mode) && !own.length) {
      const found = await api('context', { text, files: [], model, history: historyMode, budget })
      if (p.id !== project) return
      auto = found.picks.map((f) => ({ ...f, on: true }))
    }
    const chosen = () => [
      ...own,
      ...auto.filter((f) => f.on).map(({ name, start, end }) => ({ name, ...(start ? { start, end } : {}) })),
    ]
    const args = {
      mode,
      repair,
      model,
      ...(stage?.research !== undefined ? { research: stage.research } : {}),
      text,
      files: chosen(),
      history: historyMode,
      budget,
      id: c.id,
      rev: c.rev,
      project,
    }
    async function send() {
      const next = await api('send', args)
      if (next.id !== c?.id) return
      if (repair == null) {
        $('text').value = ''
        $('dock').classList.remove('open')
        selected.clear()
        ranges = new Map()
        drafts.delete(next.id)
      }
      drawFiles()
      close()
      c = next
      render()
      await refresh()
    }
    if (args.mode === 'note') {
      await send()
      return
    }
    const manual = args.model === 'manual'
    const info = el('p'),
      limit = el('div'),
      picked = el('div'),
      included = el('p'),
      payload = el('pre'),
      details = el('details')
    const stats = el('p')
    details.append(el('summary', 'Näytä koko syöte'), stats, payload)
    const check = el('input')
    check.type = 'checkbox'
    check.checked = repair == null && historyMode !== 'none'
    const label = el('label')
    label.append(check, ' Käytä tämän keskustelun aiempia viestejä')
    dialog(
      manual ? 'Siirrä keskustelu käsin' : 'Lähetä · ' + names[args.model],
      info,
      limit,
      picked,
      included,
      repair == null
        ? label
        : el(
            'p',
            'Korjaus käyttää alkuperäistä tehtävää, lähdeotteita, ehdotusta ja virhetietoja. Tarkista syöte ennen lähetystä.',
          ),
      details,
    )
    const who = ['fable', 'claude', 'opus'].includes(args.model) ? el('p', 'Tarkistetaan tiliä…') : null
    const reply = el('textarea')
    reply.rows = 5
    reply.placeholder = 'Liitä mallin vastaus tähän'
    if (manual) {
      $('body').append(el('p', 'Kopioi syöte omaan tekoälypalveluusi ja tuo vastaus takaisin.'), reply)
      action('Kopioi syöte', () => copy(payload.textContent))
    } else
      $('body').append(
        el(
          'p',
          args.model === 'codex'
            ? 'Codex käyttää ChatGPT-kirjautumista ja tilisi käyttörajaa. Yksi käynnistys voi sisältää useita mallivaiheita. Tarkista syöte ennen lähetystä.'
            : 'Kutsu kuluttaa tilauksen käyttörajaa. Fable voi käyttää maksullisia krediittejä ilman lisäkysymystä. Tarkista käyttörajat ennen lähetystä.',
          'warning',
        ),
        ...(who ? [who] : []),
      )
    const ok = action(
      manual ? 'Tallenna vastaus' : 'Lähetä nyt',
      () => {
        args.answer = reply.value
        return send()
      },
      true,
    )
    async function preview() {
      ok.disabled = true
      payload.textContent = ''
      args.history = check.checked ? (historyMode === 'none' ? 'recent' : historyMode) : 'none'
      let x
      for (;;) {
        args.files = chosen()
        try {
          x = await api('preview', args)
          break
        } catch (e) {
          // A pick that does not fit this mode's limit is dropped, never the user's own file.
          const last = auto.findLast((f) => f.on)
          if (!last) throw e
          last.on = false
        }
      }
      // The files are Fxtive's own pick and nothing is asked of the person: the list is there to look at and change, closed until opened.
      const wasOpen = picked.querySelector('details')?.open
      picked.replaceChildren()
      if (auto.length) {
        const fold = el('details', null, 'picks'),
          on = auto.filter((f) => f.on).length
        fold.open = Boolean(wasOpen)
        fold.append(el('summary', 'Fxtive liittää itse ' + on + (on === 1 ? ' tiedoston' : ' tiedostoa') + ' mallin luettavaksi' + (mode === 'edit' ? ' ja muokattavaksi' : '') + '. Sinun ei tarvitse valita mitään. Näytä tai muuta'))
        picked.append(fold)
        for (const f of auto) {
          const row = el('label', null, 'suggestion'),
            box = el('input')
          box.type = 'checkbox'
          box.checked = f.on
          box.onchange = async () => {
            f.on = box.checked
            await preview()
          }
          row.append(box, el('b', f.name + (f.start ? ' · ' + f.start + '–' + f.end : '')), el('small', f.reason))
          fold.append(row)
        }
      } else if (repair == null && !own.length)
        picked.append(el('p', 'Projektissa ei ole vielä lähdetiedostoja, joita liittää. Malli saa tiedostojen nimet, eikä sinun tarvitse valita mitään.'))
      if (c?.id !== args.id || p.id !== args.project) {
        close()
        return
      }
      args.digest = x.digest
      payload.textContent = x.prompt
      included.textContent =
        (x.selected || args.files)
          .map((f) => f.name + (f.start ? ' (' + f.start + '–' + f.end + ')' : ''))
          .join(', ') + (x.history === 'pinned' ? ' · Vain kiinnitetty historia' : '')
      info.textContent = p.name + ' · ' + (x.selected || args.files).length + ' tiedostoa'
      stats.textContent =
        x.sent +
        ' lähiviestiä · ' +
        x.pins +
        ' kiinnitettyä · ' +
        x.bytes +
        ' / ' +
        x.max +
        ' tavua · arviolta ' +
        x.estimate +
        ' syötetokenia (karkea arvio)'
      // What Fxtive itself has spent of this subscription. The provider's real limit is not visible.
      limit.replaceChildren()
      const u = x.usage
      if (u) {
        const until = u.resets ? ' Vapautuu noin ' + new Date(u.resets).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' }) + '.' : ''
        limit.append(
          el(
            'p',
            'Tilaus ' + u.provider + ': ' + u.calls + (u.limit?.calls ? ' / ' + u.limit.calls : '') + ' kutsua ja ' + u.tokens + (u.limit?.tokens ? ' / ' + u.limit.tokens : '') + ' tokenia viimeisen ' + u.hours + ' h aikana.' +
              (u.state === 'over' ? (u.refused ? ' Palvelu kieltäytyi viimeksi: raja on täynnä.' : ' Asettamasi raja on täynnä.') + until : u.state === 'near' ? ' Raja on lähellä.' + until : ''),
            u.state === 'ok' ? '' : 'warning',
          ),
        )
        if (u.reported) {
          const pct = (x) => (x == null ? 'ei tietoa' : Math.round(x * 100) + ' % käytetty')
          limit.append(
            el(
              'p',
              'Palvelun oma ilmoitus klo ' + new Date(u.reported.at).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' }) + ': 5 h ' + pct(u.reported.five) + ', viikko ' + pct(u.reported.week) + '. Muu käyttö samalla tilauksella voi nostaa lukua.',
              u.state === 'ok' ? '' : 'warning',
            ),
          )
        }
        args.over = undefined
        if (u.state !== 'ok' && u.other) {
          const move = () => {
            close()
            $('model').value = u.other
            toast('Tilauksen ' + u.provider + ' raja on ' + (u.state === 'over' ? 'täynnä' : 'lähellä') + '. Malliksi vaihdettiin ' + names[u.other] + '.')
            // The send in progress ends first, then the same message is previewed for the other model.
            setTimeout(() => submit(), 0)
          }
          // The setting decides whether the other subscription is taken at once. Sending is still confirmed.
          if (conf.onLimit === 'switch' && u.state === 'over') return move()
          limit.append(btn('Vaihda malliin ' + names[u.other], move))
        }
        if (u.state === 'over') {
          args.over = true
          ok.textContent = 'Lähetä silti'
        }
      }
      if (who) who.textContent = 'Tili: ' + (await api('auth')).account
      ok.disabled = false
    }
    check.onchange = async () => {
      check.disabled = true
      try {
        await preview()
      } finally {
        check.disabled = false
      }
    }
    check.disabled = true
    try {
      await preview()
    } finally {
      check.disabled = false
    }
  } finally {
    waiting = false
    $('send').disabled = !!(c?.busy || c?.archived)
  }
}
$('send').onclick = () => submit()
// On a narrow screen the composer folds to one line while a conversation is read.
$('text').addEventListener('focus', () => $('dock').classList.add('open'))
$('messages').addEventListener('click', () => $('dock').classList.remove('open'))
$('settings').onclick = () => {
  dialog(
    'Yhteydet ja tallennus',
    el('b', p.name),
    el('p', p.root),
    el('b', 'Käytössä · ' + conf.models.map((x) => names[x]).join(', ')),
    el(
      'p',
      'Käsin-tilassa voit käyttää omaa tekoälypalveluasi. Suora yhteys vaatii käynnistysvalinnan --claude, --codex tai --vm.',
    ),
    el(
      'p',
      'Historia ja hyväksyttyjen muutosten varmuuskopiot ovat paikallisesti tiedostossa ~/.fxtive/factory.sqlite. Arkistointi säilyttää tiedot.',
    ),
    el(
      'p',
      conf.edit
        ? 'Muokkaus sallittu vahvistuksella.'
        : 'Vain luku. Käynnistä --edit-valinnalla salliaksesi kirjoitukset.',
    ),
  )
  const ways = el('label'),
    box = el('input')
  box.type = 'checkbox'
  box.id = 'ways'
  box.checked = advanced()
  box.onchange = () => advanced(box.checked)
  ways.append(box, ' Näytä lisävalinnat: työtavat (suora muutosehdotus, muistiinpano) sekä tiedostojen ja rivien liittäminen viestiin käsin')
  $('body').append(ways)
  action('Tuo keskustelu', () => {
    const file = el('input')
    file.type = 'file'
    file.accept = '.json'
    file.onchange = async () => {
      const src = file.files[0]
      if (!src) return
      if (src.size > 550000) throw Error('Liian suuri tiedosto')
      const chat = await api('import', { data: JSON.parse(await src.text()) })
      close()
      arch = false
      show(chat)
      await refresh()
    }
    file.click()
  })
  if (conf.models.includes('fable'))
    action('Tarkista Claude-kirjautuminen', async () => {
      const { account } = await api('auth')
      toast('Claude.ai-kirjautuminen löytyi: ' + account + '. Mallia ei kutsuttu.')
    })
}
$('plan').onclick = () => planDialog()
$('board').onclick = () => boardDialog()
$('diffs').onclick = () => compareDialog()
// How work moves, drawn from the engine's own description: states in columns from start to end,
// every step a numbered line between two of them, and under the picture what each number is and
// who takes it. The way of working can be changed to see how the others differ.
async function flowDialog(mode) {
  const x = await api('flow', mode ? { mode } : {})
  const W = 150,
    H = 62,
    GX = 84,
    GY = 22
  const layers = [...new Set(x.nodes.map((n) => n.layer))].sort((a, b) => a - b)
  const rows = Math.max(...x.nodes.map((n) => n.row)) + 1
  const spot = new Map(x.nodes.map((n) => [n.id, n]))
  const at = new Map(x.nodes.map((n) => [n.id, { x: 12 + layers.indexOf(n.layer) * (W + GX), y: 12 + n.row * (H + GY) }]))
  const back = x.edges.filter((e) => spot.get(e.to).layer <= spot.get(e.from).layer)
  const floor = 12 + rows * (H + GY)
  const width = layers.length * W + (layers.length - 1) * GX + 24,
    height = floor + back.length * 10 + 14
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('width', width)
  svg.setAttribute('height', height)
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', 'Työn kulku kaaviona. Sama sisältö on lueteltuna kaavion alla.')
  const part = (tag, attrs, text) => {
    const e = document.createElementNS(ns, tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
    if (text !== undefined) e.textContent = text
    svg.append(e)
    return e
  }
  const who = { sinä: 'you', agentti: 'agent', malli: 'agent', Fxtive: 'self' }
  // Every line is made of straight parts that stay in the gaps between the columns. A step forward
  // leaves the right side of its state, runs along that state's own row, and turns in the gap just
  // before the state it goes to. A step back drops in the gap left of its state, runs under all the
  // states and comes up into the one it returns to. Each number sits where its line begins.
  const forward = x.edges.filter((e) => !back.includes(e))
  const share = (list, key, e) => {
    const same = list.filter((o) => key(o) === key(e))
    return (same.indexOf(e) + 1) / (same.length + 1)
  }
  const label = (e, cx, cy) => {
    part('circle', { cx, cy, r: 8.5, class: 'fnum ' + who[e.by] })
    part('text', { x: cx, y: cy + 3.5, class: 'fnumt', 'text-anchor': 'middle' }, e.letter)
  }
  const marks = []
  for (const e of forward) {
    const a = at.get(e.from),
      b = at.get(e.to)
    const out = forward.filter((o) => o.from === e.from),
      into = forward.filter((o) => spot.get(o.to).layer === spot.get(e.to).layer)
    const y1 = a.y + H * share(forward, (o) => o.from, e),
      y2 = b.y + H * share(forward, (o) => o.to, e),
      turn = b.x - GX + 36 + (into.indexOf(e) % 4) * 6
    part('path', { d: 'M' + (a.x + W) + ' ' + y1 + ' H' + turn + ' V' + y2 + ' H' + b.x, class: 'fedge ' + who[e.by], 'marker-end': 'url(#fhead-' + who[e.by] + ')' })
    marks.push([e, a.x + W + 11 + (out.indexOf(e) % 2) * 17, y1])
  }
  for (const [k, e] of back.entries()) {
    const a = at.get(e.from),
      b = at.get(e.to)
    const y1 = a.y + H - 9 - (back.filter((o) => o.from === e.from).indexOf(e)) * 10,
      drop = a.x - 12 - (back.filter((o) => spot.get(o.from).layer === spot.get(e.from).layer).indexOf(e) % 3) * 8,
      low = floor + 4 + k * 10,
      x2 = b.x + W * share(back, (o) => o.to, e)
    part('path', { d: 'M' + a.x + ' ' + y1 + ' H' + drop + ' V' + low + ' H' + x2 + ' V' + (b.y + H), class: 'fedge ' + who[e.by], 'marker-end': 'url(#fhead-' + who[e.by] + ')' })
    marks.push([e, drop, Math.min(low - 10, a.y + H + 12 + (k % 2) * 16)])
  }
  for (const [e, cx, cy] of marks) label(e, cx, cy)
  const defs = document.createElementNS(ns, 'defs')
  for (const k of ['you', 'agent', 'self']) {
    const m = document.createElementNS(ns, 'marker')
    for (const [a, v] of Object.entries({ id: 'fhead-' + k, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' })) m.setAttribute(a, v)
    const tip = document.createElementNS(ns, 'path')
    tip.setAttribute('d', 'M0 0L10 5L0 10z')
    tip.setAttribute('class', 'fhead ' + k)
    m.append(tip)
    defs.append(m)
  }
  svg.prepend(defs)
  const stage = el('div', null, 'fstage')
  stage.style.width = width + 'px'
  stage.style.height = height + 'px'
  stage.append(svg)
  for (const n of x.nodes) {
    const box = el('div', null, 'fnode ' + n.kind)
    box.append(el('b', n.code, 'fcode'), el('span', n.label))
    box.title = n.note
    Object.assign(box.style, { left: at.get(n.id).x + 'px', top: at.get(n.id).y + 'px', width: W + 'px', height: H + 'px' })
    stage.append(box)
  }
  const scroll = el('div', null, 'fscroll')
  scroll.append(stage)
  const pick = el('select')
  pick.setAttribute('aria-label', 'Työtapa, jonka kulku näytetään')
  pick.append(...x.modes.map((m) => option(m.id, m.name + (m.id === x.own ? ' (tämän projektin työtapa)' : ''))))
  pick.value = x.mode
  pick.onchange = () => flowDialog(pick.value)
  // Under the picture the same thing in words: each state with what it means, and the steps that can
  // be taken from it as alternatives a, b, c, each with who takes it and where it leads.
  const name = new Map(x.nodes.map((n) => [n.id, n.code + ' ' + n.label]))
  const list = el('div', null, 'fstates')
  for (const n of x.nodes) {
    const group = el('div', null, 'fstate'),
      head = el('p')
    head.append(el('b', n.code + ' ' + n.label), el('span', ' · ' + n.note))
    const steps = el('ul', null, 'fsteps')
    for (const e of x.edges.filter((o) => o.from === n.id)) {
      const li = el('li')
      li.append(el('b', e.letter + ') ' + e.by, 'fwho ' + who[e.by]), el('span', ': ' + e.label + ' → ' + name.get(e.to)))
      steps.append(li)
    }
    group.append(head, ...(steps.children.length ? [steps] : []))
    list.append(group)
  }
  dialog('Työn kulku', pick, el('p', x.modes.find((m) => m.id === x.mode).text), el('small', 'Vasemmalta oikealle: numero on vaihe ja kirjain vaihtoehto, joten 1A, 1B ja 1C ovat kolme tapaa aloittaa. Pieni kirjain viivan alussa on askel, jonka voi ottaa siitä tilasta; samat kirjaimet ovat alla tilan kohdalla. Vihreä: sinä teet. Sininen: agentti tai malli tekee. Harmaa: Fxtive tekee itse.'), scroll, list)
  $('modal').classList.add('wide', 'full')
  // The whole picture is shown at once: it is made smaller to fit the window, never larger.
  stage.style.zoom = String(Math.min(1, (scroll.clientWidth - 2) / width))
}
$('help').onclick = () => flowDialog()
// What happened at the remote is brought in: first how the pull requests stand, then, confirmed, the main line is fetched forward.
$('sync').onclick = async () => {
  const x = await api('sync')
  dialog('Hae muutokset etärepossa', ...x.lines.map((l) => el('p', l)))
  action(
    'Hae päähaara',
    async () => {
      const done = await api('sync', { confirm: x.token })
      await refresh()
      if (c) c = await api('get')
      render()
      dialog('Haettu', ...done.lines.map((l) => el('p', l)))
    },
    true,
  )
}
$('overview').onclick = async () => {
  const x = await api('status')
  dialog(
    'Projektin tilanne',
    ...x.requirements.flatMap((r) => [
      el('b', r.id + ' · ' + (r.title || '(ei otsikkoa)')),
      el(
        'p',
        r.state + ' · ' + (r.spec || 'ei speksiä') + ' · ' + (r.tests.join(', ') || 'ei testejä'),
        r.state === 'linkitetty' ? '' : 'warning',
      ),
    ]),
    el(
      'p',
      x.requirements.length
        ? 'Linkit ovat tiedostossa fxtive.tests.json, kentässä requirements.'
        : 'Vaatimuksia ei löytynyt. Otsikoi speksi muodossa "# TUNNUS-1 · Nimi".',
    ),
    ...(x.loose.length ? [el('p', 'Testit ilman vaatimusta: ' + x.loose.join(', '), 'warning')] : []),
    el(
      'p',
      !x.last
        ? 'Testejä ei ole ajettu tämän käynnistyksen aikana.'
        : (x.last.ok ? 'Viimeisin testiajo meni läpi' : 'Viimeisin testiajo epäonnistui') +
            (x.last.current ? '.' : ', mutta projekti on muuttunut sen jälkeen.'),
    ),
    ...(await requirementPanel()),
  )
}
// Draft with one sentence, then approve after seeing the exact change. Same engine commands as the terminal.
async function requirementPanel() {
  const d = await api('req', { all: true })
  const rows = [el('b', 'Vaatimusten tarkistus · ' + d.lines[0].replace('Päätös: ', '')), ...traceRows(d)]
  if (!conf.edit || !conf.operations.includes('draft')) return rows
  const again = () => $('overview').onclick()
  const field = el('input')
  field.id = 'newreq'
  field.maxLength = 2000
  field.placeholder = 'Uusi vaatimus yhdellä lauseella'
  rows.push(
    field,
    btn('Kirjaa luonnos', async () => {
      await api('draft', { text: field.value })
      await again()
      trace()
    }),
  )
  rows.push(
    btn('Tuo ehdotus', () => {
      // The same format a model answers in, written by hand or by another tool.
      const area = el('textarea')
      area.id = 'proposal'
      area.rows = 10
      area.placeholder = '{"format":"fxtive-proposal","version":1,"items":[…]}'
      dialog('Tuo vaatimusehdotus', el('p', 'Liitä fxtive-proposal-muotoinen JSON. Mitään ei kirjata ennen kuin hyväksyt näkemäsi kohdat.'), area)
      action('Tarkista', () => proposalDialog({ proposal: JSON.parse(area.value) }), true)
    }),
  )
  if (d.trust !== 'baseline')
    rows.push(
      btn('Vahvista lähtötaso', async () => {
        const x = await api('baseline')
        dialog(
          'Lähtötason vahvistus',
          el('p', 'Projektin nykyinen tila vahvistetaan luotetuksi lähtötasoksi: ' + x.requirements + ' vaatimusta, ' + x.criteria + ' kriteeriä, joista suojattuja ' + x.protected + '.'),
          el('p', 'Testivalinta: ' + (x.tests.join(', ') || 'ei testejä')),
          ...x.problems.map((f) => el('p', 'Korjattava ensin: ' + f.code + ' ' + f.target + ' · ' + f.message, 'warning')),
        )
        if (!x.problems.length)
          action(
            'Vahvista',
            async () => {
              await api('baseline', { confirm: x.token })
              await again()
              trace()
            },
            true,
          )
      }),
    )
  else if (d.findings.some((f) => f.key))
    rows.push(
      btn('Hyväksy muutokset', async () => {
        const seen = await api('approve')
        const reason = el('input')
        reason.id = 'reason'
        reason.maxLength = 500
        reason.placeholder = 'Perustelu'
        dialog(
          'Hyväksy muutokset',
          ...seen.pending.flatMap((f) => [
            el('b', f.code + ' · ' + f.target),
            el('p', f.before !== f.after ? '− ' + (f.before ?? '(ei ollut)') + '\n+ ' + (f.after ?? '(poistuu)') : f.message),
          ]),
          reason,
        )
        action(
          'Hyväksy',
          async () => {
            await api('approve', { confirm: seen.token, reason: reason.value })
            await again()
            trace()
          },
          true,
        )
      }),
    )
  return rows
}
// A requirement proposal from a model reply or a pasted file. Every change of a choice or of a
// wording asks the engine again and draws its answer, and the button confirms that drawn answer by
// its token. What is accepted is therefore exactly what is on the screen.
// One comment for the agent, on a place in the proposal or on the whole of it.
function commentDialog(id, file, line) {
  const box = el('textarea')
  box.id = 'reviewtext'
  box.rows = 3
  dialog('Kommentti agentille', el('p', file ? file + (line ? ' · rivi ' + line : '') : 'Koko ehdotusta koskeva kommentti'), box)
  action('Peruuta', close)
  action(
    'Lisää kommentti',
    () => {
      const text = box.value.trim()
      if (!text) return
      reviews.set(id, [...(reviews.get(id) || []), { ...(file ? { file } : {}), ...(line ? { line } : {}), text }])
      close()
      render()
    },
    true,
  )
}
// The gathered comments leave as one correction round. The start is confirmed here.
function reviewDialog() {
  const id = c.id,
    rows = reviews.get(id) || []
  const model = conf.models.includes(conf.roles?.work) && conf.roles.work.startsWith('vm-') ? conf.roles.work : conf.models.find((x) => x.startsWith('vm-'))
  dialog(
    'Lähetä kommentit agentille',
    el('p', 'Agentti (' + (names[model] || model) + ') korjaa ehdotustaan samassa työkopiossa virtuaalikoneessa, enintään 20 vuoroa ja 15 minuuttia. Uusi ehdotus korvaa nykyisen ja kertoo, mikä muuttui. Projektiin ei kirjoiteta mitään.'),
    el('p', 'Agenttityö kuluttaa tilauksen käyttörajaa selvästi enemmän kuin yksi kysymys.', 'warning'),
    ...rows.map((k) => el('p', (k.file ? k.file + (k.line ? ':' + k.line : '') + ' · ' : '') + k.text)),
  )
  action('Tyhjennä kommentit', () => {
    reviews.delete(id)
    close()
    render()
  })
  action(
    'Lähetä agentille',
    async () => {
      const chat = await api('delegate', { model, comments: rows, background: true })
      reviews.delete(id)
      close()
      show(chat)
    },
    true,
  )
}
// The open change sets as a Git branch to read with any tool. Nothing in the folder changes.
async function branchDialog() {
  const x = await api('branch')
  dialog(
    'Katselmointihaara',
    ...x.lines.map((l) => el('p', l)),
    el('small', 'Ilman push-lupaa Fxtive ei puske mitään. GitHubiin omalla komennollasi: git push -u origin ' + x.review.branch + ' ja avaa PR. Yhdistäminen vie muutokset päähaaraan yhtenä commitina ja poistaa haaran.'),
  )
  action('Sulje', close)
  if (conf.operations.includes('push') && (await api('policy')).push) action('Puske haara…', () => pushDialog(false))
}
// The person's own wording of the draft requirement. The number of criteria stays: each keeps its tests.
function draftDialog(index, draft) {
  const field = (value, label) => {
    const f = el('input')
    f.value = value
    f.maxLength = 2000
    f.setAttribute('aria-label', label)
    return f
  }
  const text = field(draft.text, 'Vaatimus')
  const rows = draft.criteria.map((k, i) => field(k.text, 'Kriteeri ' + (i + 1)))
  dialog('Luonnosvaatimus', el('p', 'Vaatimus yhdellä lauseella. Se kirjataan luonnoksena, kun yhdistät muutoksen.'), text, ...(rows.length ? [el('h3', 'Kriteerit')] : []), ...rows)
  action(
    'Tallenna teksti',
    async () => {
      c = await api('redraft', { index, text: text.value, criteria: rows.map((r) => r.value) })
      $('modal').close()
      render()
    },
    true,
  )
}
async function landDialog(proof = false) {
  const extra = proof ? { proof: true } : {}
  const x = await api('land', extra)
  // What is saved is read here first, as a pull request is: the worker's own description, then every
  // file with its changed lines against the saved project. The engine gives both.
  // The save is never held up by the reading view: when the lines cannot be shown, the reason is said instead.
  const v = await (conf.operations.includes('changes') ? api('changes') : Promise.resolve({})).then(
    (made) => ({ summary: [], files: [], ...made }),
    (e) => ({ summary: [], files: [], note: e.message }),
  )
  const told = v.summary.map((text) => {
    const box = el('div', null, 'bubble mdfile')
    shapeInto(box, text)
    return box
  })
  const few = v.files.reduce((n, f) => n + f.rows.length, 0) <= 300
  const shown = v.files.map((f) => {
    const d = el('details', null, 'cfile'),
      head = el('summary'),
      pre = el('pre', null, 'source')
    head.append(el('b', f.name), el('small', f.how + ' · +' + f.added + ' −' + f.removed))
    for (const r of f.rows) {
      const row = el('div', null, r.kind === 'same' ? '' : r.kind)
      if (r.kind === 'hunk') row.append(el('span', r.text))
      else row.append(el('span', String(r.now ?? r.old), 'no'), el('span', (r.kind === 'plus' ? '+ ' : r.kind === 'minus' ? '− ' : '  ') + r.text))
      pre.append(row)
    }
    d.open = few
    d.append(head, ...(f.rows.length ? [pre] : []), ...(f.more ? [el('small', 'Ero jatkuu: ' + f.more + ' riviä lisää.')] : []))
    return d
  })
  dialog(
    'Katselmoi ja yhdistä päähaaraan',
    ...(told.length ? [el('b', 'Agentin kuvaus muutoksesta'), ...told] : []),
    ...(shown.length ? [el('b', 'Muuttuvat tiedostot · ' + shown.length), ...shown] : []),
    ...(v.note ? [el('small', 'Muutoksen rivejä ei voitu näyttää: ' + v.note)] : []),
    el(
      'p',
      'Fxtive ajaa testit, yhdistää muutokset päähaaraan järjestyksessä, linkittää testit ja sulkee tehtävän. Ensimmäinen vaihe, joka ei mene läpi, pysäyttää loput.',
    ),
    ...x.batches.flatMap((b) => [
      ...(b.accept || !shown.length ? [el('b', 'Muutosjoukko ' + (b.index + 1) + (b.accept ? ' · testimuutos vaatimukselle ' + b.accept.join(', ') : ''))] : []),
      ...(shown.length ? [] : [el('p', b.files.join(', '))]),
    ]),
    ...(x.links.length ? [el('b', 'Linkitettävät testit'), ...x.links.map((l) => el('p', l.ref + ' ← ' + l.check))] : []),
    ...(x.draft ? [el('b', 'Kirjataan luonnosvaatimus'), el('p', x.draft.text), ...x.draft.criteria.map((k) => el('p', '· ' + k)), el('small', 'Yhdistäminen ei hyväksy vaatimusta: se jää luonnokseksi, kunnes hyväksyt sen erikseen.')] : []),
    ...(proof ? [el('p', 'Nämä testit yhdistetään todistavina: ne osoittavat käytöstä, joka toimii jo, joten niiden ei tarvitse ensin epäonnistua. Niiden pitää mennä läpi nykyisellä koodilla.', 'warning')] : []),
    el(
      'p',
      x.scope
        ? 'Tehtävän kriteerit: ' + x.scope.join(', ')
        : 'Tehtävällä ei ole nimettyjä kriteerejä, joten sitä ei suljeta.',
    ),
  )
  if (shown.length) $('modal').classList.add('review')
  action(
    'Yhdistä päähaaraan',
    async () => {
      const done = await api('land', { ...extra, confirm: x.token })
      c = await api('get')
      render()
      await refresh()
      // A stopped save names the ways on, and each is a button here: nobody has to write the request to the agent by hand.
      const worker = conf.models.includes(conf.roles?.work) && conf.roles.work.startsWith('vm-') ? conf.roles.work : conf.models.find((m) => m.startsWith('vm-'))
      const ask = worker && done.ways?.find((n) => n.do === 'comment')
      dialog(
        done.stopped ? 'Pysähtyi' : 'Yhdistetty',
        el(
          'p',
          'Yhdistetty ' +
            done.applied.length +
            ' / ' +
            x.batches.length +
            ' muutosjoukkoa · linkitetty ' +
            done.linked +
            ' testiä · tehtävä ' +
            (done.closed ? 'suljettu' : 'avoin') +
            (done.remaining ? ' · ' + done.remaining + ' kriteeriä vielä ilman läpäistyä näyttöä' : '') +
            (done.drafted ? ' · luonnosvaatimus ' + done.drafted.id + ' kirjattu, ei hyväksytty' + (done.drafted.missing.length ? ' (' + done.drafted.missing.length + ' nimettyä testiä ei löytynyt)' : '') : '') +
            (done.cleared ? ' · työkopio poistettu, koska kaikki siitä on nyt projektissa' : '') +
            (done.retracted ? (done.retracted.removed ? ' · haara ' + done.retracted.branch + ' poistettu etärepossa ' + done.retracted.remote + (done.retracted.closed ? ' ja sen pull request suljettu' : '') : ' · etärepon haaraa ei voitu poistaa (' + (done.retracted.note || 'tuntematon syy') + '): sulje pull request itse') : '') +
            (done.absorbed ? ' · samalla yhdistyi keskustelun ' + done.absorbed.map((x) => '"' + x + '"').join(', ') + ' muutos' : ''),
        ),
        ...(done.stopped ? [el('p', done.stopped, 'warning')] : []),
        ...(ask ? [el('b', 'Agentille lähtevä pyyntö'), el('p', ask.text), el('small', 'Agentti (' + (names[worker] || worker) + ') jatkaa samassa työkopiossa. Agenttityö kuluttaa tilauksen käyttörajaa selvästi enemmän kuin yksi kysymys.')] : []),
        ...(done.commit ? [el('small', done.commit.id ? 'Git-commit ' + done.commit.id + ' · ' + done.commit.files.length + ' tiedostoa' : 'Git-commit jäi tekemättä: ' + done.commit.note)] : []),
        ...(done.project ? [el('small', done.project)] : []),
        ...(done.advice ? [el('p', done.advice + ' Avaa tiedosto ja valitse Rikkomiskoe.')] : []),
      )
      for (const n of done.ways || []) {
        if (n.do === 'discard') action(n.label, () => discardDialog())
        else if (n.do === 'proof') action(n.label, () => landDialog(true))
        else if (n === ask)
          action(
            n.label,
            async () => {
              const chat = await api('delegate', { model: worker, comments: [{ text: n.text }], background: true })
              close()
              show(chat)
            },
            true,
          )
      }
    },
    true,
  )
}
async function proposalDialog(source, select, edits = {}) {
  const x = await api('propose', { ...source, select, edits })
  const again = (nextSelect, nextEdits = edits) => proposalDialog(source, nextSelect, nextEdits)
  const names = { add: 'Uusi vaatimus', criterion: 'Uusi kriteeri', change: 'Muutos', retire: 'Poisto', link: 'Linkki', protect: 'Suojaus' }
  const row = (i) => {
    const box = el('input')
    box.type = 'checkbox'
    box.checked = x.selected.includes(i.key)
    box.disabled = i.problems.length > 0
    box.dataset.key = i.key
    box.onchange = () => again(box.checked ? [...x.selected, i.key] : x.selected.filter((k) => k !== i.key))
    const head = el('label')
    head.append(box, el('b', ' ' + names[i.op] + ' ' + (i.target || '?') + (i.protected ? ' [suojattu]' : '') + (i.kind ? ' (' + i.kind + ')' : '')))
    const rows = [head]
    if (i.before !== undefined) rows.push(el('p', (i.op === 'retire' ? 'Poistuu: ' : '− ') + i.before))
    if (i.text !== undefined) {
      // The person's own wording. The proposal is asked again with it before it can be accepted.
      const field = el('input')
      field.value = i.text
      field.maxLength = 2000
      field.dataset.edit = i.key
      field.disabled = box.disabled
      field.onchange = () => field.value.trim() && again(x.selected, { ...edits, [i.key]: field.value.trim() })
      rows.push(field)
    } else rows.push(el('p', i.check || i.component || i.why || ''))
    for (const c of i.criteria || []) rows.push(el('p', c.ref + ' · ' + c.text))
    if (i.why && i.op !== 'retire') rows.push(el('small', 'Perustelu: ' + i.why))
    if (i.affects?.criteria.length && !['link', 'protect'].includes(i.op))
      rows.push(el('small', 'Vaikuttaa: ' + i.affects.criteria.join(', ') + ' · testit: ' + (i.affects.tests.join(', ') || 'ei testejä') + (i.affects.components.length ? ' · komponentit: ' + i.affects.components.join(', ') : '')))
    if (i.renew?.length) rows.push(el('small', 'Näyttö uusittava: nykyiset testit on kirjoitettu nykyiselle tekstille.'))
    for (const p of i.problems) rows.push(el('p', 'Ei voi hyväksyä: ' + p, 'warning'))
    return rows
  }
  const mine = x.items.filter((i) => i.by === 'user'),
    extra = x.items.filter((i) => i.by !== 'user')
  dialog(
    'Vaatimusehdotus',
    ...(x.request ? [el('p', 'Pyyntö: ' + x.request)] : []),
    ...(x.understood ? [el('p', 'Ymmärretty: ' + x.understood)] : []),
    ...(mine.length ? [el('h3', 'Pyysit')] : []),
    ...mine.flatMap(row),
    ...(extra.length ? [el('h3', 'Lisäehdotukset, joita et pyytänyt (' + x.origin + ')')] : []),
    ...extra.flatMap(row),
    ...(x.constraints.length ? [el('h3', 'Noudatettavat nykyiset rajoitteet')] : []),
    ...x.constraints.map((c) => el('p', c.found ? c.ref + (c.protected ? ' [suojattu]' : '') + ' · ' + c.text : c.ref + ' · ei löydy rekisteristä')),
    ...(x.conflicts.length ? [el('h3', 'Mahdolliset ristiriidat')] : []),
    ...x.conflicts.map((c) => el('p', c.text + (c.declared ? ' (ehdottajan havainto)' : ''), 'warning')),
    ...(x.questions.length ? [el('h3', 'Päätettävä ennen toteutusta')] : []),
    ...x.questions.map((q) => el('p', q.text + (q.options.length ? ' · ' + q.options.join(' | ') : ''))),
    ...x.problems.map((p) => el('small', 'Ohitettu ' + p.target + ': ' + p.message)),
    ...(x.trust === 'baseline' ? [] : [el('p', 'Lähtötasoa ei ole vahvistettu: kohdat kirjataan luonnoksina eikä mitään hyväksytä.', 'warning')]),
  )
  if (conf.edit && conf.operations.includes('draft') && x.selected.length)
    action(
      (x.trust === 'baseline' ? 'Hyväksy valitut' : 'Kirjaa valitut luonnoksina') + ' (' + x.selected.length + ')',
      async () => {
        const done = await api('propose', { ...source, select: x.selected, edits, confirm: x.token })
        close()
        toast('Kirjattu: ' + done.made.map((m) => m.ref).join(', '))
        if (source.index !== undefined) show(await api('get'))
        trace()
        // The accepted work can go straight to the agent. That start is its own decision in its own dialog.
        if (source.index !== undefined && done.scoped?.length && conf.operations.includes('delegate')) workDialog(done.scoped)
      },
      true,
    )
  // The other two answers to a proposal: ask for a better one, or leave it waiting.
  if (source.index !== undefined) {
    action('Pyydä korjausta', () => {
      close()
      $('text').value = 'Korjaa edellistä vaatimusehdotusta: '
      $('dock').classList.add('open')
      $('text').focus()
    })
    action('Jätä myöhemmäksi', close)
  }
  $('body').append(el('small', x.trust === 'baseline' ? 'Hyväksyminen kirjaa vaatimukset voimaan. Projektin koodi ei muutu vielä: toteutus on erillinen askel, ja sen tulos tulee sinulle tarkistettavaksi.' : 'Kirjaaminen ei muuta projektin koodia.'))
}
// Taking an existing project into use: what was found is shown first, and it is written only as
// drafts and only when the person says so. Nothing is accepted here.
async function adoptDialog() {
  const x = await api('adopt')
  const inv = x.inventory
  dialog(
    'Ota projekti käyttöön',
    el('p', 'Fxtive luki projektin testit ja speksit. Alla on, mitä löytyi. Mitään ei ole vielä kirjattu.'),
    el('b', 'Testit: ' + inv.tests.found.length + ' tiedostoa, ' + inv.tests.cases + ' nimettyä testiä'),
    ...inv.tests.found.slice(0, 20).map((f) => el('small', f)),
    ...(inv.specs.length ? [el('b', 'Speksit'), el('small', inv.specs.join(', '))] : []),
    el('b', 'Toteutus'),
    el('small', 'Testien kattamia tiedostoja ' + inv.code.known.length + ', kartoittamatta ' + inv.code.unmapped.length + ' (mikään testi ei tuo niitä).'),
    el('b', 'Kirjattaisiin luonnoksiksi'),
    ...(x.added.length + x.observed.length ? [] : [el('small', 'Ei kirjattavia vaatimuksia.')]),
    ...x.added.map((r) => el('small', r.id + ' · ' + r.text + ' · ' + r.checks.length + ' testiä')),
    ...x.observed.map((r) => el('small', r.id + ' · havaittu nykyinen käyttäytyminen, ei vielä vaatimus · ' + r.source + ' · ' + r.criteria.length + ' testiä')),
    el('p', 'Havaittu käyttäytyminen kertoo, mitä ohjelma tekee nyt, ei mitä sen pitäisi tehdä. Luonnokset eivät ole voimassa ennen kuin vahvistat lähtötason.', 'warning'),
  )
  const writes = (!inv.profile && inv.tests.found.length) || x.added.length + x.observed.length
  if (writes && conf.edit && conf.operations.includes('draft'))
    action(
      'Kirjaa luonnoksiksi',
      async () => {
        await api('adopt', { write: true })
        close()
        toast('Kirjattu luonnoksina. Mikään ei ole hyväksytty.')
        refresh()
        homeView()
        trace()
      },
      true,
    )
}
// Every task that waits for agent work, one after another on one start. The person sees the list,
// what ends the run and that nothing is saved by it.
let seriesTimer
function seriesDialog(s) {
  const model = conf.models.includes(conf.roles?.work) && conf.roles.work.startsWith('vm-') ? conf.roles.work : conf.models.find((x) => x.startsWith('vm-'))
  const max = Math.min(s.cap, s.queue.length)
  const list = el('ul')
  list.id = 'serieslist'
  for (const q of s.queue.slice(0, max)) list.append(el('li', q.title + ' · ' + q.ids.join(', ') + (q.later ? ' (ensimmäinen erä: ' + q.later + ' vaatimusta jää myöhempään ajoon)' : '')))
  dialog(
    'Tee odottavat tehtävät peräkkäin',
    el('p', 'Agentti (' + (names[model] || model) + ') tekee tehtävät yksi kerrallaan virtuaalikoneessa, kunkin omassa työkopiossaan päähaaran tilasta, enintään 20 vuoroa ja 15 minuuttia tehtävää kohti. Jokainen tulos jää ehdotuksena omaan keskusteluunsa odottamaan, että testaat ja hyväksyt sen. Ajo ei tallenna mitään projektiin.'),
    list,
    ...(s.queue.length > max ? [el('p', 'Yhdellä käynnistyksellä ajetaan enintään ' + s.cap + ' tehtävää. Loput ' + (s.queue.length - max) + ' jäävät odottamaan.', 'warning')] : []),
    el('p', 'Ajo päättyy, kun tehtävät loppuvat, jokin tehtävä epäonnistuu tai jää kesken, pysäytät ajon, tai tilauksen viiden tunnin rajasta on käytetty 80 % tai viikon rajasta 90 %. Rajatieto on palvelun viimeisin ilmoitus: agenttityö ei itse päivitä sitä, joten pitkä ajo voi kuluttaa enemmän kuin luku näyttää.', 'warning'),
    el('small', 'Tehtävät eivät näe toistensa tuloksia. Jos kaksi muuttaa samaa tiedostoa, jälkimmäisen yhdistäminen voi pysähtyä ja tehtävä pitää antaa uudelleen.'),
  )
  action(
    'Aloita ajo',
    async () => {
      await api('series', { model, confirm: s.token, max })
      close()
      homeView()
    },
    true,
  )
}
// Agent work on accepted criteria, in the background. The person sees the task, the limits and what
// it costs, and may allow one continuation after the five-hour limit resets. Nothing is allowed by default.
function workDialog(criteria) {
  const every = [...new Set(criteria.map((ref) => ref.split('/')[0]))]
  const ids = every.slice(0, 8)
  const model = conf.models.includes(conf.roles?.work) && conf.roles.work.startsWith('vm-') ? conf.roles.work : conf.models.find((x) => x.startsWith('vm-'))
  const task = el('textarea'),
    resume = el('input'),
    line = el('label', null, 'check')
  task.id = 'worktask'
  task.rows = 4
  task.value = 'Toteuta hyväksytyt vaatimukset ' + ids.join(', ') + '.'
  resume.type = 'checkbox'
  resume.id = 'workresume'
  line.append(resume, el('span', 'Jos tilauksen viiden tunnin raja täyttyy kesken työn, jatka kerran itsestään rajan nollauduttua. Jatko on uusi kutsu samassa työkopiossa, yhteensä enintään 40 vuoroa ja 30 minuuttia, ja vain jos viikon käyttöaste on alle 90 %. Fxtiven pitää olla käynnissä.'))
  dialog(
    'Toteuta agentilla',
    el('p', 'Agentti (' + (names[model] || model) + ') tekee työn virtuaalikoneessa erillisessä työkopiossa, enintään 20 vuoroa ja 15 minuuttia. Tulos palaa ehdotuksena, jonka testaat ja hyväksyt. Projektiin ei kirjoiteta mitään ennen sitä.'),
    el('p', 'Agenttityö kuluttaa tilauksen käyttörajaa selvästi enemmän kuin yksi kysymys.', 'warning'),
    el('small', 'Testit saavat muuttua vaatimuksille: ' + ids.join(', ')),
    ...(every.length > ids.length ? [el('p', 'Yhteen agenttiajoon mahtuu 8 vaatimusta. Seuraaviin eriin jää ' + (every.length - ids.length) + ': aloitusnäkymä tarjoaa seuraavan erän, kun tämä on yhdistetty.', 'warning')] : []),
    task,
    line,
  )
  const begin = (over) => async () => {
    try {
      const chat = await api('delegate', { model, text: task.value, changes: ids, background: true, resume: resume.checked, ...(over ? { over: true } : {}) })
      close()
      show(chat)
    } catch (e) {
      if (!/raja on täynnä/.test(e.message) || over) throw e
      // A full subscription: the person may still start this one work.
      $('buttons').replaceChildren()
      $('body').append(el('p', e.message, 'warning'))
      action('Aloita silti', begin(true))
    }
  }
  action('Aloita agenttityö', begin(false), true)
}
// A worker edits a separate copy. Its changes come back as ordinary proposals to verify and approve.
$('work').onclick = () => {
  const dir = el('input'),
    ids = el('input')
  dir.id = 'workdir'
  dir.placeholder = '/polku/työkopioon'
  ids.id = 'workids'
  ids.placeholder = 'Muutettavat vaatimukset, esimerkiksi RETKI-2'
  dialog(
    'Tekijän työkopio',
    el(
      'p',
      'Työkopio sisältää projektin tiedostot ilman Git-tietoja ja yksityisiä tiedostoja. Git-työpuu on oma haaransa samassa repossa luotettua paikallista työtä varten. Tuonti ei kirjoita mitään: muutokset tulevat keskusteluun ehdotuksina, jotka testataan ja hyväksytään erikseen.',
    ),
    el('b', 'Kansion koko polku'),
    dir,
    el('b', 'Vaatimukset, joiden testit saavat muuttua'),
    ids,
    el(
      'p',
      'Jätä tyhjäksi, jos testit eivät muutu. Testimuutos tulee omaksi ehdotuksekseen, joka hyväksytään ensin.',
    ),
  )
  action('Tee työkopio', async () => {
    const made = await api('workcopy', { dir: dir.value.trim() })
    toast('Työkopio tehty: ' + made.files + ' tiedostoa kansiossa ' + made.dir)
  })
  action('Tee Git-työpuu', async () => {
    const target = dir.value.trim()
    const made = await api('worktree', {
      dir: target,
      branch: 'fxtive/' + target.split('/').filter(Boolean).at(-1),
    })
    toast('Git-työpuu tehty haaralle ' + made.branch + ' kansioon ' + made.dir)
  })
  action(
    'Tuo muutokset',
    async () => {
      const project = p.id
      if (!c) c = await api('new')
      const changes = ids.value.split(/[\s,]+/).filter(Boolean)
      const chat = await api('candidate', { dir: dir.value.trim(), changes })
      if (p.id !== project) return
      close()
      show(chat)
      await refresh()
    },
    true,
  )
}
$('audit').onclick = () => {
  dialog(
    'Paikallinen tarkistus',
    el(
      'p',
      'Valitse tarkistus projektin rakenteen mukaan. Koodia ei lähetetä mallille. Täysi tarkistus edellyttää Fxtiven TypeScript-profiilia sekä requirements.json-, src-, docs- ja tests-aineistoa.',
    ),
  )
  action('Aja projektitestit', async () => {
    const id = p.id
    $('result').textContent = 'Testataan projektikopiota…'
    try {
      const r = await api('verify', { id: null })
      if (id !== p.id) return
      $('result').textContent = r.ok
        ? 'Testit läpi'
        : r.missing
          ? 'Testiprofiili puuttuu'
          : 'Testi epäonnistui'
      dialog(
        'Projektitestit',
        ...testResult(r),
        el(
          'p',
          r.missing
            ? 'Lisää projektin juureen fxtive.tests.json, esimerkiksi {"schema":1,"node":["tests/esimerkki.test.mjs"]}. Katso aloitusohje.'
            : 'Tarkistettu projektin nykyinen sisältö.',
        ),
      )
    } catch (e) {
      $('result').textContent = 'Testaus keskeytyi'
      throw e
    }
  })
  if (conf.allowNode)
    $('body').append(el('p', 'Projektitestit voivat suorittaa projektin omaa Node-koodia.', 'warning'))
  for (const [level, title] of [
    ['plan', 'Vaatimusten järjestys'],
    ['sources', 'Vain src/*.ts'],
    ['strict', 'Täysi tarkistus'],
  ]) {
    action(
      title,
      async () => {
        $('result').textContent = 'Tarkistetaan…'
        try {
          const r = await api('audit', { level })
          const s = (r.ok ? 'Läpi' : 'Havaintoja') + ' · ' + title
          $('result').textContent = s
          dialog(
            s,
            el(
              'p',
              (r.requirements?.length || 0) +
                ' vaatimusta · ' +
                (r.summary?.inputs || 0) +
                ' vertailusyötettä',
            ),
            el('pre', JSON.stringify(r, null, 2)),
          )
        } catch (e) {
          $('result').textContent = 'Tarkistus ei onnistunut'
          throw e
        }
      },
      level === 'strict',
    )
  }
}
async function init() {
  icons()
  drawer()
  hint()
  conf = await api('init')
  Object.assign(names, conf.labels || {})
  $('work').hidden = !conf.operations.includes('candidate')
  $('plan').hidden = !conf.operations.includes('plan')
  $('board').hidden = !conf.operations.includes('board')
  $('diffs').hidden = !conf.operations.includes('compare')
  $('sync').hidden = !conf.operations.includes('sync')
  $('newproject').hidden = !conf.operations.includes('create')
  $('tryout').hidden = !conf.preview
  $('dropproject').hidden = !conf.operations.includes('remove')
  $('feedback').hidden = !conf.operations.includes('feedback')
  $('devserver').hidden = !conf.operations.includes('server')
  $('policy').hidden = !conf.operations.includes('policy')
  $('stale').hidden = !conf.stale
  // Which build this is and since when it has run, so an old server is seen at a glance.
  const when = (at) => new Date(at).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' }) + ' klo ' + new Date(at).toLocaleTimeString('fi-FI', { hour: 'numeric', minute: '2-digit' })
  $('build').hidden = !conf.build?.built
  if (conf.build?.built) $('build').textContent = 'Versio rakennettu ' + when(conf.build.built) + ' · käynnistetty ' + when(conf.build.started)
  for (const item of conf.projects) $('projects').add(option(item.id, item.name))
  // The web searcher is not a model to talk to: it is used by the search step alone.
  for (const m of conf.models) if (m !== 'web') $('model').add(option(m, names[m]))
  $('research').hidden = !conf.models.includes('web')
  if (conf.models.includes('fable')) $('model').value = 'fable'
  else if (conf.models.includes('codex')) $('model').value = 'codex'
  else if (conf.models.includes('vm-fable')) $('model').value = 'vm-fable'
  // The model named for conversation and requirements is the default; the menu shows it.
  if (conf.models.includes(conf.roles?.chat)) $('model').value = conf.roles.chat
  // A reload, or an address the person kept, returns to the same project, conversation and project view.
  const [, pid, chat, plan] = arrived && conf.projects.some((x) => x.id === arrived[1]) ? arrived.map((x) => x ?? '') : []
  const toPlan = pid && /\/plan(\/|$)/.test(hashed)
  if (pid) $('projects').value = pid
  await projectChange()
  if (chat)
    try {
      await openChat(chat)
    } catch {
      // The conversation is gone. The project's start view is the nearest place.
    }
  if (toPlan && conf.operations.includes('plan')) {
    planSeen.set(pid, { find: '', open: plan || null, scroll: 0 })
    await planDialog()
  }
}
init()
