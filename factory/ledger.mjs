// Files behind requirement tracing: the register in the project and the trusted state outside it.
// Reading and writing only. Every decision is made by the pure functions in trace.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { ensure, hash } from './project.mjs'
import { snapshot, contentOf, checker, settingsOf, configName } from './verify.mjs'
import { materialize } from './batch.mjs'
import { register, registerName, cases, edgesOf } from './trace.mjs'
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
export function stateOf(data, watch = []) {
  const json = (name, fallback) => {
    if (!data.has(name)) return fallback
    try {
      return JSON.parse(utf8(data.get(name)))
    } catch {
      throw Error(name + ' ei ole kelvollista JSONia.')
    }
  }
  const reg = register(json(registerName))
  const { node = [], minTests = 1, audit = 'off', requirements = {} } = json(configName, {})
  const profile = { node, minTests, audit, requirements }
  const files = {},
    sources = {},
    claims = []
  for (const name of [...data.keys()].sort()) {
    const bytes = data.get(name)
    files[name] = hash(bytes)
    if (code(name) && bytes.length <= 128000) sources[name] = utf8(bytes)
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
  for (const name of wanted) if (sources[name] !== undefined) tests[name] = cases(sources[name])
  return {
    register: reg,
    present: data.has(registerName),
    profile,
    tests,
    files,
    checker,
    content: contentOf(data),
    settings: settingsOf(profile),
    edges: edgesOf(sources),
    claims,
  }
}
// A verify report as evidence. A report without individual results proves nothing.
export const evidenceOf = (report) =>
  report && !report.missing && !report.red
    ? { content: report.content, checker: report.version, settings: report.settings, valid: report.valid === true, results: report.results || [] }
    : null
export function rawRegister(p) {
  const file = path.join(p.root, registerName)
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return { schema: 1, requirements: [] }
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
// Trusted state lives outside every project and work copy: the confirmed baseline, approvals,
// manual checks and the latest evidence. A worker inside the project cannot reach or edit it.
export function trustStore(dir) {
  const file = (p) => path.join(dir, p.id + '.json')
  return {
    load(p) {
      const s = fs.lstatSync(file(p), { throwIfNoEntry: false })
      const empty = { schema: 1, baseline: null, approvals: [], manual: [], probes: [], run: null }
      if (!s) return empty
      ensure(s.isFile() && s.nlink === 1 && s.size <= 16e6, 'Luotettu tila ei kelpaa.')
      const t = JSON.parse(fs.readFileSync(file(p), 'utf8'))
      ensure(t?.schema === 1 && Array.isArray(t.approvals) && Array.isArray(t.manual), 'Luotettu tila ei kelpaa.')
      return { ...empty, ...t }
    },
    save(p, t) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
      replace(file(p), JSON.stringify(t))
    },
  }
}
