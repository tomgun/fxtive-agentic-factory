'use strict'
const ts = require('./typescript.js')
const path = require('node:path').posix
const libs = require('./libs.json')
const libRoot = '/compiler/'
const options = {
  strict: true,
  noEmit: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  noImplicitReturns: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  noFallthroughCasesInSwitch: true,
  noImplicitOverride: true,
  noPropertyAccessFromIndexSignature: true,
  verbatimModuleSyntax: true,
  isolatedModules: true,
  types: [],
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2023,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  noUncheckedSideEffectImports: true,
  skipLibCheck: true,
  lib: ['lib.es2023.d.ts'],
}
function typecheck(files, sources, finding) {
  // Virtual compiler host: no config, plugins, project executables, or node_modules.
  const text = new Map(Object.entries(libs).map(([k, v]) => [libRoot + k, v]))
  for (const name of sources) text.set('/' + name, files[name])
  const host = {
    getSourceFile(name, languageVersion) {
      if (text.has(name)) return ts.createSourceFile(name, text.get(name), languageVersion, true)
    },
    getDefaultLibFileName: () => libRoot + 'lib.es2023.d.ts',
    getDefaultLibLocation: () => libRoot.slice(0, -1),
    writeFile: () => {
      throw Error('Emit disabled')
    },
    getCurrentDirectory: () => '/',
    getDirectories: () => [],
    fileExists: (name) => text.has(name),
    readFile: (name) => text.get(name),
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
  }
  const program = ts.createProgram(
    sources.map((n) => '/' + n),
    options,
    host,
  )
  for (const d of ts.getPreEmitDiagnostics(program)) {
    const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 350)
    finding(
      'error',
      'TS' + d.code,
      d.file?.fileName.slice(1) ?? 'project',
      msg,
      d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0,
    )
  }
  return program
}

function analyze(file, sources, policy, finding) {
  const name = file.fileName.slice(1),
    edges = new Set(),
    external = new Set()
  let maxBranches = 1
  const report = (level, rule, n, message) =>
    finding(level, rule, name, message, file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1)
  function dependency(n, spec) {
    if (!spec || !ts.isStringLiteral(spec) || !spec.text.startsWith('.')) {
      external.add(spec?.text ?? '?')
      report('error', 'import-external', n, 'Use a static relative source import')
      return
    }
    const p = path.normalize(path.join(path.dirname(name), spec.text))
    const resolved = [p, p + '.ts', p + '/index.ts', p.replace(/\.js$/, '.ts')].find((x) =>
      sources.has(x),
    )
    if (!resolved) {
      report('error', 'import-missing', n, spec.text)
      return
    }
    edges.add(resolved)
    for (const [from, to] of policy.forbid) {
      if (name.startsWith(from) && resolved.startsWith(to))
        report('error', 'import-direction', n, name + ' → ' + resolved)
    }
  }
  function visit(n, scope) {
    if (ts.isFunctionLike(n) && n.body) {
      scope = { branches: 1 }
      const count = n.parameters.filter((p) => p.type?.kind === ts.SyntaxKind.BooleanKeyword).length
      if (count >= 2)
        report(
          'warning',
          'boolean-parameters',
          n,
          count + ' boolean parameters. Check for independent modes.',
        )
      if (
        n.name &&
        ts.isIdentifier(n.name) &&
        /^(process|handle|manage|data|utils|info|item)$/i.test(n.name.text)
      )
        report('warning', 'name', n, 'Review function name ' + n.name.text)
    }
    if (ts.isImportDeclaration(n) || (ts.isExportDeclaration(n) && n.moduleSpecifier))
      dependency(n, n.moduleSpecifier)
    if (ts.isImportTypeNode(n)) dependency(n, n.argument.literal)
    if (ts.isImportEqualsDeclaration(n))
      report('error', 'import-equals', n, 'Unsupported import assignment')
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword)
      dependency(n, n.arguments[0])
    if (n.kind === ts.SyntaxKind.AnyKeyword || ts.isNonNullExpression(n))
      report('error', 'type-escape', n, 'Explicit any or non-null assertion')
    if (ts.isTypeAssertionExpression(n) || (ts.isAsExpression(n) && n.type.getText(file) !== 'const'))
      report('warning', 'assertion', n, 'Check runtime validation before type assertion')
    if (ts.isCatchClause(n) && !n.block.statements.length)
      report('warning', 'empty-catch', n, 'No error handling')
    if (
      ts.isIfStatement(n) ||
      ts.isConditionalExpression(n) ||
      ts.isCaseClause(n) ||
      ts.isIterationStatement(n, false) ||
      (ts.isBinaryExpression(n) && ['&&', '||', '??'].includes(n.operatorToken.getText(file)))
    ) {
      scope.branches++
      maxBranches = Math.max(maxBranches, scope.branches)
      if (scope.branches === policy.branches + 1)
        report('warning', 'branches', n, 'Branch count exceeds ' + policy.branches)
    }
    ts.forEachChild(n, (child) => visit(child, scope))
  }
  visit(file, { branches: 1 })
  if (
    /@ts-(ignore|nocheck|expect-error)|<reference\s|eslint-disable|istanbul ignore|c8 ignore/i.test(
      file.text,
    )
  )
    finding('error', 'suppression', name, 'Suppression or compiler directive')
  if (edges.size > policy.imports)
    finding('warning', 'imports', name, 'Distinct local imports: ' + edges.size)
  return { file: name, imports: [...edges].sort(), external: [...external].sort(), maxBranches }
}
module.exports = function (files, policy, finding, report) {
  const sources = new Set(
    Object.keys(files)
      .filter((k) => k.startsWith('src/'))
      .sort(),
  )
  const program = typecheck(files, [...sources], finding)
  const modules = new Map()
  for (const name of sources) {
    const file = program.getSourceFile('/' + name)
    if (!file) {
      finding('error', 'source', name, 'Missing compiler input')
      continue
    }
    const summary = analyze(file, sources, policy, finding)
    modules.set(name, summary.imports)
    report.modules.push(summary)
  }
  const done = new Set(),
    pending = new Set()
  function visit(name) {
    if (done.has(name)) return
    if (pending.has(name)) {
      const stack = [...pending]
      finding('error', 'cycle', name, [...stack.slice(stack.indexOf(name)), name].join(' → '))
      return
    }
    pending.add(name)
    for (const dep of modules.get(name) ?? []) visit(dep)
    pending.delete(name)
    done.add(name)
  }
  for (const name of sources) visit(name)
  return program
}
