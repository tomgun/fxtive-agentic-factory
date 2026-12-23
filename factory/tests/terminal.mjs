import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

function fixture(t) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-cli-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dir = path.join(home, 'project')
  fs.mkdirSync(dir)
  const file = path.join(dir, 'source.js'),
    log = path.join(home, 'invocations')
  fs.writeFileSync(file, 'export const score = 2')
  for (const name of ['codex', 'claude'])
    fs.writeFileSync(
      path.join(home, name),
      `#!${process.execPath}
const fs=require('node:fs'),args=process.argv.slice(2)
const codex=process.argv[1].endsWith('codex')
if(args[0]==='login')console.error(process.env.MOCK_LOGIN||'Logged in using ChatGPT')
else if(args[0]==='auth')console.log(JSON.stringify({authMethod:'claude.ai',loggedIn:true,orgName:process.env.MOCK_ORG,configDirectory:process.env.CLAUDE_CONFIG_DIR}))
else{
const prompt=fs.readFileSync(0,'utf8')
fs.appendFileSync(process.env.HOME+'/invocations',JSON.stringify({codex,args,prompt})+'\\n')
if(codex){
 console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'CODEX-ANSWER'}}))
 if(!process.env.MOCK_INCOMPLETE)console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:20,output_tokens:5}}))
}else console.log(JSON.stringify({result:'FABLE-ANSWER'}))
}`,
      { mode: 0o700 },
    )
  const run = (input, flags = [], extra = {}) => {
    const r = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), ...flags, dir],
      {
        env: { HOME: home, PATH: home, ...extra },
        encoding: 'utf8',
        input: input + '\n/quit\n',
        timeout: 12000,
      },
    )
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  return { file, run, log }
}
test('terminal confirms every call and resumes the same thread across engines', (t) => {
  const { run, log } = fixture(t)
  const flags = ['--fable', '--codex']
  const first = run('cancel me\nei\nFable question\nkyllä\n/list', flags)
  assert.match(first, /FABLE-ANSWER/)
  assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /cancel me/)
  assert.match(first, /[a-f0-9-]{36} Fable question/)
  const id = first.match(/[a-f0-9-]{36} Fable question/)[0].split(' ')[0]
  const second = run('/open ' + id + '\n/model codex\nCodex question\nkyllä\n/quota', flags)
  assert.match(second, /FABLE-ANSWER/)
  assert.match(second, /CODEX-ANSWER/)
  assert.match(second, /Jäljellä 2/)
  const calls = fs
    .readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.equal(calls.length, 2)
  assert.doesNotMatch(calls[1].prompt, /FABLE-ANSWER/)
  assert.match(calls[1].prompt, /Codex question/)
})
test('terminal shows the Claude account before asking to send', (t) => {
  const { run, log } = fixture(t)
  const home = fs.realpathSync(path.dirname(log))
  const named = { FX_CLAUDE_CONFIG_DIR: home, CLAUDE_CONFIG_DIR: home }
  const out = run('question\nei', ['--fable'], { ...named, MOCK_ORG: 'Testiorganisaatio' })
  assert.match(out, /Tili: Testiorganisaatio · asetuskansio /)
  assert.ok(out.indexOf('Tili: Testiorganisaatio') < out.indexOf('Lähetä kirjoittamalla kyllä'))
  const unknown = run('question\nkyllä', ['--fable'], named)
  assert.match(unknown, /organisaatiota/)
  assert.doesNotMatch(unknown, /Lähetä kirjoittamalla kyllä/)
  assert.equal(fs.existsSync(log), false)
})
test('codex adapter checks account, requests read-only execution and requires completion', (t) => {
  const { run, log } = fixture(t)
  const flags = ['--codex'],
    input = 'test\nkyllä'
  run(input, flags, { MOCK_LOGIN: 'Logged in using an API key' })
  run(input, flags, { FX_CODEX_OVERRIDE: '1' })
  assert.equal(fs.existsSync(log), false)
  assert.doesNotMatch(run(input, flags, { MOCK_INCOMPLETE: 'true' }), /CODEX-ANSWER/)
  const { args } = JSON.parse(fs.readFileSync(log, 'utf8'))
  assert.equal(args[0], 'exec')
  assert.equal(args.at(-1), '-')
  assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only')
  assert.equal(args[args.indexOf('--disable') + 1], 'shell_tool')
  for (const option of ['--ignore-user-config', '--ephemeral', '--json', 'web_search="disabled"'])
    assert.ok(args.includes(option))
})
test('terminal approval is explicit and undo restores original content', (t) => {
  const { run, file } = fixture(t)
  const flags = ['--edit']
  const patch = '~~~fxtive\n{"file":"source.js","before":"score = 2","after":"score = 3"}\n~~~'
  const start = '/add source.js\n/edit adjust\n' + patch + '\n.\n/verify 2\n/apply 2\n'
  const declined = run(start + 'ei', flags)
  assert.match(declined, /Testiprofiili puuttuu/)
  assert.match(declined, /Lisää projektin juureen fxtive\.tests\.json, esimerkiksi \{"schema":1,"node":\[/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'export const score = 2')
  const approved = run(start + 'kyllä\n/undo 2\nkyllä', flags)
  assert.equal(approved.match(/Tallennettu\./g)?.length, 2)
  assert.equal(fs.readFileSync(file, 'utf8'), 'export const score = 2')
})
