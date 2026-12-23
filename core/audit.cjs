'use strict'
const { plan, check, sentence, object } = require('./plan.cjs')
const { isDeepStrictEqual: equal } = require('node:util')
const verify = require('./integer.cjs')
const verifyTable = require('./table.cjs')
const inspect = require('./source.cjs')
module.exports = function audit({ options, files, base, strict, expected, digest, version }) {
  const report = {
    schema: 1,
    mode: options.plan ? 'plan' : options.sources ? 'sources' : options.refactor ? 'refactor' : 'audit',
    version,
    digest,
    strict,
    ok: false,
    modules: [],
    requirements: [],
    changes: [],
    findings: [],
  }
  const manifest = 'requirements.json'
  function finding(level, rule, file, message, line = 0, id = '') {
    if (report.findings.length < 500) report.findings.push({ level, rule, file, line, id, message })
    else if (report.findings.length === 500)
      report.findings.push({
        level: 'error',
        rule: 'limit',
        file: manifest,
        line: 0,
        id: '',
        message: 'More than 500 findings',
      })
  }
  function compare(previous, current) {
    if (!equal(previous.policy, current.policy))
      finding(
        'error',
        'policy-drift',
        manifest,
        'Policy changed. Review separately before updating the baseline.',
      )
    for (const [id, r] of previous.byID) {
      const now = current.byID.get(id)
      if (!now) {
        finding('error', 'removed', manifest, 'Missing prior ID ' + id, 0, id)
        continue
      }
      const { reason: oldNote, ...oldRule } = r
      const { reason, ...newRule } = now
      const changed = !equal(oldRule, newRule)
      if (changed && (!reason || oldNote === reason))
        finding(
          'error',
          'decision',
          manifest,
          'Requirement or ownership changed. Add a new reason.',
          0,
          id,
        )
      if (r.test && !now.test)
        finding('error', 'downgrade', manifest, 'Automated requirement became manual', 0, id)
      if (r.test && now.test && base[r.test] && files[now.test]) {
        const old = JSON.parse(base[r.test]),
          next = JSON.parse(files[now.test])
        check(Array.isArray(old) && Array.isArray(next), 'Bad case file')
        const byInput = new Map(next.map((row) => [JSON.stringify(row.args), row.expected]))
        for (const row of old) {
          const x = JSON.stringify(row.args)
          if (!byInput.has(x)) finding('error', 'lost-test', now.test, 'Removed input ' + x, 0, id)
          else if (byInput.get(x) !== row.expected && !changed)
            finding('error', 'test-drift', now.test, 'Changed expectation ' + x, 0, id)
        }
      }
      const touched = now.code.some((k) => files[k] !== base[k])
      const testsChanged = now.test && files[now.test] !== base[now.test]
      const docsChanged = now.docs.some((k) => files[k] !== base[k])
      if (touched || changed || testsChanged || docsChanged)
        report.changes.push({
          id,
          decision: reason,
          changed,
          touched,
          testsChanged: !!testsChanged,
          docsChanged,
        })
      if (changed && !docsChanged)
        finding(
          'warning',
          'docs-stale',
          manifest,
          'Changed requirement with unchanged documentation',
          0,
          id,
        )
      if (changed && now.test && !testsChanged)
        finding('warning', 'cases-stale', now.test, 'Review unchanged cases', 0, id)
    }
    for (const id of current.byID.keys())
      if (!previous.byID.has(id)) report.changes.push({ id, added: true })
  }
  function main() {
    if (expected && expected !== digest)
      finding('error', 'stale', manifest, 'Content differs from expected digest')
    if (options.sources) {
      inspect(files, { branches: 7, imports: 10, forbid: [] }, finding, report)
      return
    }
    if (options.refactor) {
      for (const k of new Set([...Object.keys(files), ...Object.keys(base)])) {
        if (!k.startsWith('src/') && base[k] !== files[k])
          finding('error', 'refactor-drift', k, 'Only src/ changes allowed')
      }
    }
    const current = plan(files)
    report.stages = current.stages
    if (options.plan) return
    const reviews = new Map()
    if (Object.hasOwn(options, 'evidence')) {
      const evidence = options.evidence
      object(evidence, ['digest', 'reviews'])
      check(evidence.digest === digest, 'Stale evidence digest')
      check(Array.isArray(evidence.reviews) && evidence.reviews.length > 0, 'Missing reviews')
      for (const record of evidence.reviews) {
        object(record, ['id', 'reviewer', 'observation', 'passed'])
        check(
          current.byID.get(record.id)?.manual &&
            !reviews.has(record.id) &&
            sentence(record.reviewer) &&
            sentence(record.observation) &&
            typeof record.passed === 'boolean',
          'Invalid manual review',
        )
        reviews.set(record.id, record)
      }
    }
    if (base) compare(plan(base), current)
    for (const [name, text] of Object.entries(files))
      if (name.startsWith('docs/')) {
        for (const m of text.matchAll(/^\s*\[([A-Z][A-Z0-9-]+)\] /gm)) {
          if (!current.byID.get(m[1])?.docs.includes(name))
            finding('error', 'orphan-doc', name, 'Unknown or unlinked ID ' + m[1])
        }
      }
    const program = inspect(files, current.policy, finding, report)
    const owned = new Set([manifest])
    let total = 0
    for (const [id, r] of current.byID) {
      const out = {
        id,
        must: r.must,
        code: r.code,
        docs: r.docs,
        test: r.test,
        status: 'failed',
        inputs: 0,
        cases: 0,
        killed: 0,
        survived: 0,
        equivalent: 0,
      }
      report.requirements.push(out)
      const issue = (level, rule, file, message) => finding(level, rule, file, message, 0, id)
      try {
        for (const p of [...r.code, ...r.docs, ...(r.test ? [r.test] : [])]) {
          owned.add(p)
          if (!files[p]?.trim()) issue('error', 'missing', p, 'Missing or empty file')
        }
        for (const p of r.docs) {
          const lines = files[p]
            ?.split(/\r?\n/)
            .map((s) => s.trim())
            .filter((s) => s.startsWith('[' + id + ']'))
          if (lines?.length !== 1 || lines[0] !== '[' + id + '] ' + r.must)
            issue('error', 'doc-link', p, 'Expected one line [' + id + '] ' + r.must)
        }
        if (r.manual) {
          out.manual = r.manual
          if (!reviews.has(id)) issue('warning', 'untested', manifest, r.manual)
          else {
            out.review = reviews.get(id)
            if (!out.review.passed) issue('error', 'manual-failed', manifest, 'Manual review failed')
          }
        } else {
          check(
            Array.isArray(r.table) ||
              (Number.isSafeInteger(r.min) && Number.isSafeInteger(r.max) && r.max >= r.min),
            'Bad domain',
          )
          total += r.table?.length ?? r.max - r.min + 1
          check(total <= 65536, 'Project limit 65536 oracle inputs')
          const file = program.getSourceFile('/' + r.code[0])
          check(file && files[r.test], 'Missing function or test file')
          const run = r.table ? verifyTable : verify
          run(r, file, JSON.parse(files[r.test]), out, issue)
        }
      } catch (e) {
        issue('error', 'contract', manifest, e.message)
      }
      const relevant = report.findings.filter((f) => f.id === id || r.code.includes(f.file))
      if (!relevant.some((f) => f.level === 'error'))
        out.status = r.manual
          ? out.review
            ? 'manual-confirmed'
            : 'manual-open'
          : relevant.length
            ? 'warning'
            : 'passed'
    }
    for (const p of Object.keys(files).sort())
      if (!owned.has(p)) finding('error', 'unowned', p, 'No requirement owns this file')
  }
  try {
    main()
  } catch (e) {
    finding('error', 'configuration', manifest, e.message)
  }
  report.ok = !report.findings.some((f) => f.level === 'error' || strict)
  const sum = (field) => report.requirements.reduce((acc, r) => acc + r[field], 0)
  report.summary = {
    modules: report.modules.length,
    requirements: report.requirements.length,
    manualOpen: report.requirements.filter((r) => r.status === 'manual-open').length,
    manualConfirmed: report.requirements.filter((r) => r.status === 'manual-confirmed').length,
    errors: report.findings.filter((f) => f.level === 'error').length,
    warnings: report.findings.filter((f) => f.level === 'warning').length,
    inputs: sum('inputs'),
    cases: sum('cases'),
    killed: sum('killed'),
    survived: sum('survived'),
    equivalent: sum('equivalent'),
  }
  return report
}
