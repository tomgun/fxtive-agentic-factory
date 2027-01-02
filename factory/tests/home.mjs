import { test } from 'node:test'
import assert from 'node:assert/strict'
import { home, stageOf, about, board, tree, treeLines } from '../home.mjs'

const crit = (ref, verification = 'passed', intent = 'accepted') => ({ ref, intent, accepted: { verification } })
const proposal = (request) => ({ role: 'assistant', text: 'Ehdotan.', proposal: { request, items: [] }, at: 5 })
const batch = (applied = false, at = 6, names = ['src/a.js']) => ({ role: 'assistant', text: 'Tein.', batch: { id: 'b', applied, changes: names.map((name) => ({ name })) }, at })
const scope = { role: 'note', text: 'Tehtävän kriteerit: R-1/C-1', scope: ['R-1/C-1'], at: 7 }
const done = { role: 'note', text: 'Tehtävä suljettu', done: { criteria: ['R-1/C-1'] }, at: 9 }
const talk = [{ role: 'user', text: 'Mitä täällä on?' }, { role: 'assistant', text: 'Peli.' }]

test('the start view gives the goal, exactly one next step and then what else waits, each thing once', () => {
  const view = home({
    name: 'retkipeli',
    readme: '# Retkipeli\n\n![kuva](a.png)\n\nPelaaja suunnittelee **retken** ja yrittää selvitä [perille](docs/idea.md).\n\nToinen kappale.',
    criteria: [crit('R-1/C-1'), crit('R-2/C-1', 'missing'), crit('R-3/C-1', 'passed', 'retired')],
    findings: [{ level: 'review', code: 'CHANGED', key: 'criterion:R-2/C-1', message: 'Kriteerin teksti muuttui.' }, { level: 'info', code: 'X' }],
    trust: 'baseline',
    last: { ok: true, current: true },
    chats: [
      { id: 'a', title: 'Sää', body: [...talk, proposal('Sade kastelee varusteet')] },
      { id: 'b', title: 'Uusi keskustelu', body: [{ role: 'user', text: 'Kartta' }, scope, batch()] },
      { id: 'c', title: 'Reppu', body: [proposal('Repun paino'), { ...proposal('Repun paino'), taken: [{ ref: 'R-1' }] }, scope] },
      { id: 'd', title: 'Varusteet', body: [scope, { ...batch(true) }, done] },
      { id: 'e', title: 'Kysymys', body: talk },
      { id: 'f', title: 'Teltta', body: [proposal('Teltan pystytys')], busy: true },
      { id: 'g', title: 'Vanha', body: [batch()], archived: 1 },
    ],
    can: { accept: true, delegate: true },
  })
  assert.equal(view.about, 'Pelaaja suunnittelee retken ja yrittää selvitä perille.')
  // A change that waits for review comes first, then proposals, then decisions, then work to hand out.
  assert.deepEqual(
    view.waiting.map((w) => [w.action.do, w.action.chat, w.title]),
    [
      ['land', 'b', 'Kartta'],
      ['proposal', 'a', 'Sade kastelee varusteet'],
      ['approve', undefined, 'Kriteerin teksti muuttui.'],
      ['work', 'c', 'Repun paino'],
    ],
  )
  assert.equal(view.waiting[1].action.index, 2)
  assert.deepEqual(view.waiting.map((w) => w.stage), [3, 1, undefined, 2])
  assert.deepEqual(view.health, { criteria: 2, proven: 1, tests: 'ok' })
  assert.deepEqual(view.next, { text: 'Tarkista ja tallenna muutos · Kartta', action: { do: 'land', chat: 'b' } })
  assert.deepEqual(view.running, [{ title: 'Teltan pystytys', chat: 'f' }])
  assert.equal(view.finished, 'Varusteet')
  // The latest saved change names its files. A waiting or archived one is not a saved change.
  assert.deepEqual(view.changed, { chat: 'd', index: 1, count: 1, files: ['src/a.js'] })
  assert.match(view.lines.join('\n'), /Viimeksi tallennettu muutos: src\/a\.js\n/)
  const many = home({ chats: [{ id: 'x', title: 'X', body: [batch(true, 1), scope, batch(true, 9, ['1', '2', '3', '4', '5', '6', '7', '8']), { ...batch(true, 12), superseded: true }] }, { id: 'y', title: 'Y', archived: 1, body: [batch(true, 20)] }] })
  assert.deepEqual([many.changed.index, many.changed.count, many.changed.files.length], [2, 8, 6])
  // Tests and their implementation saved one after the other are one change, and stored evidence
  // for every criterion counts as passing tests when nothing has been run in this process.
  const pair = home({ criteria: [crit('R-1/C-1')], trust: 'baseline', chats: [{ id: 'x', title: 'X', body: [batch(true, 5, ['tests/a.test.mjs']), batch(true, 5, ['src/a.js'])] }] })
  assert.deepEqual([pair.changed.index, pair.changed.files], [1, ['src/a.js', 'tests/a.test.mjs']])
  assert.deepEqual([pair.health.tests, pair.facts[1]], ['ok', 'Tallennetun näytön mukaan jokaisen kriteerin testit menevät läpi.'])
  assert.match(many.lines.join('\n'), /Viimeksi tallennettu muutos: 1, 2, 3, 4, 5, 6 ja 2 muuta/)
  assert.equal(home({ chats: [{ id: 'x', title: 'X', body: [batch()] }] }).changed, undefined)
  // A plain conversation and an archived one are not tasks.
  assert.deepEqual(view.tasks.map((t) => [t.chat, t.label]), [['a', 'Vaatimus'], ['b', 'Katselmointi'], ['c', 'Toteutus'], ['d', 'Valmis'], ['f', 'Vaatimus']])
  assert.equal(view.facts[0], '2 hyväksymiskriteeriä, joista 1 on osoitettu testillä.')
  // The text form keeps the order of the person's decisions and names the next step once.
  const text = view.lines.join('\n')
  assert.ok(text.startsWith('retkipeli · Pelaaja suunnittelee retken'))
  assert.ok(text.indexOf('Seuraavaksi: Tarkista ja tallenna muutos · Kartta') < text.indexOf('Odottaa myös sinua:'))
  assert.ok(text.indexOf('Odottaa myös sinua:') < text.indexOf('Käynnissä: Teltan pystytys'))
  assert.ok(text.indexOf('Käynnissä:') < text.indexOf('Projektin kunto:'))
  assert.equal(text.split('Kartta').length, 2)
  assert.match(text, /\n {2}2 {2}Hyväksy tai hylkää vaatimusehdotus · Sade kastelee varusteet\n/)
})

