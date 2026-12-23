// Leaf module profile. No imports, host APIs, arbitrary method calls or type escapes.
const ts = require('/usr/local/lib/node_modules/typescript')
const fs = require('node:fs')
const src = fs.readFileSync(process.argv[2], 'utf8')
const file = ts.createSourceFile('policy.ts', src, ts.ScriptTarget.Latest, true)
const banned = new Set([
  'AnyKeyword','AsExpression','TypeAssertionExpression','NonNullExpression',
  'ImportDeclaration','ImportEqualsDeclaration','ExportDeclaration','ModuleDeclaration',
  'NewExpression','ThisKeyword','ClassDeclaration','AwaitExpression','WhileStatement',
  'DoStatement','ForStatement','ForInStatement','ForOfStatement','ElementAccessExpression',
  'TaggedTemplateExpression','TryStatement','ArrowFunction','FunctionExpression'
].map(k => ts.SyntaxKind[k]))
let branches = 1
function visit(node) {
  const fail = () => { throw Error('Domain policy: ' + node.getText(file).slice(0, 100)) }
  if (banned.has(node.kind)) fail()
  if (ts.isCallExpression(node) && !process.argv.slice(3).includes(node.expression.getText(file))) fail()
  if (ts.isIdentifier(node) && /^(globalThis|eval|Function|Math|Date|process|require|console|constructor|prototype|__proto__)$/.test(node.text)) fail()
  if (ts.isIfStatement(node) || ts.isConditionalExpression(node) || ts.isCaseClause(node)
      || (ts.isBinaryExpression(node) && ['&&','||','??'].includes(node.operatorToken.getText(file)))) branches++
  ts.forEachChild(node, visit)
}
if (file.statements.filter(ts.isFunctionDeclaration).length !== 1 ||
    !file.statements.every(n => ts.isFunctionDeclaration(n) || ts.isTypeAliasDeclaration(n))) throw Error('Unexpected public surface')
visit(file)
if (branches > 7) throw Error('Branch budget exceeded')
