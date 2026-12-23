# Fxtive Agentic Factory · jatko 0.12.0

**Aktiivinen tehtävä on A2:n jatko.** Lue [työjonosta](ROADMAP.md) vain kyseinen kohta ja [päätösperusteluista](DECISIONS.md) D02 ja D07. Muissa tehtävissä seuraa niiden omia viitteitä. Työjono erottaa jo toimivat osat, suunnitellun työn ja avoimet valinnat. [Tekninen kartta](ARCHITECTURE.md) auttaa löytämään muutettavat moduulit.

> **Tili ensin.** Ylläpitoistunto ajetaan Kipinä Softwaren Team-tilauksella: `CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable`. Agentti: tarkista istunnon alussa `echo "$CLAUDE_CONFIG_DIR"`. Jos arvo ei pääty `.claude-kipinateam`, kerro se operaattorille heti ja odota ennen muuta työtä.

## Missä olemme

Yhden kehittäjän paikallinen työkalu MacBookille ja Linuxille. Ei pakollista VPS:ää, Isolagentia, GitHubia tai tietokantaa projektin tarkistamiseen. Tavoite on pitää mallikutsut ja konteksti pieninä ja siirtää laadunvarmistus deterministisiin tarkistuksiin. Fable ja Codex voivat vuorotella ylläpitäjänä tässä repossa. Älä avaa tätä kansiota Fxtiven tuotantoprojektiksi.

- Aloitus ja komennot ovat ALOITA-0.12.md:ssä. Katso tarpeen mukaan ARCHITECTURE.md ja quality/requirements.json. Työpuu ja viimeisimmät testit kertovat ajantasaisen tilanteen.
- Julkaisun Linux-tarkistuksessa läpäistiin 142 testiä ja kaikki 40 kohdistettua mutaatiota. Vaatimuksia on 30.
- 0.12 lisää päätteen, Codex-sovittimen, ylläpitokomennot, suoran vaikutushaun ja agenttien yhteisen jatkon. Claude Code ja Codex on testattu simuloiduilla vastauksilla. Aito kirjautuminen, käyttörajat, macOS ja Docker vaativat kohdeympäristön kokeen.
- Suosi itsenäisesti loppuun vietyjä, testattavia muutoksia ja lyhyttä raporttia. Älä rakenna ylimääräistä agenttien arviointisilmukkaa.

## Valmistunut · A1 vaikutusanalyysi (23.12.2026, Fable)

`./dev impact [--json] [POLKU…]` näyttää suorien rekisterilinkkien alla osion "Mahdollinen vaikutus tuontien kautta": factory-moduuli, lyhin tuontipolku ja moduulin vaatimustunnisteet. Puuttuva tiedosto säilyy raportissa. Jos graafia ei saada, raportti kertoo syyn eikä kaadu.

- Läpikäynti on `dependents()` tiedostossa quality/architecture.mjs, ei erillisessä impact.mjs:ssä. Näin gate.py:n mutaatiokopio ja testilista pysyivät koskemattomina. `node quality/architecture.mjs` ilman lippua tulostaa graafin kuten ennen.
- Uusi vaatimus FX-DEV-02 ja mutaatio M-REVERSE. Testit ovat quality/architecture.test.mjs:ssä ja ne kirjoitettiin ennen toteutusta.
- Ajettu macOS:llä (arm64, Node 24.14.0, Go 1.27.5, Python 3.13.7): `./dev quick`, `python3 -m unittest discover -s checks` (44 ok) ja `./dev full` selaimella. Tulos 56 Go- ja 37 Node-testiä, 31 vaatimusta, 41 mutaatiota tapettu.
- **Ajamatta:** `python3 checks/integration.py`, koska Docker-palvelu ei ollut käynnissä.
- Rajat: graafi kattaa vain factory/-tuotantomoduulit. Testitiedostot, Go, Python ja quality/ saavat vain suorat linkit. SOURCE-MANIFEST.json:ia ei päivitetty.

## Valmistunut · A2 kohta 1, tilivalinta (23.12.2026, Fable)

Operaattori valitsi vaihtoehdon A. `FX_CLAUDE_CONFIG_DIR=POLKU` nimeää toisen Claude-asetuskansion. Uusi vaatimus FX-MODEL-03, mutaatiot M-NAMED, M-ACCOUNT ja M-SHOW. D07 ja ROADMAP.md:n A2 on päivitetty.

