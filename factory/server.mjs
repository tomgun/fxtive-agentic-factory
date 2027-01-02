import http from 'node:http'
import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
import { homedir, tmpdir, userInfo } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { project, ensure } from './project.mjs'
import { createEngine } from './commands.mjs'
import { store } from './store.mjs'
import { trustStore, usageMeter, planStore, mediaStore, feedbackBox, projectPrefs } from './ledger.mjs'
import { emptyPlan, valid } from './plan.mjs'
import { invoke, command, auth, work, codexChoice, codexLimits } from './provider.mjs'
import { readSettings, addProject, removeProject } from './settings.mjs'
import { createIn, retireDir } from './scaffold.mjs'
import { answer, hostOk, copies } from './preview.mjs'
import { createAtlas } from './atlas.mjs'
import { wanted, plan } from './tailnet.mjs'
import { createRunner } from './runner.mjs'
import { commit, review, drop, has, compare, outgoing, push, request, retract, pullRequest, pull } from './vcs.mjs'
process.umask(0o077)
// One command: without a project on the command line the settings file says what to open and how.
// With one, the command line decides and the file only adds roles, limits and the limit policy.
const home = path.join(homedir(), '.fxtive')
const typed = process.argv.slice(2)
const file = path.join(home, 'config.json')
const onPath = (name) =>
  (process.env.PATH || '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, name)))
const settings = fs.existsSync(file) ? readSettings(fs.readFileSync(file, 'utf8'), { home: homedir(), has: onPath }) : undefined
const bare = !typed.some((x) => !x.startsWith('--'))
ensure(!bare || settings, 'Anna projektikansio tai luo ' + file)
const flags = bare ? [...settings.flags, ...typed, ...settings.dirs] : typed
const options = flags.filter((x) => x.startsWith('--'))
ensure(
  options.every(
    (x) =>
      x.startsWith('--theme=') ||
      /^--port=\d{4,5}$/.test(x) ||
      x.startsWith('--origin=') ||
      x.startsWith('--codex=') ||
      ['--codex', '--node-tests', '--python-tests', '--edit', '--claude', '--vm', '--open'].includes(x),
  ),
  'Tuntematon valinta',
)
const projects = flags.filter((x) => !x.startsWith('--')).map(project)
ensure(
  projects.length && new Set(projects.map((p) => p.id)).size === projects.length,
  'Anna vähintään yksi eri projektihakemisto.',
)
const allowNode = options.includes('--node-tests')
const edit = options.includes('--edit'),
  models = ['manual']
if (options.includes('--claude')) models.push('fable', 'opus', 'claude', 'web')
const choice = codexChoice(options)
if (options.some((x) => x === '--codex' || x.startsWith('--codex='))) models.push('codex')
if (options.includes('--vm')) models.push('vm-fable', 'vm-claude', 'vm-codex')
const dir = home
fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
const db = store(path.join(dir, 'factory.sqlite'))
const root = fileURLToPath(new URL('.', import.meta.url))
const pages = new Map(
  ['index.html', 'app.js', 'style.css', 'prose.mjs'].map((n) => [
    '/' + n,
    fs.readFileSync(path.join(root, 'web', n)),
  ]),
)
const theme = options.find((x) => x.startsWith('--theme='))
if (theme) {
  const name = theme.slice(8)
  ensure(
    name.endsWith('.css') && fs.lstatSync(name).isFile() && fs.statSync(name).size <= 128000,
    'Valitse tarkistettu .css-tiedosto',
  )
  pages.set(
    '/style.css',
    Buffer.concat([pages.get('/style.css'), Buffer.from('\n'), fs.readFileSync(name)]),
  )
}
// The server listens on loopback only. A private-network proxy on this machine (for example
// tailscale serve) may be named as one more origin; its bookmark must survive a restart.
const fixed = Number((options.find((x) => x.startsWith('--port=')) || '').slice(7))
ensure(!fixed || (fixed >= 1024 && fixed <= 65535), 'Valitse portti väliltä 1024–65535')
const named = options.find((x) => x.startsWith('--origin='))
const remote = named && named.slice(9)
ensure(
  !named || (fixed && /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(remote)),
  'Anna --port=PORTTI ja --origin=https://NIMI ilman polkua',
)
function remoteKey() {
  const file = path.join(dir, 'remote.key')
  if (fs.existsSync(file)) {
    const old = fs.readFileSync(file, 'utf8').trim()
    ensure(/^[0-9a-f]{64}$/.test(old), 'Poista viallinen ' + file)
    return old
  }
  const made = randomBytes(32).toString('hex')
  fs.writeFileSync(file, made + '\n', { mode: 0o600, flag: 'wx' })
  return made
}
const key = remote ? remoteKey() : randomBytes(32).toString('hex')
let asked = 0
// Codex can be asked for its limits without a model call. Asked at most once a minute.
const probe = async (provider) => {
  if (provider !== 'codex' || Date.now() - asked < 60000) return undefined
  asked = Date.now()
  return codexLimits()
}
// Fxtive's own calls per subscription, shared with the terminal through the same file.
const meter = usageMeter(path.join(dir, 'usage.json'))
// The menu names what is asked for, so that nobody has to assume which model answers.
const labels = { codex: 'Codex · ' + (choice ? choice.model + (choice.effort ? ' · ' + choice.effort : '') : 'oletusmalli') }
// A new project from the browser goes only into the root named in the settings, and is written
// into the settings so that it is there after a restart too. Without the root nothing is created.
const newRoot = settings?.root
ensure(!newRoot || fs.lstatSync(newRoot, { throwIfNoEntry: false })?.isDirectory(), 'Asetusten root-kansiota ei ole: ' + newRoot)
const create = (name) => {
  const made = createIn(newRoot, name)
  try {
    rewrite((text) => addProject(text, made.dir, homedir()))
  } catch (e) {
    made.note = 'Projekti on käytössä nyt, mutta sen kirjaus asetuksiin epäonnistui (' + e.message + '). Lisää kansio itse: fxtive configure'
  }
  return made
}
// A project's own server runs in a virtual machine, so it is offered only where agent work is.
// Each gets a port of its own, and with the person's leave the private-network forwarding for it.
const runner = options.includes('--vm')
  ? createRunner({
      bin: process.env.FX_BIN,
      ports: [4200, 4219],
      forward: (port) => {
        const host = /^https:\/\/([a-z0-9.-]+\.ts\.net)(?::\d+)?$/.exec(remote || '')?.[1]
        if (!host || !settings?.tailscale) return { notes: [] }
        return { remote: 'https://' + host + ':' + port + '/', notes: forward([{ https: port, local: port }]) }
      },
    })
  : undefined
if (runner) runner.copies = (p) => copies([p]).filter((c) => c.name.startsWith(p.name + '-')).map((c) => c.name)
// The settings file is replaced whole or not at all.
const rewrite = (change) => {
  const next = change(fs.readFileSync(file, 'utf8'))
  readSettings(next, { home: homedir(), has: onPath })
  const temp = file + '.' + randomBytes(6).toString('hex')
  fs.writeFileSync(temp, next, { mode: 0o600, flag: 'wx' })
  fs.renameSync(temp, file)
}
// A removed project keeps its files under a new folder name and leaves the settings.
const retire = (p) => {
  const out = { dir: retireDir(p.root) }
  try {
    if (settings) rewrite((text) => removeProject(text, p.root, homedir()))
  } catch (e) {
    out.note = 'Projekti poistui näkymästä, mutta asetuksista sitä ei saatu pois (' + e.message + '). Poista rivi itse: fxtive configure'
  }
  return out
}
// The program is rebuilt in place while this server keeps running the code it started with.
const built = (() => {
  try {
    return fs.statSync(process.env.FX_BIN).mtimeMs
  } catch {
    return 0
  }
})()
const stale = () => {
  try {
    return built > 0 && fs.statSync(process.env.FX_BIN).mtimeMs !== built
  } catch {
    return false
  }
}
// Which build this server runs and when it started, for the interfaces to show.
const build = { built, started: Date.now() }
const engine = createEngine({
  projects,
  stale,
  build,
  retire,
  preview: settings?.preview,
  assets: settings?.assets,
  create: newRoot ? create : undefined,
  root: newRoot && (newRoot.startsWith(homedir() + '/') ? '~' + newRoot.slice(homedir().length) : newRoot),
  db,
  models,
  edit,
  allowNode,
  allowPython: options.includes('--python-tests'),
  invoke: (model, prompt, signal) => invoke(model, prompt, signal, choice),
  labels,
  roles: settings?.roles,
  limits: settings?.limits,
  onLimit: settings?.onLimit,
  meter,
  probe,
  work: options.includes('--vm') ? work : undefined,
  trust: trustStore(path.join(dir, 'trust')),
  media: mediaStore(path.join(dir, 'media')),
  feedback: feedbackBox(path.join(dir, 'feedback.jsonl')),
  runner,
  prefs: projectPrefs(path.join(dir, 'projects')),
  plans: planStore(path.join(dir, 'plan'), { emptyPlan, valid }),
  // Only from the person's own settings file, and only for a program file that is there.
  atlas: settings?.atlas && fs.existsSync(settings.atlas.program) ? createAtlas({ program: settings.atlas.program, dir: path.join(dir, 'atlas') }) : undefined,
  vcs: { commit, review, drop, has, compare, outgoing, push, request, retract, pullRequest, pull },
  operator: userInfo().username,
  async authenticate() {
    const d = fs.mkdtempSync(path.join(tmpdir(), 'fx-auth-'))
    try {
      return { ok: true, account: (await auth(d)).label }
    } finally {
      fs.rmSync(d, { recursive: true, force: true })
    }
  },
  async audit(p, level) {
    return JSON.parse(
      await command(
        process.env.FX_BIN,
        ['audit', '--json', '--' + level, p.root],
        '',
        tmpdir(),
        undefined,
        60000,
        8 << 20,
        true,
      ),
    )
  },
})
let origin
const allowed = []
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (!allowed.includes('http://' + req.headers.host) && !allowed.includes('https://' + req.headers.host)) {
    res.writeHead(403)
    return res.end()
  }
  const page = req.url === '/' ? '/index.html' : req.url
  if (req.method === 'GET' && pages.has(page)) {
    res.setHeader(
      'Content-Type',
      { '/index.html': 'text/html', '/app.js': 'text/javascript', '/style.css': 'text/css', '/prose.mjs': 'text/javascript' }[page] +
        '; charset=utf-8',
    )
    return res.end(pages.get(page))
  }
  if (
    req.method !== 'POST' ||
    req.url !== '/api' ||
    !allowed.includes(req.headers.origin) ||
    req.headers['x-fxtive'] !== key ||
    req.headers['content-type'] !== 'application/json'
  ) {
    res.writeHead(403)
    return res.end()
  }
  res.setHeader('Content-Type', 'application/json')
  try {
    let size = 0
    const chunks = []
    for await (const buf of req) {
      size += buf.length
      ensure(size < 650000, 'Liian suuri viesti')
      chunks.push(buf)
    }
    res.end(JSON.stringify(await engine.execute(JSON.parse(Buffer.concat(chunks).toString()))))
  } catch (e) {
    res.writeHead(400)
    res.end(JSON.stringify({ error: e.message }))
  }
})
// The preview listens on loopback too, on its own port: the pages are the project's own code and
// get no address in common with this view. It reads the running project list, so a new project is there at once.
const shown = settings?.preview
if (shown)
  http
    .createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      if (!hostOk(req.headers.host, shown.port, shown.origin)) {
        res.writeHead(403)
        return res.end()
      }
      // The saved state of each project, and beside it the work copies whose changes are not saved yet.
      const out = answer([...projects, ...copies(projects)], req.method, req.url)
      if (out.type) res.setHeader('Content-Type', out.type)
      if (out.location) res.setHeader('Location', out.location)
      res.writeHead(out.status)
      res.end(out.body)
    })
    .listen(shown.port, '127.0.0.1')
