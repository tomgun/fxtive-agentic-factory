# Fxtive Agentic Factory · jatko 0.12.0

**Aktiivinen tehtävä on A2:n pilotti projektissa `~/code/retkipeli`. Ensimmäinen kierros (RETKI-2) onnistui 23.12.2026, seuraava kierros odottaa operaattorin tehtävää ja lupaa mallikutsuun.** Lue [työjonosta](ROADMAP.md) vain kyseinen kohta ja [päätösperusteluista](DECISIONS.md) D02 ja D07. Muissa tehtävissä seuraa niiden omia viitteitä. Työjono erottaa jo toimivat osat, suunnitellun työn ja avoimet valinnat. [Tekninen kartta](ARCHITECTURE.md) auttaa löytämään muutettavat moduulit.

> **Tili ensin.** Ylläpitoistunto ajetaan Kipinä Softwaren Team-tilauksella: `CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable`. Agentti: tarkista istunnon alussa `echo "$CLAUDE_CONFIG_DIR"`. Jos arvo ei pääty `.claude-kipinateam`, kerro se operaattorille heti ja odota ennen muuta työtä.

## Missä olemme

Yhden kehittäjän paikallinen työkalu MacBookille ja Linuxille. Ei pakollista VPS:ää, Isolagentia, GitHubia tai tietokantaa projektin tarkistamiseen. Tavoite on pitää mallikutsut ja konteksti pieninä ja siirtää laadunvarmistus deterministisiin tarkistuksiin. Fable ja Codex voivat vuorotella ylläpitäjänä tässä repossa. Älä avaa tätä kansiota Fxtiven tuotantoprojektiksi.

- Aloitus ja komennot ovat ALOITA-0.12.md:ssä. Katso tarpeen mukaan ARCHITECTURE.md ja quality/requirements.json. Työpuu ja viimeisimmät testit kertovat ajantasaisen tilanteen.
- Julkaisun Linux-tarkistuksessa läpäistiin 142 testiä ja kaikki 40 kohdistettua mutaatiota. Vaatimuksia on 30.
- 0.12 lisää päätteen, Codex-sovittimen, ylläpitokomennot, suoran vaikutushaun ja agenttien yhteisen jatkon. Claude Code ja Codex on testattu simuloiduilla vastauksilla. Aito kirjautuminen, käyttörajat, macOS ja Docker vaativat kohdeympäristön kokeen.
- Suosi itsenäisesti loppuun vietyjä, testattavia muutoksia ja lyhyttä raporttia. Älä rakenna ylimääräistä agenttien arviointisilmukkaa.

## Valmistunut 23.12.2026 (Fable, macOS arm64)

Kaikki alla oleva on commitoitu paikallisesti. Yksityiskohdat ovat ROADMAP.md:n kohdissa, DECISIONS.md:ssä ja commit-viesteissä.

- **A1 vaikutusanalyysi** (FX-DEV-02): `./dev impact` näyttää myös tuontien kautta mahdollisen vaikutuksen.
- **A2 tilivalinta** (FX-MODEL-03): `FX_CLAUDE_CONFIG_DIR=POLKU` nimeää toisen Claude-asetuskansion. Pelkkä `CLAUDE_CONFIG_DIR`, API-avain tai välityspalvelin estää kutsun. Kansio ja organisaatio tarkistetaan, ja tili näkyy päätteessä ja selaimessa ennen vahvistusta.
- **A2 oikean koneen kokeet:** Docker-integraatio läpi (Docker 29.1.3, kuva `room-check:1` rakennettu komennolla `docker build -t room-check:1 control`). Yksi oikea Fable-pyyntö Pulse-harjoituksessa onnistui (Claude Code 2.1.357, tili "Kipinä Software · team", kiintiö 4 → 3). Epäonnistuva kutsu tehtiin kerran ilman uusintaa selaimessa ja päätteessä. Kirjautumaton kansio estää kutsun. Kokeiluviestit jäivät operaattorin `~/.fxtive/factory.sqlite`-kantaan.
- **A3 rinnakkaiset istunnot** (FX-CMD-08): vastaus tallennetaan keskustelun uusimpaan tilaan (`db.amend()`), joten toisen prosessin kirjoitus ja maksettu vastaus säilyvät. Tapetun palvelimen kutsu jää näkyvästi keskeneräiseksi. Avoimet valinnat ovat ROADMAP.md:n A3-kohdassa.
- **Kontekstivalinta** (FX-CTX-04): kohteen tuova testi, tuonnit ja suorat käyttäjät menevät pelkän nimen mainitsevien testien edelle. Tiedostopääte ei ole hakusana. Tarkoituksellinen rajamuutos: pelkän maininnan pisteet 69 → 56. Vertailu kuudella kiinteällä tehtävällä paransi neljää ja jätti Pulsen ennalleen. Se ei mittaa mallin vastausten laatua.
- **B3 laadun historia, ensimmäinen osa** (FX-DEV-03): `./dev history [--json] [VANHA UUSI]` vertaa kahta laaturaporttia. Oletuksena kaksi uusinta `.fxtive-dev/quality-*.json`-tiedostoa. Poistunut vaatimus, testi tai mutaatio, pienentynyt määrä ja muuttunut mittausjoukko nostetaan esiin. Tämän testi ja toteutus kirjoitettiin yhdessä, mutaatiot M-REMOVED ja M-SCOPE todistavat testin.
- **Työtapa:** operaattori pyysi säännöllisiä paikallisia committeja valmiista kokonaisuuksista. AGENTS.md ja `./dev fable|codex` -kehote on päivitetty. Älä pushaa.

