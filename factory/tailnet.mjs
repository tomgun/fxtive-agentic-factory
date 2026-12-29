// Private-network forwarding for the addresses the settings name. Pure: what is wanted, and which
// fixed commands would add what is missing. The server runs them only when the settings say so.
// Only "serve" is ever planned, which stays inside the private network; nothing is made public,
// and a forwarding that is already there is never replaced or removed.

/** The https ports of this private network that the settings name, each with its local port. */
export function wanted(settings) {
  const out = []
  const add = (origin, local) => {
    const m = /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.ts\.net(?::(\d{1,5}))?$/.exec(origin || '')
    if (m && Number.isInteger(local)) out.push({ https: Number(m[2] || 443), local })
  }
  add(settings.origin, settings.port)
  add(settings.preview?.origin, settings.preview?.port)
  return out
}
/**
 * @param {any} status what `tailscale serve status --json` printed, parsed, or null
 * @param {{ https: number, local: number }[]} want
 * @returns {{ run: string[][], notes: string[] }}
 */
export function plan(status, want) {
  const run = [],
    notes = []
  for (const { https, local } of want) {
    const web = Object.entries(status?.Web || {}).find(([host]) => host.endsWith(':' + https))
    const to = web?.[1]?.Handlers?.['/']?.Proxy
    const other = status?.TCP?.[https] && !status.TCP[https].HTTPS
    if (to === 'http://127.0.0.1:' + local || to === 'http://localhost:' + local) continue
    if (web || other) notes.push('Tailscale: portti ' + https + ' johtaa jo muualle (' + (to || 'muu välitys') + '), sitä ei muutettu. Esikatselu tai näkymä ei näy etänä tästä portista.')
    else run.push(['serve', '--bg', '--https=' + https, String(local)])
  }
  return { run, notes }
}