test('the stage of a task follows its latest state, and a settled decision no longer waits', () => {
  assert.deepEqual(stageOf([]), { stage: 0, index: -1 })
  assert.deepEqual(stageOf(talk), { stage: 0, index: -1 })
  assert.equal(stageOf([proposal('x')]).stage, 1)
  assert.equal(stageOf([{ ...proposal('x'), taken: [{ ref: 'R-1' }] }]).stage, 0)
  assert.deepEqual(stageOf([proposal('x'), scope]), { stage: 2, index: 1, criteria: ['R-1/C-1'] })
  assert.equal(stageOf([scope, batch()]).stage, 3)
  assert.equal(stageOf([scope, batch(true)]).stage, 2)
  assert.equal(stageOf([scope, { ...batch(), superseded: true }]).stage, 2)
  assert.equal(stageOf([scope, batch(true), done]).stage, 4)
  // New work after a closed task is a task again, and a waiting change set is seen even after a closed mark.
  assert.equal(stageOf([scope, done, proposal('y')]).stage, 1)
  assert.equal(stageOf([scope, done, scope]).stage, 2)
  assert.equal(stageOf([scope, done, batch()]).stage, 3)
  // Without an agent the accepted work is continued in its conversation.
  const quiet = { chats: [{ id: 'c', title: 'Reppu', body: [scope] }], criteria: [crit('R-1/C-1')], trust: 'baseline' }
  assert.deepEqual(home({ ...quiet, can: {} }).next.action, { do: 'open', chat: 'c' })
  assert.deepEqual(home({ ...quiet, can: { delegate: true } }).next.action, { do: 'work', chat: 'c', criteria: ['R-1/C-1'] })
  // A call in progress waits for nobody.
  assert.deepEqual(home({ chats: [{ id: 'c', title: 'Reppu', body: [batch()], busy: true }] }).waiting, [])
})

