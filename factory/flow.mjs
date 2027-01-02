// How work moves from where it starts to where it ends: every state a piece of work can be in, and
// every step between them with who takes it. One description for every interface and for the help
// view. Pure data and pure functions: nothing here starts, saves or decides anything.
// layer and row say where a state stands in a picture: layers run from the starts to the ends, and a
// row is kept free in the layers a step passes, so that no line has to cross a state.
const node = (id, layer, row, kind, label, note) => ({ id, layer, row, kind, label, note })
const step = (from, to, by, label, only) => ({ from, to, by, label, ...(only ? { only } : {}) })
export const flow = {
  nodes: [
    node('ask', 0, 0, 'start', 'Kysymys tai pyyntö keskustelussa', 'Kirjoitat omin sanoin. Vaatimusta ei tarvitse olla.'),
    node('idea', 0, 1, 'start', 'Uusi tarve omin sanoin', 'Malli kirjoittaa siitä vaatimusehdotuksen. Koodiin ei kosketa.'),
    node('requirement', 0, 3, 'start', 'Hyväksytty vaatimus ilman näyttöä', 'Työtaulun sarake Aloittamatta.'),
    node('proposal', 1, 1, 'state', 'Vaatimusehdotus odottaa sinua', 'Hyväksy, pyydä parempi tai jätä odottamaan.'),
    node('queued', 1, 2, 'state', 'Tehtävä jonossa', 'Oma keskustelunsa, jossa on vaatimuksen kriteerit. Mitään ei vielä ajeta.'),
    node('running', 2, 1, 'state', 'Agentti työssä', 'Virtuaalikoneessa, projektin kopiossa. Projektin kansioon ei kosketa.'),
    node('answer', 3, 0, 'end', 'Vastaus, ei muutosta', 'Kysymykseen vastattiin. Kopio poistetaan.'),
    node('review', 3, 1, 'state', 'Ehdotus odottaa katselmointia', 'Agentin kuvaus ja tiedostojen rivierot. Katselmoidussa työtavassa ehdotus on myös omalla haarallaan.'),
    node('interrupted', 3, 2, 'state', 'Työ keskeytyi', 'Vuoro- tai aikaraja, virhe tai Fxtiven uudelleenkäynnistys. Työtä ei uusita itsestään.'),
    node('stopped', 4, 2, 'state', 'Yhdistäminen pysähtyi', 'Projektissa ei ole ajettavaa testiä, tai testit eivät mene läpi. Mitään ei yhdistetty.'),
    node('pr', 4, 0, 'state', 'Pull request auki', 'Sama ehdotus GitHubissa. Hyväksy joko siellä tai Fxtivessä, ei molemmissa.'),
    node('saved', 5, 1, 'end', 'Yhdistetty päähaaraan', 'Yksi commit. Testit linkitetään ja tehtävä suljetaan, jos näyttö riittää.'),
    node('merged', 5, 0, 'end', 'Yhdistetty muualla', 'Muutos on jo projektissa, esimerkiksi yhdistetyn pull requestin kautta.'),
    node('discarded', 5, 2, 'end', 'Hylätty', 'Ehdotus suljettu yhdistämättä. Keskustelu jää, ellei sitä arkistoida.'),
  ],
  edges: [
    step('ask', 'running', 'sinä', 'Lähetä viesti tekijälle'),
    step('idea', 'proposal', 'malli', 'Kirjoittaa vaatimusehdotuksen'),
    step('proposal', 'requirement', 'sinä', 'Hyväksy ehdotus'),
    step('requirement', 'queued', 'sinä', 'Siirrä jonoon työtaulussa'),
    step('requirement', 'running', 'sinä', 'Anna vaatimus tekijälle keskustelussa'),
    step('queued', 'running', 'sinä', 'Käynnistä jono: tehtävät annetaan yksi kerrallaan'),
    step('queued', 'requirement', 'sinä', 'Poista jonosta'),
    step('running', 'answer', 'agentti', 'Vastaa muuttamatta tiedostoja'),
    step('running', 'review', 'agentti', 'Palauttaa muutoksen ja kuvauksen siitä'),
    step('running', 'interrupted', 'Fxtive', 'Raja täyttyi, virhe tai uudelleenkäynnistys'),
    step('interrupted', 'running', 'sinä', 'Jatka tai pyydä uudelleen'),
    step('review', 'running', 'sinä', 'Lähetä kommentit tai jatkopyyntö: uusi kierros korvaa ehdotuksen'),
    step('review', 'pr', 'Fxtive', 'Ajaa testit ja niiden mentyä läpi pushaa haaran ja avaa pull requestin', 'push'),
    step('review', 'saved', 'sinä', 'Katselmoi ja yhdistä päähaaraan: Fxtive ajaa testit ja tekee muutoksesta yhden commitin'),
    step('review', 'stopped', 'Fxtive', 'Testit puuttuvat tai eivät mene läpi'),
    step('review', 'discarded', 'sinä', 'Hylkää muutos'),
    step('stopped', 'running', 'sinä', 'Pyydä agentilta testi tai korjaus'),
    step('stopped', 'discarded', 'sinä', 'Hylkää muutos'),
    step('pr', 'running', 'sinä', 'Lähetä kommentit: uusi kierros päivittää pull requestin', 'push'),
    step('pr', 'saved', 'sinä', 'Katselmoi ja yhdistä päähaaraan Fxtivessä: pull request suljetaan', 'push'),
    step('pr', 'merged', 'sinä', 'Yhdistä GitHubissa ja valitse Hae etärepon muutokset', 'push'),
    step('pr', 'discarded', 'sinä', 'Hylkää muutos: pull requestin voi sulkea samalla', 'push'),
  ],
  // The ways of working a project can be in. They change which steps exist, not what a step checks.
  modes: [
    { id: 'review', name: 'Katselmoitu', text: 'Oletus. Agentin ehdotus menee heti omalle haaralleen luettavaksi. Mitään ei lähde koneelta.' },
    { id: 'review+push', name: 'Katselmoitu ja push sallittu', text: 'Kun ehdotuksen testit menevät läpi, haara pushataan ja sille avataan pull request. Muut vaiheet ovat samat.' },
    { id: 'direct', name: 'Kokeileva', text: 'Haaraa ei tehdä: muutos yhdistetään suoraan päähaaraan. Testit ajetaan silti ennen sitä, joten tämä säästää haaran ja pull requestin, ei tarkistusta.' },
  ],
}
// The way of working a project is in, as one of the modes above.
export const modeOf = (policy = {}) => (policy.mode === 'direct' ? 'direct' : policy.push ? 'review+push' : 'review')
// The steps that exist in one way of working, numbered as every interface shows them.
export function flowFor(mode) {
  const steps = flow.edges.filter((e) => !e.only || mode === 'review+push')
  const used = new Set(steps.flatMap((e) => [e.from, e.to]))
  // A state is named by its stage and a letter: the states of one stage are alternatives, so 1A, 1B
  // and 1C are the three places work can start from. A step is named by the state it leaves and a
  // small letter, so 4B-a and 4B-b are two things that can happen next from state 4B.
  const nodes = flow.nodes.filter((n) => used.has(n.id)).map((n, i, all) => ({ ...n, code: n.layer + 1 + 'ABCDEFGH'[all.filter((o) => o.layer === n.layer && o.row < n.row).length] }))
  const code = new Map(nodes.map((n) => [n.id, n.code]))
  const edges = steps.map((e) => ({ ...e, letter: 'abcdefgh'[steps.filter((o) => o.from === e.from).indexOf(e)] })).map((e) => ({ ...e, code: code.get(e.from) + '-' + e.letter }))
  return { mode, nodes, edges, modes: flow.modes }
}
// The same as lines for an interface that only prints: each state, then the steps that leave it.
export function flowLines(f) {
  const name = new Map(f.nodes.map((n) => [n.id, n.code + ' ' + n.label]))
  const kind = { start: 'Lähtökohta', state: 'Tila', end: 'Loppu' }
  const now = f.modes.find((m) => m.id === f.mode)
  return [
    'Työn kulku · työtapa: ' + now.name,
    now.text,
    ...f.nodes.flatMap((n) => ['', kind[n.kind] + ' ' + n.code + ': ' + n.label, '  ' + n.note, ...f.edges.filter((e) => e.from === n.id).map((e) => '  ' + e.letter + ') ' + e.by + ': ' + e.label + ' → ' + name.get(e.to))]),
    '',
    'Muut työtavat:',
    ...f.modes.filter((m) => m.id !== f.mode).map((m) => '  ' + m.name + ': ' + m.text),
  ]
}
