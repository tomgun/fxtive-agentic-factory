'use strict'
// Interpret a small, closed expression language. Project JS is never evaluated.
// Only boundary operators mutate. Each replacement preserves the operand types.
const ts = require('./typescript.js')
const replacements = new Map([
  ['<', '<='],
  ['<=', '<'],
  ['>', '>='],
  ['>=', '>'],
  ['===', '!=='],
  ['!==', '==='],
  ['&&', '||'],
  ['||', '&&'],
])
const operations = new Map([
  ['<', (a, b) => a < b],
  ['<=', (a, b) => a <= b],
  ['>', (a, b) => a > b],
  ['>=', (a, b) => a >= b],
  ['===', (a, b) => a === b],
  ['!==', (a, b) => a !== b],
  ['&&', (a, b) => a && b],
  ['||', (a, b) => a || b],
  ['+', (a, b) => a + b],
  ['-', (a, b) => a - b],
  ['*', (a, b) => a * b],
])
const safe = Number.isSafeInteger
function check(value, message) {
  if (!value) throw Error(message)
}
function compile(file, name, table = false) {
  check(
    file.statements.every(
      (s) =>
        ts.isFunctionDeclaration(s) ||
        ts.isTypeAliasDeclaration(s) ||
        ts.isInterfaceDeclaration(s) ||
        (ts.isImportDeclaration(s) && s.importClause?.isTypeOnly),
    ),
    'Checked module must contain only function and type declarations or type-only imports',
  )
  const functions = file.statements.filter((s) => ts.isFunctionDeclaration(s) && s.name?.text === name)
  check(functions.length === 1, 'Expected one function ' + name)
  const fn = functions[0]
  const types = fn.parameters.map((p) => p.type?.getText(file)),
    resultType = fn.type?.getText(file)
  check(
    fn.modifiers?.length === 1 &&
      fn.modifiers[0].kind === ts.SyntaxKind.ExportKeyword &&
      !fn.asteriskToken &&
      !fn.typeParameters &&
      fn.parameters.length >= 1 &&
      fn.parameters.length <= (table ? 8 : 1) &&
      fn.parameters.every(
        (p) => ts.isIdentifier(p.name) && !p.initializer && !p.dotDotDotToken && !p.questionToken,
      ) &&
      [...types, resultType].every(
        (t) => t === 'number' || (table && ['string', 'boolean'].includes(t)),
      ) &&
      fn.body?.statements.length === 1 &&
      ts.isReturnStatement(fn.body.statements[0]) &&
      fn.body.statements[0].expression,
    'Expected exported scalar function ' + name + ' with one return',
  )
  const mutations = []
  let nodes = 0
  function visit(n) {
    check(++nodes <= 128, 'Expression exceeds 128 nodes')
    if (ts.isParenthesizedExpression(n)) return visit(n.expression)
    if (ts.isIdentifier(n)) {
      const index = fn.parameters.findIndex((p) => p.name.text === n.text)
      if (index >= 0) return table ? (args) => args[index] : (x) => x
    }
    if (table && ts.isStringLiteral(n)) return () => n.text
    if (table && [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(n.kind))
      return () => n.kind === ts.SyntaxKind.TrueKeyword
    if (table && ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) {
      const term = visit(n.operand)
      return (x, m) => !term(x, m)
    }
    if (ts.isNumericLiteral(n) && /^(0|[1-9][0-9]*)$/.test(n.getText(file)) && safe(+n.text))
      return () => +n.text
    if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken) {
      const arg = visit(n.operand)
      return (x, m) => -arg(x, m)
    }
    if (ts.isConditionalExpression(n)) {
      const c = visit(n.condition),
        a = visit(n.whenTrue),
        b = visit(n.whenFalse)
      return (x, m) => (c(x, m) ? a(x, m) : b(x, m))
    }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText(file)
      check(operations.has(op), 'Unsupported operator ' + op)
      const l = visit(n.left),
        r = visit(n.right)
      const alt = replacements.get(op)
      const mutation = alt ? { offset: n.operatorToken.getStart(file), from: op, to: alt } : null
      if (mutation) mutations.push(mutation)
      return (x, m) => {
        const a = l(x, m),
          chosen = mutation && mutation === m ? alt : op
        if ((chosen === '&&' && !a) || (chosen === '||' && a)) return a
        const result = operations.get(chosen)(a, r(x, m))
        check(typeof result === 'boolean' || safe(result), 'Unsafe integer arithmetic')
        return result
      }
    }
    throw Error('Unsupported expression at ' + n.getStart(file))
  }
  const evaluate = visit(fn.body.statements[0].expression)
  check(mutations.length <= 32, 'More than 32 mutation sites')
  return { mutations, evaluate, types, resultType }
}

