# Fxtive Agentic Factory 0.12.0 · aloita tästä

**Ylläpitäjän jatko** · [Aktiivinen tehtävä](NEXT.md) · [Pidempi työjono](ROADMAP.md) · [Arkkitehtuurivalintojen perustelut](DECISIONS.md). Versioitujen vanhojen ohjeiden jatkoehdotukset ovat historiallisia.

Fxtive on paikallinen työkalu ohjelmistoprojektien suunnitteluun, keskusteluihin, muutosehdotuksiin ja laadunvarmistukseen. Voit jatkaa sen kehitystä omalla koneellasi ilman alkuperäistä ChatGPT-keskustelua.

## 1. Haluan kehittää Fxtiveä Fablella tai Codexilla

Lataa **Fxtive-0.12.0-handoff-source.zip**. Pura se uuteen kansioon muiden Git-repojen ulkopuolelle. Sisällä on Fxtive-kansio. Avaa Terminal, kirjoita `cd `, raahaa Fxtive-kansio ikkunaan ja paina Enter.

Tarvitset Gitin, Go 1.24+ (testattu 1.26.6), Node.js 24:n, npm:n ja Python 3.11+:n. Vain valitsemasi agentin CLI tarvitaan. GitHub-tiliä, Isolagentia, Dockeria, VPS:ää tai API-avaimia ei tarvita tähän työnkulkuun. Jos macOS estää tiedoston käynnistyksen, tarkista paketti. Voit käyttää komentoa `python3 dev` kaikkialla `./dev`-komennon sijaan.

```sh
./dev doctor
./dev init
./dev quick
```

