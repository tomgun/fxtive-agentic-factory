import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline'
import { project, ensure } from './project.mjs'
import { createEngine } from './commands.mjs'
import { store } from './store.mjs'
import { invoke, auth, work } from './provider.mjs'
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
const say = (...xs) => console.log(xs.map(safe).join(' '))
const help = `Kirjoita kysymys tai /edit TEHTÄVÄ. Esikatselu avautuu ennen jokaista lähetystä.
/list · /open TUNNUS · /new · /log · /pin N · /note TEKSTI
/model [fable|codex|manual] · /quota [0–12] · /budget [small|normal|large]
/context TEHTÄVÄ · /add POLKU · /files · /clear · /history [recent|none|pinned]
/verify [N] · /repair N · /apply N · /undo N · /quit
/status näyttää vaatimukset, niiden testit ja puutteet.
/workcopy KANSIO tekee tekijälle kopion ilman Git-tietoja ja yksityisiä tiedostoja.
/delegate [VAATIMUS…] TEHTÄVÄ antaa työn agentille virtuaalikoneessa (--vm) ja tuo tuloksen ehdotuksiksi.
/worktree KANSIO [HAARA] tekee Git-työpuun omalle haaralleen luotettua paikallista työtä varten.
/candidate KANSIO [VAATIMUS…] tuo muutosjoukon toisesta työkopiosta. Mitään ei kirjoiteta ennen /apply-komentoa.
Olemassa oleva testi saa muuttua vain nimetyn vaatimuksen osalta, ja testimuutos hyväksytään erikseen ensin.
N on viestin numero alkaen yhdestä. Käsin-tilassa lopeta vastaus omalle riville kirjoitetulla pisteellä.`
async function main() {
  const args = process.argv.slice(2),
    dirs = args.filter((x) => !x.startsWith('--'))
  ensure(
    dirs.length === 1 &&
      args.every(
        (x) => !x.startsWith('--') || ['--fable', '--codex', '--vm', '--edit', '--node-tests'].includes(x),
      ),
    'Katso fxtive chat --help',
  )
  const p = project(dirs[0])
  const models = ['manual']
  if (args.includes('--fable')) models.push('fable')
  if (args.includes('--codex')) models.push('codex')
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
    invoke,
    waitForReply: true,
    work: args.includes('--vm') ? work : undefined,
  })
  const rl = createInterface({ input: process.stdin, output: process.stdout, crlfDelay: Infinity })
  const iter = rl[Symbol.asyncIterator]()
  let chat,
    model = models[1] || 'manual',
    files = [],
    history = 'recent',
    budget = 'small',
    ended = false
  const ask = async (label) => {
    process.stdout.write(safe(label))
    const next = await iter.next()
    if (next.done) {
      ended = true
      return ''
    }
    return next.value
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
    say(i + 1 + '.', m.pinned ? '★' : '', m.role, m.model || '', m.text)
    if (m.rejected) say(m.rejected)
    if (m.batch)
      say(
        m.batch.applied ? 'Tallennettu' : m.superseded ? 'Korvattu' : 'Ehdotus',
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
  const send = async (text, mode, repair) => {
    ensure(text.trim(), 'Anna tehtävä.')
    await ensureChat()
    const data = { text, model, mode, files: repair == null ? files : [], history, budget, repair }
    if (mode !== 'note') {
      const x = await api('preview', data)
      say(x.prompt)
      say(model, x.bytes + '/' + x.max, 'tavua · jäljellä', chat.quota - chat.used, 'kutsua')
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
        say('Kutsu kuluttaa tilisi käyttörajaa ja voi aiheuttaa maksuja. Tarkista syöte.')
        if ((await ask('Lähetä kirjoittamalla kyllä > ')) !== 'kyllä') return say('Peruttu.')
      }
    }
    chat = await api('send', data)
    if (mode !== 'note' && repair == null) files = []
    show(chat.body.at(-1), chat.body.length - 1)
  }
  const stop = () => {
    ended = true
    rl.close()
    void engine.close()
  }
  rl.on('SIGINT', stop)
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    say(
      'Fxtive ·',
      p.name,
      '· /help näyttää komennot. Uusi keskustelu. Avaa vanha komennolla /list ja /open.',
    )
    if (allowNode) say('Node-testit voivat suorittaa ehdotettua koodia tällä koneella.')
    while (!ended) {
      try {
        const line = (await ask('[' + model + '] > ')).trim()
        if (!line) continue
        if (!line.startsWith('/')) {
          await send(line, 'talk')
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
          say(chat.title, chat.id)
          chat.body.slice(-4).forEach((m, i, a) => show(m, i + chat.body.length - a.length))
          continue
        }
        if (op === '/new') {
          chat = undefined
          files = []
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
          say(
            !x.last
              ? 'Testejä ei ole ajettu tässä istunnossa. Aja /verify.'
              : (x.last.ok ? 'Viimeisin testiajo meni läpi' : 'Viimeisin testiajo epäonnistui') +
                  (x.last.current ? '.' : ', mutta projekti on muuttunut sen jälkeen.'),
          )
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
          const index = arg ? idOf(arg) : null
          if (allowNode && (await ask('Suorita luotetun projektin koodia? kyllä > ')) !== 'kyllä')
            continue
          if (index == null) report(await api('verify', { id: null }))
          else {
            chat = await api('verify', { index })
            report(chat.body[index].report)
            if (chat.body[index].stop) say(chat.body[index].stop)
          }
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
          for (const f of d.changes)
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
    rl.close()
    await engine.close()
    db.close()
  }
}
main().catch((e) => {
  say(e.message)
  process.exitCode = 1
})
