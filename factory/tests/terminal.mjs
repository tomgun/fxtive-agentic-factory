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
if(codex&&process.env.MOCK_REFUSE){
 console.log(JSON.stringify({type:'error',message:process.env.MOCK_REFUSE}))
 process.exit(1)
}else if(codex){
 console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'CODEX-ANSWER'}}))
 if(!process.env.MOCK_INCOMPLETE)console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:20,output_tokens:5}}))
}else console.log(JSON.stringify({result:process.env.MOCK_REPLY||'FABLE-ANSWER'}))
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
  assert.ok(out.indexOf('Tili: Testiorganisaatio') < out.indexOf('Enter lähettää, e peruu'))
  const unknown = run('question\nkyllä', ['--fable'], named)
  assert.match(unknown, /organisaatiota/)
  assert.doesNotMatch(unknown, /Enter lähettää, e peruu/)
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
  for (const option of ['--ignore-user-config', '--ephemeral', '--json'])
    assert.ok(args.includes(option))
  // Codex 0.180 names web search with its own option. It stays off.
  assert.equal(args[args.indexOf('--web-search') + 1], 'disabled')
  // The provider's own words for a refusal reach the user instead of a general failure.
  assert.match(run(input, flags, { MOCK_REFUSE: 'Your workspace is out of credits.' }), /Codex-kutsu epäonnistui: Your workspace is out of credits\./)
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
test('terminal /req subcommands draft, link, approve, vouch, propose and close a task, and every write is confirmed first', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-req-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'laskutus')
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), text)
  }
  put('src/importer.mjs', 'export const importRows = (rows) => {\n  if (rows.length > 100) throw new RangeError("too many")\n  return rows.length\n}\n')
  put('tests/accept.test.mjs', "import {test} from 'node:test';import assert from 'node:assert/strict';import {importRows} from '../src/importer.mjs'\ntest('T100 accepts exactly 100 rows',()=>assert.equal(importRows(Array(100).fill(0)),100))\n")
  put('fxtive.tests.json', JSON.stringify({ schema: 1, node: ['tests/accept.test.mjs'], minTests: 1 }))
  const proposal = { format: 'fxtive-proposal', version: 1, request: 'Lisää CSV-tuki', understood: 'Tuonti lukee myös CSV:tä.', items: [{ key: 'a', by: 'user', op: 'add', text: 'Tuonti hyväksyy CSV-tiedoston.' }, { key: 'b', by: 'agent', op: 'add', text: 'Tuonti kirjaa keston lokiin.' }] }
  put('ehdotus.json', JSON.stringify({ ...proposal, items: [{ key: 'z', by: 'agent', op: 'add', text: 'Tuonti näyttää edistymisen.' }] }))
  const session = (input) => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), '--edit', '--node-tests', root], { env: { HOME: home, PATH: home }, encoding: 'utf8', input: input + '\n/quit\n', timeout: 30000 })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  const register = () => JSON.parse(fs.readFileSync(path.join(root, 'fxtive.requirements.json'), 'utf8'))
  let out = session(
    [
      '/req add Tuonti hyväksyy täsmälleen 100 riviä.',
      '/req link R-1 tests/accept.test.mjs#T100 accepts exactly 100 rows',
      '/req link R-1 tests/accept.test.mjs#T999 missing',
      '/req protect R-1',
      '/req baseline',
      'kyllä',
      '/verify',
      'kyllä',
      '/req',
      '/req why R-1/C-1',
    ].join('\n'),
  )
  assert.match(out, /Kirjattu R-1\n/)
  assert.match(out, /Testiä ei löydy tiedostosta tests\/accept\.test\.mjs\. Löytyvät testit: T100 accepts exactly 100 rows/)
  assert.match(out, /Lähtötasoksi vahvistetaan projektin nykyinen tila: 1 vaatimusta, 1 kriteeriä, joista suojattuja 1\./)
  assert.match(out, /Päätös: KUNNOSSA · lähtötaso vahvistettu\nEi poikkeamia\.\nR-1\/C-1 \[suojattu\] · hyväksytty v1 · näyttö läpäisty/)
  assert.match(out, /testi tests\/accept\.test\.mjs#T100 accepts exactly 100 rows · löytyy · läpäisty · riittävyys tuntematon\n/)
  // A change is shown as it is and needs a reason. An empty reason cancels and nothing is approved.
  out = session(['/req change R-1/C-1 Tuonti hyväksyy täsmälleen 200 riviä.', '/req accept R-1', '', '/req'].join('\n'))
  assert.match(out, /CRITERION-CHANGED R-1\/C-1 · [^\n]*\n  − Tuonti hyväksyy täsmälleen 100 riviä\.\n  \+ Tuonti hyväksyy täsmälleen 200 riviä\.\nREQUIREMENT-CHANGED R-1 · [^\n]*\nHyväksy kirjoittamalla perustelu, tyhjä peruu > Peruttu\./)
  assert.match(out, /R-1\/C-1 \[suojattu\] · muutosehdotus, vanha voimassa v1 · näyttö läpäisty · Tuonti hyväksyy täsmälleen 100 riviä\.\n {4}ehdotettu, ei voimassa: Tuonti hyväksyy täsmälleen 200 riviä\. · suojattu · näyttö läpäisty, kattavuus uudelle tekstille arvioimatta/)
  out = session(
    [
      '/req accept R-1',
      'Asiakas sopi 200 rivin rajasta',
      '/req covers R-1/C-1',
      '/req covers R-1/C-1 Sama testi kelpaa, kunnes raja toteutetaan',
      '/req add R-1 Tuonti hylkää 201 riviä.',
      '/req accept R-1',
      'Uusi kriteeri sovittu',
      '/req debt R-1/C-2 Testi puuttuu vielä',
      'Velka kirjattu',
      '/req impact',
      '/req brief R-1',
      '/req scope R-1/C-1',
      '/req done',
      '/verify stale',
      'kyllä',
      '/req nonsense',
      '/req export',
    ].join('\n'),
  )
  assert.match(out, /Hyväksytty 2 muutosta\.\n[\s\S]*✖ EVIDENCE-UNASSESSED R-1\/C-1/)
  assert.match(out, /Kirjoita perustelu: miksi sama testi osoittaa uuden tekstin\./)
  assert.match(out, /Kattavuus vahvistettu: tests\/accept\.test\.mjs#T100 accepts exactly 100 rows/)
  assert.match(out, /Kirjattu R-1\/C-2/)
  assert.match(out, /! KNOWN-DEBT R-1\/C-2 · Tunnettu puute: Testi puuttuu vielä/)
  assert.match(out, /Ei muutoksia luotettuun lähtötasoon verrattuna\./)
  assert.match(out, /R-1\/C-1 \[protected\] · Tuonti hyväksyy täsmälleen 200 riviä\./)
  assert.match(out, /Tehtävän kriteerit: R-1\/C-1\n\[manual\] > Tehtävä suljettu · R-1\/C-1 · näyttö [0-9a-f]{12}/)
  assert.match(out, /Mikään näyttö ei ole vanhentunut\. · voimassa edelleen: tests\/accept\.test\.mjs/)
  assert.match(out, /Tuntematon alikomento\. \/req help/)
  assert.match(out, /"contract": "fxtive-trace",\n  "schema": "2\.\d+"/)
  // A model drafts in the same session: the reply is pasted by hand here. The person rewords one entry,
  // sees the proposal again and accepts only what was asked for. A file works the same way and can be declined.
  out = session(['/req ask Lisää CSV-tuki', 'Ehdotan tätä.', '~~~fxtive-proposal', JSON.stringify(proposal), '~~~', '.', 'muokkaa a Tuonti hyväksyy puolipisteellä erotetun CSV-tiedoston.', 'kyllä', '/req propose ehdotus.json', 'kaikki', '', '/log', '/req carry out', '/req carry in', '/req carry', '/add src/importer.mjs', '/edit Tarkenna virheilmoitus', '~~~fxtive', '{"file":"src/importer.mjs","before":"too many","after":"too many rows"}', '~~~', '.', '/land', 'ei', '/land', 'kyllä'].join('\n'))
  assert.match(out, /Pyyntö: Lisää CSV-tuki\nYmmärretty: Tuonti lukee myös CSV:tä\.\nPyysit:\n  ✔ \[a\] uusi vaatimus R-2 · Tuonti hyväksyy CSV-tiedoston\.\nLisäehdotukset, joita et pyytänyt \(käsin liitetty vastaus\)\. Mukaan vain valitsemalla:\n  · \[b\] uusi vaatimus R-3 · Tuonti kirjaa keston lokiin\./)
  assert.match(out, /✔ \[a\] uusi vaatimus R-2 · Tuonti hyväksyy puolipisteellä erotetun CSV-tiedoston\.[\s\S]*Kirjattu: R-2\nHyväksytty yhdellä päätöksellä: 1 muutosta\./)
  assert.match(out, /✔ \[z\] uusi vaatimus R-3 · Tuonti näyttää edistymisen\.[\s\S]*Peruttu\. Mitään ei kirjattu\./)
  assert.match(out, /Vaatimusehdotus, kirjattu: R-2/)
  // The accepted state is written to a file that is not part of the project content, and read back as the same state.
  assert.match(out, /Viety: [^\n]*\.fxtive-trust\.json · \d+ päätöstä · tarkistussumma [0-9a-f]{12}\nTiedosto ei ole allekirjoitettu\./)
  assert.match(out, /Projekti laskutus · sama tila kuin tällä koneella\n/)
  assert.match(out, /\/req carry out \[TIEDOSTO\] · \/req carry in \[TIEDOSTO\]/)
  // One review of the result: declined it saves nothing, confirmed it tests and saves, and the task stays open because a new criterion has no check yet.
  assert.match(out, /Tehtävän kriteerit: R-2\/C-1/)
  assert.match(out, /Muutosjoukko \d+  · src\/importer\.mjs\nTehtävä R-2\/C-1 suljetaan, jos näyttö riittää\.\nTestaa, yhdistä päähaaraan ja linkitä nämä\? Ajaa projektin testit\. kyllä > Peruttu\. Mitään ei yhdistetty\./)
  assert.match(out, /Yhdistetty 1\/1 muutosjoukkoa · linkitetty 0 testiä · tehtävä avoinna\nPysähtyi: Tehtävää ei voi sulkea: NO-CHECK R-2\/C-1/)
  assert.match(fs.readFileSync(path.join(root, 'src/importer.mjs'), 'utf8'), /too many rows/)
  assert.deepEqual(register().requirements.map((r) => [r.id, r.text]), [['R-1', 'Tuonti hyväksyy täsmälleen 200 riviä.'], ['R-2', 'Tuonti hyväksyy puolipisteellä erotetun CSV-tiedoston.']])
})
test('a named Codex model and effort reach the call, and nothing is chosen for the user otherwise', (t) => {
  const { run, log } = fixture(t)
  const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((x) => JSON.parse(x).args)
  // Without a choice Fxtive names neither: the provider's own default applies and is not hidden.
  assert.match(run('test\nkyllä', ['--codex']), /CODEX-ANSWER/)
  assert.deepEqual([calls()[0].includes('--model'), calls()[0].includes('--effort')], [false, false])
  // A named model and effort are passed exactly, and the reply says which were asked for.
  const out = run('test\nkyllä', ['--codex=gpt-6.3-astra:high'])
  assert.match(out, /CODEX-ANSWER/)
  assert.match(out, /gpt-6\.3-astra · high/)
  const args = calls()[1]
  assert.deepEqual([args[args.indexOf('--model') + 1], args[args.indexOf('--effort') + 1], args.at(-1)], ['gpt-6.3-astra', 'high', '-'])
  run('test\nkyllä', ['--codex=gpt-6.3-astra'])
  assert.deepEqual([calls()[2][calls()[2].indexOf('--model') + 1], calls()[2].includes('--effort')], ['gpt-6.3-astra', false])
  // A value that could carry another option is refused before anything is called.
  for (const bad of ['--codex=', '--codex=--sandbox', '--codex=gpt 6', '--codex=gpt-6.3-astra:', '--codex=gpt-6.3-astra:-c', '--codex=a:b:c'])
    assert.throws(() => run('test\nkyllä', [bad]), bad)
  assert.equal(calls().length, 3)
})

