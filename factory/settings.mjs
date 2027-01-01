// Pure: the settings file becomes the same start options a person could type, and the use of a
// subscription is counted from Fxtive's own calls. Nothing here reads a file, a clock or a network.
const fail = (msg) => {
  throw Error('Asetustiedosto: ' + msg)
}
const only = (o, keys, where) => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) fail(where + ' ei ole objekti')
  for (const k of Object.keys(o)) if (!keys.includes(k)) fail('tuntematon kenttä ' + where + '.' + k)
  return o
}
export const roleNames = ['chat', 'review', 'work']
const modelIds = ['manual', 'fable', 'claude', 'opus', 'codex', 'vm-fable', 'vm-claude', 'vm-codex']
// Which subscription a model spends. A model that is carried by hand spends none.
export const providerOf = (model) => (model === 'manual' ? null : model.endsWith('codex') ? 'codex' : 'claude')
// has(name) tells whether a provider's program is installed. Permissions to write, to run project
// code and to start an agent are never inferred: each is on only when the file says so.
export function readSettings(text, { home, has }) {
  let o
  try {
    o = JSON.parse(text)
  } catch {
    fail('JSON ei kelpaa')
  }
  only(o, ['projects', 'root', 'preview', 'assets', 'atlas', 'tailscale', 'port', 'origin', 'allow', 'models', 'roles', 'limits', 'onLimit', 'awake'], 'asetukset')
  const dirs = o.projects ?? []
  if (!Array.isArray(dirs) || !dirs.length || dirs.length > 12 || !dirs.every((d) => typeof d === 'string' && d && !d.startsWith('--')))
    fail('projects: anna 1–12 projektikansiota')
  // The one folder in which an interface may create a new project. Without it none is created.
  if (o.root !== undefined && !(typeof o.root === 'string' && o.root && !o.root.startsWith('--'))) fail('root: anna yksi kansio, johon uudet projektit luodaan')
  const expand = (d) => (d === '~' || d.startsWith('~/') ? home + d.slice(1) : d)
  // How large an asset file, and all the assets of one import, may be. Megabytes, the person's own choice.
  if (o.assets !== undefined) {
    only(o.assets, ['fileMb', 'totalMb'], 'assets')
    for (const k of ['fileMb', 'totalMb']) if (o.assets[k] !== undefined && !(Number.isInteger(o.assets[k]) && o.assets[k] >= 1 && o.assets[k] <= 65536)) fail('assets.' + k + ' on kokonaisluku 1–65536 (megatavua)')
  }
  // A second local port that serves the project files for trying them out in a browser, and
  // optionally the one remote address a private-network proxy gives it.
  if (o.preview !== undefined) {
    if (!o.preview || typeof o.preview !== 'object' || Array.isArray(o.preview)) fail('preview: anna { "port": PORTTI }')
    for (const k of Object.keys(o.preview)) if (!['port', 'origin'].includes(k)) fail('preview: tuntematon kenttä ' + k)
    const { port, origin } = o.preview
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === o.port) fail('preview.port: 1024–65535, eri kuin port')
    if (origin !== undefined && !(typeof origin === 'string' && /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(origin))) fail('preview.origin: https://NIMI[:PORTTI] ilman polkua')
  }
  // The person's own map program for looking at a project's view. One program file, named whole:
  // a project can never say which program is started on this machine.
  if (o.atlas !== undefined) {
    if (!o.atlas || typeof o.atlas !== 'object' || Array.isArray(o.atlas)) fail('atlas: anna { "path": "/polku/atlas.pyz" }')
    for (const k of Object.keys(o.atlas)) if (k !== 'path') fail('atlas: tuntematon kenttä ' + k)
    if (typeof o.atlas.path !== 'string' || !/^(~|)\/[^\0]*\.pyz$/.test(o.atlas.path) || o.atlas.path.includes('/--')) fail('atlas.path: anna ohjelmatiedoston atlas.pyz koko polku')
  }
  const flags = []
  if (o.port !== undefined) {
    if (!Number.isInteger(o.port) || o.port < 1024 || o.port > 65535) fail('port: 1024–65535')
    flags.push('--port=' + o.port)
  }
  if (o.origin !== undefined) {
    if (typeof o.origin !== 'string' || o.port === undefined) fail('origin vaatii myös portin')
    flags.push('--origin=' + o.origin)
  }
  const allow = only(o.allow ?? {}, ['edit', 'nodeTests', 'pythonTests', 'vm'], 'allow')
  for (const [key, flag] of [['edit', '--edit'], ['nodeTests', '--node-tests'], ['pythonTests', '--python-tests'], ['vm', '--vm']]) {
    if (allow[key] !== undefined && typeof allow[key] !== 'boolean') fail('allow.' + key + ' on true tai false')
    if (allow[key] === true) flags.push(flag)
  }
  // Without a word about models, the installed programs are offered. Every call is still confirmed.
  const models = only(o.models ?? { claude: has('claude'), codex: has('codex') }, ['claude', 'codex'], 'models')
  if (models.claude !== undefined && typeof models.claude !== 'boolean') fail('models.claude on true tai false')
  if (models.claude) flags.push('--claude')
  if (typeof models.codex === 'string') flags.push('--codex=' + models.codex)
  else if (models.codex === true) flags.push('--codex')
  else if (models.codex !== undefined && models.codex !== false) fail('models.codex on true, false tai MALLI[:TASO]')
  const roles = only(o.roles ?? {}, roleNames, 'roles')
  for (const [role, model] of Object.entries(roles)) if (!modelIds.includes(model)) fail('roles.' + role + ': tuntematon malli ' + model)
  const limits = only(o.limits ?? {}, ['claude', 'codex'], 'limits')
  for (const [name, l] of Object.entries(limits)) {
    only(l, ['calls', 'tokens', 'hours'], 'limits.' + name)
    for (const k of ['calls', 'tokens', 'hours'])
      if (l[k] !== undefined && !(Number.isInteger(l[k]) && l[k] >= 1 && l[k] <= 1e9)) fail('limits.' + name + '.' + k + ' on positiivinen kokonaisluku')
  }
  const onLimit = o.onLimit ?? 'tell'
  if (!['tell', 'switch'].includes(onLimit)) fail('onLimit on tell tai switch')
  if (o.awake !== undefined && typeof o.awake !== 'boolean') fail('awake on true tai false')
  // Whether the start may add private-network forwarding for the named addresses. Never on unasked.
  if (o.tailscale !== undefined && typeof o.tailscale !== 'boolean') fail('tailscale on true tai false')
  return {
    flags,
    dirs: dirs.map(expand),
    ...(o.root === undefined ? {} : { root: expand(o.root) }),
    ...(o.preview === undefined ? {} : { preview: { ...o.preview } }),
    ...(o.atlas === undefined ? {} : { atlas: { program: expand(o.atlas.path) } }),
    ...(o.assets === undefined ? {} : { assets: { ...(o.assets.fileMb ? { file: o.assets.fileMb * 1048576 } : {}), ...(o.assets.totalMb ? { total: o.assets.totalMb * 1048576 } : {}) } }),
    roles,
    limits,
    onLimit,
    awake: o.awake !== false,
    ...(o.tailscale === true ? { tailscale: true } : {}),
  }
}
// What Fxtive itself has spent of one subscription inside the rolling window. The provider's real
// limit is not readable from here, so the limit is the one the user wrote down, and a refusal by the
// provider counts as full until the window has passed.
export function usageState(entries, provider, limit, now) {
  const hours = limit?.hours ?? 5,
    from = now - hours * 3600000
  const mine = entries.filter((e) => e.provider === provider && e.at > from && e.at <= now)
  const done = mine.filter((e) => !e.limited && !e.probe)
  const calls = done.length,
    tokens = done.reduce((n, e) => n + (e.in || 0) + (e.out || 0), 0)
  const last = entries.findLast((e) => e.provider === provider && e.reported && e.at <= now)
  // What the provider says after its refusal replaces the refusal: the allowance may have been filled.
  const refusal = mine.findLast((e) => e.limited)
  // Later in the record, not later by the clock: two entries can share a millisecond.
  const hit = refusal && last && entries.lastIndexOf(last) > entries.lastIndexOf(refusal) ? undefined : refusal
  const share = Math.max(limit?.calls ? calls / limit.calls : 0, limit?.tokens ? tokens / limit.tokens : 0)
  // When the provider reports its own figures they are the truth as of that call. Other programs
  // spend the same subscription, so the real share can only be higher. A figure is dropped when
  // its window has ended.
  const live = (w) => (w && w.resets > now ? w : null)
  const five = live(last?.reported.five),
    week = live(last?.reported.week)
  const told = five || week ? { at: last.at, five: five ? five.used : null, week: week ? week.used : null } : null
  const denied = Boolean(five && !String(last.reported.status).startsWith('allowed'))
  const binding = [five, week].filter(Boolean).sort((a, b) => b.used - a.used)[0]
  const most = binding ? binding.used : 0
  const state = hit || denied || share >= 1 || most >= 1 ? 'over' : share >= 0.8 || most >= 0.8 ? 'near' : 'ok'
  const until = hit ? hit.at + hours * 3600000 : most >= 0.8 || denied ? binding.resets : mine.length ? mine[0].at + hours * 3600000 : null
  return {
    provider,
    calls,
    tokens,
    hours,
    limit: limit ? { calls: limit.calls, tokens: limit.tokens } : null,
    state,
    reported: told,
    refused: Boolean(hit),
    resets: state === 'ok' ? null : until,
  }
}
// A provider's own words for a spent allowance. Anything else is an ordinary failure.
export const isLimit = (message) => /usage limit|rate limit|quota|limit reached|too many requests|out of credits|credits? (?:are )?depleted|käyttöraja/i.test(String(message))

