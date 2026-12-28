import { spawn } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensure } from './project.mjs'
export function command(
  bin,
  args,
  input = '',
  cwd = tmpdir(),
  signal,
  ms = 660000,
  limit = 128000,
  allowError = false,
  includeStderr = false,
  env,
) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
      ...(env ? { env: { ...process.env, ...env } } : {}),
      signal,
      timeout: ms,
      stdio: ['pipe', 'pipe', includeStderr ? 'pipe' : 'ignore'],
    })
    let size = 0,
      chunks = []
    child.on('error', (e) =>
      reject(
        Error(
          e.code === 'ENOENT'
            ? bin + ' puuttuu PATHista.'
            : 'Ajo keskeytyi. Tarkista tila ennen uusintaa.',
        ),
      ),
    )
    for (const pipe of [child.stdout, child.stderr].filter(Boolean))
      pipe.on('data', (b) => {
        size += b.length
        if (size > limit) child.kill()
        else chunks.push(b)
      })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    child.on('close', (code) => {
      if (size > limit) return reject(Error('Vastaus ylitti kokorajan.'))
      if (code !== 0 && !(allowError && code === 1 && size))
        return reject(
          Error('Kutsu epäonnistui. Tarkista kirjautuminen, käyttörajat ja mallin saatavuus.'),
        )
      resolve(Buffer.concat(chunks).toString().trim())
    })
  })
}
export async function auth(dir, signal) {
  ensure(
    !process.env.FX_AUTH_OVERRIDE,
    'Poista API-, välityspalvelin- ja CLAUDE_CONFIG_DIR-ylikirjoitukset ja käynnistä uudelleen. Toisen asetuskansion saa valita vain FX_CLAUDE_CONFIG_DIR-asetuksella.',
  )
  const named = process.env.FX_CLAUDE_CONFIG_DIR
  let status
  try {
    status = JSON.parse(await command('claude', ['auth', 'status'], '', dir, signal, 20000))
  } catch {
    throw Error(
      'Claude Code ei vastaa kirjautuneena. Tarkista terminaalissa claude auth status ja tarvittaessa claude auth login.',
    )
  }
  ensure(
    status.loggedIn === true && status.authMethod === 'claude.ai',
    'Tarvitaan Claude.ai-kirjautuminen. Aja claude auth login.',
  )
  const org = typeof status.orgName === 'string' ? status.orgName.trim().slice(0, 80) : ''
  const plan =
    typeof status.subscriptionType === 'string' ? status.subscriptionType.slice(0, 40) : ''
  if (named) {
    ensure(
      sameDir(status.configDirectory, named),
      'Claude Code ei käyttänyt valittua asetuskansiota. Kutsu estetty. Tarkista FX_CLAUDE_CONFIG_DIR.',
    )
    ensure(
      org,
      'Valitun asetuskansion organisaatiota ei voitu lukea. Kutsu estetty. Tarkista claude auth status.',
    )
  }
  const label = [org || 'Claude.ai-oletuskirjautuminen', plan, named && 'asetuskansio ' + named]
    .filter(Boolean)
    .join(' · ')
  return { org, plan, dir: named || '', label }
}
function sameDir(a, b) {
  try {
    return typeof a === 'string' && realpathSync(a) === realpathSync(b)
  } catch {
    return false
  }
}
// --codex or --codex=MODEL[:EFFORT]. The value becomes two arguments of another program, so it
// is a plain name and nothing else. Which names exist is the provider's business, not ours.
export function codexChoice(flags) {
  const flag = flags.find((x) => x === '--codex' || x.startsWith('--codex='))
  if (!flag || flag === '--codex') return undefined
  const m = /^--codex=([a-z0-9][a-z0-9.-]{0,60})(?::([a-z]{2,12}))?$/.exec(flag)
  ensure(m, 'Anna Codexin malli muodossa --codex=MALLI tai --codex=MALLI:TASO')
  return { model: m[1], effort: m[2] }
}
// Codex answers a question about its limits through its own local server, without a model call.
// The interface is marked experimental by its maker, so silence or an unknown shape is no figure.
export function codexLimits(ms = 8000) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn('codex', ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] })
    } catch {
      return resolve(undefined)
    }
    let buf = '',
      size = 0
    const end = (value) => {
      clearTimeout(timer)
      child.kill()
      resolve(value)
    }
    const timer = setTimeout(() => end(undefined), ms)
    const send = (o) => child.stdin.write(JSON.stringify(o) + '\n')
    child.on('error', () => end(undefined))
    child.stdin.on('error', () => {})
    child.stdout.on('data', (b) => {
      size += b.length
      if (size > 200000) return end(undefined)
      buf += b
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        let m
        try {
          m = JSON.parse(buf.slice(0, i))
        } catch {}
        buf = buf.slice(i + 1)
        if (m?.id === 1) {
          send({ method: 'initialized' })
          send({ id: 2, method: 'account/rateLimits/read' })
        }
        if (m?.id === 2) {
          const r = m.result?.rateLimits
          const part = (x) =>
            Number.isFinite(x?.usedPercent) && Number.isFinite(x?.resetsAt) ? { used: x.usedPercent / 100, resets: x.resetsAt * 1000 } : undefined
          const five = part(r?.primary),
            week = part(r?.secondary)
          return end(five || week ? { status: m.result.ordinaryUsageAllowed === false || r.rateLimitReachedType ? 'rejected' : 'allowed', five, week } : undefined)
        }
      }
    })
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'fxtive', title: 'Fxtive', version: '0.12.0' } } })
  })
}
async function codex(prompt, dir, signal, choice) {
  ensure(
    !process.env.FX_CODEX_OVERRIDE,
    'Poista Codexin tunnus-, kotikansio- ja API-ylikirjoitukset ja käynnistä uudelleen.',
  )
  let login
  try {
    login = await command('codex', ['login', 'status'], '', dir, signal, 15000, 6000, false, true)
  } catch {
    throw Error('Tarkista Codex CLI ja codex login status.')
  }
  ensure(
    /^Logged in using ChatGPT(?:\s|$)/i.test(login),
    'Codex tarvitsee ChatGPT-kirjautumisen. Tarkista codex login status.',
  )
  const args = [
    'exec',
    '--ephemeral',
    '--ignore-user-config',
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--disable',
    'shell_tool',
    '--web-search',
    'disabled',
    '-c',
    'approval_policy="never"',
    '--json',
    ...(choice ? ['--model', choice.model] : []),
    ...(choice?.effort ? ['--effort', choice.effort] : []),
    '-',
  ]
  // A refusal comes as an event and a failing exit. Its words are kept: they tell a spent allowance from a fault.
  const raw = await command('codex', args, prompt, dir, signal, 660000, 1000000, true)
  let text,
    usage,
    complete = false
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let e
    try {
      e = JSON.parse(line)
    } catch {
      throw Error('Codexin vastausmuoto ei kelpaa.')
    }
    ensure(
      !['error', 'turn.failed'].includes(e.type),
      'Codex-kutsu epäonnistui' + (typeof (e.message ?? e.error?.message) === 'string' ? ': ' + (e.message ?? e.error.message).slice(0, 300) : '.'),
    )
    if (e.type === 'item.completed' && e.item?.type === 'agent_message') text = e.item.text
    if (e.type === 'turn.completed') {
      complete = true
      const u = e.usage
      if (Number.isSafeInteger(u?.input_tokens) && Number.isSafeInteger(u?.output_tokens))
        usage = { input: u.input_tokens, output: u.output_tokens, read: u.cached_input_tokens }
    }
  }
  ensure(
    complete && typeof text === 'string' && text.trim() && text.length <= 100000,
    'Codex ei palauttanut valmista vastausta.',
  )
  return { text, usage, actual: 'Codex CLI' + (choice ? ' · ' + choice.model + (choice.effort ? ' · ' + choice.effort : '') : ' · Codexin oletusmalli') }
}
// Multi-step work happens only inside the VM. The host hands over a plain copy and reads it back.
export async function work(engine, prompt, dir, { turns, minutes }, signal) {
  const cwd = mkdtempSync(join(tmpdir(), 'fx-call-'))
  try {
    const args = ['_factory-work', engine, dir, String(turns), String(minutes)]
    const raw = await command(process.env.FX_BIN, args, prompt, cwd, signal, (minutes + 4) * 60000)
    const r = JSON.parse(raw)
    ensure(
      typeof r?.ok === 'boolean' && typeof r.summary === 'string',
      'Virtuaalikoneen vastaus ei kelpaa.',
    )
    return r
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
export async function invoke(model, prompt, signal, choice) {
  const dir = mkdtempSync(join(tmpdir(), 'fx-call-'))
  try {
    if (model === 'codex') return await codex(prompt, dir, signal, choice)
    if (model.startsWith('vm-'))
      return {
        text: await command(
          process.env.FX_BIN,
          ['_factory-vm', model.slice(3)],
          prompt,
          dir,
          signal,
          900000,
        ),
      }
    ensure(['fable', 'claude', 'opus', 'web'].includes(model))
    await auth(dir, signal)
    // The web searcher is the one call with tools: web search and page reading only, on the small
    // model, for a few turns. It runs in an empty folder and is given the brief alone.
    const web = model === 'web'
    // Pages are read as well as found. A page may not send the searcher to this machine or its network.
    const local = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '169.254.169.254', '*.local', '*.internal', '*.lan', '*.ts.net'].map((d) => 'WebFetch(domain:' + d + ')').join(',')
    const single = [
      '--max-turns',
      '1',
    ]
    const args = [
      '-p',
      '--tools',
      web ? 'WebSearch,WebFetch' : '',
      ...(web ? ['--allowedTools', 'WebSearch,WebFetch', '--disallowedTools', local] : []),
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--no-session-persistence',
      ...(web ? ['--max-turns', '12'] : single),
      '--output-format',
      'stream-json',
      '--verbose',
    ]
    // 'claude' names no model: Claude Code's own default answers, and the reply says which it was.
    if (model !== 'claude') args.push('--model', web ? 'haiku' : model)
    // The searcher's own cap on searches, beside the cap on turns: one turn may hold several.
    const raw = await command('claude', args, prompt, dir, signal, 660000, 500000, true, false, web ? { CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION: '12' } : undefined)
    // The stream ends with the result. On the way the program tells how much of the subscription
    // is spent and when it frees; an older program prints the result alone.
    let r, limits
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      const e = JSON.parse(line)
      if (e.type === 'result' || (e.type === undefined && 'result' in e)) r = e
      const w = e.type === 'rate_limit_event' && e.rate_limit_info?.unifiedWindows
      const part = (x) =>
        Number.isFinite(x?.utilization) && Number.isFinite(x?.resetsAt) ? { used: x.utilization, resets: x.resetsAt * 1000 } : undefined
      if (w && (part(w.five_hour) || part(w.seven_day)))
        limits = { status: String(e.rate_limit_info.status), five: part(w.five_hour), week: part(w.seven_day) }
    }
    ensure(!r?.is_error || typeof r.result !== 'string', 'Claude-kutsu epäonnistui: ' + String(r?.result).slice(0, 300))
    ensure(
      r && !r.is_error && typeof r.result === 'string' && r.result.trim(),
      'Claude ei palauttanut valmista vastausta.',
    )
    const u = r.usage
    const usage =
      Number.isSafeInteger(u?.input_tokens) && Number.isSafeInteger(u?.output_tokens)
        ? {
            input: u.input_tokens,
            output: u.output_tokens,
            read: u.cache_read_input_tokens,
            created: u.cache_creation_input_tokens,
          }
        : undefined
    return { text: r.result, actual: Object.keys(r.modelUsage || {}).join(', '), usage, limits }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