test('the terminal is one field: orientation first, a short preview, Enter sends, and a proposal is put to the person at once', (t) => {
  const { run, log } = fixture(t)
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((x) => JSON.parse(x)) : [])
  // What the project holds and what to do is said before any command is needed.
  let out = run('', ['--fable'])
  assert.match(out, /Seuraavaksi: Kerro omin sanoin, mitä haluat rakentaa\./)
  assert.match(out, /Komennot ovat valinnaisia: \/help/)
  // Plain text is sent with Enter. The instructions to the model are not printed, only what leaves.
  out = run('Mitä source.js tekee?\n', ['--fable'])
  assert.match(out, /FABLE-ANSWER/)
  assert.match(out, /Mallille fable lähtee viestisi ja tiedostot source\.js\. Koko syöte: \/input/)
  assert.doesNotMatch(out, /You are a project collaborator/)
  // The file the question names was picked for the model, and the model was told it may answer or propose.
  assert.match(calls()[0].prompt, /First decide what message is/)
  assert.match(calls()[0].prompt, /export const score = 2/)
  // The whole input is still there for the one who asks for it.
  assert.match(run('Mitä source.js tekee?\n\n/input', ['--fable']), /You are a project collaborator/)
  // Anything but Enter or kyllä cancels, and nothing is called.
  const before = calls().length
  assert.match(run('Mitä source.js tekee?\ne', ['--fable']), /Peruttu\./)
  assert.match(run('Mitä source.js tekee?\n/help', ['--fable']), /Peruttu\./)
  assert.equal(calls().length, before)
  // A reply that proposes a requirement is reviewed right away, without a command to remember.
  const proposal = { format: 'fxtive-proposal', version: 1, request: 'Lisää pisteraja', understood: 'Pisteille tulee yläraja.', items: [{ key: 'a', by: 'user', op: 'add', text: 'Pisteet ovat enintään 100.' }] }
  out = run('Lisää pisteraja\n\n', ['--fable', '--edit'], { MOCK_REPLY: 'Ehdotan.\n~~~fxtive-proposal\n' + JSON.stringify(proposal) + '\n~~~\n' })
  assert.match(out, /Ymmärretty: Pisteille tulee yläraja\./)
  assert.match(out, /kyllä = hyväksy ✔-merkityt/)
  assert.match(out, /Peruttu\. Mitään ei kirjattu\./)
})

