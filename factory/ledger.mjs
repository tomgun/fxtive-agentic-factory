// Files behind requirement tracing: the register in the project and the trusted state outside it.
// Reading and writing only. Every decision is made by the pure functions in trace.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { ensure, hash } from './project.mjs'
import { snapshot, contentOf, execOf, checker, settingsOf, platformOf, configName } from './verify.mjs'
import { materialize } from './batch.mjs'
import { register, registerName, casesFor, edgesOf } from './trace.mjs'
import { adapterFor } from './adapters.mjs'
const utf8 = (b) => b.toString('utf8')
const code = (n) => /\.(?:[cm]?jsx?|tsx?)$/.test(n)
// The project as a file map, optionally with a proposal applied. Nothing is written.
export function contents(p, batch) {
  const { data } = snapshot(p)
  if (batch)
    for (const f of materialize(p, batch))
      if (f.removed) data.delete(f.name)
      else data.set(f.name, Buffer.from(f.after))
  return data
}
// Everything a decision needs from one version of the project. `watch` names files that a
// trusted baseline guards, so they are fingerprinted even when no link points to them any more.
export function stateOf(data, watch = [], carried = false) {
  const json = (name, fallback) => {
    if (!data.has(name)) return fallback
    try {
      return JSON.parse(utf8(data.get(name)))
    } catch {
      throw Error(name + ' ei ole kelvollista JSONia.')
    }
  }
  const reg = register(json(registerName))
  const { node: js = [], python = [], minTests = 1, audit = 'off', requirements = {} } = json(configName, {})
  // Every selected test file, whatever framework runs it. The field keeps the name `node` because
  // trusted baselines made earlier store the selection under it.
  const node = [...js, ...(Array.isArray(python) ? python : [])]
  const profile = { node, minTests, audit, requirements }
  const files = {},
    sources = {},
    scripts = {},
    claims = []
  for (const name of [...data.keys()].sort()) {
    const bytes = data.get(name)
    files[name] = hash(bytes)
    if (code(name) && bytes.length <= 128000) sources[name] = utf8(bytes)
    if (name.endsWith('.py') && bytes.length <= 128000) scripts[name] = utf8(bytes)
    // A guide states what it believes about a criterion on a line that starts with [ID/C-n].
    if (name.endsWith('.md') && bytes.length <= 128000)
      for (const [, ref, text] of utf8(bytes).matchAll(/^\s*(?:[-*>]\s*)?\[([A-Z][A-Z0-9]*-\d+\/C-\d+)\][ \t]*(\S.*)$/gm))
        claims.push({ ref, file: name, text: text.trim() })
  }
  const tests = {}
  const wanted = [
    ...node,
    ...watch,
    ...reg.requirements.flatMap((r) => r.criteria.flatMap((c) => c.checks.filter((k) => k.kind === 'test').map((k) => k.file))),
  ]
  for (const name of wanted) if ((sources[name] ?? scripts[name]) !== undefined) tests[name] = casesFor(name, sources[name] ?? scripts[name])
  // What each test file can be shown to depend on, for deciding whether an earlier result still holds.
  const closures = {}
  for (const name of new Set(wanted)) if (files[name]) closures[name] = adapterFor(name).closure(name, sources, files)
  return {
    register: reg,
    present: data.has(registerName),
    carried: Boolean(carried),
    profile,
    tests,
    files,
    checker,
    content: contentOf(data),
    exec: execOf(data),
    closures,
    settings: settingsOf(profile),
    platform: platformOf(),
    edges: edgesOf(sources),
    claims,
  }
}
// A verify report as evidence: one entry for each test file that ran, with what it depended on.
// A report without individual results proves nothing. A selective run adds to earlier evidence of
// the same checker and settings. A complete run replaces it.
export function evidenceOf(report, earlier) {
  if (!report || report.missing || report.red || !report.tests) return null
  const keep = report.selective && earlier?.tests && earlier.checker === report.version && earlier.settings === report.settings && earlier.platform === report.platform ? earlier.tests : {}
  return { checker: report.version, settings: report.settings, platform: report.platform, exec: report.exec, files: report.files, tests: { ...keep, ...report.tests } }
}
export function rawRegister(p) {
  const file = path.join(p.root, registerName)
  // A new register names its project, so the accepted state can be recognised on another machine and under another folder name.
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return { schema: 1, project: p.name, requirements: [] }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  register(raw)
  return raw
}
function replace(file, text) {
  const s = fs.lstatSync(file, { throwIfNoEntry: false })
  ensure(!s || (s.isFile() && s.nlink === 1), 'Kohde ei ole tavallinen tiedosto.')
  const temp = path.join(path.dirname(file), '.fxtive-' + randomUUID())
  try {
    fs.writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
    if (s) fs.chmodSync(temp, s.mode & 0o777)
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
export function saveRegister(p, raw) {
  register(raw)
  const file = path.join(p.root, registerName)
  ensure(fs.realpathSync(path.dirname(file)) === p.root)
  replace(file, JSON.stringify(raw, null, 2) + '\n')
  if (!fs.lstatSync(file).mode.toString(8).endsWith('644')) fs.chmodSync(file, 0o644)
}
export const hasFile = (p, name) => Boolean(fs.lstatSync(path.join(p.root, name), { throwIfNoEntry: false }))
// The first test profile of a project that has none. An existing profile is never replaced.
export function writeProfile(p, found) {
  const py = found.filter((n) => n.endsWith('.py')).slice(0, 20)
  const conf = { schema: 1, node: found.filter((n) => !n.endsWith('.py')).slice(0, 20), ...(py.length ? { python: py } : {}), minTests: 1 }
  const file = path.join(p.root, configName)
  ensure(!fs.lstatSync(file, { throwIfNoEntry: false }) && fs.realpathSync(path.dirname(file)) === p.root, 'Testiprofiili on jo olemassa.')
  fs.writeFileSync(file, JSON.stringify(conf, null, 2) + '\n', { flag: 'wx', mode: 0o644 })
}
// Trusted state lives outside every project and work copy: the confirmed baseline, approvals,
// manual checks and the latest evidence. A worker inside the project cannot reach or edit it.
/** Fxtive's own calls per subscription, kept for a week. Only times, provider, token counts and what the service told of its limits. */
export function usageMeter(file) {
  const meter = {
    read() {
      try {
        const rows = JSON.parse(fs.readFileSync(file, 'utf8'))
        return Array.isArray(rows) ? rows : []
      } catch {
        return []
      }
    },
    add(entry) {
      const rows = [...meter.read().filter((e) => e.at > Date.now() - 7 * 86400000).slice(-4999), entry]
      fs.writeFileSync(file + '.tmp', JSON.stringify(rows), { mode: 0o600 })
      fs.renameSync(file + '.tmp', file)
    },
  }
  return meter
}
export function trustStore(dir) {
  const file = (p) => path.join(dir, p.id + '.json')
  const empty = { schema: 1, rev: 0, baseline: null, approvals: [], manual: [], probes: [], covers: [], run: null }
  const load = (p) => {
    const s = fs.lstatSync(file(p), { throwIfNoEntry: false })
    if (!s) return { ...empty }
    ensure(s.isFile() && s.nlink === 1 && s.size <= 16e6, 'Luotettu tila ei kelpaa.')
    const t = JSON.parse(fs.readFileSync(file(p), 'utf8'))
    ensure(t?.schema === 1 && Array.isArray(t.approvals) && Array.isArray(t.manual), 'Luotettu tila ei kelpaa.')
    return { ...empty, ...t }
  }
  // One writer at a time, and only from the state it read. Two windows that approve at the same
  // moment cannot silently drop each other's decision: the later one is told to look again.
  const locked = (p, work) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const lock = file(p) + '.lock'
    for (let i = 0; ; i++) {
      try {
        fs.closeSync(fs.openSync(lock, 'wx', 0o600))
        break
      } catch (e) {
        if (e.code !== 'EEXIST') throw e
        // A lock left by a process that died is removed after ten seconds.
        const s = fs.lstatSync(lock, { throwIfNoEntry: false })
        if (s && Date.now() - s.mtimeMs > 10000) fs.rmSync(lock, { force: true })
        ensure(i < 200, 'Luotettu tila on varattu toiselle prosessille. Yritä uudelleen.')
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
      }
    }
    try {
      return work()
    } finally {
      fs.rmSync(lock, { force: true })
    }
  }
  return {
    load,
    save(p, t) {
      locked(p, () => {
        ensure(load(p).rev === (t.rev || 0), 'Luotettu tila muuttui toisessa ikkunassa. Katso tilanne uudelleen ja toista toiminto.')
        t.rev = (t.rev || 0) + 1
        replace(file(p), JSON.stringify(t))
      })
    },
    // For a change that does not depend on what else the state holds, such as storing a test run.
    update(p, change) {
      return locked(p, () => {
        const t = load(p)
        change(t)
        t.rev = (t.rev || 0) + 1
        replace(file(p), JSON.stringify(t))
        return t
      })
    },
  }
}