module.exports = function verifyInteger(r, file, cases, out, finding) {
  const { min, max, ranges } = r
  check(
    safe(min) && safe(max) && max >= min && max - min <= 4095,
    'Invalid integer domain (max 4096 values)',
  )
  check(Array.isArray(ranges) && ranges.length > 0 && ranges.length <= 256, 'Expected 1..256 ranges')
  const expected = new Map(),
    required = new Set()
  let next = min
  for (const range of ranges) {
    check(
      Array.isArray(range) && range.length === 3 && range.every(safe),
      'Invalid [from,to,expected] range',
    )
    const [a, b, y] = range
    check(a === next && b >= a && b <= max, 'Gap or overlap at ' + next)
    for (let x = a; x <= b; x++) expected.set(x, y)
    next = b + 1
    required.add(a)
    required.add(b)
  }
  check(expected.size === max - min + 1, 'Incomplete oracle')
  check(Array.isArray(cases) && cases.length > 0 && cases.length <= 4096, 'Empty or oversized test set')
  const tests = new Map()
  for (const row of cases) {
    check(
      row &&
        Object.keys(row).sort().join(',') === 'args,expected' &&
        Array.isArray(row.args) &&
        row.args.length === 1 &&
        safe(row.args[0]) &&
        safe(row.expected),
      'Expected {args:[integer],expected:integer}',
    )
    const x = row.args[0]
    check(expected.has(x) && !tests.has(x), 'Unknown or duplicate test input ' + x)
    check(expected.get(x) === row.expected, 'Test contradicts oracle at ' + x)
    tests.set(x, row.expected)
  }
  out.cases = tests.size
  const missing = [...required].filter((x) => !tests.has(x))
  if (missing.length) finding('error', 'boundary', r.test, 'Missing cases: ' + missing.join(', '))
  const { mutations, evaluate } = compile(file, r.fn)
  out.inputs = expected.size
  let wrong = 0
  for (const [x, y] of expected) {
    const actual = evaluate(x)
    check(safe(actual), 'Non-integer result at ' + x)
    if (actual !== y && wrong++ < 5)
      finding('error', 'oracle', r.code[0], x + ': expected ' + y + ', received ' + actual)
  }
  if (wrong) {
    out.mismatches = wrong
    return
  }
  probe(mutations, expected, tests, evaluate, out, finding, r.test)
}

function probe(mutations, expected, tests, evaluate, out, finding, test) {
  out.mutations = []
  for (const mutation of mutations) {
    let witness, killedBy
    for (const [x, y] of expected) {
      const actual = evaluate(x, mutation)
      check(
        typeof actual === typeof y && (typeof y !== 'number' || safe(actual)),
        'Invalid mutant output',
      )
      if (actual === y) continue
      witness ??= x
      if (tests.has(x)) {
        killedBy = x
        break
      }
    }
    const status = killedBy !== undefined ? 'killed' : witness === undefined ? 'equivalent' : 'survived'
    const input = (k) => (typeof k === 'string' ? JSON.parse(k) : k)
    out[status]++
    out.mutations.push({ ...mutation, status, witness: input(witness), killedBy: input(killedBy) })
    if (status === 'survived')
      finding(
        'warning',
        'mutation',
        test,
        'Survived ' +
          mutation.from +
          ' → ' +
          mutation.to +
          ' at ' +
          mutation.offset +
          '. Add input ' +
          witness +
          ' expecting ' +
          JSON.stringify(expected.get(witness)),
      )
  }
}
module.exports.compile = compile
module.exports.probe = probe