Viimeisin ajo: `./dev quick`, `python3 -m unittest discover -s checks` (44 ok), `./dev full` selaimella (35 vaatimusta, 49 mutaatiota tapettu) ja `python3 checks/integration.py` (läpi). `./dev full` ei välitä `--docker`-lippua, joten Docker-vaihe ajetaan erikseen.

Riskit ja rajat:

- Tilitarkistus nojaa Claude Coden `auth status` -kenttiin `orgName` ja `configDirectory`. Jos ne muuttuvat, kutsu estyy.
- A3: toinen prosessi ei erota käynnissä olevaa kutsua kadonneesta ja voi aloittaa samaan keskusteluun toisen kutsun.
- Kontekstivalinta seuraa käänteisiä tuonteja vain yhden askeleen. Lyhyt hakusana osuu yhä tiedostonimen osaan.
- `./dev history` vertaa vain onnistuneita raportteja, koska epäonnistunut ajo ei kirjoita raporttia. Kompleksisuutta ja kattavuutta ei mitata, joten niitä ei näytetä.
- SOURCE-MANIFEST.json:ia ei ole päivitetty 0.12.0:n jälkeen. Seuraamaton Fxtive-0.12.0-handoff-source.zip on operaattorin tiedosto, älä commitoi sitä.

## Ylläpitoistunnon käynnistys

Operaattori ajaa ylläpitoistunnot Kipinä Softwaren Team-tilauksella. Oletuskansion `~/.claude` kirjautuminen on eri organisaatio.

```sh
CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable
```

`./dev setup` on ajettu, joten `./dev full` toimii.

## Seuraava tehtävä · A2 pilotti

**Operaattorin linjaus 23.12.2026:** nyt käytetään vain Claudea Kipinä Softwaren Team-tilauksella ja tilaukseen kuuluvan käytön rajoissa. Ei API-avainta eikä maksullista lisäkäyttöä. Codex-kokeilu on siirretty myöhemmäksi.

1. Käynnistä pilotti oikeassa projektissa erillisessä Git-työkopiossa: `FX_CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" fxtive chat --fable KANSIO`. Pilottiprojekti on `~/code/retkipeli`, uusi oma Git-reponsa starter-pohjasta (peli, alkutilassa sääntö RETKI-1 ja 8 läpäisevää testiä, idea tiedostossa docs/idea.md). Mallikutsut vain operaattorin luvalla. Ensimmäinen kierros päätteessä: `/context RETKI-2`, neljä `/add`-liitettä, `/edit`, `/verify 2`, `/apply 2`. Yksi Fable-kutsu, 4274/12000 tavua, ehdotus meni läpi ensimmäisellä kerralla (15 testiä). Operaattorin linjaus: pelin rakentaminen on keino kehittää Fxtiveä, ei tavoite sinänsä. Operaattorin oma selainviesti "jatka tekemistä kunnes voin testata selaimessa" ilman liitteitä tuotti maksetun vastauksen, jossa malli ei nähnyt projektia. Korjattu sen jälkeen: tiedostonimet syötteessä (FX-CTX-05, M-OUTLINE, M-SHALLOW), testiprofiilin esimerkki päätteessä ja selaimessa (M-HINT), `starter/fxtive.tests.json`, koodimerkintöjen muotoilu selaimessa (ei automaattitestiä). Tarkistettu: `./dev quick` 43 testiä, unittest 44 ok, `./dev full` selaimella, `python3 checks/integration.py`. Avoimet, operaattorin päätettävät: (1) uuden tiedoston luonti ja testien lisääminen ehdotuksella, (2) monivaiheinen työ yhdestä pyynnöstä, joka on ristiriidassa D06:n kanssa nykymuodossaan.
2. Kysy operaattorilta A3:n avoimet valinnat ennen niiden toteutusta.
3. Myöhemmin: Codex CLI:n asennus ja kirjautuminen (operaattorin tehtävä), Codex-pyyntö ja mallinvaihto kesken keskustelun.

