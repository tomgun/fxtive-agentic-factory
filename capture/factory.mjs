import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, appendFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const bin = resolve(process.argv[2])
const home = mkdtempSync(join(tmpdir(), 'fxtive-browser-'))
const dir = join(home, 'Pulse'),
  other = join(home, 'Lab')
execFileSync(bin, ['quality-demo', dir])
execFileSync(bin, ['ui-lab', other])
const mock = join(home, 'claude')
writeFileSync(
  mock,
  `#!/usr/bin/env node
const fs=require('node:fs')
if(process.argv[2]==='auth')console.log(JSON.stringify({authMethod:'claude.ai',loggedIn:true}))
else{
const a=process.argv.slice(2)
if(!a.includes('--tools')||a[a.indexOf('--tools')+1]!==''||a[a.indexOf('--max-turns')+1]!=='1'||!a.includes('fable'))process.exit(2)
const text=fs.readFileSync(0,'utf8')
if(text.includes('simulate-error'))process.exit(1)
console.log(JSON.stringify({result:'Testivastaus '+(text.includes('turn one')?'1':'2'),usage:{input_tokens:10,output_tokens:8},modelUsage:{'test-fable':{}}}))
}`,
  { mode: 0o700 },
)
const b = await chromium.launch()
let server
async function start() {
  server = spawn(bin, ['serve', '--edit', '--claude', dir, other], {
    env: { HOME: home, PATH: home + ':' + process.env.PATH },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const raw = String((await once(server.stdout, 'data'))[0])
  return raw.split('\n')[1]
}
async function stop() {
  server.kill()
  await once(server, 'exit')
}
try {
  const page = await b.newPage({ viewport: { width: 1360, height: 850 } })
  page.setDefaultTimeout(18000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const q = (s) => page.locator(s),
    click = (s) => q(s).click(),
    button = (name) => page.getByRole('button', { name, exact: true }).click()
  const url = await start()
  assert.equal((await fetch(new URL(url).origin + '/api', { method: 'POST' })).status, 403)
  await page.goto(url)
  await q('#projects option').first().waitFor({ state: 'attached' })
  await q('#tree .file').first().waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'Fxtive.png') })
  await click('#settings')
  await button('Tarkista Claude-kirjautuminen')
  await q('#notice').waitFor()
  assert.match(await q('#notice').textContent(), /löytyi: Claude\.ai-oletuskirjautuminen/)
  await click('#close')
  await q('#text').fill('turn one')
  await click('#send')
  // The account is shown in the send dialog before the call can be confirmed.
  await q('#body p').getByText('Tili: Claude.ai-oletuskirjautuminen', { exact: true }).waitFor()
  await button('Lähetä nyt')
  await q('.assistant').waitFor()
  assert.match(await q('.assistant').innerText(), /Testivastaus 1/)
  await q('.user button').first().click()
  await q('.user').getByText('Irrota',{ exact: true }).waitFor()
  await click('#limits')
  await q('#body input').fill('1')
  await button('Tallenna')
  await q('#modal').waitFor({ state: 'hidden' })
  await page.getByText('Rajat · 1',{ exact: true }).waitFor()
  await q('#text').fill('simulate-error')
  await click('#send')
  await button('Lähetä nyt')
  await q('.error').waitFor()
  await q('#text').fill('blocked')
  await click('#send')
  assert.equal(await q('#heading').innerText(), 'Konteksti ja kutsuraja')
  await click('#close')
  await q('#model').selectOption('manual')
  await q('#mode').selectOption('edit')
  await q('#text').fill('PULSE-01')
  await click('#context')
  await q('.suggestion').first().waitFor()
  assert.match(await q('#body').innerText(), /src\/domain\/score.ts/)
  await click('#close')
  await button('score.ts')
  await page.getByPlaceholder(/Rivit, esim/).fill('2-2')
  await button('Liitä rivit')
  await q('#text').fill('Selkeytä rajaa')
  await click('#send')
  await q('#buttons .primary').waitFor()
  const source = join(dir, 'src/domain/score.ts'),
    orig = readFileSync(source, 'utf8')
  const patch =
    '~~~fxtive\n' +
    JSON.stringify({ file: 'src/domain/score.ts', before: 'distance <= 10', after: 'distance < 11' }) +
    '\n~~~'
  await q('#body textarea').fill('Selkeytetään.\n' + patch)
  await button('Tallenna vastaus')
  await button('Testaa ehdotus')
  await button('Tarkista ja hyväksy')
  await button('Vahvista kirjoitus')
  await q('#messages .plus').first().waitFor()
  await button('Kumoa muutos')
  await button('Vahvista kirjoitus')
  await page.getByText('Tarkista ja hyväksy').waitFor()
  assert.equal(readFileSync(source, 'utf8'), orig)
  await q('#text').fill('PULSE-01 PULSE-02')
  await click('#context')
  await button('Liitä valitut')
  await click('#send')
  const finished = join(dir, 'src/domain/finished.ts'),
    originalFinished = readFileSync(finished, 'utf8')
  const pair = (broken) =>
    '~~~fxtive\n' +
    JSON.stringify({
      edits: [
        {
          file: 'src/domain/score.ts',
          before: 'distance <= 10',
          after: broken ? 'distance < 10' : 'distance < 11',
        },
        { file: 'src/domain/finished.ts', before: 'hits >= 5', after: 'hits > 4' },
      ],
    }) +
    '\n~~~'
  await q('#body textarea').fill(pair(true))
  await button('Tallenna vastaus')
  const lastButton = (name) => page.getByRole('button', { name, exact: true }).last().click()
  await page.waitForFunction(() => document.querySelectorAll('.plus').length === 3)
  await lastButton('Testaa ehdotus')
  await button('Korjaa rajatusti')
  await page.waitForFunction(() =>
    document.querySelector('#body pre')?.textContent.includes('expected 100'),
  )
  const packet = JSON.parse((await q('#body pre').textContent()).split('\n').at(-1))
  assert.deepEqual(packet.history, [])
  assert.deepEqual(packet.pinned, [])
  assert.equal(readFileSync(finished, 'utf8'), originalFinished)
  assert.equal(readFileSync(source, 'utf8'), orig)
  await q('#body textarea').fill(pair(false))
  await button('Tallenna vastaus')
  await page.waitForFunction(() => document.querySelectorAll('.plus').length === 5)
  await lastButton('Testaa ehdotus')
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.assistant').length &&
      [...document.querySelectorAll('.assistant')].at(-1).innerText.includes('Testit läpi'),
  )
  await lastButton('Tarkista ja hyväksy')
  await button('Vahvista kirjoitus')
  await page.getByText('Kumoa muutos').waitFor()
  assert.match(readFileSync(finished, 'utf8'), /hits > 4/)
  assert.match(readFileSync(source, 'utf8'), /distance < 11/)
  await button('Kumoa muutos')
  await button('Vahvista kirjoitus')
  await q('#modal').waitFor({ state: 'hidden' })
  assert.equal(readFileSync(finished, 'utf8'), originalFinished)
  assert.equal(readFileSync(source, 'utf8'), orig)
  await click('#audit')
  await button('Täysi tarkistus')
  await page.getByText('Läpi · Täysi tarkistus').first().waitFor()
  await click('#close')
  await stop()
  await page.goto(await start())
  await q('#messages .plus').first().waitFor()
  await q('#find').fill('Selkeytä')
  await q('#chats button').first().waitFor()
  await q('article').first().getByText('Haarauta').click()
  await page.waitForFunction(() => document.querySelector('#title').textContent.includes('Haara'))
  await click('#archive')
  await page.getByText('Arkistoitu', { exact: true }).waitFor()
  await q('#projects').selectOption({ label: 'Lab' })
  await page.getByText('style.css', { exact: true }).waitFor()
  assert.equal(await q('article').count(), 0)
  await click('#overview')
  await page.getByText('Testejä ei ole ajettu tämän käynnistyksen aikana.').waitFor()
  // The same requirement decision as in the terminal, and a draft from one sentence.
  await page.getByText('Vaatimusten tarkistus · TARKASTETTAVA').waitFor()
  await q('#newreq').fill('Tyyli pysyy luettavana.')
  await button('Kirjaa luonnos')
  await q('#body').getByText('R-1/C-1 · luonnos · näyttö ei tarkistusta · Tyyli pysyy luettavana.').waitFor()
  assert.match(readFileSync(join(other, 'fxtive.requirements.json'), 'utf8'), /"id": "R-1",\n\s+"text": "Tyyli pysyy luettavana\."/)
  await click('#close')
  await page.getByText('Vaatimukset · TARKASTETTAVA').waitFor()
  const work = join(home, 'labwork'),
    labStyle = readFileSync(join(other, 'style.css'), 'utf8')
  await click('#work')
  await q('#workdir').fill(work)
  await button('Tee työkopio')
  await q('#notice').waitFor()
  assert.match(await q('#notice').textContent(), /Työkopio tehty/)
  assert.ok(readdirSync(work).includes('style.css') && !readdirSync(work).includes('.git'))
  appendFileSync(join(work, 'style.css'), '\n.worker { color: teal }\n')
  await button('Tuo muutokset')
  await q('#modal').waitFor({ state: 'hidden' })
  await page.getByText('Muutosjoukko työkopiosta labwork').waitFor()
  await page.getByText('.worker { color: teal }').first().waitFor()
  assert.equal(readFileSync(join(other, 'style.css'), 'utf8'), labStyle)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'mobile.png') })
  await click('#menu')
  await click('#new')
  await q('#model').selectOption('manual')
  await q('#mode').selectOption('note')
  await q('#text').fill('Muista mobiilituki')
  await click('#send')
  await q('.note').waitFor()
  await click('#export')
  const download = page.waitForEvent('download')
  await button('Siirrettävä JSON')
  const saved = await (await download).path()
  await click('#close')
  await click('#menu')
  await click('#settings')
  const chooser = page.waitForEvent('filechooser')
  await button('Tuo keskustelu')
  await (await chooser).setFiles(saved)
  await page.waitForFunction(() => document.querySelectorAll('#chats button').length === 2)
  assert.deepEqual(errors, [])
  console.log(
    'PASS auth, chat, approval, context, multi-file, red/green repair, cap, error, lines, change, undo, audit, restart, search, fork, archive, projects, status, work copy, mobile',
  )
} catch (e) {
  console.error((await b.contexts()[0]?.pages()[0]?.locator('body').innerText())?.slice(-1100))
  throw e
} finally {
  if (server?.exitCode === null && server.signalCode === null) await stop()
  await b.close()
  rmSync(home, { recursive: true, force: true })
}