test('an empty project asks what to build, a quiet one says so, and trouble is named in plain words', () => {
  const empty = home({ name: 'uusi' })
  assert.deepEqual(empty.next.action, { do: 'write' })
  assert.match(empty.next.text, /mitä haluat rakentaa/)
  assert.equal(empty.lines[0], 'uusi')
  assert.deepEqual(empty.health, { criteria: 0, proven: 0, tests: 'none' })
  // A project that already has tests is taken into use before anything new is asked for.
  const old = home({ name: 'vanha', adoptable: 3 })
  assert.deepEqual(old.next.action, { do: 'adopt' })
  assert.match(old.next.text, /on jo 3 testitiedostoa/)
  assert.deepEqual(home({ name: 'p', adoptable: 3, criteria: [crit('R-1/C-1')], trust: 'baseline' }).next.action, { do: 'write' })
  assert.doesNotMatch(empty.lines.join('\n'), /Mikään ei odota|0 hyväksymis/)
  const live = { name: 'p', criteria: [crit('R-1/C-1')], trust: 'baseline', last: { ok: true, current: true } }
  const quiet = home(live)
  assert.match(quiet.lines.join('\n'), /Mikään ei odota sinua juuri nyt\./)
  assert.deepEqual(quiet.next, { text: 'Kerro seuraava muutos tai kysy projektista.', action: { do: 'write' } })
  // Requirements that nobody has confirmed are confirmed first, when the person may do that here.
  assert.deepEqual(home({ ...live, trust: 'advisory', can: { accept: true } }).next.action, { do: 'baseline' })
  assert.deepEqual(home({ ...live, trust: 'advisory', can: {} }).next.action, { do: 'write' })
  // Failing tests of the current content come before new work, and the question is ready to send.
  const red = home({ ...live, last: { ok: false, current: true } })
  assert.equal(red.next.action.do, 'write')
  assert.equal(red.health.tests, 'failed')
  assert.equal(home({ ...live, last: { ok: true, current: false } }).health.tests, 'stale')
  assert.match(red.next.action.text, /Mikä on rikki/)
  assert.equal(home({ ...live, last: { ok: false, current: false } }).next.action.text, undefined)
  // A subscription is mentioned only when it is near its limit or full, with the provider's own figure.
  const use = (state, used) => ({ provider: 'claude', state, reported: used === undefined ? null : { at: 1, five: used, week: null } })
  assert.doesNotMatch(home({ ...live, usage: [use('ok', 0.1)] }).facts.join(' '), /Tilaus/)
  assert.match(home({ ...live, usage: [use('near', 0.914)] }).facts.join(' '), /Tilaus claude on lähellä rajaa \(5 h: 91 % käytetty\)\./)
  assert.match(home({ ...live, usage: [use('over')] }).facts.join(' '), /Tilaus claude on täynnä\./)
  // The latest known limits of every service are always in sight, with the time the service told them.
  const told = home({ ...live, clock: (at) => 'klo ' + at, usage: [{ provider: 'claude', state: 'ok', calls: 2, hours: 5, reported: { at: 7, five: 0.337, week: null } }, { provider: 'codex', state: 'ok', calls: 3, hours: 5, reported: null }] })
  assert.deepEqual(told.limits, ['claude: 5 h 34 % käytetty · viikko ei tietoa · palvelun ilmoitus klo 7', 'codex: ei voimassa olevaa palvelun ilmoitusta · Fxtiven kautta 3 kutsua viimeisen 5 h aikana'])
  assert.ok(told.lines.includes('Tilausten rajat, uusin tieto:') && told.lines.includes('  ' + told.limits[1]))
  assert.deepEqual([home(live).limits, home(live).lines.includes('Tilausten rajat, uusin tieto:')], [[], false])
  assert.match(home({ ...live, findings: [{ level: 'block', code: 'TEST-FAILED', message: 'Testi T100 epäonnistui.' }] }).facts.join(' '), /Este: Testi T100 epäonnistui\./)
  // A missing test is unfinished work, not an obstacle the person must clear by hand.
  const todo = home({ ...live, findings: [{ level: 'block', code: 'NO-CHECK', message: 'Kriteerillä ei ole testiä.' }, { level: 'block', code: 'NO-CHECK', message: 'Kriteerillä ei ole testiä.' }] }).facts.join(' ')
  assert.match(todo, /2 kriteeriltä puuttuu vielä testi\./)
  assert.doesNotMatch(todo, /Este:/)
  assert.equal(about('# Otsikko\n\n| a | b |\n\n```sh\nnpm i\n```\n'), '')
})

