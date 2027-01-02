import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flow, flowFor, flowLines, modeOf } from '../flow.mjs'

test('the description of how work moves is whole in every way of working: each step joins two states, every state is reached from a start, and no state but an end is a dead end', () => {
  assert.deepEqual([modeOf(), modeOf({ mode: 'review', push: true }), modeOf({ mode: 'direct', push: true })], ['review', 'review+push', 'direct'])
  for (const mode of flow.modes.map((m) => m.id)) {
    const f = flowFor(mode)
    const ids = new Set(f.nodes.map((n) => n.id))
    assert.equal(ids.size, f.nodes.length, mode)
    for (const e of f.edges) assert.ok(ids.has(e.from) && ids.has(e.to) && ['sinä', 'agentti', 'malli', 'Fxtive'].includes(e.by) && e.label, mode + ' ' + JSON.stringify(e))
    // Every state and every step has a name of its own: the stage and a letter, and for a step the state it leaves and a small letter.
    assert.equal(new Set(f.nodes.map((n) => n.code)).size, f.nodes.length, mode)
    assert.equal(new Set(f.edges.map((e) => e.code)).size, f.edges.length, mode)
    for (const e of f.edges) assert.equal(e.code, f.nodes.find((n) => n.id === e.from).code + '-' + e.letter, mode)
    // Reached from a start, and only an end has nothing leaving it.
    const seen = new Set(f.nodes.filter((n) => n.kind === 'start').map((n) => n.id))
    for (let grew = true; grew; ) {
      grew = false
      for (const e of f.edges) if (seen.has(e.from) && !seen.has(e.to)) grew = Boolean(seen.add(e.to))
    }
    assert.deepEqual(f.nodes.filter((n) => !seen.has(n.id)).map((n) => n.id), [], mode)
    assert.deepEqual(f.nodes.filter((n) => (n.kind === 'end') === f.edges.some((e) => e.from === n.id)).map((n) => n.id), [], mode)
    // For a picture: no two states share a place, and a step that passes layers on its way forward has its own row free in them.
    assert.equal(new Set(f.nodes.map((n) => n.layer + ':' + n.row)).size, f.nodes.length, mode)
    const spot = new Map(f.nodes.map((n) => [n.id, n]))
    assert.deepEqual(f.edges.filter((e) => f.nodes.some((n) => n.layer > spot.get(e.from).layer && n.layer < spot.get(e.to).layer && n.row === spot.get(e.from).row)).map((e) => e.code), [], mode)
    // Nothing goes back to a start except taking a task out of the queue and accepting a requirement.
    assert.deepEqual(f.edges.filter((e) => f.nodes.find((n) => n.id === e.to).kind === 'start').map((e) => e.from + '>' + e.to), ['proposal>requirement', 'queued>requirement'], mode)
  }
  // A pull request exists only where a push is allowed, and merging elsewhere only with it.
  const has = (mode, id) => flowFor(mode).nodes.some((n) => n.id === id)
  assert.deepEqual([has('review', 'pr'), has('direct', 'pr'), has('review+push', 'pr'), has('review', 'merged'), has('review+push', 'merged'), has('direct', 'saved')], [false, false, true, false, true, true])
  // As lines: the way of working first, each state with the numbered steps that leave it, the other ways last.
  const lines = flowLines(flowFor('review'))
  assert.deepEqual(lines.slice(0, 2), ['Työn kulku · työtapa: Katselmoitu', 'Oletus. Agentin ehdotus menee heti omalle haaralleen luettavaksi. Mitään ei lähde koneelta.'])
  // The three starts are the alternatives of stage one.
  assert.deepEqual(flowFor('review').nodes.filter((n) => n.kind === 'start').map((n) => n.code + ' ' + n.label), ['1A Kysymys tai pyyntö keskustelussa', '1B Uusi tarve omin sanoin', '1C Hyväksytty vaatimus ilman näyttöä'])
  const at = lines.indexOf('Tila 4B: Ehdotus odottaa katselmointia')
  assert.deepEqual(lines.slice(at + 2, at + 6), ['  a) sinä: Lähetä kommentit tai jatkopyyntö: uusi kierros korvaa ehdotuksen → 3A Agentti työssä', '  b) sinä: Katselmoi ja yhdistä päähaaraan: Fxtive ajaa testit ja tekee muutoksesta yhden commitin → 6A Yhdistetty päähaaraan', '  c) Fxtive: Testit puuttuvat tai eivät mene läpi → 5A Yhdistäminen pysähtyi', '  d) sinä: Hylkää muutos → 6B Hylätty'])
  assert.deepEqual(lines.slice(-3).map((l) => l.split(':')[0]), ['Muut työtavat', '  Katselmoitu ja push sallittu', '  Kokeileva'])
})