- `claudeAuthEnv()` (factory.go) välittää nimetyn kansion työtilalle. Pelkkä `CLAUDE_CONFIG_DIR`, ristiriitainen kansio, API-avain tai välityspalvelin asettaa edelleen FX_AUTH_OVERRIDE=1. Polun on oltava absoluuttinen, siistitty ja olemassa.
- `auth()` (factory/provider.mjs) vaatii nimetyllä kansiolla, että `claude auth status` palauttaa saman `configDirectory`-arvon ja ei-tyhjän `orgName`-arvon. Muuten kutsu estetään. Se palauttaa tilin kuvauksen.
- Pääte tulostaa rivin "Tili: …" ennen kyllä-vahvistusta. Selaimen lähetysikkuna näyttää tilin ja pitää Lähetä-painikkeen pois käytöstä, kunnes tarkistus onnistuu. Sähköpostia ei näytetä.
- Testit kirjoitettiin ensin: `TestClaudeConfigChoice` (uusi factory_test.go) sekä kaksi Node-testiä tiedostoissa factory/tests/adapters.mjs ja factory/tests/terminal.mjs.
- Ajettu macOS:llä: `./dev quick`, `python3 -m unittest discover -s checks` (44 ok) ja `./dev full` selaimella. Tulos 32 vaatimusta, 44 mutaatiota tapettu.
- Käsin kokeiltu käännetyllä binäärillä: `FX_CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" fxtive chat --fable` näytti "Tili: Kipinä Software · team" ja peruutus toimi. Ilman valintaa kutsu estyi. Mallia ei kutsuttu.
- Docker-integraatio ajettiin myöhemmin samana päivänä, katso alla. Selaimen tilirivi tarkistetaan `./dev full` -kaappauksessa.
- Riskit: tarkistus nojaa Claude Coden `auth status` -kenttiin, jotka voivat muuttua. Tili tarkistetaan vahvistuksen yhteydessä ja uudelleen kutsussa, mutta organisaation nimeä ei verrata näiden välillä. SOURCE-MANIFEST.json:ia ei päivitetty.

## Valmistunut · A3 rinnakkaiset istunnot (23.12.2026, Fable)

Toistettu vika: kun toinen prosessi muokkasi keskustelua mallikutsun aikana, vastauksen tallennus kaatui vanhentuneeseen rev-arvoon ja maksettu vastaus katosi.

- Korjaus: `db.amend()` (factory/store.mjs) lukee, muuttaa ja tallentaa uusimman keskustelun yhdessä `BEGIN IMMEDIATE` -tapahtumassa. `finish()` (factory/commands.mjs) sijoittaa vastauksen omaan keskeneräiseen viestiinsä, jonka tunniste on tallennushetken rev. Legacy-ehdotusten muunnos on nyt funktiossa `upgrade()`.
- Uusi vaatimus FX-CMD-08, mutaatio M-LATEST ja kahden oikean prosessin testi tiedostossa factory/tests/adapters.mjs. Testi kirjoitettiin ensin ja se epäonnistui ennen korjausta.
- Ajettu macOS:llä: `./dev quick`, `python3 -m unittest discover -s checks` (44 ok), `./dev full` selaimella (33 vaatimusta, 45 mutaatiota tapettu) ja `python3 checks/integration.py` (läpi).
- Avoimet valinnat ovat ROADMAP.md:n A3-kohdassa. Ne vaativat operaattorin päätöksen ennen toteutusta.

## Valmistunut · kontekstivalinta käyttää tuontisuhteita (23.12.2026, Fable)

A1:n avoin jatko. Kiinteä vertailu (neljä tehtävää factory/-lähteiden kopiossa, kaksi Pulsessa) näytti, että käänteiset tuonnit eivät yksin muuttaneet mitään: nimen pelkkä maininta testissä (pisteet 69) täytti kuuden liitteen rajan.

- Muutos tiedostossa factory/context.mjs: kohteen tuova testi 69 "Liittyvä testi", tuonti 62, suora käyttäjä 58 "Käyttää · X", pelkkä maininta testissä 56 "Testi mainitsee · X". Tiedostopäätteet (mjs, tsx, css ja muut) eivät ole enää hakusanoja. Aiemmin `store.mjs` tehtävässä antoi nimiosuman kaikille .mjs-tiedostoille.
- Vertailun tulos: esimerkiksi tehtävä "lisää context.mjs rankContext uusi peruste" sai ennen viiden asiaan liittymättömän testin alun. Nyt mukana ovat tests/workflow.mjs ja workflow.mjs. Pulsen ehdotukset eivät muuttuneet. Tavumäärä pieneni tai pysyi samana jokaisessa tapauksessa.
- Tarkoituksellinen rajamuutos: pelkän maininnan pisteet laskivat 69 → 56. Vanhat testit ja mutaatiot menevät läpi muuttamatta. Uusi vaatimus FX-CTX-04, mutaatiot M-IMPORTER ja M-MENTION. `quality/architecture.test.mjs` odottaa nyt context.mjs:lle myös FX-CTX-04:n.
- Ajettu macOS:llä: `./dev quick`, `python3 -m unittest discover -s checks` (44 ok), `./dev full` selaimella (34 vaatimusta, 47 mutaatiota tapettu) ja `python3 checks/integration.py` (läpi).
- Rajat: vain yksi askel käänteisiä tuonteja. Lyhyt hakusana osuu yhä tiedostonimen osaan (esimerkiksi "eri" nimeen verify.mjs). Vertailu on pieni eikä mittaa mallin vastausten laatua.

