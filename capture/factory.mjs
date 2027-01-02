import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, appendFileSync, readdirSync, mkdirSync, existsSync, utimesSync, copyFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const home = mkdtempSync(join(tmpdir(), 'fxtive-browser-'))
// A copy of the program, so that this run can age it without touching the one a person may be using.
const bin = join(home, 'fxtive-under-test')
copyFileSync(resolve(process.argv[2]), bin)
chmodSync(bin, 0o700)
const dir = join(home, 'Pulse'),
  other = join(home, 'Lab')
execFileSync(bin, ['quality-demo', dir])
execFileSync(bin, ['ui-lab', other])
// The settings name the one folder where the browser may create a new project.
mkdirSync(join(home, 'uudet'))
writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = Testi\n\temail = testi@example.invalid\n[commit]\n\tgpgsign = false\n')
mkdirSync(join(home, '.fxtive'), { mode: 0o700 })
const previewPort = 20000 + (process.pid % 20000)
writeFileSync(join(home, '.fxtive', 'config.json'), JSON.stringify({ projects: [dir, other], root: join(home, 'uudet'), preview: { port: previewPort }, atlas: { path: join(home, 'atlas.pyz') }, awake: false }))
// Stands in for the person's map program: it answers at the address it prints and says what it was aimed at.
writeFileSync(join(home, 'atlas.pyz'), '')
writeFileSync(
  join(home, 'python3'),
  `#!/usr/bin/env node
const a=process.argv.slice(2)
const s=require('node:http').createServer((q,r)=>r.end('kartta '+(a.includes('--focus')?a[a.indexOf('--focus')+1]:'koko')))
s.listen(0,'127.0.0.1',()=>console.log('Software Atlas: http://127.0.0.1:'+s.address().port+'/avain/'))`,
  { mode: 0o700 },
)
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
  // Every field is typed key by key, as a person does. A field that swallows keys then stays empty
  // and the step that needs its text fails. Long and many-line texts are pasted, as a person would.
  const locator = Object.getPrototypeOf(page.locator('body')),
    paste = locator.fill
  locator.fill = async function (text, o) {
    if (!text || text.length > 120 || text.includes('\n')) return paste.call(this, text, o)
    await paste.call(this, '', o)
    await this.pressSequentially(text, o)
  }
  // Nothing in an open window may be wider than the window or reach outside it.
  const fits = async (what) => {
    const out = await page.evaluate(() => {
      const d = document.querySelector('dialog[open]'),
        box = d.getBoundingClientRect(),
        body = d.querySelector('#body')
      const bad = [...d.querySelectorAll('button, input, select, .chip, h3, b')].filter((e) => {
        const r = e.getBoundingClientRect()
        return r.width && (r.left < box.left - 1 || r.right > box.right + 1)
      })
      return { wide: body.scrollWidth - body.clientWidth, off: innerWidth - box.right, bad: bad.map((e) => e.textContent.slice(0, 40) || e.id) }
    })
    assert.ok(out.wide <= 1 && out.off >= -1 && !out.bad.length, what + ': ' + JSON.stringify(out))
  }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const q = (s) => page.locator(s),
    click = (s) => q(s).click(),
    button = (name) => page.getByRole('button', { name, exact: true }).click()
  const ways = async (on) => {
    await click('#menu')
    await click('#settings')
    await (on ? q('#ways').check() : q('#ways').uncheck())
    await click('#close')
    // The drawer covers the middle of the shade on a narrow screen.
    if (await q('#shade').isVisible()) await q('#shade').click({ position: { x: 380, y: 400 } })
  }
  const url = await start()
  assert.equal((await fetch(new URL(url).origin + '/api', { method: 'POST' })).status, 403)
  await page.goto(url)
  await q('#projects option').first().waitFor({ state: 'attached' })
  // The project server needs the virtual machine, which this run does not have: the button is not offered.
  assert.equal(await q('#devserver').isVisible(), false)
  // An idea about Fxtive itself is written down from the browser and lands in the maintainer's file.
  await q('#feedback').click()
  await q('textarea[aria-label="Idea Fxtiven kehittämiseen"]').pressSequentially('Linkki esikatseluun aloitusnäkymään')
  await button('Kirjaa idea')
  await page.getByText('Ylläpitoa odottaa nyt 1 idea.').waitFor()
  assert.equal(JSON.parse(readFileSync(join(home, '.fxtive', 'feedback.jsonl'), 'utf8').trim()).text, 'Linkki esikatseluun aloitusnäkymään')
  await click('#close')
  // A new project is made from the browser into the named folder, opens at once and is in the settings.
  await q('#newproject').click()
  await q('input[aria-label="Projektin nimi"]').pressSequentially('../ulos')
  await button('Luo projekti')
  await page.getByText('Anna nimi, jossa on vain').first().waitFor()
  assert.deepEqual(readdirSync(join(home, 'uudet')), [])
  await q('input[aria-label="Projektin nimi"]').fill('')
  await q('input[aria-label="Projektin nimi"]').pressSequentially('uusi-peli')
  // The way of working is chosen with the project: here experimental, with permission to push.
  await q('select[aria-label="Git-työtapa"]').selectOption('direct')
  await q('#body label.check input').check()
  await button('Luo projekti')
  await page.waitForFunction(() => document.querySelector('#projects').selectedOptions[0]?.textContent === 'uusi-peli')
  assert.ok(existsSync(join(home, 'uudet', 'uusi-peli', 'fxtive.tests.json')))
  assert.equal(execFileSync('git', ['-C', join(home, 'uudet', 'uusi-peli'), 'rev-list', '--count', 'HEAD'], { encoding: 'utf8' }), '1\n')
  assert.equal(await q('#modal').evaluate((m) => m.open), false)
  assert.ok(JSON.parse(readFileSync(join(home, '.fxtive', 'config.json'), 'utf8')).projects.some((d) => d.endsWith('uudet/uusi-peli')))
  // The choice is kept outside the project. A push shows what leaves, and sends it only when confirmed.
  const kept = () => readdirSync(join(home, '.fxtive', 'projects')).map((f) => JSON.parse(readFileSync(join(home, '.fxtive', 'projects', f), 'utf8')).work).filter(Boolean)
  assert.deepEqual(kept(), [{ mode: 'direct', push: true }])
  const far = join(home, 'etarepo.git')
  execFileSync('git', ['init', '-q', '--bare', far])
  execFileSync('git', ['-C', join(home, 'uudet', 'uusi-peli'), 'remote', 'add', 'origin', far])
  await q('#policy').click()
  assert.equal(await q('select[aria-label="Git-työtapa"]').inputValue(), 'direct')
  await button('Puske nykyinen haara…')
  await page.getByText('uusi haara etärepossa').waitFor()
  assert.equal(execFileSync('git', ['-C', far, 'branch', '--list'], { encoding: 'utf8' }), '')
  await q('#buttons button.primary').click()
  await page.getByText('on etärepossa origin.').waitFor()
  assert.equal(execFileSync('git', ['-C', far, 'rev-list', '--count', '--all'], { encoding: 'utf8' }), '1\n')
  await click('#close')
  await q('#policy').click()
  await q('select[aria-label="Git-työtapa"]').selectOption('review')
  await q('#body label.check input').uncheck()
  await button('Tallenna')
  await page.waitForFunction(() => !document.querySelector('#modal').open)
  assert.deepEqual(kept(), [{ mode: 'review', push: false }])
  // The new project can be tried at once from the preview address, which is not this view's address.
  assert.equal(await q('#tryout').getAttribute('href'), 'http://127.0.0.1:' + previewPort + '/uusi-peli/')
  const front = await fetch('http://127.0.0.1:' + previewPort + '/')
  assert.deepEqual([front.status, /href="\/uusi-peli\/"/.test(await front.text())], [200, true])
  assert.equal(await (await fetch('http://127.0.0.1:' + previewPort + '/uusi-peli/README.md')).text(), readFileSync(join(home, 'uudet', 'uusi-peli', 'README.md'), 'utf8'))
  assert.equal((await fetch('http://127.0.0.1:' + previewPort + '/api', { method: 'POST' })).status, 405)
  // The files are a folder tree: a folder is closed until it is pressed, says how many files it holds, and opens in place.
  const fresh = join(home, 'uudet', 'uusi-peli')
  mkdirSync(join(fresh, 'docs', 'syva'), { recursive: true })
  writeFileSync(join(fresh, 'docs', 'ohje.md'), '# Ohje\n\nLue ensin.\n')
  writeFileSync(join(fresh, 'docs', 'syva', 'kartta.md'), '# Kartta\n')
  writeFileSync(join(fresh, 'README.md'), readFileSync(join(fresh, 'README.md'), 'utf8') + '\nUusi rivi vertailua varten.\n')
  await click('#refresh')
  const docs = q('#tree .folder').filter({ hasText: 'docs' })
  await docs.waitFor()
  assert.deepEqual([await docs.getAttribute('aria-expanded'), await docs.locator('small').textContent(), await q('#tree .file').filter({ hasText: 'ohje.md' }).count()], ['false', '2', 0])
  await docs.click()
  await q('#tree .file').filter({ hasText: 'ohje.md' }).waitFor()
  assert.deepEqual([await docs.getAttribute('aria-expanded'), await q('#tree .folder').filter({ hasText: 'syva' }).getAttribute('aria-expanded'), await q('#tree .file').filter({ hasText: 'kartta.md' }).count()], ['true', 'false', 0])
  // A search lists the matching files of every folder, also of a closed one.
  await q('#filter').fill('kartta')
  await q('#tree .file').filter({ hasText: 'kartta.md' }).waitFor()
  await q('#filter').fill('')
  // On a wide screen an opened file stays beside the conversation, which can still be written to; on a narrower one it is a dialog.
  await page.setViewportSize({ width: 1600, height: 900 })
  await q('#tree .file button').filter({ hasText: 'ohje.md' }).click()
  await q('#reader .mdfile .h').first().waitFor()
  assert.deepEqual([await q('#modal').evaluate((m) => m.open), await q('#reader h2').textContent(), await q('#text').isEnabled(), await q('#tree').isVisible()], [false, 'docs/ohje.md', true, true])
  const sides = await page.evaluate(() => ['main', '#reader', '#right'].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => [Math.round(r.left), Math.round(r.right)]))
  assert.ok(sides[0][1] - sides[0][0] >= 380 && sides[0][1] <= sides[1][0] + 1 && sides[1][1] <= sides[2][0] + 1 && sides[2][1] <= 1601 && (await q('#reader').evaluate((r) => r.scrollWidth - r.clientWidth)) <= 1, JSON.stringify(sides))
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'reader.png') })
  // Another file takes its place. Nothing about a message is picked by hand unless the extras are asked for:
  // no tick beside a file, no attach button, no field for lines, no context button.
  await q('#tree .file button').filter({ hasText: 'README.md' }).click()
  await page.waitForFunction(() => document.querySelector('#reader h2').textContent === 'README.md')
  assert.deepEqual([await q('#reader .rbuttons button').count(), await q('#reader input').count(), await q('#tree .file input').first().isVisible(), await q('#attach').isVisible(), await q('#context').isVisible(), await q('#count').textContent()], [0, 0, false, false, false, '6 tiedostoa'])
  await q('#reader button[aria-label="Sulje tiedosto"]').click()
  assert.equal(await q('#reader').isVisible(), false)
  await page.setViewportSize({ width: 1360, height: 850 })
  await q('#tree .file button').filter({ hasText: 'ohje.md' }).click()
  await page.waitForFunction(() => document.querySelector('#heading').textContent === 'docs/ohje.md' && document.querySelector('#modal').open)
  assert.equal(await q('#reader').isVisible(), false)
  await click('#close')
  // Help: how work moves, drawn from the engine's description. Every state is a box, every step a numbered line that is also in the list.
  await click('#help')
  await q('.fstage .fnode').first().waitFor()
  const drawn = await page.evaluate(() => ({ nodes: document.querySelectorAll('.fnode').length, edges: document.querySelectorAll('.fedge').length, steps: document.querySelectorAll('.fsteps li').length, pr: [...document.querySelectorAll('.fnode')].some((n) => n.textContent.includes('Pull request auki')), codes: [...document.querySelectorAll('.fnode.start .fcode')].map((n) => n.textContent).join(' '), whole: document.querySelector('.fscroll').scrollWidth <= document.querySelector('.fscroll').clientWidth + 1 }))
  assert.ok(drawn.nodes >= 12 && drawn.edges === drawn.steps && drawn.edges === 17 && !drawn.pr && drawn.codes === '1A 1B 1C' && drawn.whole, JSON.stringify(drawn))
  await fits('flow')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'flow.png') })
  await q('select[aria-label="Työtapa, jonka kulku näytetään"]').selectOption('review+push')
  await q('.fnode').filter({ hasText: 'Pull request auki' }).waitFor()
  await fits('flow with pull request')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'flow-pr.png') })
  await click('#close')
  // How the project differs from its branch: the changed files first, then one file's lines. Nothing is changed by looking.
  await click('#diffs')
  await q('.cmprow').filter({ hasText: 'README.md' }).waitFor()
  assert.match(await q('.cmprow').filter({ hasText: 'README.md' }).textContent(), /\+2 −0/)
  assert.equal(await q('.cmprow').count(), 1)
  await fits('compare files')
  await q('.cmprow button').click()
  await q('#body .source .plus').filter({ hasText: 'Uusi rivi vertailua varten.' }).waitFor()
  await fits('compare lines')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'compare.png') })
  await page.getByRole('button', { name: '‹ Kaikki muuttuneet tiedostot', exact: true }).click()
  await q('.cmprow').waitFor()
  await click('#close')
  assert.equal(execFileSync('git', ['-C', fresh, 'rev-list', '--count', 'HEAD'], { encoding: 'utf8' }), '1\n')
  // Removing it asks for its name, keeps the files under a new folder name and returns to the first project.
  await q('#dropproject').click()
  await page.getByText('Tiedostot säilyvät: kansio nimetään uudelleen nimelle uusi-peli-DELETED.').waitFor()
  await q('input[aria-label="Poistettavan projektin nimi"]').pressSequentially('väärä')
  await q('#buttons').getByRole('button', { name: 'Poista projekti', exact: true }).click()
  await page.getByText('Kirjoita projektin nimi täsmälleen').first().waitFor()
  assert.ok(existsSync(join(home, 'uudet', 'uusi-peli')))
  await q('input[aria-label="Poistettavan projektin nimi"]').fill('')
  await q('input[aria-label="Poistettavan projektin nimi"]').pressSequentially('uusi-peli')
  await q('#buttons').getByRole('button', { name: 'Poista projekti', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('#projects').selectedOptions[0]?.textContent === 'Pulse' && document.querySelectorAll('#projects option').length === 2)
  assert.deepEqual([existsSync(join(home, 'uudet', 'uusi-peli')), existsSync(join(home, 'uudet', 'uusi-peli-DELETED', 'README.md'))], [false, true])
  assert.ok(!JSON.parse(readFileSync(join(home, '.fxtive', 'config.json'), 'utf8')).projects.some((d) => d.endsWith('uusi-peli')))
  assert.equal((await fetch('http://127.0.0.1:' + previewPort + '/uusi-peli/README.md')).status, 404)
  await q('#tree .file').first().waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'Fxtive.png') })
  // One field by default: no way of working to choose. The rest of this run uses the advanced ways.
  assert.equal(await q('#mode').isVisible(), false)
  assert.equal(await q('#mode').inputValue(), 'auto')
  await click('#settings')
  await q('#ways').check()
  assert.equal(await q('#mode').isVisible(), true)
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
  // The conversation's own questions are listed, and choosing one goes to it.
  await click('#outline')
  await q('.qlist button').getByText('turn one').click()
  await q('#modal').waitFor({ state: 'hidden' })
  await q('article.user.found').waitFor()
  await q('.user button').first().click()
  await q('.user').getByText('Irrota',{ exact: true }).waitFor()
  await click('#limits')
  await q('#body input').fill('1')
  await button('Tallenna')
  await q('#modal').waitFor({ state: 'hidden' })
  await page.getByText('Rajat · 1',{ exact: true }).waitFor()
  // Shift+Enter makes a new line and sends nothing. Enter alone sends.
  await q('#text').fill('simulate-error')
  await q('#text').press('Shift+Enter')
  assert.equal(await q('#text').inputValue(), 'simulate-error\n')
  assert.equal(await q('#modal').isVisible(), false)
  await q('#text').press('Enter')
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
  // The file is inside closed folders: it is found by its name.
  await q('#filter').fill('score.ts')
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
  // A visit starts from the start view, with no conversation open.
  await q('#home .next b').waitFor()
  assert.equal(await q('article').count(), 0)
  // The change that was left waiting is the one next step, and its button opens the review of it.
  await q('#home .next b').getByText('Katselmoi ja yhdistä muutos · turn one').waitFor()
  // The same state as a picture: the stage of the task and the figures of the project.
  assert.equal(await q('#home .track .now').textContent(), 'Katselmointi')
  assert.equal(await q('#home .tile').count(), 3)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'home.png') })
  await button('Avaa muutos')
  await q('#modal').getByText('Katselmoi ja yhdistä päähaaraan').first().waitFor()
  // Change sets that no longer fit the project cannot be shown line by line: the reason is said and the review still opens.
  assert.match(await q('#body').textContent(), /Muutoksen rivejä ei voitu näyttää: Muutosjoukko ei enää sovi/)
  await click('#close')
  // The heading of a change opens the whole file with the change in its place: what goes and what comes.
  await q('#messages .flink.head').first().click()
  await q('#body .source .minus').first().waitFor()
  await q('#body .source .plus').first().waitFor()
  assert.ok((await q('#body .source div').count()) > (await q('#body .source .minus, #body .source .plus').count()))
  await click('#close')
  await q('#messages .plus').first().waitFor()
  await q('#find').fill('Selkeytä')
  await q('#chats button').first().waitFor()
  await q('article').first().getByText('Haarauta').click()
  await page.waitForFunction(() => document.querySelector('#title').textContent.includes('Haara'))
  await click('#archive')
  await page.getByText('Arkistoitu', { exact: true }).waitFor()
  // The archived branch is removed for good after its size was shown, and the list no longer has it.
  assert.equal(await q('#archiveWord').textContent(), 'Palauta')
  const gone = await q('#title').textContent()
  await click('#erase')
  // What goes and what does not is said as two lists before the confirmation.
  await page.locator('.fate.goes', { hasText: /Keskustelu ja sen \d+ viesti/ }).waitFor()
  assert.match(await q('.fate.stays').textContent(), /Ei poisteta.*Projektin tiedostot: niihin ei kosketa/)
  await fits('erase with what goes and what stays')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'erase.png') })
  await page.getByRole('button', { name: 'Poista pysyvästi' }).click()
  await page.getByText('Keskustelu poistettu.').waitFor()
  assert.equal(await q('#erase').isHidden(), true)
  await click('#archiveList')
  await page.locator('#archiveList', { hasText: 'Aktiiviset' }).waitFor()
  assert.ok(gone.includes('Haara'))
  assert.equal(await page.locator('#chats button', { hasText: gone }).count(), 0)
  await click('#archiveList')
  await page.locator('#archiveList', { hasText: 'Arkisto' }).waitFor()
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
  // A confirmed baseline, then a pasted proposal. The dialog is drawn again from the engine for every
  // choice and every rewording, and the button accepts exactly the drawn proposal.
  const regFile = join(other, 'fxtive.requirements.json')
  const accepted = () => {
    const dirTrust = join(home, '.fxtive', 'trust')
    for (const name of readdirSync(dirTrust).filter((n) => n.endsWith('.json'))) {
      const t = JSON.parse(readFileSync(join(dirTrust, name), 'utf8'))
      if (t.baseline?.items?.['requirement:R-1']) return t.baseline.items
    }
  }
  const notice = (text) => page.waitForFunction((want) => document.querySelector('#notice')?.textContent.includes(want), text)
  await button('Vahvista lähtötaso')
  await button('Vahvista')
  await page.getByText('lähtötaso vahvistettu').first().waitFor()
  assert.equal(accepted()['requirement:R-1'].text, 'Tyyli pysyy luettavana.')
  await button('Tuo ehdotus')
  await q('#proposal').fill(
    JSON.stringify({
      format: 'fxtive-proposal',
      version: 1,
      origin: 'selainkoe',
      request: 'Lisää tumma tila',
      understood: 'Sivulle lisätään tumma teema.',
      items: [
        { key: 'a', by: 'user', op: 'add', text: 'Sivulla on tumma tila.' },
        { key: 'b', by: 'agent', op: 'add', text: 'Valittu teema muistetaan.' },
        { key: 'c', by: 'user', op: 'change', ref: 'R-1', text: 'Tyyli pysyy luettavana myös tummana.' },
      ],
      questions: [{ text: 'Seuraako teema käyttöjärjestelmää?', options: ['kyllä', 'ei'] }],
    }),
  )
  await button('Tarkista')
  await page.getByText('Lisäehdotukset, joita et pyytänyt (selainkoe)').waitFor()
  await page.getByText('− Tyyli pysyy luettavana.').waitFor()
  await page.getByText('Seuraako teema käyttöjärjestelmää? · kyllä | ei').waitFor()
  const boxes = () => q('#body input[type=checkbox]').evaluateAll((xs) => xs.map((x) => [x.dataset.key, x.checked]))
  assert.deepEqual(await boxes(), [['a', true], ['c', true], ['b', false]])
  await q('#body input[data-edit="a"]').fill('Sivulla on tumma tila, jonka käyttäjä valitsee.')
  await q('#body input[data-edit="a"]').blur()
  await page.waitForFunction(() => document.querySelector('#body input[data-edit="a"]')?.value.includes('käyttäjä valitsee') && document.activeElement?.dataset.edit !== 'a')
  // The project changes after the proposal was drawn: the confirmation is refused and nothing is written.
  // The edit above draws the proposal again. The project may change only after that drawing is done.
  await page.waitForLoadState('networkidle')
  const before = readFileSync(regFile, 'utf8')
  appendFileSync(join(other, 'style.css'), '\n/* muutos dialogin aikana */\n')
  await button('Hyväksy valitut (2)')
  await notice('Ehdotus tai projekti muuttui')
  assert.equal(readFileSync(regFile, 'utf8'), before)
  // A changed choice draws the proposal again. Then the drawn proposal is accepted as it stands.
  await q('#body input[data-key="b"]').check()
  await page.getByRole('button', { name: 'Hyväksy valitut (3)', exact: true }).waitFor()
  await q('#body input[data-key="b"]').uncheck()
  await page.getByRole('button', { name: 'Hyväksy valitut (2)', exact: true }).waitFor()
  assert.equal(await q('#body input[data-edit="a"]').inputValue(), 'Sivulla on tumma tila, jonka käyttäjä valitsee.')
  await button('Hyväksy valitut (2)')
  await q('#modal').waitFor({ state: 'hidden' })
  assert.deepEqual(
    JSON.parse(readFileSync(regFile, 'utf8')).requirements.map((r) => r.text),
    ['Tyyli pysyy luettavana myös tummana.', 'Sivulla on tumma tila, jonka käyttäjä valitsee.'],
  )
  assert.deepEqual([accepted()['requirement:R-1'].text, accepted()['requirement:R-2'].text], ['Tyyli pysyy luettavana myös tummana.', 'Sivulla on tumma tila, jonka käyttäjä valitsee.'])
  // The approval dialog approves the change it shows and no other. A dialog that is closed approves nothing.
  const rewrite = (text) => {
    const r = JSON.parse(readFileSync(regFile, 'utf8'))
    r.requirements[0].text = text
    writeFileSync(regFile, JSON.stringify(r, null, 2) + '\n')
  }
  rewrite('Tyyli pysyy luettavana kaikissa teemoissa.')
  await q('#toast').waitFor({ state: 'hidden' })
  await click('#overview')
  await button('Hyväksy muutokset')
  await page.getByText('+ Tyyli pysyy luettavana kaikissa teemoissa.').first().waitFor()
  await click('#close')
  assert.equal(accepted()['requirement:R-1'].text, 'Tyyli pysyy luettavana myös tummana.')
  await click('#overview')
  await button('Hyväksy muutokset')
  await page.getByText('+ Tyyli pysyy luettavana kaikissa teemoissa.').first().waitFor()
  rewrite('Tyyli saa olla lukukelvoton.')
  await q('#reason').fill('Teemat sovittu')
  await button('Hyväksy')
  await notice('Hyväksyttävä muutos vaihtui')
  assert.equal(accepted()['requirement:R-1'].text, 'Tyyli pysyy luettavana myös tummana.')
  await click('#close')
  await click('#overview')
  await button('Hyväksy muutokset')
  await page.getByText('+ Tyyli saa olla lukukelvoton.').first().waitFor()
  // Without a reason nothing is approved.
  await button('Hyväksy')
  await notice('Kirjoita perustelu')
  assert.equal(accepted()['requirement:R-1'].text, 'Tyyli pysyy luettavana myös tummana.')
  await q('#reason').fill('Kokeen viimeinen muutos')
  await button('Hyväksy')
  await page.waitForFunction(() => !document.querySelector('#reason'))
  assert.equal(accepted()['requirement:R-1'].text, 'Tyyli saa olla lukukelvoton.')
  await click('#close')
  await page.getByText(/^Vaatimukset · /).waitFor()
  // The project view: an idea in one line, lifted to the person's own Next list, a feature that
  // groups the requirement by its id, the way in to its criteria and the way back with the place kept.
  await click('#plan')
  await page.getByText('Projekti · Lab').waitFor()
  await fits('project view, wide')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'plan-first.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await fits('project view, phone')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'plan-mobile.png') })
  await page.setViewportSize({ width: 1360, height: 850 })
  await page.locator('.prow', { hasText: 'R-1 · Tyyli saa olla lukukelvoton.' }).waitFor()
  await page.getByText('Lista on tyhjä.').waitFor()
  // Typed key by key, as a person does: a field that swallows keys would stay empty.
  await q('#planidea').pressSequentially('Lisää tumma teema')
  await q('#planidea').press('Enter')
  const ideaRow = page.locator('.prow', { hasText: 'Lisää tumma teema' })
  await ideaRow.getByRole('button', { name: 'Seuraavaksi', exact: true }).click()
  await page.locator('.pnext .prow', { hasText: 'Lisää tumma teema' }).locator('.pnum', { hasText: '1' }).waitFor()
  await page.getByText('Jäsennä: lisää ominaisuus tai alue').click()
  await q('#planname').pressSequentially('Ulkoasu')
  await button('Lisää')
  await page.locator('.prow', { hasText: 'Ulkoasu' }).waitFor()
  await fits('project view with rows')
  await page.setViewportSize({ width: 390, height: 844 })
  await fits('project view with rows, phone')
  await page.setViewportSize({ width: 1360, height: 850 })
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'plan-overview.png') })
  await page.locator('.prow', { hasText: 'R-1 · Tyyli' }).getByRole('button').first().click()
  await page.locator('.pcrit', { hasText: 'R-1/C-1' }).first().waitFor()
  await q('#body select').first().selectOption({ label: 'Ulkoasu' })
  await page.getByText('myös:', { exact: false }).waitFor({ state: 'hidden' })
  await page.locator('.pcrumb').getByRole('button', { name: 'Projekti' }).click()
  const featureRow = page.locator('.prow', { hasText: 'Ulkoasu' })
  await featureRow.getByText('1 vaatimus', { exact: false }).waitFor()
  await featureRow.getByRole('button').first().click()
  await page.locator('.pcrumb', { hasText: 'Ulkoasu' }).waitFor()
  await page.locator('.pbox', { hasText: 'R-1/C-1' }).waitFor()
  // The person's own map program opens on this feature, at an address on this machine, and is closed from the same place.
  await page.getByRole('button', { name: 'Avaa tämä Atlaksessa' }).click()
  const mapLink = page.getByRole('link', { name: 'Avaa Atlas uuteen välilehteen' })
  await mapLink.waitFor()
  const mapUrl = await mapLink.getAttribute('href')
  assert.match(mapUrl, /^http:\/\/127\.0\.0\.1:\d+\/avain\/$/)
  assert.match(await (await fetch(mapUrl)).text(), /^kartta f\d+$/)
  await fits('feature view')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'plan-atlas.png') })
  await page.getByRole('button', { name: 'Sulje Atlas' }).click()
  await page.getByRole('button', { name: 'Avaa tämä Atlaksessa' }).waitFor()
  await assert.rejects(fetch(mapUrl))
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'plan-feature.png') })
  // The address says where the person is and never holds the key, so a reload returns to the same project and the same place in it.
  assert.match(page.url(), /#\/[\w-]+(\/c\/[\w-]+)?\/plan\/feature:f\d+$/)
  const placeBefore = [page.url(), await q('#projects').inputValue()]
  await page.reload()
  await page.locator('.pcrumb', { hasText: 'Ulkoasu' }).waitFor()
  await page.locator('.pbox', { hasText: 'R-1/C-1' }).waitFor()
  assert.deepEqual([page.url(), await q('#projects').inputValue()], placeBefore)
  // Closed and opened again, the view is where it was left.
  await click('#close')
  await click('#plan')
  await page.locator('.pcrumb', { hasText: 'Ulkoasu' }).waitFor()
  await page.locator('.pcrumb').getByRole('button', { name: 'Projekti' }).click()
  await q('#planfind').fill('teema')
  await q('#planfind').press('Enter')
  await page.getByText('Löytyi 1').waitFor()
  // A search that finds nothing says so and offers the way back; emptying the field ends it too.
  await q('#planfind').pressSequentially('eioleolemassa')
  await q('#planfind').press('Enter')
  await page.getByText('Ei osumia').waitFor()
  await button('‹ Takaisin projektiin')
  await page.locator('.pnext .prow').waitFor()
  await q('#planfind').fill('teema')
  await q('#planfind').press('Enter')
  await page.getByText('Löytyi 1').waitFor()
  await q('#planfind').click()
  for (const _ of 'teema') await page.keyboard.press('Backspace')
  await page.locator('.pnext .prow').waitFor()
  assert.equal(await page.locator('.pnext .prow').count(), 1)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'plan-next.png') })
  await click('#close')
  // The work board: the requirement that waits is put in the queue with its button and taken back, without opening a conversation.
  await click('#board')
  const column = (id) => page.locator('.bcol[data-col="' + id + '"]')
  await column('todo').waitFor()
  assert.equal(await page.locator('.bcol').count(), 5)
  await column('todo').locator('.bcard', { hasText: 'R-1' }).getByRole('button', { name: 'Jonoon' }).click()
  await column('queued').locator('.bcard', { hasText: 'R-1' }).waitFor()
  assert.equal(await column('todo').locator('.bcard', { hasText: 'R-1 ' }).count() + await column('todo').locator('.bcard b', { hasText: /^R-1$/ }).count(), 0)
  // The card slides to its new column. The layout is looked at once it has arrived.
  await page.waitForFunction(() => !document.getAnimations().length)
  await fits('work board')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'board.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await fits('work board, phone')
  await page.setViewportSize({ width: 1360, height: 850 })
  await column('queued').getByRole('button', { name: 'Pois jonosta' }).click()
  await column('todo').locator('.bcard', { hasText: 'R-1' }).waitFor()
  // A card is also moved by dragging it to the next column.
  await column('todo').locator('.bcard', { hasText: 'R-1' }).dragTo(column('queued'))
  await column('queued').locator('.bcard', { hasText: 'R-1' }).waitFor()
  await column('queued').getByRole('button', { name: 'Pois jonosta' }).click()
  await column('todo').locator('.bcard', { hasText: 'R-1' }).waitFor()
  await click('#close')
  const work = join(home, 'labwork'),
    labStyle = readFileSync(join(other, 'style.css'), 'utf8')
  await click('#work')
  await q('#workdir').fill(work)
  await button('Tee työkopio')
  await q('#notice').waitFor()
  assert.match(await q('#notice').textContent(), /Työkopio tehty/)
  assert.ok(readdirSync(work).includes('style.css') && !readdirSync(work).includes('.git'))
  appendFileSync(join(work, 'style.css'), '\n.worker { color: teal }\n')
  // A picture the worker left of its result is shown beside the change set and stays out of the project.
  mkdirSync(join(work, 'fxtive-shots'))
  writeFileSync(join(work, 'fxtive-shots', 'mobile.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  // The worker's own words for what the change is for: shown beside the change set, never a file of the project.
  writeFileSync(join(work, 'fxtive-draft.json'), JSON.stringify({ requirement: 'Tekijän rivi on sinivihreä.', criteria: [{ text: 'Luokka worker värittää tekstin.' }] }))
  await button('Tuo muutokset')
  await q('#modal').waitFor({ state: 'hidden' })
  await page.getByText('Muutosjoukko työkopiosta labwork').waitFor()
  assert.match(await q('.draftreq').textContent(), /Tämä muutos toteuttaa: Tekijän rivi on sinivihreä\.Luonnos, ei vielä hyväksytty vaatimus/)
  // Where the unsaved change is tried is said at the foot of the view too, with the copy's own address.
  assert.match(await q('#trynow a').getAttribute('href'), /\/labwork\/$/)
  // The file list is the saved project, and the files that wait unsaved are shown below it as such.
  assert.match(await q('.unsaved').textContent(), /Ehdotus, ei vielä päähaarassa · 1 tiedosto.*style\.css.*muuttuu/)
  // A file of the waiting change opens as the change would leave it, and the view says it is not saved yet.
  await q('.unsaved .file button').click()
  await page.getByText('Tämä tiedosto on vasta keskustelun ehdotuksessa.').waitFor()
  assert.match(await q('#body .source').textContent(), /\.worker \{ color: teal \}/)
  assert.equal(await q('#buttons button').count(), 0)
  await click('#close')
  // The line is only a link: a message can still be sent while the change waits.
  assert.equal(await q('#send').isDisabled(), false)
  assert.match(await q('.tryrow').textContent(), /Missä kokeilen\?/)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'trynow.png') })
  // The person words it themselves before anything is recorded.
  await q('.draftreq').getByRole('button', { name: 'Muokkaa' }).click()
  await q('#modal').getByLabel('Vaatimus').fill('Tekijän rivi erottuu värillä.')
  await button('Tallenna teksti')
  await q('#modal').waitFor({ state: 'hidden' })
  await page.getByText('Tämä muutos toteuttaa: Tekijän rivi erottuu värillä.').waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'draft-requirement.png') })
  assert.equal(existsSync(join(other, 'fxtive-draft.json')), false)
  await page.getByText('.worker { color: teal }').first().waitFor()
  await page.waitForFunction(() => document.querySelector('.shots img')?.naturalWidth === 1)
  // The change set can be tried from the work copy before it is saved.
  assert.equal(await q('.tryrow a.tryout').getAttribute('href'), 'http://127.0.0.1:' + previewPort + '/labwork/')
  assert.match(await (await fetch('http://127.0.0.1:' + previewPort + '/labwork/style.css')).text(), /\.worker \{ color: teal \}/)
  assert.match(await (await fetch('http://127.0.0.1:' + previewPort + '/')).text(), /Agentin työkopiot, ei vielä tallennettu.*href="\/labwork\/"/s)
  assert.equal(await q('.shots figcaption').textContent(), 'mobile.png · 1 kt')
  assert.equal(existsSync(join(other, 'fxtive-shots')), false)
  assert.equal(readFileSync(join(other, 'style.css'), 'utf8'), labStyle)
  // The combined review shows what would be saved. The task names no accepted criterion and this
  // server may not run tests, so the first gate stops it and nothing is written.
  await button('Katselmoi ja yhdistä päähaaraan')
  await page.getByText('Tehtävällä ei ole nimettyjä kriteerejä').waitFor()
  assert.match(await q('#body').textContent(), /style\.css/)
  // The review reads like a pull request: each file with its changed lines against the saved project.
  assert.match(await q('#body').textContent(), /Muuttuvat tiedostot · 1/)
  assert.ok((await q('#body .cfile .source .plus').count()) >= 1 && (await q('#body .cfile summary').textContent()).includes('style.css'))
  await fits('review before saving')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'review.png') })
  assert.match(await q('#body').textContent(), /Kirjataan luonnosvaatimusTekijän rivi erottuu värillä\.· Luokka worker värittää tekstin\.Yhdistäminen ei hyväksy vaatimusta/)
  await button('Yhdistä päähaaraan')
  await page.getByRole('heading', { name: 'Pysähtyi' }).waitFor()
  assert.match(await q('#body').textContent(), /Yhdistetty 0 \/ 1 muutosjoukkoa/)
  assert.equal(readFileSync(join(other, 'style.css'), 'utf8'), labStyle)
  await click('#close')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'mobile.png') })
  await click('#menu')
  await click('#new')
  await q('#model').selectOption('manual')
  // The server was restarted on another address, so the browser is back to the single field.
  assert.equal(await q('#mode').isVisible(), false)
  await ways(true)
  // Without a selection the preview offers the files the local search found; each can be left out.
  await q('#mode').selectOption('talk')
  await q('#text').fill('Mitä README.md kertoo projektista?')
  await click('#send')
  // The list is closed: the person is told the count and asked nothing. Opened, it can be changed.
  const pick = page.locator('#body .suggestion', { hasText: 'README.md' })
  await q('#body details.picks summary').waitFor()
  assert.deepEqual([await pick.isVisible(), /Sinun ei tarvitse valita mitään/.test(await q('#body details.picks summary').innerText())], [false, true])
  await q('#body details.picks summary').click()
  await pick.waitFor()
  await page.waitForFunction(() => /README\.md/.test(document.querySelector('#body pre').textContent))
  const withFile = (await q('#body pre').textContent()).length
  await pick.locator('input').uncheck()
  await page.waitForFunction((n) => document.querySelector('#body pre').textContent.length < n, withFile)
  assert.equal(await q('#body .suggestion input:checked').count(), (await q('#body .suggestion').count()) - 1)
  await click('#close')
  // The same holds for a change proposal: the user need not know which file to pick.
  await q('#mode').selectOption('edit')
  await click('#send')
  await page.locator('#body details.picks summary', { hasText: 'luettavaksi ja muokattavaksi' }).waitFor()
  assert.equal(await page.locator('#body .suggestion', { hasText: 'README.md' }).count(), 1)
  await click('#close')
  // The default single field: a pasted reply with a proposal block offers the requirement review,
  // a reply without one is an answer.
  await ways(false)
  assert.equal(await q('#mode').isVisible(), false)
  await q('#text').fill('Lisää pelaajalle nimimerkki')
  await click('#send')
  await q('#body textarea').fill('Ehdotan. Katso README.md ja `style.css`.\n~~~fxtive-proposal\n' + JSON.stringify({ format: 'fxtive-proposal', version: 1, request: 'Lisää pelaajalle nimimerkki', understood: 'Pelaaja saa nimimerkin.', items: [{ key: 'a', by: 'user', op: 'add', text: 'Pelaajalla on nimimerkki.' }] }) + '\n~~~\n')
  await button('Tallenna vastaus')
  await page.getByRole('button', { name: 'Tarkista vaatimusehdotus' }).waitFor()
  // A file the reply names opens from its name, in plain text and in code marks alike.
  assert.equal(await q('#messages .flink').count(), 2)
  await q('#messages .flink').first().click()
  await page.waitForFunction(() => document.querySelector('#heading').textContent === 'README.md' && document.querySelector('#body .source'))
  // A Markdown file opens in its shape: the heading is a heading, and the source is one press away and back.
  assert.deepEqual([await q('#body .mdfile .h').first().isVisible(), await q('#body .source').isVisible()], [true, false])
  assert.doesNotMatch(await q('#body .mdfile').textContent(), /^#/)
  await fits('markdown file')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'markdown.png') })
  await button('Näytä lähde')
  assert.deepEqual([await q('#body .mdfile').isVisible(), await q('#body .source').isVisible()], [false, true])
  await button('Näytä muotoiltuna')
  assert.equal(await q('#body .mdfile').isVisible(), true)
  await click('#close')
  // The start view has one next step and lists the waiting proposal by what was asked. Its button
  // opens the review and accepts nothing.
  await click('#menu')
  await click('#brand')
  await q('#home .waiting b').getByText('Lisää pelaajalle nimimerkki').waitFor()
  await q('#home .waiting small').getByText('Hyväksy tai hylkää vaatimusehdotus').first().waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'home-mobile.png'), fullPage: true })
  assert.equal(await q('#home .next button').count(), 1)
  await button('Lue ehdotus')
  await q('#modal').getByText('Pelaaja saa nimimerkin.').waitFor()
  // A proposal has three answers: accept, ask for a better one, or leave it waiting.
  await page.getByRole('button', { name: 'Jätä myöhemmäksi', exact: true }).waitFor()
  await button('Pyydä korjausta')
  await q('#modal').waitFor({ state: 'hidden' })
  assert.equal(await q('#text').inputValue(), 'Korjaa edellistä vaatimusehdotusta: ')
  await q('#text').fill('')
  await page.getByRole('button', { name: 'Tarkista vaatimusehdotus' }).waitFor()
  await ways(true)
  // The conversation now has a reply, so the composer is folded until the field is tapped.
  await q('#text').focus()
  await q('#mode').selectOption('note')
  await q('#text').fill('Muista mobiilituki')
  await click('#send')
  await q('.note').waitFor()
  // The sent conversation is read with the composer folded; a tap on the field opens it again.
  await q('#send').waitFor({ state: 'hidden' })
  const folded = await q('#dock').evaluate((e) => e.getBoundingClientRect().height)
  assert.ok(folded < 70, 'composer height ' + folded)
  await q('#text').focus()
  await q('#send').waitFor({ state: 'visible' })
  await q('#messages').click()
  await q('#send').waitFor({ state: 'hidden' })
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
  // A program rebuilt while this server runs is told in the view, without a reload.
  assert.equal(await q('#stale').isVisible(), false)
  // The build that runs and when the server started are in sight.
  assert.match(await q('#build').textContent(), /^Versio rakennettu \d+\.\d+\. klo \d+\.\d\d · käynnistetty \d+\.\d+\. klo \d+\.\d\d$/)
  utimesSync(bin, new Date(), new Date())
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await q('#stale').waitFor({ state: 'visible' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS auth, chat, approval, context, multi-file, red/green repair, cap, error, lines, change, undo, audit, restart, search, fork, archive, projects, status, requirement proposal and approval dialogs, project view, work copy, mobile, new project, preview, project removal, screenshots, feedback, stale notice, question outline',
  )
} catch (e) {
  console.error((await b.contexts()[0]?.pages()[0]?.locator('body').innerText())?.slice(-1100))
  throw e
} finally {
  if (server?.exitCode === null && server.signalCode === null) await stop()
  await b.close()
  rmSync(home, { recursive: true, force: true })
}
