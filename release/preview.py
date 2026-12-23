"""Bundle a read-only offline UI playground. Uses the same prompt builder as serve."""
import json,sys
from pathlib import Path
base=Path(__file__).resolve().parents[1]
web=base/'factory/web'
demo=base/'engine/quality-demo'
samples={str(f.relative_to(demo)):f.read_text() for f in demo.rglob('*') if f.is_file()}
app=(web/'app.js').read_text()
def replace_block(s,left,right,sub):
 a=s.index(left)
 b=s.index(right,a)
 return s[:a]+sub+'\n'+s[b:]
app=replace_block(app,'const key = location.hash','let conf,','')
app=replace_block(app,'async function api(', 'let timerToast',(base/'release/sandbox.js').read_text())
app=replace_block(app,"$('audit').onclick", 'async function init()',"""$('audit').onclick=()=>dialog('Selainkokeilu',el('p','Tämä sivu toimii muistissa ilman verkkoyhteyttä. Voit valita tiedostoja, kopioida syötteen, liittää vastauksen ja haarauttaa keskusteluja. Muutokset eivät säily. Vie keskustelu ennen sulkemista. Varsinaiset testit ja mallikutsut vaativat asennetun ohjelman.'))
$('audit').textContent='Miten tätä kokeillaan?'
$('result').textContent='Ilman palvelinta · vain tässä välilehdessä'
document.querySelector('.checks .caption').textContent='Selainkokeilu'
document.querySelector('#mode option[value=edit]').remove()
""")
app=app.replace('Historia ja hyväksyttyjen muutosten varmuuskopiot ovat paikallisesti tiedostossa ~/.fxtive/factory.sqlite. Arkistointi säilyttää tiedot.','Selainkokeilu ei tallenna historiaa levylle.').replace("p.name + ' · Valitse tiedostot tai aloita kysymyksellä.'","'Kokeile käsin · Viestit säilyvät vain sivun sulkemiseen asti.'")
script=(base/'factory/context.mjs').read_text().replace('export function','function')+'\nconst samples='+json.dumps(samples)+';\n'+(base/'factory/chat.mjs').read_text().split('\n',1)[1].replace('export function','function')+app
assert '</script' not in script
html=(web/'index.html').read_text().replace('<link rel="stylesheet" href="/style.css">','<style>'+(web/'style.css').read_text()+'</style>').replace('<script src="/app.js"></script>','<script>'+script+'</script>')
Path(sys.argv[1]).write_text(html)