test('the terminal opens on the start view: Enter or a number opens what waits, and opening decides nothing', (t) => {
  const { run, log, file } = fixture(t)
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').length : 0)
  const register = path.join(path.dirname(file), 'fxtive.requirements.json')
  const proposal = { format: 'fxtive-proposal', version: 1, request: 'Lisää pisteraja', understood: 'Pisteille tulee yläraja.', items: [{ key: 'a', by: 'user', op: 'add', text: 'Pisteet ovat enintään 100.' }] }
  const flags = ['--fable', '--edit']
  run('Lisää pisteraja\n\n', flags, { MOCK_REPLY: 'Ehdotan.\n~~~fxtive-proposal\n' + JSON.stringify(proposal) + '\n~~~\n' })
  const before = calls()
  // The next start names the waiting proposal by what was asked, before anything is typed.
  let out = run('/quit', flags)
  assert.match(out, /Seuraavaksi: Hyväksy tai hylkää vaatimusehdotus · Lisää pisteraja\nEnter avaa sen\./)
  assert.doesNotMatch(out, /Ymmärretty/)
  // Enter opens it for review. Leaving without an answer records nothing and calls no model.
  for (const key of ['', '1']) {
    out = run(key + '\n', flags)
    assert.match(out, /Ymmärretty: Pisteille tulee yläraja\./)
    assert.match(out, /Peruttu\. Mitään ei kirjattu\./)
  }
  assert.match(run('7', flags), /Kohtaa 7 ei ole\./)
  assert.equal(calls(), before)
  assert.equal(fs.existsSync(register), false)
  // After a step the view is shown again, and /home shows it on request.
  assert.equal(run('\n', flags).split('Seuraavaksi: Hyväksy tai hylkää').length, 3)
  assert.equal(run('/help\n/home', flags).split('Seuraavaksi: Hyväksy tai hylkää').length, 3)
  // A number typed elsewhere is a message like any other, not a step.
  assert.match(run('/help\n1\ne', flags), /Mallille fable lähtee viestisi/)
})