// The terminal starts from the same file. Anything typed as an option, or a folder that exists,
// means the command line decides as before. Otherwise the file gives the permissions and models,
// and a project is picked by its folder name, or without a name when the file has only one.
export function chatArgs(typed, settings, isDir) {
  const names = typed.filter((x) => !x.startsWith('--'))
  if (typed.some((x) => x.startsWith('--')) || names.length > 1 || (names.length === 1 && isDir(names[0]))) return { args: typed }
  if (!settings) throw Error('Anna projektikansio tai luo ~/.fxtive/config.json')
  const base = (d) => d.replace(/[\\/]+$/, '').split(/[\\/]/).pop()
  const hits = names.length ? settings.dirs.filter((d) => base(d) === names[0]) : settings.dirs
  if (hits.length !== 1) throw Error((names.length ? 'Projektia ' + names[0] + ' ei löydy asetuksista yksikäsitteisesti.' : 'Asetuksissa on useita projekteja.') + ' Valitse: ' + settings.dirs.map((d) => 'fxtive chat ' + base(d)).join(' · '))
  const flags = settings.flags.filter((x) => !x.startsWith('--port=') && !x.startsWith('--origin=')).map((x) => (x === '--claude' ? '--fable' : x))
  return { args: [...flags, hits[0]], model: settings.roles.chat }
}