## Suunta 24.12.2026 · agenttitekijä eristyksessä (D12, E4)

Operaattori: yhden vuoron tila on liian kömpelö, Claude Codea ja Codexia käytetään jatkossa monivaiheisina tekijöinä Isolagentin sisällä, Fxtive ohjaa ja tarkistaa. Isolagent asennetaan myöhemmin, eikä agenttia ajeta isäntäkoneella. Tehty: uuden toteutustiedoston luonti ehdotuksella (FX-EDIT-04, M-CREATE, M-EXISTS, M-NEWLOCK, M-KEEP), kokeiltu oikealla ohjelmalla käsin-tilassa pelin kopiossa (luonti, testit, tallennus). Tarkistettu: `./dev quick` 45 testiä, unittest 44 ok, `./dev full` selaimella, integraatio. Tehty myös E4:n askel 2: päätteen `/candidate KANSIO` tuo toisen työkopion muutokset muutosjoukoksi (FX-EDIT-05, M-GONE, M-WHOLE), kokeiltu oikealla ohjelmalla kahdella pelin kopiolla (tarkistus, tallennus, kansiot identtiset). Tarkistettu: `./dev quick` 47 testiä, unittest 44 ok, `./dev full`, integraatio. Tunnetut rajat: 16 muutosta, ei poistoja, ei binääri- tai kuvatiedostoja, testien lisäys ei onnistu, ei selaimessa. Tehty myös D12:n testimuutossääntö tuontiin (FX-EDIT-06, M-RED, M-OPENED, M-TESTLOCK): `/candidate KANSIO RETKI-2` tuottaa erillisen hyväksymisehdon muutoksen ja toteutuksen. Kokeiltu oikealla ohjelmalla pelin kopioilla: ilman nimeä ja väärällä nimellä tuonti hylättiin, toteutus ei mennyt läpi ennen testimuutosta, oikeassa järjestyksessä kansiot päätyivät identtisiksi. Pelin profiilissa on nyt vaatimuslinkit. Tarkistettu: quick 48 testiä, unittest 44 ok, full, integraatio. Tehty myös uuden testitiedoston lisäys ja profiilin laajennus nimetylle vaatimukselle (FX-EDIT-07, M-WIDEN, M-RELINK, M-UNNAMED), kokeiltu oikealla ohjelmalla: `/candidate KANSIO RETKI-3` toi uuden testin, profiilin laajennuksen ja toteutuksen kahtena ehdotuksena, väärä tai puuttuva nimi hylättiin. Tarkistettu: quick 49 testiä, unittest 44 ok, full, integraatio. Tehty myös `/workcopy KANSIO` (FX-EDIT-08, M-OUTSIDE; testi ja toteutus kirjoitettiin yhdessä, ei testi edellä): kopio ilman Git-tietoja, pistetiedostoja ja yksityisiä nimiä. Tarkistettu: quick 50 testiä, unittest 44 ok, full, integraatio. Koko kierros toimii nyt käsin: `/workcopy` → muutokset kopiossa → `/candidate KANSIO [VAATIMUS…]` → `/verify` → `/apply`. Selaimessa sama on oikean paneelin painikkeessa Tekijän työkopio, ja selainkoe kattaa kopion teon ja tuonnin. Lukeva tilannenäkymä on tehty (C5, FX-CMD-09, M-GAP, M-CURRENT): `/status` ja selaimen Tilanne. Uusi lukeva komento `status` on lisätty peruskomentoihin, ja vanhan testin komentolista päivitettiin vastaavasti. Tarkistettu: quick 51 testiä, unittest 44 ok, full selaimella, integraatio. Seuraavat pienet askeleet: (1) vaatimuskohtainen testitulos ja keskustelujen liittäminen vaatimukseen tilannenäkymässä, (2) vieraan tehtäväsopimus Isolagentia varten: työkopio ja tehtävä vieraaseen, agentti monivaiheisena, työkopio takaisin; aikaraja ja vuorokatto D12:n mukaan, (3) rajat todellisen agenttituloksen perusteella (16 muutosta, ei poistoja, ei kuvia).

## Myöhempi järjestys

- Tuo Studio-vertailu yhteiseen komentorajapintaan (C1, aloita vain lukevista komennoista).
- B3:n jatko: vertailu HTML-raporttiin ja mittaukset, joita ei vielä kerätä.
- Projektin tehtävälista ja tilannenäkymä (C5, ehdotettu pilotin perusteella, aloita lukevasta näkymästä).
- Suunnittele erillisen luotetun tarkistimen valvoma omakehitys (B5). Operaattori haluaa käyttää Fxtiveä sen omaan kehitykseen, kun perusta on kunnossa. Pidä tuotantotyöntekijöiden ohjainreporajaus voimassa.
