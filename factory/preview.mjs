// The preview: the files of a project as they are on disk, for trying the result in a browser.
// Read only, by name, and only what Fxtive itself reads or carries: no hidden or private file, no
// link, nothing outside the project. It is served from a port of its own, because the pages are
// the project's own code and must not share an address with the view that approves changes.
import fs from 'node:fs'
import path from 'node:path'
import { list, readAsset, textName, assetName } from './project.mjs'

const types = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', cjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon',
  glb: 'model/gltf-binary', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm',
}
const esc = (s) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const head = (title) => '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title>'
const none = { status: 404, type: 'text/plain; charset=utf-8', body: Buffer.from('Ei löydy.\n') }
/**
 * Work copies beside the projects: a real folder with its remembered start next to it. Each can be
 * tried like a project before its changes are saved.
 * @returns {{ name: string, root: string, copy: true }[]}
 */
export function copies(projects) {
  const out = new Map(),
    taken = new Set(projects.map((p) => p.root))
  for (const parent of new Set(projects.map((p) => path.dirname(p.root)))) {
    let names = []
    try {
      names = fs.readdirSync(parent)
    } catch {}
    for (const name of names) {
      const dir = path.join(parent, name),
        s = fs.lstatSync(dir, { throwIfNoEntry: false })
      if (s?.isDirectory() && !taken.has(dir) && fs.lstatSync(dir + '.fxtive-base.json', { throwIfNoEntry: false })?.isFile() && !projects.some((p) => p.name === name)) out.set(dir, { name, root: dir, copy: true })
    }
  }
  return [...out.values()].sort((a, b) => (a.name < b.name ? -1 : 1))
}
/** Only the local address and the one named remote address are answered. */
export function hostOk(host, port, origin) {
  if (typeof host !== 'string') return false
  return host === '127.0.0.1:' + port || host === 'localhost:' + port || (typeof origin === 'string' && 'https://' + host === origin)
}
/**
 * @param {{ name: string, root: string }[]} projects
 * @returns {{ status: number, type?: string, body: Buffer | string, location?: string }}
 */
export function answer(projects, method, url) {
  if (method !== 'GET' && method !== 'HEAD') return { status: 405, type: 'text/plain; charset=utf-8', body: Buffer.alloc(0) }
  const out = find(projects, url)
  return method === 'HEAD' ? { ...out, body: Buffer.alloc(0) } : out
}
// A page of the files of one project or copy. For a copy, what differs from the saved state of its project is marked.
function filesPage(projects, p, note = '') {
  const known = list(p)
  const names = [...known.files, ...known.assets].sort().slice(0, 500)
  const origin = p.copy ? projects.filter((q) => !q.copy && p.name.startsWith(q.name + '-')).sort((a, b) => b.name.length - a.name.length)[0] : undefined
  const bytes = (q, name) => {
    try {
      return readAsset(q, name, textName.test(name) ? textName : assetName).bytes
    } catch {
      return undefined
    }
  }
  let differs = 0
  const mark = (name) => {
    if (!origin) return ''
    const before = bytes(origin, name)
    if (before && bytes(p, name)?.equals(before)) return ''
    differs++
    return before ? ' · muuttunut' : ' · uusi'
  }
  const at = '/' + encodeURIComponent(p.name) + '/'
  const rows = names.map((f) => '<li><a href="' + at + f.split('/').map(encodeURIComponent).join('/') + '">' + esc(f) + '</a>' + mark(f) + '</li>').join('')
  const body =
    head(p.name + ' · tiedostot') +
    '<h1>' + esc(p.name) + '</h1>' +
    note +
    '<p><a href="' + at + '">Avaa sivu</a> · <a href="/">Esikatselun etusivu</a></p>' +
    (origin ? '<p>Verrattu projektin ' + esc(origin.name) + ' tallennettuun tilaan: ' + differs + (differs === 1 ? ' tiedosto poikkeaa.' : ' tiedostoa poikkeaa.') + '</p>' : '') +
    '<h2>' + (p.copy ? 'Työkopion tiedostot' : 'Tallennetut tiedostot') + '</h2><ul>' + rows + '</ul>'
  return { status: 200, type: types.html, body }
}
function find(projects, url) {
  const query = String(url).split('?')[1] || ''
  let parts
  try {
    parts = String(url).split('?')[0].split('/').slice(1).map(decodeURIComponent)
  } catch {
    return none
  }
  if (parts.length === 1 && parts[0] === '')
  {
    const row = (p) => '<li><a href="/' + encodeURIComponent(p.name) + '/">' + esc(p.name) + '</a> · <a href="/' + encodeURIComponent(p.name) + '/?tiedostot">tiedostot</a></li>'
    const saved = projects.filter((p) => !p.copy),
      open = projects.filter((p) => p.copy)
    return { status: 200, type: types.html, body: head('Esikatselu') + '<h1>Esikatselu</h1><h2>Tallennettu tila</h2><ul>' + saved.map(row).join('') + '</ul>' + (open.length ? '<h2>Agentin työkopiot, ei vielä tallennettu</h2><ul>' + open.map(row).join('') + '</ul>' : '') }
  }
  const p = projects.find((x) => x.name === parts[0])
  if (!p) return none
  if (parts.length === 1) return { status: 302, location: '/' + encodeURIComponent(p.name) + '/', body: Buffer.alloc(0) }
  const rest = parts.slice(1)
  if (rest.length === 1 && rest[0] === '' && query === 'tiedostot') return filesPage(projects, p)
  if (rest.at(-1) === '') rest[rest.length - 1] = 'index.html'
  // Each part is a plain name. A decoded slash, a dot folder or an empty part never reaches the disk.
  if (rest.some((x) => !x || x === '.' || x === '..' || /[\/\\\x00-\x1f]/.test(x))) return none
  const name = rest.join('/')
  const kind = textName.test(name) ? textName : assetName.test(name) ? assetName : undefined
  if (!kind) return none
  const known = list(p)
  // No front page: say so, point at this project's own unsaved work and list what there is.
  if (name === 'index.html' && !known.files.includes(name)) {
    const mine = p.copy ? [] : projects.filter((c) => c.copy && c.name.startsWith(p.name + '-'))
    const note = '<p>Tässä kansiossa ei ole etusivua (index.html)' + (p.copy ? '.' : ', tai muutoksia ei ole vielä tallennettu.') + '</p>' + (mine.length ? '<h2>Avaa agentin tallentamaton työ</h2><ul>' + mine.map((c) => '<li><a href="/' + encodeURIComponent(c.name) + '/">' + esc(c.name) + '</a></li>').join('') + '</ul>' : '')
    return filesPage(projects, p, note)
  }
  if (!(kind === textName ? known.files : known.assets).includes(name)) return none
  try {
    return { status: 200, type: types[name.split('.').pop().toLowerCase()] || 'text/plain; charset=utf-8', body: readAsset(p, name, kind).bytes }
  } catch {
    return none
  }
}
