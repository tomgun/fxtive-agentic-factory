import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir, tmpdir, userInfo } from 'node:os'
import { createInterface } from 'node:readline'
import { project, ensure } from './project.mjs'
import { createEngine } from './commands.mjs'
import { store } from './store.mjs'
import { trustStore, usageMeter, planStore, mediaStore } from './ledger.mjs'
import { emptyPlan, valid } from './plan.mjs'
import { render } from './trace.mjs'
import { invoke, auth, work, codexChoice } from './provider.mjs'
import { readSettings, chatArgs } from './settings.mjs'
import { commit, review, drop, has, compare, pull } from './vcs.mjs'
import { screen } from './screen.mjs'
import { prose as shaped } from './tui.mjs'
process.umask(0o077)
process.on('exit', () => {
  const d = process.env.FX_RUNTIME
  if (
    d &&
    path.join(d, 'factory', 'terminal.mjs') === fileURLToPath(import.meta.url) &&
    path.basename(d).startsWith('fxtive-')
  )
    fs.rmSync(d, { recursive: true, force: true })
})
// Keep control sequences out of the terminal even when displaying model output.
const safe = (x) => String(x).replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '�')
// Where a line goes: the plain terminal, or the full-screen view when that is in use.
let out = (line) => console.log(line)
const say = (...xs) => out(xs.map(safe).join(' '))
const help = `Kirjoita kysymys tai /edit TEHTÄVÄ. Esikatselu avautuu ennen jokaista lähetystä.
/list · /open TUNNUS · /new · /log · /pin N · /note TEKSTI
/model [fable|codex|manual] · /quota [0–12] · /budget [small|normal|large]
/home · aloitusnäkymä: missä mennään ja mikä odottaa sinua
/web KYSYMYS · tutki verkosta: toimeksianto, haku ja tulkinta, jokainen vahvistetaan erikseen
/input · näytä viimeksi mallille lähtenyt koko syöte
/context TEHTÄVÄ · /add POLKU · /files · /clear · /history [recent|none|pinned]
/verify [N | stale] · /repair N · /apply N · /undo N · /plan (projektin ominaisuudet, ideat ja Seuraavaksi-lista; /plan help) · /idea TEKSTI · /next · /branch (avoimet muutosjoukot katselmointihaaraksi, kansiota muuttamatta) · /review [TIEDOSTO[:RIVI]] KOMMENTTI · /review send (kommentit agentille korjattavaksi) · /review clear · /land (testaa, tallenna, linkitä ja sulje kerralla) · /quit
/board näyttää työtaulun (/board queue R-1 · /board unqueue NUMERO) · /discard hylkää avoimen muutoksen · /erase poistaa keskustelun. Molemmat näyttävät ensin, mitä poistetaan ja mitä ei.
/diff [HAARA|.] [TIEDOSTO] näyttää, miten projekti eroaa haarasta (oletus: päähaara).
/flow näyttää työn kulun: tilat ja askeleet lähtökohdasta tallennukseen tässä työtavassa (/flow direct näyttää toisen työtavan).
/sync hakee päähaaran etärepossa (vain eteenpäin) ja merkitsee tallennetuksi muutokset, jotka ovat jo projektissa.
/changes näyttää avoimen muutoksen katselmoitavaksi: agentin kuvaus ja jokaisen tiedoston muuttuneet rivit.
/ls [KANSIO] näyttää projektin kansion: alikansiot tiedostomäärineen ja tiedostot.
/view POLKU näyttää tiedoston: Markdownin muotoiltuna, muut rivinumeroin (/view POLKU source näyttää lähteen).
/status näyttää vaatimukset, niiden testit ja puutteet.
/req näyttää poikkeamat, syyn ja seuraavan toimen · /req ask PYYNTÖ luonnostelee vaatimusmuutoksen · /req why VIITE · /req help
/workcopy KANSIO tekee tekijälle kopion ilman Git-tietoja ja yksityisiä tiedostoja.
/delegate [VAATIMUS…] TEHTÄVÄ antaa työn agentille virtuaalikoneessa (--vm) ja tuo tuloksen ehdotuksiksi.
/worktree KANSIO [HAARA] tekee Git-työpuun omalle haaralleen luotettua paikallista työtä varten.
/candidate KANSIO [VAATIMUS…] tuo muutosjoukon toisesta työkopiosta. Mitään ei kirjoiteta ennen /apply-komentoa.
Olemassa oleva testi saa muuttua vain nimetyn vaatimuksen osalta, ja testimuutos hyväksytään erikseen ensin.
N on viestin numero alkaen yhdestä. Käsin-tilassa lopeta vastaus omalle riville kirjoitetulla pisteellä.`
async function main() {
  // Without options the settings file says what is allowed and which models are in use.
  const file = path.join(homedir(), '.fxtive', 'config.json')
  const onPath = (name) => (process.env.PATH || '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, name)))
  const settings = fs.existsSync(file) ? readSettings(fs.readFileSync(file, 'utf8'), { home: homedir(), has: onPath }) : undefined
  // The full-screen view is a way to show the same session, not a permission, so it is not part of the choice below.
  // A person at a terminal gets it by default; --plain keeps the line view. A pipe or a script always gets lines.
  const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY)
  ensure(!process.argv.includes('--full') || tty, 'Koko ruudun näkymä (--full) vaatii päätteen.')
  const full = tty && !process.argv.includes('--plain')
  const started = chatArgs(process.argv.slice(2).filter((x) => x !== '--full' && x !== '--plain'), settings, (d) => fs.existsSync(d))
  const args = started.args,
    dirs = args.filter((x) => !x.startsWith('--'))
  ensure(
    dirs.length === 1 &&
      args.every(
        (x) => !x.startsWith('--') || x.startsWith('--codex=') || ['--fable', '--codex', '--vm', '--edit', '--node-tests', '--python-tests'].includes(x),
      ),
    'Katso fxtive chat --help',
  )
  const p = project(dirs[0])
  const models = ['manual']
  if (args.includes('--fable')) models.push('fable', 'web')
  const choice = codexChoice(args)
  if (args.some((x) => x === '--codex' || x.startsWith('--codex='))) models.push('codex')
  if (args.includes('--vm')) models.push('vm-fable')
  const dir = path.join(homedir(), '.fxtive')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = store(path.join(dir, 'factory.sqlite'))
  const edit = args.includes('--edit'),
    allowNode = args.includes('--node-tests')
  const engine = createEngine({
    projects: [p],
    db,
    models,
    edit,
    allowNode,
    allowPython: args.includes('--python-tests'),
    invoke: (model, prompt, signal) => invoke(model, prompt, signal, choice),
    waitForReply: true,
    // The same record as the browser's, so both show what each service last told of its limits.
    meter: usageMeter(path.join(dir, 'usage.json')),
    limits: settings?.limits,
    work: args.includes('--vm') ? work : undefined,
    trust: trustStore(path.join(dir, 'trust')),
    // Pictures are kept here too, so a result brought in the terminal shows them in the browser.
    media: mediaStore(path.join(dir, 'media')),
    vcs: { commit, review, drop, has, compare, pull },
    plans: planStore(path.join(dir, 'plan'), { emptyPlan, valid }),
    operator: userInfo().username,
  })
  // One command loop for both views: each gives a way to say a line and to ask for one.
  let io
  if (full) {
    io = screen()
    out = io.say
  } else {
    const rl = createInterface({ input: process.stdin, output: process.stdout, crlfDelay: Infinity })
    const iter = rl[Symbol.asyncIterator]()
    rl.on('SIGINT', () => stop())
    io = {
      ask: async (label) => {
        process.stdout.write(safe(label))
        const next = await iter.next()
        return next.done ? null : next.value
      },
      close: () => rl.close(),
    }
  }
  let notes = { chat: undefined, rows: [] }
  let chat,
    model = (models.includes(started.model) && started.model) || models[1] || 'manual',
    files = [],
    history = 'recent',
    budget = 'small',
    ended = false,
    lastPrompt = '',
    forced
  const ask = async (label) => {
    const next = await io.ask(safe(label))
    if (next === null) {
      ended = true
      return ''
    }
    return next
  }
  const api = (op, extra = {}) =>
    engine.execute({ v: 1, op, project: p.id, id: chat?.id, rev: chat?.rev, ...extra })
  const idOf = (s) => {
    const n = Number(s)
    ensure(
      Number.isSafeInteger(n) && n >= 1 && chat?.body[n - 1],
      'Tarkista viestinumero komennolla /log.',
    )
    return n - 1
  }
  const show = (m, i) => {
    // The model that was asked for is shown, so that nobody has to assume which one answered.
    if (io.message)
      // The full screen draws the message itself. The machine-readable tail of a proposal is not for reading.
      io.message({ kind: m.role, n: i + 1, pinned: !!m.pinned, who: m.role === 'user' ? 'Sinä' : m.role === 'assistant' ? safe(m.actual || m.model || 'Malli') : undefined, text: safe(m.batch || m.proposal ? m.text.split('~~~fxtive')[0].trimEnd() : m.text) })
    else say(i + 1 + '.', m.pinned ? '★' : '', m.role, m.actual || m.model || '', m.text)
    if (m.rejected) say(m.rejected)
    if (m.proposal) say(m.taken?.length ? 'Vaatimusehdotus, kirjattu: ' + m.taken.map((x) => x.ref).join(', ') : 'Vaatimusehdotus · /req review ' + (i + 1))
    if (m.batch)
      say(
        m.batch.applied ? 'Yhdistetty' : m.superseded ? 'Korvattu' : 'Ehdotus',
        m.batch.changes.map((f) => f.name).join(', '),
      )
    if (m.report) say(m.report.ok ? 'Testit läpi' : m.stop || 'Testit epäonnistuivat')
  }
  const ensureChat = async () => {
    if (!chat) chat = await api('new')
  }
  const list = async () => {
    const chats = (await api('list')).chats.filter((t) => !t.archived)
    for (const t of chats) say(t.id, t.title)
    return chats
  }
  const report = (r) => {
    if (r.red) say(r.ok ? 'Näyttö kunnossa' : 'Näyttö puuttuu: muutetun testin pitää epäonnistua vanhalla koodilla ja muiden mennä läpi')
    else say(r.missing ? 'Testiprofiili puuttuu' : r.ok ? 'Testit läpi' : 'Testit epäonnistuivat')
    if (r.missing) say('Lisää projektin juureen fxtive.tests.json, esimerkiksi {"schema":1,"node":["tests/esimerkki.test.mjs"]}')
    for (const s of r.stages) say(s.name, s.ok ? 'OK' : 'Hylätty', s.count, s.detail)
  }
  const send = async (text, mode, repair, more = {}) => {
    ensure(text.trim(), 'Anna tehtävä.')
    await ensureChat()
    // The full screen draws the person's own message as a message, as soon as it is given.
    if (repair == null) io.message?.({ kind: mode === 'note' ? 'note' : 'user', who: mode === 'note' ? undefined : 'Sinä', text: safe(text) })
    const data = { text, model, mode, files: repair == null && mode !== 'search' ? files : [], history, budget, repair, ...more }
    // Without files of the user's own the same local search as in the browser picks what the model reads.
    if (repair == null && ['auto', 'talk', 'req'].includes(mode) && !files.length) {
      const found = await api('context', { text, files: [], model, history, budget })
      data.files = found.picks.map(({ name, start, end }) => ({ name, ...(start ? { start, end } : {}) }))
    }
    if (mode !== 'note') {
      const x = await api('preview', data)
      lastPrompt = x.prompt
      // The whole input is for the person who carries it by hand. Otherwise a summary, and /input shows the rest.
      if (model === 'manual' && io.message) {
        // On the full screen the input goes to a file to copy from, not over the conversation.
        const file = path.join(dir, 'manual-input.txt')
        fs.writeFileSync(file, x.prompt, { mode: 0o600 })
        say('Käsin-tila: mallille vietävä syöte on tiedostossa ' + file + '. Kopioi se mallille ja liitä vastaus tähän. /input näyttää syötteen.')
      } else if (model === 'manual') say(x.prompt)
      else
        say(
          'Mallille',
          model,
          'lähtee viestisi' + (data.files.length ? ' ja tiedostot ' + data.files.map((f) => f.name).join(', ') : ', ei tiedostojen sisältöä') + '.',
          'Koko syöte: /input',
        )
      say(model, x.bytes + '/' + x.max, 'tavua · tässä keskustelussa jäljellä', chat.quota - chat.used, 'kutsua')
      data.digest = x.digest
      if (model === 'manual') {
        say('Liitä vastaus. Lopeta pisteellä omalla rivillä. Pelkkä piste peruu.')
        const lines = []
        while (!ended) {
          const line = await ask('')
          if (line === '.') break
          lines.push(line)
        }
        if (ended || !lines.join('').trim()) return
        data.answer = lines.join('\n')
      } else {
        if (model === 'fable') say('Tili:', (await auth()).label)
        const answer = await ask('Kutsu kuluttaa tilaustasi. Enter lähettää, e peruu > ')
        if (ended || !['', 'kyllä'].includes(answer.trim())) return say('Peruttu.')
      }
    }
    chat = await api('send', data)
    if (mode !== 'note' && repair == null) files = []
    show(chat.body.at(-1), chat.body.length - 1)
  }
  let view,
    back = false
  const start = async () => {
    view = await api('home')
    say('')
    const step = view.next.action.do !== 'write'
    for (const line of view.lines) {
      say(line)
      if (step && line.startsWith('Seuraavaksi: ')) say('Enter avaa sen.')
    }
    say((view.waiting.length > 1 ? 'Numero avaa muun kohdan. ' : '') + (step ? 'Voit myös kirjoittaa kysymyksen tai muutospyynnön omin sanoin. ' : '') + 'Komennot ovat valinnaisia: /help')
  }
  // What a named step of the start view means here: the command the person could have typed.
  const act = async (a) => {
    if (a.chat) {
      chat = await api('get', { id: a.chat })
      files = []
    }
    if (a.do === 'proposal') return '/req review ' + (a.index + 1)
    if (a.do === 'land') return '/land'
    if (a.do === 'approve') return '/req approve'
    if (a.do === 'baseline') return '/req baseline'
    if (a.do === 'adopt') return '/req adopt'
    if (a.do === 'work') {
      const ids = [...new Set(a.criteria.map((ref) => ref.split('/')[0]))].slice(0, 8)
      return '/delegate ' + ids.join(' ') + ' Toteuta hyväksytyt vaatimukset ' + ids.join(', ') + '.'
    }
    if (a.do === 'open') {
      say(chat.title)
      chat.body.slice(-4).forEach((m, i, all) => show(m, i + chat.body.length - all.length))
      return say('Jatka kirjoittamalla, mitä tehdään seuraavaksi.')
    }
    if (a.text) return a.text
    say('Kirjoita viestisi ja paina Enter.')
  }
  const stop = () => {
    ended = true
    io.close()
    out = (line) => console.log(line)
    void engine.close()
  }
  // The side panes of the full-screen view read the same engine: conversations, files and the latest limits.
  io.attach?.({
    quit: stop,
    read: async (name) => (await api('read', { name })).text,
    refresh: async () => {
      const x = await api('list')
      const limits = await api('home').then((h) => h.brief, () => [])
      return { chats: x.chats.filter((t) => !t.archived), files: x.files, open: chat?.id, bar: p.name + ' · ' + model, limits: limits.join('   ') }
    },
  })
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    say('Fxtive')
    // Where the project stands and the one next step, before any command is needed.
    await start()
    if (allowNode) say('Node-testit voivat suorittaa ehdotettua koodia tällä koneella.')
    while (!ended) {
      try {
        // A step taken from the start view ends back on it, so the next one is always in sight.
        if (back && forced === undefined && !ended) {
          back = false
          await start()
        }
        const line = forced ?? (await ask('[' + model + '] > ')).trim()
        forced = undefined
        const shown = view
        view = undefined
        if (line === '/home') {
          await start()
          continue
        }
        // On the start view Enter opens the next step and a number opens another waiting one.
        // Opening shows the thing. Every decision about it is still asked where it is made.
        if (shown && (!line || /^\d$/.test(line))) {
          const item = line ? shown.waiting[Number(line) - 1] : shown.next
          if (!item) {
            say('Kohtaa ' + line + ' ei ole.')
            view = shown
            continue
          }
          back = item.action.do !== 'write' && item.action.do !== 'open'
          forced = await act(item.action)
          continue
        }
        if (!line) continue
        if (!line.startsWith('/')) {
          // One field: a question gets an answer, a request for a change comes back as a proposal
          // for the requirements, and that proposal is put to the person at once.
          await send(line, 'auto')
          if (chat?.body.at(-1)?.proposal) forced = '/req review ' + chat.body.length
          continue
        }
        if (line.startsWith('/web ') || line === '/web') {
          // Web research in three steps, each confirmed: the brief, the search with the brief alone,
          // and the reading of that result for this project.
          const question = line.slice(4).trim()
          ensure(models.includes('web'), 'Verkkohaku vaatii Claude Coden. Käynnistä valinnalla --fable.')
          ensure(question && model !== 'manual', '/web KYSYMYS, ja valitse malli komennolla /model.')
          await send(question, 'brief')
          if (!chat?.body.at(-1)?.brief) continue
          say('Vain tämä toimeksianto lähtee verkkohakuun. Lue se ja varmista, ettei siinä ole mitään luottamuksellista.')
          const own = model
          model = 'web'
          try {
            await send(chat.body.at(-1).text, 'search')
          } finally {
            model = own
          }
          const found = chat.body.length - 1
          if (!chat.body[found]?.research) continue
          say('Verkkohaun tulos on muiden kirjoittamaa, tarkistamatonta tietoa. Seuraavaksi sen tulkinta projektin kannalta.')
          await send('Tulkitse mukana oleva verkkohaun tulos tämän projektin kannalta. Mitä siitä seuraa meille, mikä jää epävarmaksi ja mitä suosittelet?', 'auto', undefined, { research: found })
          continue
        }
        if (line === '/input') {
          say(lastPrompt || 'Ei vielä lähetettyä syötettä.')
          continue
        }
        const [op, ...rest] = line.split(' '),
          arg = rest.join(' ').trim()
        if (op === '/quit' || op === '/exit') break
        if (op === '/help') {
          say(help)
          continue
        }
        if (op === '/list') {
          await list()
          continue
        }
        if (op === '/open') {
          ensure(arg, 'Anna tunnus tai yksikäsitteinen alkuosa.')
          const candidates = (await api('list')).chats.filter((t) => t.id.startsWith(arg) && !t.archived)
          ensure(candidates.length === 1, 'Tunnus ei täsmää yksikäsitteisesti.')
          chat = await api('get', { id: candidates[0].id })
          files = []
          if (io.clear) {
            // The full screen has room for the whole conversation, and its id is of no use there.
            io.clear()
            say(chat.title)
            chat.body.forEach(show)
          } else {
            say(chat.title, chat.id)
            chat.body.slice(-4).forEach((m, i, a) => show(m, i + chat.body.length - a.length))
          }
          continue
        }
        if (op === '/new') {
          chat = undefined
          files = []
          io.clear?.()
          say('Uusi keskustelu')
          continue
        }
        if (op === '/log') {
          chat?.body.forEach(show)
          continue
        }
        if (op === '/model') {
          if (arg) {
            ensure(models.includes(arg), 'Mallia ei sallittu käynnistyksessä.')
            model = arg
          }
          say(model, '· valinnat', models.join(', '))
          continue
        }
        if (op === '/budget') {
          if (arg) {
            ensure(['small', 'normal', 'large'].includes(arg))
            budget = arg
          }
          say(budget)
          continue
        }
        if (op === '/history') {
          if (arg) {
            ensure(['none', 'recent', 'pinned'].includes(arg))
            history = arg
          }
          say(history)
          continue
        }
        if (op === '/quota') {
          await ensureChat()
          if (arg) chat = await api('quota', { amount: Number(arg) })
          say('Jäljellä', chat.quota - chat.used)
          continue
        }
        if (op === '/pin') {
          chat = await api('pin', { index: idOf(arg) })
          continue
        }
        if (op === '/clear') {
          files = []
          continue
        }
        if (op === '/diff') {
          // The project against a branch, read from Git. A dot stands for the branch the repository started on.
          const [base, file, extra] = arg ? arg.split(/\s+/) : []
          ensure(!extra, 'Käyttö: /diff [HAARA|.] [TIEDOSTO]')
          const x = await api('compare', { ...(base && base !== '.' ? { base } : {}), ...(file ? { file } : {}) })
          x.rows.forEach((row) => say(row))
          continue
        }
        if (op === '/view') {
          // A file as it is read: a Markdown file in its shape, with the same reading of the text
          // as a message gets, and any other file as numbered lines.
          const [name, how] = arg.split(/\s+/)
          ensure(name && (!how || how === 'source'), 'Käyttö: /view POLKU [source]')
          // A file that is only in the open change of this conversation is shown as proposed, and said to be so.
          const x = await api('read', { name }).catch(async (e) => {
            const made = chat ? await api('read', { name, proposed: true }).catch(() => undefined) : undefined
            if (!made) throw e
            say('Tiedosto on vasta tämän keskustelun ehdotuksessa, ei vielä yhdistetty päähaaraan.')
            return made
          })
          if (/\.(md|markdown)$/i.test(name) && !how) {
            say(name + ' · muotoiltuna (lähde: /view ' + name + ' source)')
            for (const row of shaped(x.text, Math.max(40, Math.min(process.stdout.columns || 100, 120)))) say(row.map((part) => part[1]).join(''))
          } else {
            say(name)
            const rows = x.text.replace(/\n$/, '').split('\n')
            rows.forEach((row, i) => say(String(i + 1).padStart(String(rows.length).length + 1) + '  ' + row))
          }
          continue
        }
        if (op === '/flow') {
          // How work moves from its start to its end in this project's way of working, as the engine describes it.
          ensure(!arg || ['review', 'review+push', 'direct'].includes(arg), 'Käyttö: /flow [review|review+push|direct]')
          ;(await api('flow', arg ? { mode: arg } : {})).lines.forEach((row) => say(row))
          continue
        }
        if (op === '/sync') {
          // What happened at the remote: how things stand, then, on a plain yes, the main line is fetched forward.
          const x = await api('sync')
          x.lines.forEach((row) => say(row))
          if ((await ask('Hae päähaara? kyllä > ')) !== 'kyllä') {
            say('Peruttu. Mitään ei haettu.')
            continue
          }
          ;(await api('sync', { confirm: x.token })).lines.forEach((row) => say(row))
          if (chat) chat = await api('get')
          continue
        }
        if (op === '/changes') {
          // What waits for review here, as a pull request is read: the description, the files, each file's lines.
          ensure(chat, 'Avaa ensin keskustelu.')
          ;(await api('changes')).lines.forEach((row) => say(row))
          continue
        }
        if (op === '/ls') {
          // One folder of the project, as the engine gives it: its folders with their file counts, then its files.
          ensure(!/\s/.test(arg), 'Käyttö: /ls [KANSIO]')
          const x = await api('tree', arg ? { dir: arg } : {})
          x.lines.forEach((row) => say(row))
          continue
        }
        if (op === '/files') {
          say(JSON.stringify(files))
          continue
        }
        if (op === '/context') {
          const x = await api('context', { model, files, text: arg, budget, history })
          for (const f of x.picks)
            say(f.name, f.reason, f.bytes, 'tavua', f.start ? f.start + '–' + f.end : '')
          if (x.picks.length && (await ask('Liitä kaikki seuraavaan viestiin? kyllä > ')) === 'kyllä')
            files.push(...x.picks.map(({ name, start, end }) => ({ name, start, end })))
          if (!x.picks.length) say('Ei uusia osumia.')
          continue
        }
        if (op === '/add') {
          await api('read', { name: arg })
          ensure(files.length < 12 && !files.some((f) => f.name === arg))
          files.push({ name: arg })
          continue
        }
        if (op === '/edit' || op === '/note') {
          await send(arg, op.slice(1))
          continue
        }
        if (op === '/status') {
          const x = await api('status')
          for (const r of x.requirements)
            say(r.id, '·', r.state, '·', r.title || '(ei otsikkoa)', '·', r.tests.join(', ') || '(ei testejä)')
          if (!x.requirements.length) say('Vaatimuksia ei löytynyt. Otsikoi speksi muodossa "# TUNNUS-1 · Nimi".')
          if (x.loose.length) say('Testit ilman vaatimusta:', x.loose.join(', '))
          if (x.trace?.decision) say('Vaatimusten tarkistus:', x.trace.decision, '·', x.trace.open, 'poikkeamaa ·', x.trace.next || 'ei toimia', '· /req')
          say(
            !x.last
              ? 'Testejä ei ole ajettu tässä istunnossa. Aja /verify.'
              : (x.last.ok ? 'Viimeisin testiajo meni läpi' : 'Viimeisin testiajo epäonnistui') +
                  (x.last.current ? '.' : ', mutta projekti on muuttunut sen jälkeen.'),
          )
          continue
        }
        if (op === '/req') {
          const [sub = '', ...rest] = arg.split(/\s+/).filter(Boolean)
          const tail = (n = 0) => rest.slice(n).join(' ')
          const show = (d, ref) => render(d, ref).forEach((line) => say(line))
          // Every approval shows the exact differences first and asks for a reason.
          const approve = async (extra = {}) => {
            const seen = await api('approve', extra)
            if (!seen.pending.length) return say('Ei hyväksyttävää.')
            let shown = ''
            for (const f of seen.pending) {
              say(f.code, f.target, '·', f.message)
              // A requirement written as one sentence is also its own criterion: the same difference is shown once.
              const diff = f.before !== f.after ? '  − ' + (f.before ?? '(ei ollut)') + '\n  + ' + (f.after ?? '(poistuu)') : ''
              if (diff && diff !== shown) say(diff)
              shown = diff || shown
            }
            const reason = await ask('Hyväksy kirjoittamalla perustelu, tyhjä peruu > ')
            if (!reason.trim()) return say('Peruttu.')
            const done = await api('approve', { ...extra, confirm: seen.token, reason })
            say('Hyväksytty', done.approved, 'muutosta.')
            if (done.decision) show(done)
          }
          // A proposal is shown exactly as it would be accepted. Changing the choice shows it again.
          const consider = async (source) => {
            let select,
              edits = {}
            while (!ended) {
              const x = await api('propose', { ...source, select, edits })
              x.lines.forEach((l) => say(l))
              if (!x.items.some((i) => !i.problems.length)) return say('Ehdotuksessa ei ole hyväksyttäviä kohtia.')
              if (!edit) return say('Hyväksyntä vaatii valinnan --edit.')
              // With a worker available the same decision can also hand the accepted change over for implementation.
              const worker = models.includes('vm-fable') && source.auto === undefined
              // On the full screen the same answers are a menu: each point can be taken or left with one key.
              const usable = x.items.filter((i) => !i.problems.length).map((i) => i.key)
              const without = (key) => x.selected.filter((k) => k !== key)
              const answer = io.choose
                ? ((await io.choose('Vaatimusehdotus: mitä kirjataan?', [
                    { label: 'Hyväksy merkityt (' + x.selected.length + ')', value: 'kyllä' },
                    ...(worker ? [{ label: 'Hyväksy merkityt ja anna toteutus agentille', value: 'toteuta' }] : []),
                    ...(x.selected.length < usable.length ? [{ label: 'Merkitse kaikki', value: 'kaikki' }] : []),
                    ...usable.filter((key) => !x.selected.includes(key) || without(key).length).map((key) => ({ label: (x.selected.includes(key) ? 'Jätä pois: ' : 'Ota mukaan: ') + key + ' · ' + String(x.items.find((i) => i.key === key).text || '').slice(0, 90), value: (x.selected.includes(key) ? without(key) : [...x.selected, key]).join(' ') })),
                    { label: 'Muokkaa kohdan sanamuotoa… (kirjoita kohdan kirjain ja uusi teksti)', value: 'muokkaa ', fill: true },
                    { label: 'Peru, mitään ei kirjata', value: '' },
                  ])) ?? '')
                : (await ask('kyllä = hyväksy ✔-merkityt' + (worker ? ' · toteuta = hyväksy ja anna tekijälle' : '') + ' · kaikki · avaimet (esim. a c) · muokkaa AVAIN TEKSTI · tyhjä peruu > ')).trim()
              if (!answer) return say('Peruttu. Mitään ei kirjattu.')
              if (answer === 'kyllä' || (worker && answer === 'toteuta')) {
                if (answer === 'toteuta') await ensureChat()
                const then = answer === 'toteuta' ? { delegate: { model: 'vm-fable', dir: path.join(fs.realpathSync(tmpdir()), 'fxtive-work-' + p.name + '-' + Date.now()) } } : undefined
                const done = await api('propose', { ...source, select: x.selected, edits, confirm: x.token, then })
                if (done.scoped?.length) say('Tehtävän kriteerit:', done.scoped.join(', '))
                if (done.delegated) say('Annettu tekijälle. Kun työ on tuotu ehdotuksiksi, katselmoi ja vie loppuun: /land')
                say('Kirjattu:', done.made.map((m) => m.ref).join(', '))
                say(done.trust === 'baseline' ? 'Hyväksytty yhdellä päätöksellä: ' + done.approved + ' muutosta.' : 'Kirjattu luonnoksina. Lähtötasoa ei ole vahvistettu, joten mitään ei ole hyväksytty: /req baseline')
                if (chat) chat = await api('get')
                return show(done)
              }
              if (answer === 'kaikki') select = 'all'
              else if (answer.startsWith('muokkaa ')) {
                const [, key, ...words] = answer.split(/\s+/)
                edits = { ...edits, [key]: words.join(' ') }
              } else select = answer.split(/\s+/)
            }
          }
          if (sub === 'ask') {
            // The model drafts, the person decides. The reply cannot write or approve anything.
            await send(tail(), 'req')
            const last = chat?.body.at(-1)
            if (last?.proposal) await consider({ index: chat.body.length - 1 })
          } else if (sub === 'propose') {
            // The same proposal format written by hand or by another tool, with no model involved.
            const file = path.resolve(p.root, tail())
            const s = fs.lstatSync(file, { throwIfNoEntry: false })
            ensure(s?.isFile() && s.size <= 512000, 'Anna ehdotustiedosto (JSON, enintään 500 kt).')
            await consider({ proposal: JSON.parse(fs.readFileSync(file, 'utf8')) })
          } else if (sub === 'review') await consider({ index: idOf(rest[0]) })
          else if (sub === 'autolink') await consider({ auto: 'links' })
          else if (!sub || sub === 'status') show(await api('req'))
          else if (sub === 'all') show(await api('req', { all: true }))
          else if (sub === 'why') show(await api('req', { all: true }), rest[0])
          else if (sub === 'help')
            say(
              '/req ask PYYNTÖ (malli luonnostelee ehdotuksen) · /req propose TIEDOSTO.json · /req review N · /req autolink (linkitä testit nimen alun mukaan)\n/req add [@LÄHDE] LAUSE · /req add R-1 LAUSE (uusi kriteeri) · /req change VIITE LAUSE · /req retire R-1 SYY\n/req link VIITE TIEDOSTO#TESTI | manual:KUVAUS | component:POLKU · /req unlink … · /req protect|unprotect VIITE · /req lock|unlock POLKU\n/req accept [R-1 …] · /req approve [N] · /req baseline · /req adopt · /req manual VIITE pass|fail [HUOMIO]\n/req carry out|in [TIEDOSTO] (hyväksytty tila toiselle koneelle) · /req probe VIITE TIEDOSTO · /req probe auto [TIEDOSTO [MÄÄRÄ]] (automaattinen rikkomiskoe; ilman tiedostoa ne, joilta koe puuttuu) · /req covers VIITE PERUSTELU · /req debt VIITE [KUVAUS] · /req impact [N] · /req brief VIITE… · /req export · /req scope VIITE… · /req done',
            )
          else if (sub === 'add' || sub === 'change' || sub === 'retire') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            const known = /^[A-Z][A-Z0-9-]*-\d+(?:\/C-\d+)?$/.test(rest[0] || '')
            const source = rest[0]?.startsWith('@') ? rest[0].slice(1) : chat ? 'tehtävä: ' + chat.title : undefined
            const made = await api(
              'draft',
              sub === 'retire'
                ? { ref: rest[0], retire: tail(1) }
                : sub === 'change'
                  ? { ref: rest[0], text: tail(1) }
                  : known
                    ? { to: rest[0], text: tail(1) }
                    : { text: tail(rest[0]?.startsWith('@') ? 1 : 0), source },
            )
            say('Kirjattu', made.ref)
            show(made, made.ref)
          } else if (sub === 'debt') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            const made = await api('link', { ref: rest[0], debt: tail(1) })
            show(made, made.ref)
            if (made.findings.some((f) => f.key && f.level === 'review')) await approve()
          } else if (['link', 'unlink', 'protect', 'unprotect', 'lock', 'unlock'].includes(sub)) {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            const remove = sub.startsWith('un')
            const what = tail(1)
            const made = await api(
              'link',
              sub.endsWith('lock')
                ? { lock: rest[0], remove }
                : sub.endsWith('protect')
                  ? { ref: rest[0], protect: !remove }
                  : what.startsWith('component:')
                    ? { ref: rest[0], component: what.slice(10), remove }
                    : { ref: rest[0], check: what, remove },
            )
            show(made, made.ref)
            if (made.findings.some((f) => f.key && f.level === 'review')) await approve()
          } else if (sub === 'accept') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            await approve({ ids: rest })
          } else if (sub === 'approve') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            await approve(rest[0] ? { index: idOf(rest[0]) } : {})
          } else if (sub === 'baseline') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            const x = await api('baseline')
            say('Lähtötasoksi vahvistetaan projektin nykyinen tila:', x.requirements, 'vaatimusta,', x.criteria, 'kriteeriä, joista suojattuja', x.protected + '.')
            say('Testivalinta:', x.tests.join(', ') || '(ei testejä)')
            if (x.observed) say('Havaittua käyttäytymistä ei vahvisteta tässä:', x.observed, 'luonnosta. Hyväksy tärkeimmät yksitellen: /req accept OBS-1, suojaa: /req protect OBS-1/C-1')
            if (x.unmapped.requirements.length) say('Rekisterin ulkopuolella:', x.unmapped.requirements.join(', '), '· /req adopt')
            if (x.unmapped.tests.length) say('Testejä ilman kriteeriä:', x.unmapped.tests.length)
            for (const f of x.problems) say('Korjattava ensin:', f.code, f.target, f.message)
            if (!x.problems.length && (await ask('Vahvista lähtötaso? kyllä > ')) === 'kyllä')
              show(await api('baseline', { confirm: x.token }))
          } else if (sub === 'adopt') {
            const x = await api('adopt')
            const inv = x.inventory
            say('Testit:', inv.tests.selected.length, 'testivalinnassa,', inv.tests.found.length, 'löytyi valinnan ulkopuolelta ·', inv.tests.cases, 'nimettyä testiä')
            for (const f of inv.tests.found) say('  löytyi:', f)
            if (inv.specs.length) say('Speksit:', inv.specs.join(', '))
            say('Toteutus: testien tuoma', inv.code.known.length, 'tiedostoa · kartoittamatta', inv.code.unmapped.length, 'tiedostoa (mikään testi ei tuo niitä)')
            for (const f of inv.code.unmapped.slice(0, 20)) say('  kartoittamatta:', f)
            if (inv.open.length) say('Testit, joiden riippuvuuksia ei voi rajata:', inv.open.join(', '))
            if (!x.added.length && !x.observed.length) say('Ei rekisterin ulkopuolisia vaatimuksia.')
            for (const r of x.added) say(r.id, '·', r.text, '·', r.checks.length, 'testiä')
            for (const r of x.observed) say(r.id, '· havaittu, ei normatiivinen ·', r.source, '·', r.criteria.length, 'testiä')
            const writes = [...(!inv.profile && inv.tests.found.length ? ['testiprofiili fxtive.tests.json'] : []), ...(x.added.length + x.observed.length ? ['luonnokset fxtive.requirements.json'] : [])]
            if (writes.length && edit && (await ask('Kirjoita ' + writes.join(' ja ') + '? kyllä > ')) === 'kyllä') {
              await api('adopt', { write: true })
              say('Kirjoitettu luonnoksina. Mikään ei ole hyväksytty. Vahvista lähtötilanne: /req baseline. Havaittu käyttäytyminen hyväksytään erikseen.')
            }
          } else if (sub === 'manual') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            show(await api('manual', { ref: rest[0], result: rest[1], note: tail(2) || undefined }), rest[0])
          } else if (sub === 'carry') {
            // The accepted state as a file for another machine. The default name is not part of the project content.
            ensure(edit, 'Käynnistä valinnalla --edit.')
            const file = path.resolve(p.root, rest[1] || '.fxtive-trust.json')
            if (rest[0] === 'out') {
              const b = await api('carry')
              fs.writeFileSync(file, JSON.stringify(b) + '\n', { mode: 0o600 })
              say('Viety:', file, '·', b.baseline.log.length, 'päätöstä · tarkistussumma', b.seal.slice(0, 12))
              say('Tiedosto ei ole allekirjoitettu. Toisella koneella sen sisältö tarkistetaan ennen käyttöönottoa: /req carry in')
            } else if (rest[0] === 'in') {
              const s = fs.lstatSync(file, { throwIfNoEntry: false })
              ensure(s?.isFile() && s.size <= 16e6, 'Siirtopakettia ei löydy: ' + file)
              const bundle = JSON.parse(fs.readFileSync(file, 'utf8'))
              const x = await api('carry', { bundle })
              say('Projekti', x.project, '·', { new: 'tällä koneella ei ole lähtötasoa', same: 'sama tila kuin tällä koneella', behind: 'tämä kone on edellä, tuotavaa ei ole', ahead: 'paketti jatkaa tämän koneen tilaa', merged: 'molemmilla koneilla on uusia päätöksiä eri kohteista', conflict: 'RISTIRIITA', unrelated: 'ERI LÄHTÖTASO' }[x.state])
              for (const e of x.incoming.slice(-30)) say('  +', e.key, e.version ? 'v' + e.version : '', '·', e.reason)
              if (x.incoming.length > 30) say('  … ja', x.incoming.length - 30, 'aiempaa päätöstä')
              for (const k of x.conflicts) say('  ristiriita:', k)
              if (x.incoming.length && !x.conflicts.length && (await ask('Ota nämä ' + x.incoming.length + ' päätöstä käyttöön tällä koneella? kyllä > ')) === 'kyllä') {
                const done = await api('carry', { bundle, confirm: x.token })
                say('Otettu käyttöön', done.taken, 'päätöstä. Testinäyttö on konekohtaista: aja /verify.')
                show(done)
              }
            } else say('/req carry out [TIEDOSTO] · /req carry in [TIEDOSTO]')
          } else if (sub === 'covers') {
            ensure(edit, 'Käynnistä valinnalla --edit.')
            const made = await api('covers', { ref: rest[0], reason: tail(1) })
            say('Kattavuus vahvistettu:', made.attested.join(', '))
            show(made, rest[0])
          } else if (sub === 'probe') {
            ensure(edit && allowNode, 'Käynnistä valinnoilla --edit ja --node-tests.')
            if (rest[0] === 'auto') {
              // Many small automatic breaks of one file, the whole test selection for each.
              // Without a file the engine takes up to three files that have no run of their present content.
              say(rest[1] ? 'Rikotaan tiedostoa ' + rest[1] + ' pienin muutoksin yksityisessä kopiossa. Projektia ei muuteta. Tämä voi kestää hetken.' : 'Rikotaan pienin muutoksin enintään kolmea tiedostoa, joilta koe puuttuu tai on vanhentunut. Projektia ei muuteta. Tämä voi kestää hetken.')
              const x = await api('probe', rest[1] ? { auto: true, file: rest[1], ...(rest[2] ? { max: Number(rest[2]) } : {}) } : { auto: true, next: 3 })
              x.lines.slice(0, 60).forEach((l) => say(l))
              if (x.pending) say('Kokeilematta on vielä ' + x.pending + ' tiedostoa. Jatka komennolla /req probe auto.')
            } else {
              say('Rikotaan yksi kohta yksityisessä kopiossa. Projektia ei muuteta.')
              const before = await ask('Korvattava kohta tiedostossa ' + rest[1] + ' > ')
              const after = await ask('Rikottu versio > ')
              const x = await api('probe', { ref: rest[0], file: rest[1], before, after })
              for (const r of x.probes) say(r.check, r.state === 'killed' ? 'huomasi rikotun toteutuksen' : 'EI huomannut rikottua toteutusta')
            }
          } else if (sub === 'impact') {
            const x = await api('impact', rest[0] ? { index: idOf(rest[0]) } : {})
            for (const h of x.hits) say(h.file, '(' + h.how + ')', '→', h.path.slice(1).join(' → ') || 'suoraan', '→', h.criterion, '·', h.via)
            if (x.tests.length) say('Ajettavat testit:', x.widen ? 'kaikki' : x.tests.join(', '))
            for (const r of x.changed.filter((r) => r.from)) say(r.from, '→', r.name, '(nimetty uudelleen)')
            for (const t of x.possible) say('Mahdollinen vaikutus:', t.file, '·', t.why)
            if (x.config.length) say('Asetustiedosto muuttui:', x.config.join(', '))
            if (x.uncertain.length) say('Riippuvuuksia ei voi rajata:', x.uncertain.join(', '))
            if (x.unlinked.length) say('Ei tunnettua linkkiä:', x.unlinked.join(', '))
            say(x.note)
          } else if (sub === 'brief') {
            const x = await api('brief', { refs: rest })
            say(x.text)
            if (x.over) say('Pakolliset ehdot ylittävät budjetin. Niitä ei ole jätetty pois.')
            if (x.missing.length) say('Tuntematon viite:', x.missing.join(', '))
          } else if (sub === 'export') say(JSON.stringify(await api('export'), null, 2))
          else if (sub === 'scope') {
            await ensureChat()
            chat = await api('scope', { refs: rest })
            say(chat.body.at(-1).text)
          } else if (sub === 'done') {
            chat = await api('done')
            say(chat.body.at(-1).text)
          } else say('Tuntematon alikomento. /req help')
          continue
        }
        if (op === '/delegate') {
          ensure(edit && models.includes('vm-fable'), 'Käynnistä valinnoilla --vm ja --edit.')
          const words = arg.split(/\s+/),
            changes = []
          while (/^[A-Z][A-Z0-9]*-\d+$/.test(words[0])) changes.push(words.shift())
          const text = words.join(' ')
          ensure(text, '/delegate [VAATIMUS…] TEHTÄVÄ')
          await ensureChat()
          const dir = path.join(path.dirname(p.root), p.name + '-tyo-' + Date.now().toString(36))
          say('Tehtävä:', text)
          say('Testit saavat muuttua vaatimuksille:', changes.join(', ') || '(ei millekään)')
          say('Työkopio:', dir, '· enintään 20 vuoroa ja 15 minuuttia virtuaalikoneessa')
          say('Agenttityö kuluttaa tilauksen käyttörajaa selvästi enemmän kuin yksi kysymys.')
          if ((await ask('Aloita kirjoittamalla kyllä > ')) !== 'kyllä') {
            say('Peruttu.')
            continue
          }
          const from = chat.body.length
          chat = await api('delegate', { model: 'vm-fable', text, dir, changes })
          chat.body.slice(from).forEach((m, i) => show(m, from + i))
          continue
        }
        if (op === '/worktree') {
          const [dir, branch] = arg.split(/\s+/)
          const made = await api('worktree', {
            dir: path.resolve(dir),
            branch: branch || 'fxtive/' + path.basename(dir),
          })
          say('Git-työpuu', made.dir, '· haara', made.branch, '· Tuo muutokset komennolla /candidate.')
          continue
        }
        if (op === '/workcopy') {
          const made = await api('workcopy', { dir: path.resolve(arg) })
          say('Työkopio', made.dir, '·', made.files, 'tiedostoa. Tuo muutokset komennolla /candidate.')
          continue
        }
        if (op === '/candidate') {
          ensure(edit, 'Käynnistä valinnalla --edit.')
          await ensureChat()
          const [dir, ...changes] = arg.split(/\s+/)
          const from = chat.body.length
          chat = await api('candidate', { dir: path.resolve(dir), changes })
          chat.body.slice(from).forEach((m, i) => show(m, from + i))
          continue
        }
        if (op === '/repair') {
          await send('Korjaa', 'edit', idOf(arg))
          continue
        }
        if (op === '/verify') {
          const stale = arg === 'stale'
          const index = arg && !stale ? idOf(arg) : null
          if ((allowNode || args.includes('--python-tests')) && (await ask('Suorita luotetun projektin koodia? kyllä > ')) !== 'kyllä')
            continue
          if (stale) {
            // Only the test files whose earlier result no longer holds.
            const x = await api('verify', { id: null, only: 'stale' })
            if (x.ran.length) report(x)
            say(x.ran.length ? 'Ajettu uudelleen: ' + x.ran.join(', ') : 'Mikään näyttö ei ole vanhentunut.', '· voimassa edelleen:', x.reused.join(', ') || '–')
          } else if (index == null) report(await api('verify', { id: null }))
          else {
            chat = await api('verify', { index })
            report(chat.body[index].report)
            if (chat.body[index].stop) say(chat.body[index].stop)
          }
          continue
        }
        if (op === '/branch') {
          ensure(chat, 'Avaa ensin keskustelu.')
          const x = await api('branch')
          x.lines.forEach((l) => say(l))
          say('GitHubiin omalla komennollasi: git push -u origin ' + x.review.branch + ' ja avaa PR. /land yhdistää päähaaraan yhtenä commitina ja poistaa haaran.')
          continue
        }
        if (op === '/plan' || op === '/idea' || op === '/next') {
          // The project view: what the project can do, what is planned and the person's own Next list.
          // Things are named by the short handles the view shows: R-17, f2 (feature), a1 (area), i5 (idea).
          const ref = (h) => (/^i\d+$/.test(h) ? 'idea:' + h : /^f\d+$/.test(h) ? 'feature:' + h : /^[A-Z][A-Z0-9-]*-\d+$/.test(h || '') ? 'requirement:' + h : ensure(false, 'Tuntematon tunniste: ' + (h || '(puuttuu)') + '. Käytä näkymän tunnisteita, esimerkiksi R-17, f2 tai i5.'))
          const showPlan = (x) => x.lines.forEach((l) => say(l))
          // A change is made on the view as it is now. Another window that changed it meanwhile is not written over.
          const alter = async (change) => api('plan', { rev: (await api('plan')).rev, change })
          const [sub, ...words] = arg.split(/\s+/).filter(Boolean)
          const rest = words.join(' ')
          if (op === '/idea') {
            const at = /^@(f\d+)$/.exec(sub || '')?.[1]
            const text = at ? rest : arg
            ensure(text, '/idea [@OMINAISUUS] TEKSTI, esimerkiksi /idea Nosta tuonnin raja 200 riviin')
            const x = await alter({ do: 'idea', text, ...(at ? { feature: at } : {}) })
            say('Idea kirjattu' + (at ? ' ominaisuuteen ' + at : ' Saapuneisiin tunnisteella ' + x.inbox.at(-1).id) + '. Nosta Seuraavaksi-listalle: /next add TUNNISTE · koko näkymä: /plan')
          } else if (op === '/next') {
            const now = await api('plan')
            const at = (h) => {
              const i = now.next.findIndex((n) => n.ref === ref(h))
              ensure(i >= 0, 'Kohde ei ole Seuraavaksi-listalla.')
              return i
            }
            if (!sub) showPlan(now)
            else if (sub === 'skip') {
              ensure(now.suggestion, 'Ehdotusta ei ole.')
              showPlan(await alter({ do: 'skip', key: now.suggestion.key }))
            } else if (sub === 'add') showPlan(await alter({ do: 'next-add', ref: ref(words[0]), ...(words[1] === 'first' ? { first: true } : {}) }))
            else if (sub === 'rm') showPlan(await alter({ do: 'next-remove', ref: ref(words[0]) }))
            else if (['up', 'down', 'top'].includes(sub)) showPlan(await alter({ do: 'next-move', ref: ref(words[0]), to: sub === 'top' ? 0 : at(words[0]) + (sub === 'up' ? -1 : 1) }))
            else say('/next · /next add TUNNISTE [first] · /next rm TUNNISTE · /next up|down|top TUNNISTE · /next skip (ohita ehdotus)')
          } else if (!sub) showPlan(await api('plan'))
          else if (sub === 'find') showPlan(await api('plan', { find: rest }))
          else if (sub === 'area') showPlan(await alter({ do: 'area', name: rest }))
          else if (sub === 'feature') {
            const area = /^@(a\d+)$/.exec(words.at(-1) || '')?.[1]
            showPlan(await alter({ do: 'feature', name: (area ? words.slice(0, -1) : words).join(' '), ...(area ? { area } : {}) }))
          } else if (sub === 'link' || sub === 'unlink') showPlan(await alter({ do: sub, requirement: words[0], feature: words[1] }))
          else if (sub === 'move') {
            const [what, to] = words
            if (/^i\d+$/.test(what || '')) showPlan(await alter({ do: 'idea-move', id: what, feature: to === 'inbox' || !to ? null : to }))
            else showPlan(await alter({ do: 'feature-area', id: what, area: to === 'none' || !to ? null : to }))
          } else if (sub === 'rename') {
            const [what, ...name] = words
            showPlan(await alter({ do: /^a\d+$/.test(what || '') ? 'area-rename' : /^i\d+$/.test(what || '') ? 'idea-text' : 'feature-rename', id: what, ...(/^i\d+$/.test(what || '') ? { text: name.join(' ') } : { name: name.join(' ') }) }))
          } else if (sub === 'state') showPlan(await alter({ do: 'idea-state', id: words[0], state: words[1] }))
          else if (sub === 'remove') showPlan(await alter({ do: /^a\d+$/.test(words[0] || '') ? 'area-remove' : 'feature-remove', id: words[0] }))
          else if (sub === 'help') say('/plan (yleiskuva) · /plan TUNNISTE (avaa) · /plan find TEKSTI · /idea [@fN] TEKSTI · /next\n/plan area NIMI · /plan feature NIMI [@aN] · /plan link R-1 fN · /plan unlink R-1 fN · /plan move iN fN|inbox · /plan move fN aN|none\n/plan rename TUNNISTE NIMI · /plan state iN open|later|dropped · /plan remove fN|aN')
          else showPlan(await api('plan', { open: ref(sub) }))
          continue
        }
        if (op === '/review') {
          // Comments on the agent's open proposal are gathered here and sent as one correction round.
          ensure(chat, 'Avaa ensin keskustelu.')
          if (notes.chat !== chat.id) notes = { chat: chat.id, rows: [] }
          const names = new Set(chat.body.filter((m) => m.batch && !m.batch.applied && !m.superseded).flatMap((m) => m.batch.changes.map((f) => f.name)))
          if (arg === 'clear') notes.rows = []
          else if (arg === 'send') {
            ensure(edit && models.includes('vm-fable'), 'Käynnistä valinnoilla --vm ja --edit.')
            ensure(notes.rows.length, 'Ei kommentteja. /review [TIEDOSTO[:RIVI]] KOMMENTTI')
            notes.rows.forEach((k) => say('·', k.file ? k.file + (k.line ? ':' + k.line : '') + ' ·' : '', k.text))
            say('Agentti korjaa samassa työkopiossa virtuaalikoneessa, enintään 20 vuoroa ja 15 minuuttia. Uusi ehdotus korvaa nykyisen. Tämä kuluttaa tilauksen käyttörajaa.')
            if ((await ask('Lähetä kirjoittamalla kyllä > ')) !== 'kyllä') {
              say('Peruttu. Kommentit säilyvät.')
              continue
            }
            const from = chat.body.length
            chat = await api('delegate', { model: 'vm-fable', comments: notes.rows })
            notes.rows = []
            chat.body.slice(from).forEach((m, i) => show(m, from + i))
            continue
          } else if (arg) {
            const [, file, line, text] = arg.match(/^(\S+?)(?::(\d+))?\s+([\s\S]+)$/) || []
            notes.rows.push(file && names.has(file) ? { file, ...(line ? { line: Number(line) } : {}), text } : { text: arg })
          }
          notes.rows.forEach((k, i) => say(i + 1 + '.', k.file ? k.file + (k.line ? ':' + k.line : '') + ' ·' : '(yleinen) ·', k.text))
          say(notes.rows.length ? 'Lähetä agentille: /review send · tyhjennä: /review clear' : 'Ei kommentteja. /review [TIEDOSTO[:RIVI]] KOMMENTTI · tiedostot: ' + ([...names].join(', ') || '(ei avointa muutosjoukkoa)'))
          continue
        }
        if (op === '/board') {
          // The work board, as the engine gives it. Queueing makes a task and starts nothing.
          const [sub, ref] = arg.split(/\s+/)
          let x
          if (!arg) x = await api('board')
          else if (sub === 'queue' && ref) x = await api('board', { queue: ref })
          else if (sub === 'unqueue' && ref) {
            const now = await api('board')
            const card = now.columns[1].cards[Number(ref) - 1] || now.columns[1].cards.find((k) => k.ids.includes(ref))
            ensure(card, 'Valitse kortti sarakkeesta Jonossa.')
            x = await api('board', { unqueue: card.chat })
          } else ensure(false, 'Käyttö: /board · /board queue R-1 · /board unqueue NUMERO')
          x.lines.forEach((line) => say(line))
          if (x.run?.active) say('Jono on käynnissä: ' + x.run.done + ' tehtävää tehty.')
          continue
        }
        if (op === '/discard' || op === '/erase') {
          // Dropping work: first what goes and what stays, in the engine's own words, then a plain yes.
          ensure(edit, 'Käynnistä valinnalla --edit.')
          ensure(chat, 'Aloita keskustelu tai avaa se ensin.')
          const what = op.slice(1)
          const x = await api(what)
          say('Poistetaan:')
          x.removes.forEach((r) => say('  - ' + r))
          say('Ei poisteta:')
          x.keeps.forEach((r) => say('  - ' + r))
          if ((await ask((what === 'discard' ? 'Hylkää muutos?' : 'Poista keskustelu pysyvästi?') + ' kyllä > ')) !== 'kyllä') {
            say(what === 'discard' ? 'Peruttu. Mitään ei hylätty.' : 'Peruttu. Keskustelu on tallessa.')
            continue
          }
          if (what === 'discard') {
            // What may go with it is asked one thing at a time, in the engine's words. Anything but yes leaves it.
            const chosen = {}
            for (const o of x.options || []) chosen[o.key] = (await ask(o.label + '? kyllä > ')) === 'kyllä'
            chat = await api('discard', { confirm: x.token, ...chosen })
            say(chat.body.at(-1).text)
          } else {
            await api('erase', { confirm: x.token })
            chat = undefined
            files = []
            say('Keskustelu poistettu.')
          }
          continue
        }
        if (op === '/land') {
          // One review of the result: test and save every open change set, link the tests, close the task.
          ensure(edit, 'Käynnistä valinnalla --edit.')
          ensure(!arg || arg === 'proof', 'Käyttö: /land tai /land proof (testit, jotka todistavat jo toimivaa käytöstä)')
          const extra = arg === 'proof' ? { proof: true } : {}
          const x = await api('land', extra)
          if (extra.proof) say('Testit yhdistetään todistavina: niiden ei tarvitse ensin epäonnistua, mutta niiden pitää mennä läpi nykyisellä koodilla.')
          for (const b of x.batches) say('Muutosjoukko', b.index + 1, b.accept ? '(testit vaatimuksille ' + b.accept.join(', ') + ')' : '', '·', b.files.join(', '))
          for (const l of x.links) say('Linkitetään', l.ref, '←', l.check)
          if (x.draft) say('Kirjataan luonnosvaatimus (ei hyväksytä):', x.draft.text, ...x.draft.criteria.map((k) => '\n  · ' + k))
          say(x.scope ? 'Tehtävä ' + x.scope.join(', ') + ' suljetaan, jos näyttö riittää.' : 'Keskustelulla ei ole nimettyjä kriteerejä, joten tehtävää ei suljeta.')
          if ((await ask('Testaa, yhdistä päähaaraan ja linkitä nämä? Ajaa projektin testit. kyllä > ')) !== 'kyllä') {
            say('Peruttu. Mitään ei yhdistetty.')
            continue
          }
          const done = await api('land', { ...extra, confirm: x.token })
          chat = await api('get')
          say('Yhdistetty', done.applied.length + '/' + x.batches.length, 'muutosjoukkoa · linkitetty', done.linked, 'testiä ·', done.closed ? 'tehtävä suljettu' : 'tehtävä avoinna')
          if (done.stopped) say('Pysähtyi:', done.stopped)
          // The ways on, as the engine names them, each with the command that does it here. The request to the agent is put among the review comments, ready to send.
          const how = { comment: '/review send', proof: '/land proof', discard: '/discard' }
          for (const n of done.ways || []) say('  ' + n.label + '  ·  ' + how[n.do])
          const ready = done.ways?.find((n) => n.do === 'comment')
          if (ready) {
            notes = { chat: chat.id, rows: [{ text: ready.text }] }
            say('Pyyntö agentille on valmiina kommenttina: ' + ready.text)
          }
          if (done.cleared) say('Työkopio poistettu: kaikki siitä on nyt projektissa.')
          if (done.retracted) say(done.retracted.removed ? 'Haara ' + done.retracted.branch + ' poistettu etärepossa ' + done.retracted.remote + (done.retracted.closed ? ' ja sen pull request suljettu.' : '.') : 'Etärepon haaraa ei voitu poistaa: ' + (done.retracted.note || 'tuntematon syy') + '. Sulje pull request itse.')
          if (done.absorbed) say('Samalla yhdistyi muutos keskustelusta:', done.absorbed.join(', '))
          if (done.drafted) say('Luonnosvaatimus', done.drafted.id, 'kirjattu, ei hyväksytty.', done.drafted.missing.length ? 'Nimettyä testiä ei löytynyt: ' + done.drafted.missing.join(', ') : '')
          if (done.remaining) say('Tehtävästä on vielä ' + done.remaining + ' kriteeriä ilman läpäistyä näyttöä.')
          if (done.commit) say(done.commit.id ? 'Git-commit ' + done.commit.id + ' · ' + done.commit.files.length + ' tiedostoa' : 'Git-commit jäi tekemättä: ' + done.commit.note)
          if (done.project) say(done.project)
          if (done.advice) say(done.advice, 'Komento: /req probe auto TIEDOSTO')
          render(done).forEach((line) => say(line))
          continue
        }
        if (op === '/apply' || op === '/undo') {
          ensure(edit, 'Käynnistä valinnalla --edit.')
          const index = idOf(arg),
            m = chat.body[index],
            d = m.batch,
            undo = op === '/undo'
          ensure(d && !m.superseded && !!d.applied === undo, 'Ehdotus ei ole aktiivinen.')
          ensure(undo || m.report?.ok || m.report?.missing, 'Testaa ensin /verify N.')
          for (const f of d.changes) {
            // An asset has no lines to show: its name, size and where the bytes can be looked at.
            if (f.asset) say(f.name, undo ? 'poistetaan' : 'uusi resurssi', '·', Math.ceil(f.asset.size / 1024), 'kt ·', f.asset.root + '/' + f.name)
            for (const e of f.parts)
              say(
                f.name,
                f.created || f.removed
                  ? Boolean(f.created) === undo
                    ? 'poistetaan'
                    : 'uusi tiedosto'
                  : e.line,
                '\n−',
                undo ? e.after : e.before,
                '\n+',
                undo ? e.before : e.after,
              )
          }
          if (!undo && m.report?.missing) say('Testiprofiili puuttuu. Kirjoitat ilman testejä.')
          if ((await ask((undo ? 'Kumoa' : 'Tallenna') + ' kirjoittamalla kyllä > ')) === 'kyllä') {
            chat = await api(op.slice(1), { index, digest: d.id, untested: m.report?.missing === true })
            say('Tallennettu.')
          }
          continue
        }
        say('Tuntematon komento. /help')
      } catch (e) {
        say('Virhe:', e.message)
        if (chat) chat = await api('get')
      }
    }
  } finally {
    io.close()
    out = (line) => console.log(line)
    await engine.close()
    db.close()
  }
}
main().catch((e) => {
  say(e.message)
  process.exitCode = 1
})
