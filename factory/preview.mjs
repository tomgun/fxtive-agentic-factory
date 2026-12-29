// The preview: the files of a project as they are on disk, for trying the result in a browser.
// Read only, by name, and only what Fxtive itself reads or carries: no hidden or private file, no
// link, nothing outside the project. It is served from a port of its own, because the pages are
// the project's own code and must not share an address with the view that approves changes.
import { list, readAsset, textName, assetName } from './project.mjs'

const types = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', cjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon',
  glb: 'model/gltf-binary', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm',
}
const esc = (s) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const none = { status: 404, type: 'text/plain; charset=utf-8', body: Buffer.from('Ei löydy.\n') }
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
function find(projects, url) {
  let parts
  try {
    parts = String(url).split('?')[0].split('/').slice(1).map(decodeURIComponent)
  } catch {
    return none
  }
  if (parts.length === 1 && parts[0] === '')
    return { status: 200, type: types.html, body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Esikatselu</title><h1>Esikatselu</h1><ul>' + projects.map((p) => '<li><a href="/' + encodeURIComponent(p.name) + '/">' + esc(p.name) + '</a></li>').join('') + '</ul>' }
  const p = projects.find((x) => x.name === parts[0])
  if (!p) return none
  if (parts.length === 1) return { status: 302, location: '/' + encodeURIComponent(p.name) + '/', body: Buffer.alloc(0) }
  const rest = parts.slice(1)
  if (rest.at(-1) === '') rest[rest.length - 1] = 'index.html'
  // Each part is a plain name. A decoded slash, a dot folder or an empty part never reaches the disk.
  if (rest.some((x) => !x || x === '.' || x === '..' || /[\/\\\x00-\x1f]/.test(x))) return none
  const name = rest.join('/')
  const kind = textName.test(name) ? textName : assetName.test(name) ? assetName : undefined
  if (!kind) return none
  const known = list(p)
  if (!(kind === textName ? known.files : known.assets).includes(name)) return none
  try {
    return { status: 200, type: types[name.split('.').pop().toLowerCase()] || 'text/plain; charset=utf-8', body: readAsset(p, name, kind).bytes }
  } catch {
    return none
  }
}
