'use strict'
const ts = require('./typescript.js')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const allowed = {
  'plan.cjs': [],
  'audit.cjs': ['node:util','./plan.cjs','./source.cjs','./integer.cjs','./table.cjs'],
  'integer.cjs': ['./typescript.js'],
  'source.cjs': ['node:path','./typescript.js','./libs.json'],
  'table.cjs': ['./integer.cjs'],
}
function validate(name, source) {
  const tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  assert.equal(tree.parseDiagnostics.length, 0)
  function visit(n) {
    if (ts.isIdentifier(n) && n.text === 'require') {
      const call = n.parent
      assert.ok(ts.isCallExpression(call) && call.expression === n &&
        call.arguments.length === 1 && ts.isStringLiteral(call.arguments[0]) &&
        allowed[name].includes(call.arguments[0].text), name + ' illegal require')
    }
    assert.ok(!ts.isImportDeclaration(n) && !ts.isExportDeclaration(n) &&
      n.kind !== ts.SyntaxKind.ImportKeyword, name + ' import')
    if(ts.isIdentifier(n) && ['process','globalThis','eval','Function'].includes(n.text))
      assert.fail(name + ' ambient access ' + n.text)
    ts.forEachChild(n,visit)
  }
  visit(tree)
}
for (const name of Object.keys(allowed)) validate(name, fs.readFileSync(name,'utf8'))
for (const bad of ["require('node:fs')","require(provider)","import('node:http')","process.env.X"])
  assert.throws(()=>validate('plan.cjs',bad))
const {plan}=require('./plan.cjs')
const row=(id,dependsOn=[])=>({id,dependsOn,must:'sample',code:['src/a.ts'],docs:['docs/a.md'],manual:'inspect'})
const order=(...requirements)=>plan({'requirements.json':JSON.stringify({schema:1,requirements})}).stages
const chain=[row('CC',['BB','AA']),row('BB'),row('DD',['CC']),row('AA')]
assert.deepEqual(order(...chain),[['AA','BB'],['CC'],['DD']])
assert.deepEqual(order(...chain),order(...chain.reverse()))
assert.throws(()=>order(row('AA',['BB']),row('BB',['AA'])),/cycle/)
for(const deps of [['AA'],['XX'],['BB','BB'],null,'BB'])
  assert.throws(()=>order(row('AA',deps),row('BB'),row('CC')),/dependsOn/)