- `fxtive configure` tekee asetustiedoston `~/.fxtive/config.json` kysymällä projektit, luvat ja mallit. Sen jälkeen `fxtive serve` ja `fxtive chat` käynnistyvät ilman valintoja.
- `fxtive sweep --node-tests [--files=N] [--max=N] [--json] KANSIO` ajaa automaattisen rikkomiskokeen tiedostoille, joilta se puuttuu tai on vanhentunut. Ei mallia, ei muutoksia projektiin. Tarkoitettu ajastettavaksi omalla koneella tai palvelimella; paluukoodi 0 kunnossa, 3 kun rikkomus jäi huomaamatta tai tiedostoja odottaa.
- Selaimessa painike Uusi projekti (projektivalikon alla) luo projektin nimellä asetusten `root`-kansioon, avaa sen heti ja kirjaa sen asetuksiin. Painike näkyy vain, kun asetuksissa on `root` ja kirjoituslupa (`allow.edit`). Ilman `root`-kenttää selaimesta ei luoda mitään.
- Claude virtuaalikoneessa (29.12.2026 alkaen): koneessa ei kirjauduta. Luo tunnus isännällä halutun tilauksen asetuskansiolla (`CLAUDE_CONFIG_DIR=… claude setup-token`) ja tallenna se avainnippuun: `security add-generic-password -s claude-code-oauth-token -a "$USER" -w`. Isolagent lisää tunnuksen liikenteeseen isännällä, vieras näkee vain paikkamerkin ja tavoittaa vain osoitteen `api.anthropic.com`. Vanhan asennuksen profiili päivitetään käsin (`~/.eng/v030/vm/config.toml` ja `flavors/claude-eng-claude/isolagent.toml`), koska `vm-init` ei korvaa olemassa olevaa tiedostoa. Kokeile: `fxtive smoke claude`. ALOITA.md:n `fxtive login claude` tulostaa nyt tämän ohjeen.
- Kuvakaappaukset: Claude-virtuaalikoneessa on selain ja Playwright (kuva rakennetaan uudelleen: `fxtive vm-build claude`, vanhan asennuksen Dockerfile päivitetään ensin käsin). Agentti tallentaa kuvat työkopion kansioon `fxtive-shots/`, ja ne näkyvät selaimessa muutosjoukon vieressä. Kuvat säilytetään kansiossa `~/.fxtive/media` eivätkä ne tule projektiin.
- Kehityspalvelin: kun `fxtive serve` on käynnistetty agenttityön luvalla (`allow.vm`), projektivalikon alla on painike Kehityspalvelin. Se kysyy käynnistyskomennon (esimerkiksi `node server.mjs`) ja portin, jota palvelin kuuntelee, ajaa palvelimen virtuaalikoneessa projektin kopiosta ja antaa sille oman portin väliltä 4200–4219. Valittavana on tallennettu tila tai tallentamaton työkopio. Palvelin sammuu itsestään kahden tunnin kuluttua. Virtuaalikoneessa ei ole verkkoa eikä projektin riippuvuuksia asenneta: palvelimen pitää toimia Nodella ja Pythonilla ilman asennuksia.
- Selaimen painike Idea Fxtiven kehittämiseen kirjaa työkalua itseään koskevan idean tiedostoon `~/.fxtive/feedback.jsonl`. Ylläpitoistunto lukee ne komennolla `./dev feedback` ja siirtää käsitellyt sivuun komennolla `./dev feedback --done`.
- Selaimen painike Poista projekti näyttää ensin, mitä poistuu, ja pyytää projektin nimen. Keskustelut, suunnitelma ja vaatimusten hyväksytty tila poistetaan pysyvästi; kansio säilyy nimellä `NIMI-DELETED`. Viimeistä projektia ei voi poistaa.
- `"tailscale": true` antaa käynnistykselle luvan lisätä nimettyjen ts.net-osoitteiden välitykset itse (`tailscale serve`, vain oma verkko). Olemassa olevaa välitystä ei korvata eikä poisteta, eikä mitään avata julkiseksi. Ilman kenttää välitykset tehdään käsin.
- Esikatselu: asetusten `preview` avaa toisen paikallisen portin, josta projektin sivut voi avata selaimessa (linkki Kokeile selaimessa projektivalikon alla). Kännykältä: `tailscale serve --bg --https=8443 4174` ja sama osoite kenttään `preview.origin`. Esikatselu vain lukee projektin tiedostoja; palvelinta tarvitsevaa sovellusta se ei käynnistä.
- Software Atlas (valinnainen, oma työkalunsa): asetus `"atlas": { "path": "~/code/software-atlas/atlas.pyz" }` tuo Projekti-näkymän alareunaan rivin Avaa Atlaksessa. Fxtive kirjoittaa projektin tietonäkymän kansioon `~/.fxtive/atlas/` ja käynnistää Atlaksen sen päälle tällä koneella. Atlaksen oma analyysi tehdään Atlaksen komennoilla.
- `fxtive new KANSIO` luo uuden tyhjän projektin (README, AGENTS.md, package.json, tyhjä testiprofiili) ja tekee siitä Git-repon ensimmäisine commiteineen. Kun projekti on repo, jokainen `/land` tekee paikallisen commitin tallentamistaan tiedostoista; mitään ei pusketa. `/branch` näyttää avoimet muutosjoukot haarana `fxtive/tehtava-TUNNUS` ennen tallennusta, kansiota muuttamatta; haaran voi lukea Git-työkalulla tai puskea itse ja avata PR:n. Selaimessa projektin Työtapa-painikkeesta valitaan katselmoitu (oletus: agentin ehdotus menee haaralle heti) tai kokeileva työtapa sekä lupa puskea omaan etärepoon; jokainen push näyttää lähtevät commitit ja vaatii vahvistuksen. Olemassa olevaa projektia ei tarvitse alustaa: lisää se asetuksiin ja valitse aloitusnäkymästä käyttöönotto. Agentin ehdotusta voi kommentoida: selaimessa painikkeilla Kommentoi tätä kohtaa ja Lähetä kommentit agentille, päätteessä `/review TIEDOSTO:RIVI KOMMENTTI` ja `/review send`. Agentti korjaa samassa työkopiossa, ja uusi ehdotus korvaa vanhan ja kertoo, mikä muuttui.
- Projektinäkymä kertoo, mitä projekti osaa, mitä on suunniteltu ja mitä olet valinnut seuraavaksi. Selaimessa painike **Projekti**: kirjaa idea yhdellä rivillä, nosta kohteita Seuraavaksi-listalle ja järjestä ne, ryhmittele vaatimuksia ominaisuuksiksi ja alueiksi, ja avaa ominaisuudesta sen vaatimukset, kriteerit ja näyttö. Päätteessä `/plan`, `/idea TEKSTI` ja `/next` (ohje: `/plan help`). Jäsennys on vapaaehtoinen, eikä järjestely hyväksy, käynnistä tai muuta projektissa mitään. Tiedot ovat kansiossa `~/.fxtive/plan/`, eivät projektissa.
- `fxtive chat` avautuu päätteessä koko ruudun näkymänä (`--plain` pitää vanhan rivinäkymän). Vasemmalla on vaihdettava lista: keskustelut, tiedostot ja toiminnot (Tab siirtää sinne, ←→ vaihtaa listaa, nuolet liikkuvat, Enter avaa tai tekee, välilyönti liittää tiedoston viestiin). Oikealla on keskustelu tai avattu tiedosto, alla viestikenttä. Kirjoittaminen menee aina viestikenttään, ja kyllä/ei-kysymykseen vastataan näppäimellä K tai E. Hiiren rulla vierittää ja painallus valitsee; jos haluat valita tekstiä hiirellä, pidä Option (tai Fn) pohjassa tai käynnistä `FXTIVE_MOUSE=0 fxtive chat`. `NO_COLOR=1` poistaa värit. Toimii myös SSH-yhteyden yli. Yläpalkki ja aloitusnäkymä näyttävät palvelujen uusimman tiedon token-rajoista; tieto päivittyy vain kutsun yhteydessä.
- doctor (myös `fxtive doctor`) kertoo ryhmittäin, mitä on asennettu, ovatko Claude Code ja Codex kirjautuneina tilauksella, löytyykö asetustiedosto ja mitä kukin puuttuva asia estää. Mallia ei kutsuta. Vain Node on välttämätön; Isolagent on vahva suositus agenttityöhön. Testiriippuvuuksien puuttuminen ennen setupia on normaalia. Jos jokin työkalu puuttuu, katso [Go](https://go.dev/doc/install), [Node.js](https://nodejs.org/), [Python](https://www.python.org/downloads/macos/) ja [Git](https://git-scm.com/downloads/mac).
- init vertaa paketin lähteiden tiivisteitä tiedostoluetteloon, luo paikallisen main-haaran ja yhden lähtötilacommitin. Muut koneella olevat tiedostot jätetään pois. Ei verkkoyhteyttä eikä etärepoa. Tee tämä ennen ensimmäisiä omia muutoksia. Omassa valmiissa Git-kloonissa init on tarpeeton.
- quick ajaa paikalliset Node-testit, Go-arkkitehtuuritarkistukset ja laadunvarmistuksen omat Python-testit. Se ei asenna riippuvuuksia, lähetä koodia tai kuluta mallikutsuja. Jos selaimen tiedostot (`factory/web/`) tai selainkoe ovat muuttuneet eikä muutosta ole vielä commitoitu, quick kääntää ohjelman ja ajaa myös selainkokeen (noin minuutti); `./dev quick --browser` ajaa sen aina.

Jos käytät molempia malleja, tarkista kummankin kirjautuminen erikseen. Asennusohjeet löytyvät [Claude Coden ohjeesta](https://code.claude.com/docs/en/setup) ja [Codex CLI:n ohjeesta](https://developers.openai.com/codex/cli/). Tarkista tilaus, laskutus ja organisaatiosi käytännöt ennen lähdekoodin käsittelyä. Käytä ChatGPT-kirjautumista Codexissa ja Claude.ai-kirjautumista Claude Codessa. Fable voi kuluttaa maksullisia hyvityksiä. Fxtive ei näe tilisi jäljellä olevaa käyttöä.

Jos Claude-tilisi on muussa kuin oletuskansiossa, nimeä kansio käynnistyksessä: `FX_CLAUDE_CONFIG_DIR="$HOME/.claude-tiimi" fxtive chat --fable KANSIO`. Pelkkä `CLAUDE_CONFIG_DIR` estää kutsut edelleen, samoin API-avaimet ja välityspalvelimet. Fxtive tarkistaa, että Claude Code käyttää nimettyä kansiota, ja näyttää organisaation ennen lähetyksen vahvistusta. Jos organisaatiota ei saada luettua, kutsua ei tehdä.

```sh
claude --version
claude auth status
codex --version
codex login status
```

### Ensimmäinen työistunto

Valitse **yksi** käynnistyskomento.

```sh
./dev fable
```

tai

```sh
./dev codex
```

Tämä avaa interaktiivisen CLI:n samassa lähdekansiossa ja lähettää lyhyen aloituspyynnön. Se voi siis jo kuluttaa mallikiintiötä. Ilman tehtävää agenttia pyydetään ensin tutkimaan tilanne ja esittämään suunnitelma. Halutessasi anna suoraan ensimmäinen tehtävä.

```sh
./dev fable "Toteuta NEXT.md:n ensimmäinen tehtävä hyväksymisehtoineen. Aja kohdistetut testit ja päivitä jatkotilanne."
```

Ensimmäinen tehtävä laajentaa vaikutusanalyysin suorista vaatimuslinkeistä välillisiin moduuliriippuvuuksiin. Tehtävän voi vaihtaa omaksi antamalla sen samassa paikassa. Käynnistin käyttää Fablelle komentoa `claude --model fable` ja Codexille komentoa `codex --sandbox workspace-write --ask-for-approval on-request` sekä yhteistä aloituspyyntöä. Nämä ovat tavallisia ylläpitäjän koodausistuntoja. Fxtiven tuotantoprojektin esikatselu-, työkalu- ja kutsurajat eivät ohjaa niitä. Käytä CLI:n omia hyväksyntöjä ja tarkista muutokset. Älä hyväksy tuntemattomia hookeja tai palvelimia vain projektin avaamiseksi.

### Jatka toisella mallilla

Päätä edellinen istunto ja pyydä sitä ensin päivittämään NEXT.md. Tiedostoon riittävät tehty muutos, testattu toiminta, keskeneräiset kohdat ja seuraava täsmällinen tehtävä. Jos istunto katkesi, tarkista työpuu ennen jatkamista.

```sh
./dev handoff
git diff --stat
./dev codex "Jatka NEXT.md:n ja työpuun perusteella. Tarkista ensin jo tehdyt muutokset ja viimeistele keskeneräiset testit."
```

Käytä yhtä kirjoittavaa agenttia kerrallaan. Samalla koneella työtä voi jatkaa myös ennen committia. Toiselle koneelle tarvitset lähteet ja muutokset esimerkiksi yksityisessä Git-repossa. CLI-työkalujen omat keskustelut eivät siirry automaattisesti. Älä lisää Git-repoon tilitietoja, käyttäjän keskustelutietokantaa tai suuria testivideoita.

### Testit ja ensimmäinen käännös

```sh
./dev setup
./dev full
./dev build
./dev demo
```

setup asentaa lukitun TypeScript 5.9.3:n ja selainkokeen riippuvuudet capture-kansioon sekä lataa Playwrightin Chromiumin. Ensiasennus vaatii verkon. Jos selaimen asennus ei onnistu mutta npm-asennus valmistui, voit ajaa `./dev check` ilman selainta. full ajaa lisäksi selainkokeen. HTML- ja JSON-raportit löytyvät .fxtive-dev-kansiosta. Docker-integraatio ajetaan erikseen komennolla `python3 checks/integration.py` Docker-ympäristössä.

build tekee ohjelman polkuun .fxtive-dev/fxtive. demo kääntää ohjelman, luo tarvittaessa harjoitusprojektin ~/Fxtive/Pulse ja käynnistää käyttöliittymän käsin-tilassa. Macilla selain avautuu automaattisesti. Lopeta Ctrl-C:llä.

```sh
./dev impact factory/provider.mjs
./dev impact
./dev history
```

Ensimmäinen listaa suoraan kyseiseen tiedostoon liittyvät vaatimukset, testit ja mutaatiot. Niiden alla näkyvät erikseen factory-moduulit, jotka tuovat tiedoston suoraan tai välillisesti, sekä lyhin tuontipolku. Toinen käyttää nykyisiä Git-muutoksia. `--json` tulostaa saman tiedon ohjelmalliseen käyttöön. Täysi julkaisutarkistus ajetaan tästä riippumatta. `./dev history` vertaa kahta uusinta laaturaporttia ja nostaa esiin poistuneet vaatimukset, testit ja mutaatiot sekä muuttuneen mittausjoukon. Kaksi raporttia voi antaa myös polkuina.

## 2. Haluan käyttää Fxtiveä omassa projektissa

Tähän riittävät Node.js 24 ja Mac- tai Linux-jakelupaketti. Pura ZIP ja avaa fxtive-mac-kansio terminaalissa. Mac-ohjelma on ristiinkäännetty Intelille ja Apple Siliconille eikä ole Applen notarisoima. Tarkista lähde ja paketti. Linuxissa käytä ./fxtive-amd64 tai ./fxtive-arm64. Lähteestä käännettyä versiota käyttäessäsi korvaa ./fxtive polulla ./.fxtive-dev/fxtive.

```sh
shasum -a 256 -c SHA256SUMS
./fxtive version
./fxtive quality-demo harjoitus
./fxtive chat harjoitus
```

quality-demo tarvitsee uuden kansion. Myöhemmin riittää chat-komento. Kokeile ensin ilman mallikutsuja.

```text
/note Harjoitus alkaa tästä
/context PULSE-01
```

Vastaa liitekysymykseen kyllä. Kirjoita sitten tavallinen kysymys. Käsin-tilassa näkyviin tulee valmis syöte, jonka voi siirtää haluamaansa palveluun. Liitä vastaus ja kirjoita piste omalle rivilleen. Kokeile myös /verify ja /list. /quit sulkee päätteen.

Kun haluat suorat malliyhteydet, valitse vain tarvitsemasi valinnat.

```sh
./fxtive chat --fable --codex --edit harjoitus
./fxtive serve --open --claude --codex --edit harjoitus
```

### Yksi käynnistyskomento ja asetustiedosto

`fxtive serve` ilman valintoja lukee tiedoston `~/.fxtive/config.json` ja pitää Macin hereillä. Esimerkki:

```json
{
  "projects": ["~/code/retkipeli"],
  "root": "~/code",
  "preview": { "port": 4174, "origin": "https://KONE.VERKKO.ts.net:8443" },
  "assets": { "fileMb": 100, "totalMb": 512 },
  "tailscale": true,
  "port": 4173,
  "origin": "https://KONE.VERKKO.ts.net",
  "allow": { "edit": true, "nodeTests": true },
  "models": { "claude": true, "codex": "gpt-6.3-astra:high" },
  "roles": { "chat": "fable", "review": "codex", "work": "vm-fable" },
  "limits": { "claude": { "calls": 40, "hours": 5 }, "codex": { "calls": 30 } },
  "onLimit": "tell"
}
```

Ilman kenttää `models` tarjotaan asennetut ohjelmat (`claude`, `codex`). Kirjoitus, testien ajo ja agentti ovat päällä vain kentässä `allow`. `roles.chat` on oletusmalli, `roles.review` valitaan painikkeista Suunnittele ja Katselmoi. Claude Code ilmoittaa jokaisessa vastauksessa viiden tunnin ja viikon käyttöasteen ja nollausajan, ja Fxtive käyttää niitä: 80 % varoittaa, 100 % pysäyttää. `limits` on lisäksi oma, tiukempi rajasi Fxtiven omille kutsuille; Codexilta samat luvut kysytään esikatselun yhteydessä ilman mallikutsua. Kun raja on täynnä, uutta kutsua ei aloiteta ilman valintaa Lähetä silti. `onLimit: "switch"` vaihtaa valikon suoraan toisen tilauksen malliin, mutta lähetys vahvistetaan aina.

### Selainkäyttö kännykältä yksityisen verkon yli

Palvelin kuuntelee aina vain osoitetta 127.0.0.1. Kännykältä sen tavoittaa, kun samalla koneella oleva yksityisen verkon välitys (esimerkiksi Tailscale) ohjaa siihen ja osoite nimetään käynnistyksessä:

```sh
tailscale serve --bg 4173
./fxtive serve --port=4173 --origin=https://KONE.VERKKO.ts.net --edit --node-tests PROJEKTI
```

Käynnistys tulostaa rivin `Etäosoite: https://…/#AVAIN`. Avaa se kännykän selaimessa ja tee siitä kirjanmerkki. Fxtive hyväksyy paikallisen osoitteen lisäksi vain tämän yhden nimen, ja jokaisessa pyynnössä pitää olla avain. Avain säilyy tiedostossa `~/.fxtive/remote.key`, jotta kirjanmerkki toimii uudelleenkäynnistyksen jälkeen. Poista tiedosto, kun haluat vaihtaa avaimen. Älä käytä julkista välitystä (`tailscale funnel` tai vastaava): osoitteen ja avaimen haltija voi hyväksyä muutoksia projektiisi. Tarkista `tailscale serve` -komennon muoto omasta versiostasi. Kännykän pitää olla kirjautuneena samaan Tailscale-verkkoon, muuten selain ei löydä nimeä. Kokeiltu 28.12.2026 Macilla ja iPhonen Safarilla (FX-REMOTE-01).

Suorita yksi komento kerrallaan. Selain ja pääte jakavat saman absoluuttisen projektipolun historian tiedostossa ~/.fxtive/factory.sqlite. Päätteessä /list näyttää tunnisteet. /open TUNNUS hyväksyy myös yksikäsitteisen alkuosan. Vaihda mallia komennolla /model codex tai /model fable. Viestien numerointi alkaa yhdestä. Kokeile ensin harjoitusta ja sitten omaa projektiasi esimerkiksi vaihtamalla harjoitus polkuun "$HOME/Projects/RELID". Tee ennen muutoksia Git-tarkistuspiste tai käytä erillistä työkopiota.

| Komento | Mitä tapahtuu |
|---|---|
| /help, /list, /open TUNNUS, /new, /log | Ohjeet, avaus ja keskusteluhistoria |
| /note TEKSTI, /pin N | Paikallinen muistiinpano ja viestin kiinnitys tai irrotus |
| /context TEHTÄVÄ, /add POLKU, /files, /clear | Seuraavan viestin liitteet. Kirjoita tehtävä vielä varsinaiseen viestiin |
| /budget small, /history pinned, /quota 2 | Budjetti, historian rajaus ja jäljellä olevat suorat kutsut |
| /edit TEHTÄVÄ | Pyydä muutosehdotus valituille lähteille |
| /verify, /verify N | Testaa nykyinen projekti tai vastausviestin N ehdotus |
| /repair N | Pyydä korjaus epäonnistuneen testin perusteella |
| /status | Vaatimukset, niiden speksi ja testit, puutteet ja viimeisimmän testiajon tila |
| /workcopy KANSIO | Tee tekijälle uusi kopio projektin tiedostoista ilman Git-tietoja ja yksityisiä tiedostoja |
| /delegate [VAATIMUS…] TEHTÄVÄ | Vaatii käynnistyksen valinnoilla --vm ja --edit sekä määritetyn Isolagentin. Agentti tekee työn virtuaalikoneessa tuoreessa työkopiossa, ja tulos tulee ehdotuksiksi |
| /worktree KANSIO [HAARA] | Tee Git-työpuu omalle haaralleen luotettua paikallista työtä varten. Tekijä näkee siinä repon historian |
| /candidate KANSIO [VAATIMUS…] | Tuo toisen työkopion muutokset ehdotukseksi. Olemassa oleva testi saa muuttua vain nimetyn vaatimuksen osalta. Testimuutos tulee omaksi ehdotuksekseen, joka hyväksytään ensin ja jonka pitää epäonnistua nykyisellä koodilla. Linkit: fxtive.tests.json, kenttä requirements, esimerkiksi {"RETKI-2":["tests/tehtava.test.mjs","tests/tehtava.json"]} |
| /apply N, /undo N | Tarkista ja vahvista kirjoitus tai kumoaminen |
| /quit | Sulje istunto |

Syöte näytetään ennen jokaista suoraa mallikutsua. Kirjoita kyllä vain, jos haluat lähettää sen. Vaihtaessa mallia oletushistoriasta siirtyvät vain kiinnitetyt viestit. Fxtive laskee CLI-käynnistyksiä. Oletus on neljä keskustelua kohti. Codex-käynnistys voi sisältää useita sisäisiä vaiheita. Se ei ole tarkka laskutusraja.

Muutosehdotus voi korvata tekstiä valituissa toteutustiedostoissa ja luoda uusia toteutustiedostoja. Testejä, testiprofiilia ja package.jsonia se ei voi muuttaa eikä luoda. Kumoaminen poistaa luodun tiedoston vain, jos et ole muuttanut sitä.

Fable-sovitin käyttää Claude Codea ilman omia työkaluja yhdellä vuorolla. Suora Codex-sovitin edellyttää ChatGPT-tilan tunnistamista komennon codex login status englanninkielisestä tuloksesta. Se käyttää väliaikaista työkansiota, read-only-tilaa, --ephemeral- ja --ignore-user-config-valintoja sekä pyytää komentotyökalun ja verkkohaun pois käytöstä. Jos CLI on liian vanha tai tunnistaminen epäonnistuu, päivitä se tai käytä /model manual. Tarkista mahdolliset API-avain- ja kotihakemistoylikirjoitukset. Epäonnistunutta kutsua ei uusita automaattisesti eikä siirretä toiselle maksutavalle.

Valinnainen --node-tests sallii projektikoodin ja ehdotetun koodin suorituksen ennen kirjoitusta. Käytä sitä vain luotettavassa projektissa tarkastettuasi muutokset. Paikallinen työtila ei takaa eristystä. Tuotantoprojektin käyttäminen ei edellytä Isolagentia. Fxtiven oma lähdekansio pysyy rajattuna ulos tuotantoprojekteista.

## 3. Mistä tieto löytyy

- Lähdepaketissa NEXT.md on työjono, ARCHITECTURE.md kartta ja AGENTS.md yhteinen ylläpito-ohje. CLAUDE.md tuo saman ohjeen Claude Codeen.
- [Komentorajapinta ja laatu](ALOITA-0.11.md) kuvaa JSON-rivit ja vaatimusten tarkistamisen. JSON-sovitin toimii edelleen manual-tilassa.
- [Harjoitus virheestä korjaukseen](ALOITA-0.10.md) sisältää kaksi valmista vastausta ja projektitestien asetukset.
- [Codex CLI](https://developers.openai.com/codex/cli/reference/) ja [Claude Coden mallivalinta](https://code.claude.com/docs/en/model-config) kuvaavat käytettyjä ulkoisia komentoja.