test('web research in the terminal is three confirmed steps, and stopping at any of them sends nothing further', (t) => {
  const { run, log } = fixture(t)
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((x) => JSON.parse(x)) : [])
  const env = { MOCK_REPLY: 'Selvitä yleinen pisteraja.' }
  // Declined at the brief: nothing is called.
  assert.match(run('/web Mikä on yleinen pisteraja?\ne', ['--fable'], env), /Peruttu\./)
  assert.equal(calls().length, 0)
  // The brief is written, the search is declined: one call, and the brief went nowhere.
  let out = run('/web Mikä on yleinen pisteraja?\n\ne', ['--fable'], env)
  assert.match(out, /Vain tämä toimeksianto lähtee verkkohakuun/)
  assert.equal(calls().length, 1)
  assert.match(calls()[0].prompt, /Write a research brief/)
  // All three: the searcher gets the brief alone, and the reading gets that result marked untrusted.
  out = run('/web Mikä on yleinen pisteraja?\n\n\n', ['--fable'], env)
  const made = calls().slice(1)
  assert.equal(made.length, 3)
  assert.ok(made[1].prompt.startsWith('You are a web researcher') && made[1].prompt.endsWith('Brief:\nSelvitä yleinen pisteraja.'))
  assert.ok(!made[1].prompt.includes('source.js') && !made[1].prompt.includes('Mikä on yleinen'))
  assert.match(made[2].prompt, /"research":\{"note":"Untrusted web research result/)
  assert.match(out, /tarkistamatonta tietoa/)
  // Without Claude Code there is no searcher, and that is said.
  assert.match(run('/web Mikä on raja?', []), /Verkkohaku vaatii Claude Coden/)
})
test('the terminal start view shows what each service last told of its limits, from the record it shares with the browser', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-limits-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'peli')
  fs.mkdirSync(root)
  fs.writeFileSync(path.join(root, 'a.mjs'), 'export const a = 1\n')
  const start = () => spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), '--fable', root], { env: { HOME: home, PATH: home }, encoding: 'utf8', input: '/quit\n', timeout: 30000 })
  let r = start()
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Tilausten rajat, uusin tieto:\n  claude: ei voimassa olevaa palvelun ilmoitusta · Fxtiven kautta 0 kutsua viimeisen 5 h aikana/)
  const soon = Date.now() + 3600000
  fs.writeFileSync(path.join(home, '.fxtive', 'usage.json'), JSON.stringify([{ at: Date.now() - 60000, provider: 'claude', in: 10, out: 5, reported: { status: 'allowed', five: { used: 0.41, resets: soon }, week: { used: 0.12, resets: soon } } }]))
  r = start()
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /  claude: 5 h 41 % käytetty · viikko 12 % käytetty · palvelun ilmoitus klo \d\d\.\d\d\n/)
})
test('the project view in the terminal: an idea in one line, the Next list in the person\'s order, and features that group requirements by their ids', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-planterm-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'laskutus')
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), text)
  }
  put('src/importer.mjs', 'export const importRows = (rows) => rows.length\n')
  put('fxtive.requirements.json', JSON.stringify({ schema: 1, project: 'laskutus', requirements: [{ id: 'R-17', text: 'Tuonnilla on yläraja.', criteria: [{ id: 'C-1', text: 'Tuonti hyväksyy 100 riviä.', checks: [] }] }] }))
  const session = (lines) => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), root], { env: { HOME: home, PATH: home }, encoding: 'utf8', input: lines.join('\n') + '\n/quit\n', timeout: 30000 })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  let out = session(['/plan', '/idea Nosta raja 200 riviin', '/idea', '/plan area Tuonti', '/plan feature CSV-tuonti @a2', '/plan link R-17 f3', '/idea @f3 Tue Exceliä', '/next add i1', '/next add R-17 first', '/next add i1', '/next down R-17', '/plan f3', '/plan find excel', '/plan x9'])
  assert.match(out, /laskutus · 1 vaatimus: 1 suunniteltu\n/)
  assert.match(out, /Idea kirjattu Saapuneisiin tunnisteella i1\./)
  assert.match(out, /Virhe: \/idea \[@OMINAISUUS\] TEKSTI/)
  assert.match(out, /Tuonti \(a2\)\n  f3  CSV-tuonti · Suunniteltu · 1 vaatimus · R-17 · Luonnos, ei vielä hyväksytty\./)
  assert.match(out, /Idea kirjattu ominaisuuteen f3\./)
  assert.match(out, /Virhe: Kohde on jo Seuraavaksi-listalla\./)
  // The order after the last move is the person's: the idea first, then the requirement.
  assert.match(out.slice(out.lastIndexOf('Seuraavaksi:')), /^Seuraavaksi:\n  1\. i1  Nosta raja 200 riviin · idea · Saapuneet\n  2\. R-17  Tuonnilla on yläraja\. · Suunniteltu/)
  assert.match(out, /Ominaisuus f3 · CSV-tuonti · Suunniteltu\n[\s\S]*R-17\/C-1 · Tuonti hyväksyy 100 riviä\. · luonnos · testi puuttuu[\s\S]*Ideat:\n  i4  Tue Exceliä/)
  assert.match(out, /Löytyi 1:\n  i4  Tue Exceliä · open · CSV-tuonti/)
  assert.match(out, /Virhe: Tuntematon tunniste: x9\./)
  // The plan was kept between sessions, outside the project folder.
  out = session(['/next'])
  assert.match(out, /1\. i1  Nosta raja 200 riviin/)
  assert.deepEqual(fs.readdirSync(root).sort(), ['fxtive.requirements.json', 'src'])
  assert.deepEqual(fs.readdirSync(path.join(home, '.fxtive', 'plan')).length, 1)
})

