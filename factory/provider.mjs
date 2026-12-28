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
) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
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
    '-c',
    'web_search="disabled"',
    '-c',
    'approval_policy="never"',
    '--json',
    ...(choice ? ['--model', choice.model] : []),
    ...(choice?.effort ? ['--effort', choice.effort] : []),
    '-',
  ]
  const raw = await command('codex', args, prompt, dir, signal, 660000, 1000000)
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
    ensure(!['error', 'turn.failed'].includes(e.type), 'Codex-kutsu epäonnistui.')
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
    ensure(['fable', 'claude', 'opus'].includes(model))
    await auth(dir, signal)
    const args = [
      '-p',
      '--tools',
      '',
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--no-session-persistence',
      '--max-turns',
      '1',
      '--output-format',
      'json',
    ]
    // 'claude' names no model: Claude Code's own default answers, and the reply says which it was.
    if (model !== 'claude') args.push('--model', model)
    const raw = await command('claude', args, prompt, dir, signal, 660000, 500000)
    const r = JSON.parse(raw)
    ensure(
      !r.is_error && typeof r.result === 'string' && r.result.trim(),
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
    return { text: r.result, actual: Object.keys(r.modelUsage || {}).join(', '), usage }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