## Ylläpitoistunnon käynnistys

Operaattori ajaa ylläpitoistunnot Kipinä Softwaren Team-tilauksella. Oletuskansion `~/.claude` kirjautuminen on eri organisaatio.

```sh
CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable
```

A1 ja A2:n tilivalinta on commitoitu paikallisesti (23.12.2026). Operaattori pyysi säännöllisiä paikallisia committeja valmiista kokonaisuuksista, katso AGENTS.md. Älä pushaa. Seuraamaton Fxtive-0.12.0-handoff-source.zip on operaattorin tiedosto, älä commitoi sitä. `./dev setup` on ajettu, joten `./dev full` toimii.

## Seuraava tehtävä · A2 jatko

Lue ROADMAP.md:n A2 ja DECISIONS.md:n D02 ja D07.

**Operaattorin linjaus 23.12.2026:** nyt käytetään vain Claudea Kipinä Softwaren Team-tilauksella ja tilaukseen kuuluvan käytön rajoissa. Ei API-avainta eikä maksullista lisäkäyttöä. Codex-kokeilu on siirretty myöhemmäksi.

- Docker-integraatio ajettu macOS:llä 23.12.2026 (Docker 29.1.3, linux/aarch64): `docker build -t room-check:1 control` ja `python3 checks/integration.py`, tulos "Docker smoke test passed". Kuva `room-check:1` on nyt koneella. `./dev full` ei välitä `--docker`-lippua, joten Docker-vaihe ajetaan erikseen tai komennolla `python3 release/check.py --docker`.

- Ensimmäinen oikea Fable-pyyntö onnistui 23.12.2026 operaattorin luvalla: Claude Code 2.1.357, `FX_CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" fxtive chat --fable` tilapäisessä Pulse-harjoituksessa (`fxtive quality-demo`). Yksi tiedosto kontekstissa, syöte 521/12000 tavua, tilirivi "Kipinä Software · team" ennen vahvistusta, yhden lauseen vastaus ja kiintiö 4 → 3. Yksi kutsu, ei uusintoja. Keskustelu tallentui operaattorin `~/.fxtive/factory.sqlite`-kantaan.

- Virhetilanteet ja selaimen tilirivi kokeiltu 23.12.2026 oikealla kirjautumisella ilman mallikutsuja. Epäonnistuva kutsu tehtiin kääreellä, joka välittää `auth status` -kyselyn oikealle Claude Codelle ja kaataa mallikutsun.
  - Selain: asetusten tarkistus ja lähetysikkuna näyttivät "Kipinä Software · team · asetuskansio …" ja Lähetä nyt aktivoitui vasta sen jälkeen. Sama rivi on nyt `capture/factory.mjs`:n tarkistuksessa oletuskirjautumisen tekstillä.
  - Epäonnistunut kutsu selaimessa ja päätteessä: tasan yksi kutsu, virheviesti näkyy keskustelussa, ei uusintaa. Epäonnistunut kutsu kuluttaa keskustelun kutsukiintiötä (4 → 3).
  - Kirjautumaton nimetty kansio: "Claude Code ei vastaa kirjautuneena", ei kutsua. Ristiriitainen `CLAUDE_CONFIG_DIR` estää kutsun ylikirjoitusviestillä.
  - Kokeiluviestit jäivät operaattorin `~/.fxtive/factory.sqlite`-kantaan Pulse-keskusteluihin.

1. Käynnistä pilotti oikeassa projektissa erillisessä Git-työkopiossa. Operaattori valitsee projektin. Mallikutsut vain operaattorin luvalla.
2. Myöhemmin: Codex CLI:n asennus ja kirjautuminen (operaattorin tehtävä), Codex-pyyntö ja mallinvaihto kesken keskustelun.

## Myöhempi järjestys

- Tuo Studio-vertailu yhteiseen komentorajapintaan. Lisää laaturaporttien kehityshistoria paikallisesti.
- Suunnittele erillisen luotetun tarkistimen valvoma omakehitys. Pidä tuotantotyöntekijöiden ohjainreporajaus voimassa.