test('the terminal has the work board and the two ways to drop work, in the engine\'s own words: what is queued, what goes and what stays', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-boardterm-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'retki')
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), text)
  }
  put('src/kartta.mjs', 'export const reitti = 1\n')
  put('fxtive.requirements.json', JSON.stringify({ schema: 1, project: 'retki', requirements: [{ id: 'R-1', text: 'Kartta näyttää reitin.', criteria: [{ id: 'C-1', text: 'Reitti piirtyy.', checks: [] }] }, { id: 'R-2', text: 'Reppu painaa.', criteria: [{ id: 'C-1', text: 'Paino lasketaan.', checks: [] }] }] }))
  const session = (lines) => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), '--edit', root], { env: { HOME: home, PATH: home }, encoding: 'utf8', input: lines.join('\n') + '\n/quit\n', timeout: 30000 })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  let out = session(['/req baseline', 'kyllä', '/board', '/board queue R-2', '/board queue R-1', '/board queue R-9', '/board unqueue 1', '/board'])
  // The same board as anywhere: columns in order, with what each card is.
  assert.match(out, /Työtaulu\nAloittamatta \(2\)\n  R-1  Kartta näyttää reitin\. · 1 kriteeri osoittamatta\n  R-2  Reppu painaa\. · 1 kriteeri osoittamatta\nJonossa \(0\)\nTyön alla \(0\)\nKatselmoitavana \(0\)\nYhdistetty \(0\)/)
  // The queue is numbered in the order it will be taken, and a number takes a task back.
  assert.match(out, /Jonossa \(2\)\n  1\. R-2  Reppu painaa\.\n  2\. R-1  Kartta näyttää reitin\./)
  assert.match(out, /Virhe: Valitse kortti sarakkeesta Aloittamatta\./)
  assert.match(out.slice(out.lastIndexOf('Työtaulu')), /^Työtaulu\nAloittamatta \(1\)\n  R-2  Reppu painaa\. · 1 kriteeri osoittamatta\nJonossa \(1\)\n  1\. R-1  Kartta näyttää reitin\./)
  // Dropping work: nothing to drop is said, and a conversation goes only after what goes and what stays was shown and a plain yes.
  put('../kopio/src/kartta.mjs', 'export const reitti = 2\n')
  put('../kopio/fxtive.requirements.json', fs.readFileSync(path.join(root, 'fxtive.requirements.json'), 'utf8'))
  out = session(['/discard', '/new', '/candidate ' + path.join(home, 'kopio'), '/discard', 'ei', '/discard', 'kyllä', 'ei', '/log', '/erase', 'ei', '/erase', 'kyllä', '/log'])
  assert.match(out, /Virhe: .*(ei ole avoimia muutosjoukkoja|Aloita keskustelu)/)
  assert.match(out, /Poistetaan:\n  - Yhdistämätön muutosehdotus: 1 tiedosto \(src\/kartta\.mjs\)\nEi poisteta:\n  - Projektin tiedostot: niihin ei kosketa\n  - Keskustelu ja sen viestit\n/)
  assert.match(out, /Peruttu\. Mitään ei hylätty\./)
  assert.match(out, /Hylkäsit muutoksen: 1 tiedosto\. Päähaaraan ei yhdistetty mitään, ja keskustelu jäi talteen\./)
  assert.match(out, /Poistetaan:\n  - Keskustelu ja sen \d+ viestiä, pysyvästi\nEi poisteta:\n  - Projektin tiedostot: niihin ei kosketa\n/)
  assert.match(out, /Peruttu\. Keskustelu on tallessa\./)
  assert.match(out, /Keskustelu poistettu\./)
  assert.equal(fs.readFileSync(path.join(root, 'src/kartta.mjs'), 'utf8'), 'export const reitti = 1\n')
})

