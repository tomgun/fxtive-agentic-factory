// Pilot: one real requirement of Fxtive itself through the same decision function as target projects.
// Read-only. quality/requirements.json is adapted in memory, nothing is migrated or approved.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { register, decide, render, cases, digest, adaptQuality, evidenceFrom } from '../factory/trace.mjs'
const root = fileURLToPath(new URL('..', import.meta.url))
const id = process.argv[2] || 'FX-CMD-09'
const row = JSON.parse(fs.readFileSync(root + 'quality/requirements.json', 'utf8')).requirements.find((r) => r.id === id)
if (!row) throw Error('Tuntematon vaatimus: ' + id)
const suites = [...new Set(row.tests.map((t) => t.split('#')[0]))].filter((s) => s.endsWith('.mjs'))
const files = Object.fromEntries([...row.files, ...suites].map((f) => [f, digest(fs.readFileSync(root + f))]))
const results = []
for (const suite of suites) {
  const names = row.tests.filter((t) => t.startsWith(suite + '#')).map((t) => t.slice(suite.length + 1))
  const pattern = '^(?:' + names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')$'
  const p = spawnSync(process.execPath, ['--test', '--test-reporter=' + root + 'quality/events.mjs', '--test-name-pattern=' + pattern, suite], { cwd: root, encoding: 'utf8' })
  for (const line of p.stdout.split('\n').filter(Boolean)) {
    const e = JSON.parse(line)
    results.push({ ref: suite + '#' + e.name, state: e.state })
  }
}
const candidate = {
  register: register({ schema: 1, project: 'fxtive', requirements: [adaptQuality(row)] }),
  profile: { node: suites, minTests: 1, audit: 'off', requirements: {} },
  tests: Object.fromEntries(suites.map((s) => [s, cases(fs.readFileSync(root + s, 'utf8'))])),
  files,
  checker: 'pilot',
  content: digest(files),
  exec: digest(files),
  settings: 'pilot',
}
const run = evidenceFrom({ exec: candidate.exec, checker: 'pilot', settings: 'pilot', valid: results.length > 0, results, files: suites })
// No baseline is given on purpose: the pilot is evidence of the mechanism, not a human approval.
const d = decide({ candidate, baseline: null, run })
console.log(render({ ...d, log: [] }, id).join('\n'))
console.log('Pilotti: lähtötasoa ei ole vahvistettu eikä vaatimusta ole merkitty ihmisen hyväksymäksi. Mutaatiot (' + row.mutations.map((m) => m.id).join(', ') + ') ajaa ./dev check.')
