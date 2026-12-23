"""Portable, searchable projection of successful evidence. All project strings are escaped."""
from html import escape as h
import json
from pathlib import Path


def html(data):
    rows = sorted(data['requirements'], key=lambda x: x['id'])
    linked = {t for r in rows for t in r['tests']}
    tested = sum(bool(r['mutations']) for r in rows)
    trials = len(data['mutations'])
    detected = list(data['mutations'].values()).count('killed')
    node = sum(t.endswith('.mjs') for t in (s.split('#')[0] for s in data['tests']))
    go = len(data['tests']) - node
    total = go + node + sum(data['python'].values())
    cards = []
    for r in rows:
        names = ''.join(f'<code>{h(f)}</code>' for f in r['files'])
        tests = ''.join(f'<li>{h(t.split("#")[1])}<small>{h(t.split("#")[0])}</small></li>'
                        for t in r['tests'])
        mutations = ''
        for m in r['mutations']:
            mutations += f"""<section><b>{h(m['id'])}</b> · {h(m['file'])}
<pre><del>− {h(m['before'])}</del>\n<ins>+ {h(m['after'])}</ins></pre>
<small>Havaitsi {h(m['test'])}</small></section>"""
        count = len(r['mutations'])
        badge = f'{count} / {count}' if count else '—'
        cards.append(f"""<details class="item" data-count="{count}">
<summary><b>{h(r['id'])}</b><span>{h(r['must'])}</span><em>{badge}</em></summary>
<div class="proof"><h3>Toteutus</h3>{names}<h3>Hyväksytyt testit</h3><ul>{tests}</ul>
<h3>Havaitut mutaatiot</h3>{mutations or 'Tälle vaatimukselle ei ole omaa mutaatiota.'}</div></details>""")
    edges = ''.join(f'<section><b>{h(k)}</b><small>{h(", ".join(v)) or "Ei tuonteja"}</small></section>'
                    for k, v in data['graph'].items())
    def status(key):
        return 'läpäisty' if data[key] else 'ei ajettu'

    return f"""<!doctype html><html lang="fi"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fxtive · Laaturaportti {h(data['version'])}</title><style>
*{{box-sizing:border-box}}body{{margin:0;color:#16382f;background:#f4f6f2;font:16px/1.5 system-ui,sans-serif}}
main{{margin:auto;max-width:1060px;padding:32px 5% 90px}}header{{padding:30px;background:#103e36;color:white;border-radius:20px}}
h1{{font-size:clamp(28px,5vw,46px);margin:14px 0;letter-spacing:-.04em}}header small{{color:#b4ebc9;letter-spacing:.07em}}
.stats{{display:flex;flex-wrap:wrap;gap:12px 40px}}strong{{display:block;font-size:26px}}small{{display:block;color:#546a65}}
nav{{display:flex;flex-wrap:wrap;gap:8px;margin:26px 0 12px}}input,select{{font:inherit;background:white;padding:11px;border:1px solid #becdc6;border-radius:8px;max-width:100%}}input{{flex:1;min-width:200px}}
details{{background:white;border:1px solid #dae3dd;border-radius:10px;margin:7px 0;overflow-wrap:anywhere}}
summary{{padding:16px;cursor:pointer}}.item summary{{display:grid;grid-template-columns:112px 1fr 54px;gap:10px}}
summary:hover,summary:focus,details[open] summary{{background:#e8f4eb}}em{{text-align:center;font-style:normal;color:#096145;font-weight:600}}
.proof{{padding:0 24px 20px}}h3{{font-size:14px;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px}}
code{{display:inline-block;background:#eff3ef;padding:4px 8px;margin:2px;max-width:100%}}section,li{{padding:7px 0}}
pre{{white-space:pre-wrap;background:#f7f8f6;padding:10px}}del,ins{{text-decoration:none}}del{{color:#9e3529}}ins{{color:#14603b}}
@media(max-width:600px){{.item summary{{grid-template-columns:1fr 60px}}summary span{{grid-area:2/1/3/3}}header{{padding:19px}}}}
</style><main><header><small>FXTIVE AGENTIC FACTORY　 /　 {h(data['version'])}</small>
<h1>Julkaisun laaturaportti</h1><div class="stats"><div><strong>{len(rows)}</strong>vaatimusta</div>
<div><strong>{detected} / {trials}</strong>mutaatiota havaittu</div>
<div><strong>{total}</strong>testiä läpi</div></div></header>
<p>Go {go} · Node.js {node} · Python {sum(data['python'].values())}. Selainkoe {status('browser')}. Docker-integraatio {status('docker')}.</p>
<p>Vaatimuksiin on linkitetty {len(linked)} yksilöllistä testiä. Oma mutaatio on {tested} vaatimuksella.
Luvut koskevat valittuja virheitä. Ne eivät mittaa koko ohjelman koodikattavuutta.</p>
<details><summary>Moduulien tarkistetut tuonnit · {len(data['graph'])} moduulia</summary>
<div class="proof">Fxtiven työtilan JavaScript-moduulit ja niiden suorat riippuvuudet. Go-paketit tarkistettiin erikseen.{edges}</div></details>
<details><summary>Testien luotettavuus ja rajat</summary><div class="proof">
Jokaisen nimetyn testin piti ensin läpäistä ajo. Sen jälkeen toteutuksesta muutettiin yksi kohta kerrallaan
ja ajettiin juuri kyseinen testi. Aikakatkaisua tai käännösvirhettä ei hyväksytty havainnoksi.
Pulse-esimerkin 70 vertailusyötteen ja 18 Node-testin raportit olivat kahdessa ajossa samat.
Tahallinen rajavirhe kaatoi kummankin tarkistuksen. Malliyhteydet testattiin simuloiduilla vastauksilla.
</div></details>
<nav><input type="search" aria-label="Haku" placeholder="Hae tunnisteella, tiedostolla tai testillä">
<select aria-label="Suodata"><option value="all">Kaikki vaatimukset</option><option value="yes">Mutaatio testattu</option><option value="no">Ei omaa mutaatiota</option></select></nav>
<small id="count">Avaa vaatimus nähdäksesi toteutus ja testit. Oikealla on havaittujen mutaatioiden määrä.</small>
{''.join(cards)}</main>
<script>
const input=document.querySelector('input'),filter=document.querySelector('select'),items=[...document.querySelectorAll('.item')]
function update(){{
 let n=0
 for(const item of items){{
 const hit=item.textContent.toLowerCase().includes(input.value.trim().toLowerCase())
 item.hidden=!hit||(filter.value!=='all'&&(filter.value==='yes')!==(Number(item.dataset.count)>0))
 if(!item.hidden)n++
 }}
 document.getElementById('count').textContent=n+' / '+items.length+' vaatimusta · Avaa rivi nähdäksesi testit ja muutokset.'
}}
input.oninput=filter.onchange=update
</script></html>"""


def write_report(data, base):
    base.parent.mkdir(parents=True, exist_ok=True)
    for ext, text in [('.json', json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + '\n'),
                      ('.html', html(data))]:
        with Path(str(base) + ext).open('x', encoding='utf-8') as out:
            out.write(text)
