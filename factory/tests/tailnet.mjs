import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wanted, plan } from '../tailnet.mjs'
import { readSettings } from '../settings.mjs'

test('the private-network forwarding for the named addresses is added at start, only inside the private network, and nothing that is there is replaced', () => {
  const status = { TCP: { 443: { HTTPS: true } }, Web: { 'kone.verkko.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:4173' } } } } }
  // What the settings ask for: each named address of this private network, with its local port.
  const want = wanted({ port: 4173, origin: 'https://kone.verkko.ts.net', preview: { port: 4174, origin: 'https://kone.verkko.ts.net:8443' } })
  assert.deepEqual(want, [{ https: 443, local: 4173 }, { https: 8443, local: 4174 }])
  assert.deepEqual(wanted({ port: 4173, origin: 'https://kone.verkko.ts.net:10000' }), [{ https: 10000, local: 4173 }])
  // Another proxy's address is not this program's to set up, and without an address there is nothing to do.
  assert.deepEqual(wanted({ port: 4173, origin: 'https://oma.example.com', preview: { port: 4174 } }), [])
  assert.deepEqual(wanted({}), [])
  // The one that is there already is left alone, the missing one is added, and only ever as "serve".
  const out = plan(status, want)
  assert.deepEqual(out, { run: [['serve', '--bg', '--https=8443', '4174']], notes: [] })
  assert.deepEqual(plan({}, want).run, [['serve', '--bg', '--https=443', '4173'], ['serve', '--bg', '--https=8443', '4174']])
  assert.deepEqual(plan(null, want).run.length, 2)
  for (const args of plan({}, want).run) assert.ok(args[0] === 'serve' && !args.some((x) => /funnel|reset|off/.test(x)), args.join(' '))
  // A port that already leads elsewhere is someone's own setup: it is told, never replaced.
  const taken = { Web: { 'kone.verkko.ts.net:8443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:9000' } } }, 'kone.verkko.ts.net:443': { Handlers: { '/': { Proxy: 'http://localhost:4173' } } } } }
  const kept = plan(taken, want)
  assert.deepEqual(kept.run, [])
  assert.match(kept.notes[0], /8443.*127\.0\.0\.1:9000.*ei muutettu/)
  assert.equal(kept.notes.length, 1)
  // A port in use for something other than a web address is not touched either.
  assert.deepEqual(plan({ TCP: { 8443: { TCPForward: '127.0.0.1:22' } }, Web: {} }, [{ https: 8443, local: 4174 }]).run, [])
  // Nothing is run unless the settings say so.
  const read = (o) => readSettings(JSON.stringify({ projects: ['/p'], ...o }), { home: '/h', has: () => false })
  assert.deepEqual([read({}).tailscale, read({ tailscale: false }).tailscale, read({ tailscale: true }).tailscale], [undefined, undefined, true])
  assert.throws(() => read({ tailscale: 'kyllä' }), /tailscale/)
})