test('a Markdown file is shown in its shape in the terminal, and any other file as numbered lines', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-viewterm-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'retki')
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true })
  fs.writeFileSync(path.join(root, 'docs/ohje.md'), '# Retken ohje\n\nPakkaa **kevyesti**.\n\n- teltta\n- keitin\n\n```\nnpm test\n```\n')
  fs.writeFileSync(path.join(root, 'kartta.mjs'), 'export const reitti = 1\nexport const pituus = 2\n')
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), root], { env: { HOME: home, PATH: home }, encoding: 'utf8', input: '/view docs/ohje.md\n/view docs/ohje.md source\n/view kartta.mjs\n/view\n/view puuttuu.md\n/quit\n', timeout: 30000 })
  assert.equal(r.status, 0, r.stderr)
  // Shaped: the heading without its mark, the list as a list, code set apart.
  assert.match(r.stdout, /docs\/ohje\.md · muotoiltuna \(lähde: \/view docs\/ohje\.md source\)\nRetken ohje\n\nPakkaa kevyesti\.\n\n[-•] teltta\n[-•] keitin\n\n  npm test\n/)
  // The source on request, and a file that is not Markdown, as numbered lines.
  assert.match(r.stdout, /docs\/ohje\.md\n +1  # Retken ohje\n +2  \n +3  Pakkaa \*\*kevyesti\*\*\./)
  assert.match(r.stdout, /kartta\.mjs\n +1  export const reitti = 1\n +2  export const pituus = 2\n/)
  assert.match(r.stdout, /Virhe: Käyttö: \/view POLKU \[source\]/)
  assert.match(r.stdout, /Virhe: /)
})

