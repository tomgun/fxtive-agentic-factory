import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { project } from '../project.mjs'
import { answer, hostOk, copies } from '../preview.mjs'
import { readSettings } from '../settings.mjs'

test('the preview serves the files of a project as they are on disk, by name, and nothing else', (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-preview-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dir = path.join(home, 'peli')
  const put = (name, data) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), data)
  }
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255, 254])
  put('index.html', '<!doctype html><title>Peli</title>')
  put('src/app.mjs', 'export const a = 1\n')
  put('src/big.js', '//' + 'x'.repeat(200000) + '\n')
  put('art/logo.png', png)
  put('docs/index.html', '<p>ohje</p>')
  put('.env', 'SALAISUUS=1')
  put('secret-token.txt', 'x')
  put('data.bin', 'x')
  fs.writeFileSync(path.join(home, 'ulkona.html'), 'ulkona')
  fs.symlinkSync(path.join(home, 'ulkona.html'), path.join(dir, 'linkki.html'))
  const other = path.join(home, 'toinen')
  fs.mkdirSync(other)
  fs.writeFileSync(path.join(other, 'index.html'), 'toinen')
  const projects = [project(dir), project(other)]
  const get = (url, method = 'GET') => answer(projects, method, url)
  // The front page lists the projects. A project folder opens its index.html.
  assert.deepEqual([get('/').status, get('/').type, /href="\/peli\/"/.test(get('/').body), /href="\/toinen\/"/.test(get('/').body)], [200, 'text/html; charset=utf-8', true, true])
  assert.deepEqual([get('/peli/').status, String(get('/peli/').body), get('/peli/').type], [200, '<!doctype html><title>Peli</title>', 'text/html; charset=utf-8'])
  assert.deepEqual([get('/peli').status, get('/peli').location], [302, '/peli/'])
  assert.equal(String(get('/peli/docs/').body), '<p>ohje</p>')
  assert.deepEqual([String(get('/peli/src/app.mjs').body), get('/peli/src/app.mjs').type], ['export const a = 1\n', 'text/javascript; charset=utf-8'])
  // A built file larger than what Fxtive reads as text is still served whole, and a picture as its bytes.
  assert.equal(get('/peli/src/big.js').body.length, 200003)
  assert.deepEqual([get('/peli/art/logo.png').body.equals(png), get('/peli/art/logo.png').type], [true, 'image/png'])
  assert.equal(String(get('/peli/index.html?v=2').body), '<!doctype html><title>Peli</title>')
  assert.equal(String(get('/toinen/').body), 'toinen')
  // Nothing private, hidden, linked, unknown or outside the project, and nothing can be written.
  for (const bad of ['/peli/.env', '/peli/secret-token.txt', '/peli/data.bin', '/peli/linkki.html', '/peli/../ulkona.html', '/peli/%2e%2e/ulkona.html', '/peli/..%2fulkona.html', '/peli/src/../../ulkona.html', '/peli//etc/passwd', '/peli/puuttuu.html', '/muu/', '/peli/src/', '/peli/%00', '/peli/a%'])
    assert.equal(get(bad).status, 404, bad)
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.equal(get('/peli/', method).status, 405, method)
  assert.deepEqual([get('/peli/', 'HEAD').status, get('/peli/', 'HEAD').body.length], [200, 0])
  // A project without a front page says so and lists what it has, instead of an empty page.
  const bare = get('/toinen/src/')
  assert.equal(bare.status, 404)
  fs.rmSync(path.join(other, 'index.html'))
  fs.writeFileSync(path.join(other, 'README.md'), '# toinen\n')
  const empty = get('/toinen/')
  assert.deepEqual([empty.status, empty.type, /ei ole etusivua \(index\.html\)/.test(empty.body), /href="\/toinen\/README\.md"/.test(empty.body)], [200, 'text/html; charset=utf-8', true, true])
  // A worker's copy beside a project can be tried before its changes are saved: a folder with its
  // remembered start next to it. Other folders, links and the projects themselves are not copies.
  const work = path.join(home, 'peli-tyo-abc')
  fs.mkdirSync(work)
  fs.writeFileSync(path.join(work, 'index.html'), '<h1>ehdotus</h1>')
  fs.writeFileSync(work + '.fxtive-base.json', '{}')
  fs.mkdirSync(path.join(home, 'muu-kansio'))
  fs.writeFileSync(path.join(home, 'peli.fxtive-base.json'), '{}')
  fs.symlinkSync(work, path.join(home, 'linkki-tyo'))
  fs.writeFileSync(path.join(home, 'linkki-tyo.fxtive-base.json'), '{}')
  const found = copies(projects)
  assert.deepEqual(found.map((c) => [c.name, c.root, c.copy]), [['peli-tyo-abc', fs.realpathSync(work), true]])
  const all = [...projects, ...found]
  assert.equal(String(answer(all, 'GET', '/peli-tyo-abc/').body), '<h1>ehdotus</h1>')
  assert.match(answer(all, 'GET', '/').body, /Tallennettu tila.*href="\/peli\/".*Agentin työkopiot, ei vielä tallennettu.*href="\/peli-tyo-abc\/"/s)
  assert.doesNotMatch(answer(projects, 'GET', '/').body, /työkopiot/)
  // A project with nothing to show yet points straight at its own unsaved work, not at another project's.
  fs.rmSync(path.join(dir, 'index.html'))
  fs.mkdirSync(path.join(home, 'toinen-tyo-x'))
  fs.writeFileSync(path.join(home, 'toinen-tyo-x.fxtive-base.json'), '{}')
  const both = [...projects, ...copies(projects)]
  const nothing = answer(both, 'GET', '/peli/').body
  assert.match(nothing, /Avaa agentin tallentamaton työ.*href="\/peli-tyo-abc\/"/s)
  assert.doesNotMatch(nothing, /toinen-tyo-x/)
  assert.doesNotMatch(answer(projects, 'GET', '/peli/').body, /Avaa agentin/)
  // Every project and copy has a page of its files, also when it has a front page. A copy's page
  // marks what differs from the saved state of its project, and the front page links to both.
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Peli</title>')
  fs.writeFileSync(path.join(work, 'src-uusi.mjs'), 'export {}\n')
  fs.mkdirSync(path.join(work, 'src'))
  fs.writeFileSync(path.join(work, 'src/app.mjs'), 'export const a = 2\n')
  fs.writeFileSync(path.join(work, 'src/big.js'), fs.readFileSync(path.join(dir, 'src/big.js')))
  const seen = [...projects, ...copies(projects)]
  const files = answer(seen, 'GET', '/peli/?tiedostot')
  assert.deepEqual([files.status, files.type, /href="\/peli\/src\/app\.mjs">src\/app\.mjs<\/a><\/li>/.test(files.body), /href="\/peli\/">Avaa sivu/.test(files.body), /muuttunut|uusi/.test(files.body)], [200, 'text/html; charset=utf-8', true, true, false])
  const changed = answer(seen, 'GET', '/peli-tyo-abc/?tiedostot').body
  assert.match(changed, /src\/app\.mjs<\/a> · muuttunut/)
  assert.match(changed, /src-uusi\.mjs<\/a> · uusi/)
  assert.match(changed, /index\.html<\/a> · muuttunut/)
  assert.match(changed, /src\/big\.js<\/a><\/li>/)
  assert.match(changed, /Verrattu projektin peli tallennettuun tilaan: 3 tiedostoa poikkeaa/)
  assert.match(answer(seen, 'GET', '/').body, /href="\/peli\/\?tiedostot">tiedostot<\/a>.*href="\/peli-tyo-abc\/\?tiedostot">tiedostot<\/a>/s)
  assert.equal(answer(seen, 'GET', '/peli/src/app.mjs?tiedostot').type, 'text/javascript; charset=utf-8')
  assert.equal(answer(seen, 'GET', '/muu/?tiedostot').status, 404)
  // Only the address the person was given reaches it: another site cannot read the project through a renamed address.
  assert.deepEqual(
    ['127.0.0.1:4174', 'localhost:4174', 'kone.verkko.ts.net:8443', 'paha.example:4174', '127.0.0.1:9999', undefined, 'kone.verkko.ts.net'].map((h) => hostOk(h, 4174, 'https://kone.verkko.ts.net:8443')),
    [true, true, true, false, false, false, false],
  )
  assert.equal(hostOk('kone.verkko.ts.net:8443', 4174, undefined), false)
  // The settings name the port and optionally the one remote address.
  const read = (o) => readSettings(JSON.stringify({ projects: ['/p'], ...o }), { home: '/h', has: () => false })
  assert.deepEqual(read({ port: 4173, preview: { port: 4174, origin: 'https://kone.verkko.ts.net:8443' } }).preview, { port: 4174, origin: 'https://kone.verkko.ts.net:8443' })
  assert.deepEqual(read({ preview: { port: 4174 } }).preview, { port: 4174 })
  assert.equal(read({}).preview, undefined)
  // Asset limits are megabytes in the file and bytes for the engine. A partial choice keeps the other default.
  assert.deepEqual([read({ assets: { fileMb: 300, totalMb: 2000 } }).assets, read({ assets: { fileMb: 5 } }).assets, read({}).assets], [{ file: 300 * 1048576, total: 2000 * 1048576 }, { file: 5 * 1048576 }, undefined])
  for (const bad of [{ fileMb: 0 }, { fileMb: 1.5 }, { totalMb: '9' }, { muu: 1 }, 5]) assert.throws(() => read({ assets: bad }), /assets/, JSON.stringify(bad))
  for (const bad of [{ port: 80 }, { port: 4173 }, {}, { port: 4174, origin: 'http://x' }, { port: 4174, origin: 'https://x/polku' }, { port: 4174, muu: 1 }, 4174])
    assert.throws(() => read({ port: 4173, preview: bad }), /preview/, JSON.stringify(bad))
})