test('a task larger than one agent run is handed out in parts of at most eight requirements, and only what is still unproven', () => {
  const refs = Array.from({ length: 11 }, (_, i) => 'R-' + (i + 1) + '/C-1')
  const big = { role: 'note', text: 'Tehtävän kriteerit', scope: [...refs, 'R-2/C-2'], at: 7 }
  const view = home({
    name: 'peli',
    criteria: [...refs.map((r, i) => crit(r, i === 0 ? 'passed' : 'unlinked')), crit('R-2/C-2', 'passed')],
    trust: 'baseline',
    chats: [{ id: 'a', title: 'Peli', body: [big] }],
    can: { accept: true, delegate: true },
  })
  const w = view.waiting[0]
  // R-1 is proven and left out. R-2 goes whole, with its proven criterion, because the agent is given requirements.
  assert.deepEqual(w.action, { do: 'work', chat: 'a', criteria: ['R-2/C-1', 'R-3/C-1', 'R-4/C-1', 'R-5/C-1', 'R-6/C-1', 'R-7/C-1', 'R-8/C-1', 'R-9/C-1', 'R-2/C-2'], later: 2 })
  assert.equal(w.text, 'Anna toteutettavaksi 8 vaatimusta (R-2…R-9). Seuraaviin eriin jää 2.')
  // A task that fits one run is said as before.
  const small = home({ criteria: [crit('R-1/C-1', 'unlinked')], trust: 'baseline', chats: [{ id: 'a', title: 'Pieni', body: [scope] }], can: { delegate: true } }).waiting[0]
  assert.deepEqual([small.text, small.action], ['Anna hyväksytty vaatimus toteutettavaksi', { do: 'work', chat: 'a', criteria: ['R-1/C-1'] }])
})

test('the work board puts every requirement and task in exactly one column by where its work stands, and the same thing keeps its key as it moves', () => {
  const req = (id, text, intent = 'accepted') => ({ id, intent, text })
  const c = (ref, verification, accepted = true) => ({ ref, requirement: ref.split('/')[0], intent: accepted ? 'accepted' : 'draft', accepted, verification })
  const scoped = (...refs) => ({ role: 'note', text: 'Tehtävän kriteerit', scope: refs, at: 7 })
  const facts = {
    requirements: [req('R-1', 'Kartta näyttää reitin.'), req('R-2', 'Reppu painaa.'), req('R-3', 'Sää vaihtuu.'), req('R-4', 'Teltta pystyy.'), req('R-5', 'Valmis asia.'), req('R-6', 'Vasta luonnos.', 'draft'), req('R-7', 'Poistettu.', 'retired'), req('R-8', 'Yö tulee.')],
    criteria: [c('R-1/C-1', 'unlinked'), c('R-1/C-2', 'passed'), c('R-2/C-1', 'missing'), c('R-3/C-1', 'failed'), c('R-4/C-1', 'unlinked'), c('R-5/C-1', 'passed'), c('R-6/C-1', 'unlinked', false), c('R-7/C-1', 'unlinked'), c('R-8/C-1', 'unlinked')],
    chats: [
      { id: 'q', title: 'Reppu', body: [scoped('R-2/C-1')] },
      { id: 'r', title: 'Sää', busy: true, body: [scoped('R-3/C-1')] },
      { id: 'v', title: 'Teltta', body: [scoped('R-4/C-1'), batch()] },
      { id: 's', title: 'Valmis', body: [scoped('R-5/C-1'), batch(true, 20), { ...done, at: 21 }] },
      { id: 't', title: 'Uusi keskustelu', body: [{ role: 'user', text: 'Vaihda väri' }, batch(true, 30)] },
      { id: 'u', title: 'Vapaa muutos', body: [{ role: 'user', text: 'Lisää nappi' }, batch(false, 31)] },
      { id: 'k', title: 'Kysymys', body: talk },
      { id: 'a', title: 'Arkistoitu', archived: 1, body: [scoped('R-8/C-1')] },
    ],
  }
  const b = board(facts)
  const col = (id) => b.columns.find((x) => x.id === id).cards
  assert.deepEqual(b.columns.map((x) => [x.id, x.title]), [['todo', 'Aloittamatta'], ['queued', 'Jonossa'], ['running', 'Työn alla'], ['review', 'Katselmoitavana'], ['saved', 'Tallennettu']])
  // Not started: accepted behaviour that is not shown yet and that no open task holds. A draft is only counted, and an archived task holds nothing.
  assert.deepEqual([col('todo').map((x) => [x.key, x.title, x.open, x.chat]), b.drafts], [[['R-1', 'Kartta näyttää reitin.', 1, undefined], ['R-8', 'Yö tulee.', 1, undefined]], 1])
  assert.deepEqual(col('queued').map((x) => [x.key, x.chat, x.ids, x.title]), [['R-2', 'q', ['R-2'], 'Reppu painaa.']])
  assert.deepEqual(col('running').map((x) => [x.key, x.chat]), [['R-3', 'r']])
  // A change that waits for the person, from a task or from a plain message.
  assert.deepEqual(col('review').map((x) => [x.key, x.chat, x.title]), [['R-4', 'v', 'Teltta pystyy.'], ['u', 'u', 'Vapaa muutos']])
  // Saved: the newest first, a closed task and a plain saved change alike.
  assert.deepEqual(col('saved').map((x) => [x.key, x.chat, x.title]), [['t', 't', 'Vaihda väri'], ['R-5', 's', 'Valmis asia.']])
  // Nothing is in two columns, and a question alone is no work.
  const keys = b.columns.flatMap((x) => x.cards.map((y) => y.key))
  assert.deepEqual([new Set(keys).size, keys.includes('k'), keys.includes('R-6'), keys.includes('R-7')], [keys.length, false, false, false])
  // The same requirement keeps its key from column to column, so an interface can show it moving.
  const later = board({ ...facts, chats: [{ id: 'n', title: 'Kartta', body: [scoped('R-1/C-1')] }, ...facts.chats] })
  assert.deepEqual([later.columns[0].cards.map((x) => x.key), later.columns[1].cards.map((x) => x.key)], [['R-8'], ['R-1', 'R-2']])
  // A requirement that is open again after its task was saved is a card of its own beside the saved one.
  const again = board({ ...facts, criteria: facts.criteria.map((x) => (x.ref === 'R-5/C-1' ? { ...x, verification: 'failed' } : x)) })
  assert.deepEqual([again.columns[0].cards.map((x) => x.key), again.columns[4].cards.map((x) => x.key)], [['R-1', 'R-5', 'R-8'], ['t', 'R-5:s']])
  // The same input gives the same board.
  assert.deepEqual(board(facts), b)
})