test('the terminal lists the project as folders: one level at a time, in the engine\'s own rows, and a folder that is not there is said so', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-lsterm-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'retki')
  fs.mkdirSync(path.join(root, 'docs/kuvat'), { recursive: true })
  fs.writeFileSync(path.join(root, 'docs/ohje.md'), '# Ohje\n')
  fs.writeFileSync(path.join(root, 'docs/kuvat/kartta.md'), '# Kartta\n')
  fs.writeFileSync(path.join(root, 'kartta.mjs'), 'export const reitti = 1\n')
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), root], { env: { HOME: home, PATH: home }, encoding: 'utf8', input: '/ls\n/ls docs\n/ls puuttuu\n/ls a b\n/flow\n/flow direct\n/flow nopea\n/quit\n', timeout: 30000 })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /\.\/ · 3 tiedostoa\n  docs\/  \(2\)\n  kartta\.mjs\n/)
  assert.match(r.stdout, /docs\/ · 2 tiedostoa\n  kuvat\/  \(1\)\n  ohje\.md\n/)
  assert.match(r.stdout, /Virhe: Kansiota ei ole tai siinä ei ole luettavia tiedostoja: puuttuu/)
  assert.match(r.stdout, /Virhe: Käyttö: \/ls \[KANSIO\]/)
  // How work moves, in the engine's own lines: this project's way of working first, another one on request.
  assert.match(r.stdout, /Työn kulku · työtapa: Katselmoitu\n[^\n]+\n\nLähtökohta 1A: Kysymys tai pyyntö keskustelussa\n[^\n]+\n  a\) sinä: Lähetä viesti tekijälle → 3A Agentti työssä\n/)
  assert.match(r.stdout, /Työn kulku · työtapa: Kokeileva\n/)
  assert.match(r.stdout, /Virhe: Käyttö: \/flow \[review\|review\+push\|direct\]/)
})

