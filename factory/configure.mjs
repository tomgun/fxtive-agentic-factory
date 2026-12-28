// fxtive configure: the settings file by questions. Nothing is allowed without a typed yes, the
// result is shown before it is written, and the file is checked by the same reader the server uses.
import fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline'
import { readSettings, buildSettings } from './settings.mjs'

process.umask(0o077)
const dir = path.join(homedir(), '.fxtive'),
  file = path.join(dir, 'config.json')
const has = (name) => (process.env.PATH || '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, name)))
const rl = createInterface({ input: process.stdin })
const lines = rl[Symbol.asyncIterator]()
const ask = async (q, hint = '') => {
  process.stdout.write(q + (hint ? ' [' + hint + ']' : '') + ' > ')
  const { value, done } = await lines.next()
  return done ? '' : value.trim()
}
const say = (s) => console.log(s)
try {
  let prev = {}
  if (fs.existsSync(file)) {
    prev = JSON.parse(fs.readFileSync(file, 'utf8'))
    say('Nykyiset asetukset löytyivät. Tyhjä vastaus pitää nykyisen arvon.')
  }
  const was = (v) => (v ? 'k' : 'e')
  const keep = async (q, now) => (await ask(q, now)) || now
  const a = {}
  a.projects = await keep('Projektikansiot pilkulla erotettuna', (prev.projects || []).join(', '))
  say('Luvat. Vastaa k tai e. Mikään lupa ei tule päälle ilman k-vastausta.')
  a.edit = await keep('Saako Fxtive kirjoittaa hyväksymäsi muutokset projektiin?', was(prev.allow?.edit))
  a.nodeTests = await keep('Saako Fxtive ajaa projektin Node-testit? Testit suorittavat projektin koodia tällä koneella.', was(prev.allow?.nodeTests))
  a.pythonTests = await keep('Saako Fxtive ajaa projektin Python-testit? Niiden prosessia ei rajata.', was(prev.allow?.pythonTests))
  a.vm = has('isolagent') ? await keep('Saako agentti toteuttaa hyväksyttyjä vaatimuksia Isolagentin virtuaalikoneessa?', was(prev.allow?.vm)) : 'e'
  if (!has('isolagent')) say('Isolagentia ei löytynyt, joten agenttityö jää pois. Katso fxtive doctor.')
  say('Mallit. Jokainen kutsu vahvistetaan silti erikseen.')
  a.claude = has('claude') ? await keep('Käytetäänkö Claude Codea?', was(prev.models?.claude ?? true)) : 'e'
  const codexNow = prev.models?.codex
  a.codex = has('codex') ? await keep('Käytetäänkö Codexia? k, e tai MALLI[:TASO], esimerkiksi gpt-6.3-astra:high', typeof codexNow === 'string' ? codexNow : was(codexNow ?? true)) : 'e'
  const next = buildSettings(prev, a)
  const text = JSON.stringify(next, null, 2) + '\n'
  // The same check as at start: a file that would not start is never written.
  readSettings(text, { home: homedir(), has })
  say('')
  say(text)
  if (!/^(k|kyllä)$/i.test(await ask('Tallennetaanko tämä tiedostoon ' + file + '?', 'k/e'))) say('Peruttu. Mitään ei tallennettu.')
  else {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const tmp = file + '.' + process.pid + '.tmp'
    fs.writeFileSync(tmp, text, { mode: 0o600 })
    fs.renameSync(tmp, file)
    say('Tallennettu. Käynnistä: fxtive serve (selain) tai fxtive chat (pääte). Tila: fxtive doctor')
  }
} catch (e) {
  say('Virhe: ' + e.message + ' Mitään ei tallennettu.')
  process.exitCode = 1
} finally {
  rl.close()
}