test('the project files are given as a folder tree: folders first with their file counts, a folder\'s content only when it is open, and any folder can be the root', () => {
  const files = ['README.md', 'docs/ohje.md', 'docs/kuvat/kartta.md', 'src/a.mjs', 'src/lib/b.mjs', 'src/lib/c.mjs', 'zeta.mjs']
  const brief = (t) => t.rows.map((r) => '  '.repeat(r.depth) + (r.kind === 'dir' ? r.path + '/ ' + (r.open ? 'auki' : 'kiinni') + ' ' + r.files : r.path))
  // Closed: only the first level, folders before files, and each folder says how many files it holds in all.
  const top = tree(files)
  assert.deepEqual(brief(top), ['docs/ kiinni 2', 'src/ kiinni 3', 'README.md', 'zeta.mjs'])
  assert.deepEqual([top.dir, top.files], ['', 7])
  assert.deepEqual(top.rows.map((r) => r.name), ['docs', 'src', 'README.md', 'zeta.mjs'])
  // An open folder shows its own level under it, and a folder inside it stays closed until it is opened too.
  assert.deepEqual(brief(tree(files, { open: ['src'] })), ['docs/ kiinni 2', 'src/ auki 3', '  src/lib/ kiinni 2', '  src/a.mjs', 'README.md', 'zeta.mjs'])
  assert.deepEqual(brief(tree(files, { open: ['src/lib', 'src/'] })), ['docs/ kiinni 2', 'src/ auki 3', '  src/lib/ auki 2', '    src/lib/b.mjs', '    src/lib/c.mjs', '  src/a.mjs', 'README.md', 'zeta.mjs'])
  // A folder opened inside a closed one is not shown, and a name that only begins alike is another folder.
  assert.deepEqual(brief(tree([...files, 'srcery/x.mjs'], { open: ['src/lib'] })), ['docs/ kiinni 2', 'src/ kiinni 3', 'srcery/ kiinni 1', 'README.md', 'zeta.mjs'])
  // Rooted at a folder: its content only, with the whole paths kept for opening a file.
  const sub = tree(files, { dir: 'src/' })
  assert.deepEqual(brief(sub), ['src/lib/ kiinni 2', 'src/a.mjs'])
  assert.deepEqual([sub.dir, sub.files, sub.rows[0].name, sub.rows[1].name], ['src', 3, 'lib', 'a.mjs'])
  assert.deepEqual(tree(files, { dir: 'puuttuu' }).files, 0)
  // The same tree as lines for an interface that only prints.
  assert.deepEqual(treeLines(tree(files, { open: ['docs'] })), ['./ · 7 tiedostoa', '  docs/  (2)', '    kuvat/  (1)', '    ohje.md', '  src/  (3)', '  README.md', '  zeta.mjs'])
  assert.deepEqual(treeLines(tree(files, { dir: 'docs/kuvat' })), ['docs/kuvat/ · 1 tiedosto', '  kartta.md'])
})