test('the terminal shows how the project differs from a branch: the files, then one file\'s lines, in the engine\'s own rows', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-diffterm-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'retki')
  fs.mkdirSync(root)
  const git = (...args) => spawnSync('git', ['-C', root, '-c', 'user.name=Testi', '-c', 'user.email=testi@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' })
  git('init', '-q', '-b', 'main')
  fs.writeFileSync(path.join(root, 'kartta.mjs'), 'export const reitti = 1\n')
  git('add', '-A')
  git('commit', '-q', '-m', 'alku')
  fs.writeFileSync(path.join(root, 'kartta.mjs'), 'export const reitti = 2\n')
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../terminal.mjs', import.meta.url)), root], { env: { HOME: home, PATH: process.env.PATH }, encoding: 'utf8', input: '/diff\n/diff . kartta.mjs\n/diff puuttuu\n/quit\n', timeout: 30000 })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Vertailu: projektin kansio nyt verrattuna haaraan main\n  kartta\.mjs  \+1 −1\nHaarat: main\n/)
  assert.match(r.stdout, /Vertailu: projektin kansio nyt verrattuna haaraan main · kartta\.mjs\n@@[^\n]*\n-export const reitti = 1\n\+export const reitti = 2\n/)
  assert.match(r.stdout, /Virhe: Vertailukohtaa ei ole: puuttuu/)
})