// The settings text with one more project folder, everything else as it was. Pure.
export function addProject(text, dir, home) {
  const o = JSON.parse(text)
  const expand = (d) => (d === '~' || d.startsWith('~/') ? home + d.slice(1) : d)
  const list = Array.isArray(o.projects) ? o.projects : []
  if (list.some((d) => expand(d) === dir)) fail('projekti on jo asetuksissa: ' + dir)
  if (list.length >= 12) fail('projekteja on enintään 12. Poista asetuksista jokin ennen uutta.')
  return JSON.stringify({ ...o, projects: [...list, dir.startsWith(home + '/') ? '~' + dir.slice(home.length) : dir] }, null, 2) + '\n'
}

// The settings text without one project folder, everything else as it was. Pure.
export function removeProject(text, dir, home) {
  const o = JSON.parse(text)
  const expand = (d) => (d === '~' || d.startsWith('~/') ? home + d.slice(1) : d)
  const list = Array.isArray(o.projects) ? o.projects : []
  const rest = list.filter((d) => expand(d).replace(/\/+$/, '') !== dir)
  if (rest.length === list.length) fail('projekti ei ole asetuksissa: ' + dir)
  if (!rest.length) fail('asetusten viimeinen projekti jää paikalleen')
  return JSON.stringify({ ...o, projects: rest }, null, 2) + '\n'
}

// The settings a person gave by answering questions, merged over what the file already holds.
// Only a plain yes turns a permission on, and what was not asked (port, roles, limits) is kept.
export function buildSettings(prev = {}, a) {
  const yes = (v) => /^(k|kyllä|y|yes)$/i.test(String(v ?? '').trim())
  const projects = String(a.projects ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  const allow = { edit: yes(a.edit), nodeTests: yes(a.nodeTests), pythonTests: yes(a.pythonTests), vm: yes(a.vm) }
  const codex = String(a.codex ?? '').trim()
  const models = { claude: yes(a.claude), codex: !codex || /^(e|ei|n|no)$/i.test(codex) ? false : yes(codex) ? true : codex }
  return { ...prev, projects, allow, models }
}
