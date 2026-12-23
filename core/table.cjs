'use strict'
// Scalar truth-table mode. The same expression interpreter is used as for ranges.
const { compile, probe } = require('./integer.cjs')
const key = (args) => JSON.stringify(args)
const valid = (v) =>
  Number.isSafeInteger(v) || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 256)
function check(value, message) {
  if (!value) throw Error(message)
}
module.exports = function verifyTable(r, file, cases, out, finding) {
  const read = (rows, label) => {
    check(Array.isArray(rows) && rows.length >= 1 && rows.length <= 4096, 'Invalid number of ' + label)
    const result = new Map()
    for (const row of rows) {
      check(
        row &&
          Object.keys(row).sort().join(',') === 'args,expected' &&
          Array.isArray(row.args) &&
          row.args.length > 0 &&
          row.args.length <= 8 &&
          row.args.every(valid) &&
          valid(row.expected),
        'Expected scalar args and expected in ' + label,
      )
      const id = key(row.args)
      check(!result.has(id), 'Duplicate ' + label + ' input ' + id)
      result.set(id, row)
    }
    return result
  }
  const oracle = read(r.table, 'oracle'),
    tests = read(cases, 'tests')
  out.cases = tests.size
  out.inputs = oracle.size
  for (const [id, test] of tests)
    check(oracle.get(id)?.expected === test.expected, 'Test contradicts or exceeds oracle at ' + id)
  const { mutations, evaluate, types, resultType } = compile(file, r.fn, true)
  const required = new Set()
  check(Array.isArray(r.required) && r.required.length > 0, 'Expected required test inputs')
  for (const args of r.required) {
    const id = key(args)
    check(oracle.has(id) && !required.has(id), 'Unknown or duplicate required input ' + id)
    required.add(id)
    if (!tests.has(id)) finding('error', 'boundary', r.test, 'Required test missing ' + id)
  }
  let wrong = 0
  for (const [id, { args, expected }] of oracle) {
    check(
      args.length === types.length &&
        args.every((a, i) => typeof a === types[i]) &&
        typeof expected === resultType,
      'Type mismatch at ' + id,
    )
    const actual = evaluate(args)
    check(valid(actual), 'Invalid result at ' + id)
    if (actual !== expected && wrong++ < 5)
      finding(
        'error',
        'oracle',
        r.code[0],
        id + ': expected ' + key(expected) + ', received ' + key(actual),
      )
  }
  if (wrong) {
    out.mismatches = wrong
    return
  }
  const expected = new Map([...oracle].map(([id, row]) => [id, row.expected]))
  probe(mutations, expected, tests, (id, m) => evaluate(oracle.get(id).args, m), out, finding, r.test)
}
