// Where a project stands and what the person does next, for every interface. Pure: the same
// state gives the same view, no model is asked and nothing here can approve or change anything.
// An action is a name the interface maps to a command the person still confirms.
export const stages = ['Pyyntö', 'Vaatimus', 'Toteutus', 'Katselmointi', 'Valmis']
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)
// What the project says about itself: the first paragraph of its README, as written.
export function about(readme = '') {
  const lines = readme.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n')
  const rows = []
  let code = false
  for (const line of lines) {
    const s = line.trim()
    if (/^(```|~~~)/.test(s)) code = !code
    if (code || !s || /^(#|```|~~~|\||!\[|\[!|<|---|===)/.test(s)) {
      if (rows.length) break
      continue
    }
    rows.push(s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, ''))
  }
  return cut(rows.join(' '), 220)
}
// The stage of one conversation as a task. The latest state wins: a change set that waits is
// reviewed before a closed mark of earlier work counts.
export function stageOf(body = []) {
  const at = (test) => body.findLastIndex(test)
  const batch = at((m) => m.batch && !m.batch.applied && !m.superseded),
    done = at((m) => m.done),
    scope = at((m) => m.scope?.length),
    proposal = at((m) => m.proposal && !m.taken?.length)
  if (batch >= 0) return { stage: 3, index: batch }
  if (proposal > Math.max(done, scope)) return { stage: 1, index: proposal }
  if (done >= 0 && done > scope) return { stage: 4, index: done }
  if (scope >= 0) return { stage: 2, index: scope, criteria: body[scope].scope }
  return { stage: 0, index: -1 }
}
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)
export function home({ name = '', readme = '', criteria = [], findings = [], trust = 'advisory', last, chats = [], usage = [], can = {}, adoptable = 0, sweeps = [], unswept = 0, clock = (at) => new Date(at).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' }) }) {
  const live = criteria.filter((c) => c.intent !== 'retired')
  const proven = live.filter((c) => (c.accepted || c.proposed)?.verification === 'passed').length
  // A task is named by what was asked, when the conversation holds that. Otherwise by its title,
  // and an untitled one by its first message.
  const purpose = (c, i) => cut((i >= 0 && c.body[i]?.proposal?.request) || c.body.findLast((m) => m.proposal?.request)?.proposal.request || (c.title !== 'Uusi keskustelu' && c.title) || c.body.find((m) => m.role === 'user' && m.text)?.text || 'Nimetön', 70)
  const tasks = chats
    .filter((c) => !c.archived)
    .map((c) => {
      const s = stageOf(c.body)
      return { chat: c.id, title: purpose(c, s.index), busy: !!c.busy, at: c.body[s.index]?.at || 0, ...s }
    })
  const waiting = []
  // A finished change is reviewed before a new proposal is read.
  const idle = tasks.filter((t) => !t.busy)
  for (const t of idle) if (t.stage === 3) waiting.push({ text: 'Tarkista ja tallenna muutos', title: t.title, stage: 3, action: { do: 'land', chat: t.chat } })
  for (const t of idle) if (t.stage === 1) waiting.push({ text: 'Hyväksy tai hylkää vaatimusehdotus', title: t.title, stage: 1, action: { do: 'proposal', chat: t.chat, index: t.index } })
  // A changed requirement or test waits for the person's decision wherever it was made.
  const open = findings.filter((f) => f.key && ['block', 'review'].includes(f.level))
  if (open.length) waiting.push({ text: 'Päätä ' + open.length + ' muutoksesta vaatimuksiin tai suojattuihin testeihin', title: cut(open[0].message || '', 80), action: { do: 'approve' } })
  // One agent run takes at most eight requirements. A larger task is handed out in parts, and only
  // the requirements that still have an unproven criterion are offered.
  const proved = (ref) => live.some((c) => c.ref === ref && (c.accepted || c.proposed)?.verification === 'passed')
  const part = (scope = []) => {
    const of = (ref) => ref.split('/')[0]
    // With nothing left to prove the whole task is offered, as it always was.
    const open = scope.filter((r) => !proved(r))
    const left = [...new Set((open.length ? open : scope).map(of))]
    const now = left.slice(0, 8)
    return { ids: now, criteria: scope.filter((r) => now.includes(of(r))), later: left.length - now.length }
  }
  for (const t of tasks)
    if (t.stage === 2 && !t.busy) {
      const x = part(t.criteria)
      waiting.push(
        !can.delegate
          ? { text: 'Jatka toteutusta keskustelussa', title: t.title, stage: 2, action: { do: 'open', chat: t.chat } }
          : x.later
              ? { text: 'Anna toteutettavaksi ' + x.ids.length + ' vaatimusta (' + x.ids[0] + '…' + x.ids.at(-1) + '). Seuraaviin eriin jää ' + x.later + '.', title: t.title, stage: 2, action: { do: 'work', chat: t.chat, criteria: x.criteria, later: x.later } }
              : { text: 'Anna hyväksytty vaatimus toteutettavaksi', title: t.title, stage: 2, action: { do: 'work', chat: t.chat, criteria: x.criteria } },
      )
    }
  // A criterion without a test is work that is not done yet, said as such. Any other block is named.
  const untested = findings.filter((f) => f.code === 'NO-CHECK').length
  const blocked = findings.find((f) => f.level === 'block' && !f.key && f.code !== 'NO-CHECK')
  const running = tasks.filter((t) => t.busy).map((t) => ({ title: t.title, chat: t.chat }))
  const facts = []
  if (live.length) {
    facts.push(count(live.length, 'hyväksymiskriteeri', 'hyväksymiskriteeriä') + ', joista ' + proven + ' on osoitettu testillä.')
    if (trust !== 'baseline') facts.push('Vaatimuksia ei ole vielä vahvistettu lähtötasoksi, joten valvonta on vain neuvoa antava.')
  }
  // Without a run in this process the stored evidence speaks: it was checked against the project as it is.
  const evident = live.length > 0 && proven === live.length
  facts.push(!last ? (evident ? 'Tallennetun näytön mukaan jokaisen kriteerin testit menevät läpi.' : 'Testejä ei ole ajettu tämän käynnistyksen aikana.') : (last.ok ? 'Viimeisin testiajo meni läpi' : 'Viimeisin testiajo epäonnistui') + (last.current ? '.' : ', mutta projekti on muuttunut sen jälkeen.'))
  if (untested) facts.push(count(untested, 'kriteeriltä', 'kriteeriltä') + ' puuttuu vielä testi. Se syntyy toteutuksen yhteydessä.')
  // What the latest break runs said about the tests, newest first and at most three.
  for (const x of [...sweeps].sort((a, b) => b.at - a.at).slice(0, 3)) facts.push('Rikkomiskoe ' + x.file + ': testit huomasivat ' + x.killed + '/' + x.total + ' rikkomusta' + (x.current ? '' : ' (tiedosto on muuttunut kokeen jälkeen)') + '.')
  if (unswept) facts.push('Rikkomiskoe on ajamatta tai vanhentunut ' + count(unswept, 'toteutustiedostolta', 'toteutustiedostolta') + '.')
  if (blocked) facts.push('Este: ' + cut(blocked.message || blocked.code, 140))
  for (const u of usage) {
    if (u.state !== 'near' && u.state !== 'over') continue
    // The provider's own figure for its five-hour window, as a share of one.
    const pct = u.reported?.five
    facts.push('Tilaus ' + u.provider + (u.state === 'over' ? ' on täynnä' : ' on lähellä rajaa') + (Number.isFinite(pct) ? ' (5 h: ' + Math.round(pct * 100) + ' % käytetty)' : '') + '.')
  }
  // Exactly one thing to do next. What waits for the person comes before anything new.
  const first = waiting[0]
  const next = first
    ? { text: first.text + (first.title ? ' · ' + first.title : ''), action: first.action }
    : last && !last.ok && last.current
      ? { text: 'Testit eivät mene läpi. Kysy, mikä on rikki ja miten se korjataan.', action: { do: 'write', text: 'Testit eivät mene läpi. Mikä on rikki ja miten se korjataan?' } }
      : !live.length && adoptable
        ? { text: 'Projektissa on jo ' + count(adoptable, 'testitiedosto', 'testitiedostoa') + '. Ota projekti käyttöön: näet, mitä löytyi, ja mitään ei kirjata ilman lupaasi.', action: { do: 'adopt' } }
        : !live.length
        ? { text: 'Kerro omin sanoin, mitä haluat rakentaa. Siitä tehdään ensimmäinen vaatimus.', action: { do: 'write' } }
        : live.length && trust !== 'baseline' && can.accept
          ? { text: 'Vahvista nykyiset vaatimukset lähtötasoksi, jotta niiden muutokset vaativat päätöksesi.', action: { do: 'baseline' } }
          : { text: 'Kerro seuraava muutos tai kysy projektista.', action: { do: 'write' } }
  const shown = tasks.filter((t) => t.stage > 0).slice(0, 8)
  const finished = tasks.filter((t) => t.stage === 4).sort((x, y) => y.at - x.at)[0]
  const goal = about(readme)
  // The latest change that was saved to the project, so its files are one step away.
  const saved = chats
    .flatMap((c) => (c.archived ? [] : c.body.map((m, index) => ({ chat: c.id, index, m }))))
    .filter((x) => x.m.batch?.applied && !x.m.superseded)
    .sort((x, y) => (y.m.at || 0) - (x.m.at || 0) || y.index - x.index)[0]
  // Change sets saved together, such as tests and their implementation, are one change to the person.
  const together = []
  if (saved) {
    const body = chats.find((c) => c.id === saved.chat).body
    for (let i = saved.index; i >= 0 && body[i].batch?.applied && !body[i].superseded; i--) together.push(body[i])
  }
  const names = [...new Set(together.flatMap((m) => m.batch.changes.map((f) => f.name)))]
  const changed = saved && { chat: saved.chat, index: saved.index, count: names.length, files: names.slice(0, 6) }
  // The order of the person's decisions: what this is, the one next step, what else waits, what runs, health.
  const lines = [name + (goal ? ' · ' + goal : ''), ...(finished ? ['Viimeksi valmistui: ' + finished.title] : []), ...(changed ? ['Viimeksi tallennettu muutos: ' + changed.files.join(', ') + (changed.count > changed.files.length ? ' ja ' + (changed.count - changed.files.length) + ' muuta' : '')] : []), '', 'Seuraavaksi: ' + next.text]
  const others = waiting.slice(1, 9)
  if (others.length) {
    lines.push('', 'Odottaa myös sinua:')
    others.forEach((w, i) => lines.push('  ' + (i + 2) + '  ' + w.text + (w.title ? ' · ' + w.title : '')))
  }
  if (running.length) lines.push('', 'Käynnissä: ' + running.map((r) => r.title).join(', '))
  if (!waiting.length && !running.length && live.length) lines.push('Mikään ei odota sinua juuri nyt.')
  lines.push('', 'Projektin kunto: ' + facts.join(' '))
  // What each service last told of its limits. The figure is only as new as the last call to it.
  const share = (x) => (Number.isFinite(x) ? Math.round(x * 100) + ' % käytetty' : 'ei tietoa')
  const limits = usage.map((u) => u.provider + ': ' + (u.reported ? '5 h ' + share(u.reported.five) + ' · viikko ' + share(u.reported.week) + ' · palvelun ilmoitus ' + clock(u.reported.at) : 'ei voimassa olevaa palvelun ilmoitusta · Fxtiven kautta ' + count(u.calls || 0, 'kutsu', 'kutsua') + ' viimeisen ' + u.hours + ' h aikana'))
  // The same in a few words, for a narrow place such as a title bar.
  const brief = usage.map((u) => u.provider + ' ' + (u.reported ? '5 h ' + (Number.isFinite(u.reported.five) ? Math.round(u.reported.five * 100) + ' %' : '–') + ' · vko ' + (Number.isFinite(u.reported.week) ? Math.round(u.reported.week * 100) + ' %' : '–') : 'rajat: ei tietoa'))
  if (limits.length) lines.push('', 'Tilausten rajat, uusin tieto:', ...limits.map((l) => '  ' + l))
  // The same state as figures, for an interface that draws it.
  const health = { criteria: live.length, proven, tests: !last ? (evident ? 'ok' : 'none') : !last.ok ? 'failed' : last.current ? 'ok' : 'stale' }
  return { name, about: goal, finished: finished?.title, changed, facts, health, waiting, running, tasks: shown.map((t) => ({ ...t, label: stages[t.stage] })), next, lines, limits, brief }
}

// The work board: every requirement that still needs work and every task, each in exactly one
// column by where its work stands. Pure, like the start view: it starts, saves and approves nothing.
// A card keeps its key from column to column, so an interface can show it moving.
export function board({ requirements = [], criteria = [], chats = [] }) {
  const text = new Map(requirements.map((r) => [r.id, r.text]))
  const columns = { todo: [], queued: [], running: [], review: [], saved: [] }
  const held = new Set()
  for (const c of chats) {
    if (c.archived) continue
    const s = stageOf(c.body)
    const ids = [...new Set((c.body.findLast((m) => m.scope?.length)?.scope || []).map((ref) => ref.split('/')[0]))]
    const kept = c.body.some((m) => (m.batch?.applied && !m.superseded) || (m.batch && m.merged))
    const col = c.busy ? 'running' : s.stage === 3 ? 'review' : s.stage === 2 ? 'queued' : s.stage === 4 || (s.stage === 0 && kept) ? 'saved' : ''
    if (!col) continue
    const named = (c.title !== 'Uusi keskustelu' && c.title) || c.body.find((m) => m.role === 'user' && m.text)?.text || 'Nimetön'
    columns[col].push({ key: ids.length ? ids.join('+') : c.id, chat: c.id, ids, title: cut(ids.length === 1 && text.get(ids[0]) ? text.get(ids[0]) : named, 80), at: c.body.at(-1)?.at || 0 })
    if (col !== 'saved') for (const id of ids) held.add(id)
  }
  // Accepted behaviour that is not shown yet, and that no open task holds.
  const open = (id) => criteria.filter((c) => c.requirement === id && c.intent === 'accepted' && c.accepted && c.verification !== 'passed').length
  for (const r of requirements) if (r.intent !== 'retired' && !held.has(r.id) && open(r.id)) columns.todo.push({ key: r.id, ids: [r.id], title: cut(r.text || r.id, 80), open: open(r.id) })
  columns.saved = columns.saved.sort((x, y) => y.at - x.at).slice(0, 8)
  // One key for one card: a later card of the same requirement is told apart by its conversation.
  const seen = new Set()
  for (const id of ['todo', 'queued', 'running', 'review', 'saved'])
    for (const card of columns[id]) {
      if (seen.has(card.key)) card.key += ':' + card.chat
      seen.add(card.key)
    }
  const titles = { todo: 'Aloittamatta', queued: 'Jonossa', running: 'Työn alla', review: 'Katselmoitavana', saved: 'Tallennettu' }
  return { columns: Object.keys(titles).map((id) => ({ id, title: titles[id], cards: columns[id] })), drafts: requirements.filter((r) => r.intent === 'draft').length }
}
// The board as lines of text, for an interface without columns. The queue is numbered in the order
// it is taken, so a task in it can be named by its number.
export function boardLines(b) {
  const out = ['Työtaulu']
  for (const col of b.columns) {
    out.push(col.title + ' (' + col.cards.length + ')')
    col.cards.forEach((k, i) => out.push('  ' + (col.id === 'queued' ? i + 1 + '. ' : '') + (k.ids.length ? k.ids.join(', ') + '  ' : '') + k.title + (col.id === 'todo' ? ' · ' + k.open + (k.open === 1 ? ' kriteeri osoittamatta' : ' kriteeriä osoittamatta') : col.id === 'review' ? ' · odottaa tallennustasi' : '')))
  }
  if (b.drafts) out.push('Luonnoksia, joita ei voi vielä toteuttaa: ' + b.drafts + '.')
  return out
}

// The project's files as a folder tree, for any interface. Only what is asked for is given: the
// level of the root folder, and under a folder named in `open` its own level. Folders come before
// files, and a folder says how many files it holds in all, so it can stay closed.
export function tree(files, { dir = '', open = [] } = {}) {
  const slashed = (d) => d.replace(/\/+$/, '') + '/'
  const base = dir ? slashed(dir) : ''
  const shown = new Set(open.map(slashed))
  const rows = []
  const level = (at, depth) => {
    const under = files.filter((f) => f.startsWith(at))
    const inner = (f) => f.indexOf('/', at.length)
    for (const path of [...new Set(under.filter((f) => inner(f) > 0).map((f) => f.slice(0, inner(f) + 1)))].sort()) {
      rows.push({ kind: 'dir', path: path.slice(0, -1), name: path.slice(at.length, -1), depth, open: shown.has(path), files: under.filter((f) => f.startsWith(path)).length })
      if (shown.has(path)) level(path, depth + 1)
    }
    for (const f of under.filter((f) => inner(f) < 0).sort()) rows.push({ kind: 'file', path: f, name: f.slice(at.length), depth })
  }
  level(base, 0)
  return { dir: base.slice(0, -1), files: files.filter((f) => f.startsWith(base)).length, rows }
}
export function treeLines(t) {
  return [(t.dir || '.') + '/ · ' + t.files + (t.files === 1 ? ' tiedosto' : ' tiedostoa'), ...t.rows.map((r) => '  '.repeat(r.depth + 1) + (r.kind === 'dir' ? r.name + '/  (' + r.files + ')' : r.name))]
}