// With the person's leave in the settings, the start adds the private-network forwarding that the
// named addresses need. Fixed commands, inside the private network only, and never over what is there.
function forward(want = wanted({ port: fixed, origin: remote, preview: shown })) {
  if (!settings?.tailscale || !want.length) return []
  const tailscale = (args) => spawnSync('tailscale', args, { encoding: 'utf8', timeout: 15000 })
  const seen = tailscale(['serve', 'status', '--json'])
  if (seen.error || seen.status !== 0) return ['Tailscale: tilaa ei saatu luettua, välityksiä ei lisätty. Tarkista, että Tailscale on käynnissä.']
  let status = null
  try {
    status = JSON.parse(seen.stdout || '{}')
  } catch {
    return ['Tailscale: tilaa ei voitu tulkita, välityksiä ei lisätty.']
  }
  const { run, notes } = plan(status, want)
  for (const args of run) {
    const r = tailscale(args)
    notes.push(r.status === 0 ? 'Tailscale: lisätty välitys https-portista ' + args[2].slice(8) + ' paikalliseen porttiin ' + args[3] + ' (vain oma verkko).' : 'Tailscale: välitys portille ' + args[2].slice(8) + ' ei onnistunut: ' + String(r.stderr || r.error?.message || '').trim().split('\n')[0].slice(0, 200))
  }
  return notes
}
server.listen(fixed, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port
  allowed.push(origin, ...(remote ? [remote] : []))
  const url = origin + '/#' + key
  console.log(
    'Fxtive Agentic Factory · 0.12.0\n' +
      url +
      '\nPidä osoite omana tietonasi. Lopeta Ctrl-C.' +
      (remote ? '\nEtäosoite: ' + remote + '/#' + key : '') +
      (shown ? '\nEsikatselu: http://127.0.0.1:' + shown.port + '/' + (shown.origin ? ' · etänä ' + shown.origin + '/' : '') : '') +
      forward().map((line) => '\n' + line).join(''),
  )
  // A sleeping machine answers nobody. The helper ends with this process.
  if (bare && settings.awake && process.platform === 'darwin')
    spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {})
  if (options.includes('--open') && process.platform === 'darwin')
    spawn('/usr/bin/open', [url], { stdio: 'ignore' }).on('error', () => {})
})
async function close() {
  server.close()
  await engine.close()
  db.close()
  process.exit(0)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
process.on('exit', () => {
  if (
    process.env.FX_RUNTIME &&
    path.resolve(process.env.FX_RUNTIME, 'factory') === path.resolve(root) &&
    path.basename(process.env.FX_RUNTIME).startsWith('fxtive-')
  )
    fs.rmSync(process.env.FX_RUNTIME, { recursive: true, force: true })
})
