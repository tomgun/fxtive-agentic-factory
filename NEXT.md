# Fxtive Agentic Factory · jatko 0.12.0

**Aktiivinen suunta on agenttitekijä eristyksessä (ROADMAP E4, DECISIONS D12). Koko ketju on toteutettu ja testattu väärennetyllä Isolagentilla; ensimmäinen oikea agenttiajo odottaa Isolagentin asennusta. 27.12.2026 valmistui vaatimustenhallinta (ROADMAP B1, DECISIONS D13, [VAATIMUSTENHALLINTA.md](VAATIMUSTENHALLINTA.md)), joka odottaa operaattorin kokeilua ja hyväksyntää.** Lue [työjonosta](ROADMAP.md) vain kyseinen kohta ja [päätösperusteluista](DECISIONS.md) sen viitteet. Muissa tehtävissä seuraa niiden omia viitteitä. Työjono erottaa jo toimivat osat, suunnitellun työn ja avoimet valinnat. [Tekninen kartta](ARCHITECTURE.md) auttaa löytämään muutettavat moduulit.

> **Tili ensin.** Ylläpitoistunto ajetaan Kipinä Softwaren Team-tilauksella: `CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable`. Agentti: tarkista istunnon alussa `echo "$CLAUDE_CONFIG_DIR"`. Jos arvo ei pääty `.claude-kipinateam`, kerro se operaattorille heti ja odota ennen muuta työtä.

## Missä olemme

Yhden kehittäjän paikallinen työkalu MacBookille ja Linuxille. Ei pakollista VPS:ää, Isolagentia, GitHubia tai tietokantaa projektin tarkistamiseen. Tavoite on pitää mallikutsut ja konteksti pieninä ja siirtää laadunvarmistus deterministisiin tarkistuksiin. Fable ja Codex voivat vuorotella ylläpitäjänä tässä repossa. Älä avaa tätä kansiota Fxtiven tuotantoprojektiksi.

- Aloitus ja komennot ovat ALOITA-0.12.md:ssä. Katso tarpeen mukaan ARCHITECTURE.md ja quality/requirements.json. Työpuu ja viimeisimmät testit kertovat ajantasaisen tilanteen.
- Julkaisun Linux-tarkistuksessa läpäistiin 142 testiä ja kaikki 40 kohdistettua mutaatiota. Vaatimuksia oli 30. Nyt rekisterissä on 55 vaatimusta ja 112 mutaatiota.
- 0.12 lisää päätteen, Codex-sovittimen, ylläpitokomennot, suoran vaikutushaun ja agenttien yhteisen jatkon. Claude Code ja Codex on testattu simuloiduilla vastauksilla. Aito kirjautuminen, käyttörajat, macOS ja Docker vaativat kohdeympäristön kokeen.
- Suosi itsenäisesti loppuun vietyjä, testattavia muutoksia ja lyhyttä raporttia. Älä rakenna ylimääräistä agenttien arviointisilmukkaa.

## Valmistunut 23.–24.12.2026 (Fable, macOS arm64)

Kaikki on commitoitu paikallisesti, mitään ei ole pushattu. Yksityiskohdat ovat ROADMAP.md:ssä, DECISIONS.md:ssä ja commit-viesteissä.

- **A1–A3, kontekstivalinta, B3:** vaikutusanalyysi (FX-DEV-02), nimetty Claude-asetuskansio ja tilin näyttö (FX-MODEL-03), rinnakkaisten istuntojen vastauksen säilytys (FX-CMD-08), tuontiin perustuva konteksti (FX-CTX-04), `./dev history` (FX-DEV-03).
- **A2 oikean koneen kokeet:** Docker-integraatio, yksi oikea Fable-pyyntö Pulsessa, virhetilanne ilman uusintaa ja selaimen tilirivi. Codex ja mallinvaihto ovat kokeilematta.
- **A2 pilotti `~/code/retkipeli`:** uusi peli-repo starter-pohjasta. RETKI-2 toteutettiin yhdellä Fable-kutsulla Fxtiven kautta. Operaattorin linjaus: peli on keino kehittää Fxtiveä. Operaattorin liitteetön selainviesti "jatka kunnes voin testata selaimessa" näytti, että yhden vuoron tila on liian kömpelö.
- **Pilotin korjaukset:** tiedostonimet jokaisessa syötteessä (FX-CTX-05), testiprofiilin esimerkki virheilmoituksessa, `starter/fxtive.tests.json`, koodimerkinnät selaimessa.
- **E4 agenttitekijän vastaanottopää:** ehdotus voi luoda toteutustiedoston (FX-EDIT-04). `/workcopy KANSIO` tekee tekijälle kopion ilman Git-tietoja ja yksityisiä tiedostoja (FX-EDIT-08). `/candidate KANSIO [VAATIMUS…]` tuo kopion muutokset ehdotuksiksi (FX-EDIT-05): enintään 64 muutosta, toteutustiedoston poisto on kumottavissa. Olemassa oleva testi muuttuu vain nimetyn vaatimuksen osalta omana, ensin hyväksyttävänä ehdotuksenaan, jonka pitää epäonnistua nykyisellä koodilla (FX-EDIT-06). Nimetty uusi vaatimus saa tuoda omat testitiedostonsa ja vain laajentaa profiilia (FX-EDIT-07). Lähtötila muistetaan kopion vieressä (`KANSIO.fxtive-base.json`), joten tuonti tuo vain tekijän omat muutokset ja pysähtyy päällekkäiseen muutokseen; `/worktree KANSIO [HAARA]` tekee Git-työpuun luotettua paikallista työtä varten (FX-EDIT-09). Sama selaimessa painikkeessa Tekijän työkopio.
- **E4 agenttityö** (FX-WORK-01): `fxtive chat --vm --edit` ja `/delegate [VAATIMUS…] TEHTÄVÄ`. Ketju: `control/guest.py` `work()` → `vm.go` `vmWork` → `fxtive _factory-work` → `provider.mjs` `work` → moottorin `delegate` → tuonti ehdotuksiksi. Kokeiltu oikealla ohjelmalla ja väärennetyllä `isolagent`-komennolla pelin kopiossa: tehtävä, yhteenveto, ehdotus, testit, tallennus, VM:n sammutus.
- **C5 tilannenäkymä:** `/status` ja selaimen Tilanne (FX-CMD-09).

## Valmistunut 27.12.2026 · vaatimustenhallinta (Fable, macOS arm64)

Julkaistu operaattorin pyynnöstä: https://github.com/tomgun/fxtive-agentic-factory, commit 206bfa1 (historian tekijäosoite vaihdettu noreply-osoitteeksi, paikallinen varmuuskopio haarassa `backup-before-noreply`). Katselmoinnin korjaukset alla ovat vain paikallisessa commitissa. Operaattori ei ole vielä kokeillut tai hyväksynyt ratkaisuja: D13 on ylläpitäjän ehdotus.

- **Rekisteri ja päätös** (FX-TRACE-01–04): projektin `fxtive.requirements.json`, luonnos yhdellä lauseella, kriteerit, testi-, käsin- ja komponenttilinkit, suojaus ja tiedostolukko. Puhdas `decide` (`factory/trace.mjs`) antaa järjestetyt havainnot, syykoodit ja päätöksen. Tiedostot ja luotettu tila ovat `factory/ledger.mjs`:ssä.
- **Luottamusraja:** vahvistettu lähtötaso, sidotut hyväksynnät, käsin tehdyt tarkistukset ja näyttö ovat kansiossa `~/.fxtive/trust`. Rekisteritiedosto on ehdokas. Malli, ehdotus tai työkopio ei voi muuttaa rekisteriä, lukittua tiedostoa tai hyväksyä mitään.
- **Näyttö:** `verify` ajaa testitiedostot yksi kerrallaan ja palauttaa testikohtaiset tulokset, sisältötunnisteen ja ajoasetukset. Tyhjä testitiedosto ei enää kelpaa läpäistyksi testiksi (tarkoituksellinen tiukennus, M-EMPTY). Näyttö säilyy prosessin yli.
- **Valmistumisreitti:** `/apply` hylkää muutoksen, joka tuo uuden poikkeaman. `/req scope` ja `/req done` rajaavat ja sulkevat tehtävän. `/req probe` näyttää, reagoiko testi rikottuun toteutukseen.
- **Vaikutus, konteksti, vienti** (FX-TRACE-05–07): `/req impact`, `/req brief` (sama konteksti menee `/delegate`-tehtävään), `fxtive req [--json]` paluukoodein 0/2/3 ja vientinäkymä `contract/` (fxtive-trace 1.0, esimerkki `contract/example-billing.json`).
- **Käyttöliittymät:** päätteen `/req …`, selaimen tehtävänäkymän avattava Vaatimukset-yhteenveto, Tilanne-dialogin luonnoskenttä, lähtötason vahvistus ja hyväksyntä. `./dev req FX-TUNNUS` ajaa Fxtiven oman vaatimuksen saman päätösfunktion läpi ilman hyväksyntää.
- **Muuttuneet vanhat rajat:** perustilan komentolista sai viisi lukevaa komentoa (`req`, `impact`, `brief`, `export`, `adopt`), ja FX-CMD-01:n testi tarkistaa nyt myös, että kirjoittavat vaatimuskomennot ovat oletuksena estetty. `imports` siirtyi `context.mjs`:stä `trace.mjs`:ään.

## Katselmoinnin korjaukset 27.12.2026 (D14, FX-TRACE-08–11)

Ulkopuolinen katselmointi commitista 206bfa1. Commitoitu paikallisesti, ei pushattu. Jokaisesta löydöksestä kirjoitettiin ensin epäonnistuva regressiotesti.

- **Hyväksytty ja ehdotus sekoittuivat** (viennissä ja myös päätösmallissa: suojaus, linkit ja näyttö luettiin ehdokkaasta). Nyt rivillä on erilliset `accepted` ja `proposed`, päätöksen JSON-skeema on 2, ja pääte, selain, komentorivi, tekijän konteksti ja vienti näyttävät hyväksytyn ensin. Hyväksymätön käytöstä poisto ei enää pudota näyttövaatimusta, eikä hyväksytysti poistettu vaatimus saa ID-REUSED-estoa.
- **Testin tunniste** lasketaan täsmällisestä sisällöstä. Testien välinen apukoodi kuuluu apukoodiin, merkkijonossa oleva testin näköinen teksti ei ole testi, ja epäselvä rakenne suojaa koko tiedoston. Ohjeen väite verrataan kirjoitusasun mukaan.
- **Samannimiset käsin tehtävät tarkistukset** ovat viennissä kriteerikohtaisia. Käsin annettu tulos sitoo kriteerin version. Testiajo ja käsin annettu tulos ovat eri näyttökohteita.
- **Sopimus on nyt fxtive-trace 2.0**, 1.0 on vedetty pois (perustelu `contract/README.md`). Atlas-siirtopaketti: `contract/README.md`, `contract/fxtive-trace-2.schema.json`, `contract/example-billing.json`, testit README:n luettelossa.
- **Tarkoitukselliset rajamuutokset:** poistettu testilinkki antaa ennen hyväksyntää vain tarkastuspyynnön LINK-REMOVED, ei estävää NO-CHECK-havaintoa (hyväksytty linkki on voimassa). Suojatun testin uudelleenmuotoilu tai kommentin muutos vaatii hyväksynnän. Ennen korjausta vahvistettu lähtötaso näyttää suojatut testit kerran muuttuneina: hyväksy ne kerran tai vahvista lähtötaso uudelleen poistamalla `~/.fxtive/trust/PROJEKTI.json`.
- **Arkkitehtuurikatselmus** on D14:ssä: ei kielenvaihtoa nyt. Suositus: JSDoc-tyypit ja `tsc --checkJs`, sitten `trace.mjs`:n mekaaninen jako viiteen moduuliin omana committinaan.

Ajettu korjausten jälkeen: `./dev quick` (82 Node-testiä, joista 25 jäljityksen), `python3 -m unittest discover -s checks` (45 ok), `python3 checks/integration.py` (Docker läpi), `./dev check` ja `./dev full` (55 vaatimusta, kaikki 112 mutaatiota kaadettu, selainkoe läpi).

Riskit ja rajat (korjaukset):

- Testitiedoston lukija on merkkitasoinen, ei JavaScript-jäsennin. Säännöllisen lausekkeen ja jakolaskun ero päätellään edeltävästä merkistä. Väärä päätelmä johtaa tavallisesti koko tiedoston suojaukseen, mutta varmuutta siitä ei ole.
- Hyväksytyn version näyttö näkyy läpäistynä, vaikka sen suojattu testi olisi muutettu hyväksymättä. Päätös on silloin TARKASTETTAVA ja tarkistus on merkitty muuttuneeksi (`altered`), mutta näytön tilaa ei muuteta.
- Ehdotuksen omista tarkistuksista ei tule havaintoja ennen hyväksyntää: puuttuva näyttö näkyy rivillä ja estää vasta hyväksynnän jälkeen.
- Vientiin ei tule havaintojen luetteloa eikä historiaa: vain viimeisin testiajo ja kunkin tarkistuksen viimeisin käsin annettu tulos.
- Vanhan lähtötason vaatimuksilta puuttuvat lähde, korvaukset ja viitteet. Ne näkyvät tuntemattomina (`null`), kunnes vaatimus hyväksytään uudelleen.

Ajettu 27.12.2026: `./dev quick` (78 Node-testiä), `python3 -m unittest discover -s checks` (45 ok), `python3 checks/integration.py` (Docker läpi), `./dev full` (Go 58, Node 78, 96 mutaatiota kaadettu, selain läpi; selainkoe kirjaa nyt myös vaatimusluonnoksen). Kokeiltu käännetyllä ohjelmalla laskutusesimerkillä eristetyssä kotikansiossa: `fxtive req` (paluukoodit 3 ja 2), päätteen `/req baseline`, `/verify`, `/req`, `/req why`, `/req add`, `/req impact`, `/status`.

Riskit ja rajat (vaatimustenhallinta):

- Samalla käyttäjätunnuksella isäntäkoneella toimiva ohjelma voi kirjoittaa kansioon `~/.fxtive/trust`. Testiprosessi suorittaa ehdokkaan koodia ja voi väärentää raportin. Vahva valvonta vaatii eristetyn tekijän tai ulkopuolisen tarkistuksen (B5).
- Lähtötaso ja hyväksyntäloki ovat konekohtaisia. Uudella koneella lähtötaso vahvistetaan uudelleen.
- Näyttö on sidottu koko sisältöön, joten mikä tahansa muutos, myös uusi luonnos, vanhentaa sen ja vaatii `/verify`-ajon.
- Testirakenne tunnistetaan vain `node:test`-tiedostoista. Tunnistamaton testi vartioidaan koko tiedostona.
- Hyväksytyn testimuutoksen kumoaminen (`/undo`) on itse lähtötasosta poikkeava muutos ja vaatii hyväksynnän.
- Ei omaa testiä: päätteen `/req`-alikomentojen jäsennys (moottorin komennot on testattu) ja selaimen hyväksyntädialogi.
- Testit kirjoitettiin yhdessä toteutuksen kanssa, ei testi edellä. Mutaatiot osoittavat, että ne reagoivat.

Viimeisin ajo 24.12.2026 (ennen vaatimustenhallintaa): `./dev quick` (57 Node-testiä), `python3 -m unittest discover -s checks` (45 ok), `./dev full` selaimella ja `python3 checks/integration.py` (läpi). `./dev full` ei välitä `--docker`-lippua, joten Docker-vaihe ajetaan erikseen.

Kokeiltu oikealla ohjelmalla pelin kopioilla ilman mallikutsuja: RETKI-2:n muutos ja uusi RETKI-3 omalla testitiedostollaan oikeassa järjestyksessä, väärä tai puuttuva vaatimuksen nimi hylättiin, kansiot päätyivät identtisiksi.

Riskit ja rajat:

- Tilitarkistus nojaa Claude Coden `auth status` -kenttiin `orgName` ja `configDirectory`.
- A3: toinen prosessi ei voi aloittaa uutta mallikutsua, kun edellinen on kesken alle 15 minuuttia (M-PENDING). Tapettu palvelin lukitsee keskustelun siksi ajaksi.
- Ilman lähtötilatiedostoa (siirretty tai itse tehty kansio) tuonti vertaa suoraan projektiin ja voi ehdottaa operaattorin uusien tiedostojen poistoa.
- Tuonti ei tuo kuvia tai muita binääritiedostoja. Uusien ohitettujen tiedostojen määrä näkyy tuontiviestissä, nimet eivät.
- Mallin yhden vuoron ehdotus ei voi muuttaa testejä. Heikon alkuperäisen testin voi nyt osoittaa käsin komennolla `/req probe`; automaattisia mutaatiotestejä kohdeprojekteille ei ajeta.
- Ei omaa testiä: selaimen koodimerkinnät ja poiston näyttö käyttöliittymissä.
- `/workcopy`- ja poistotestit kirjoitettiin yhdessä toteutuksen kanssa, ei testi edellä.
- `/status`-rivin viimeisin testiajo on yhä prosessikohtainen. Kriteerikohtainen näyttö (`/req`) säilyy.
- Agenttityötä ei ole ajettu oikeassa VM:ssä eikä oikealla mallilla. `/delegate` on vain päätteessä ja odottaa työn loppuun, enintään noin puoli tuntia. Codex-työtila puuttuu. Kiintiö laskee agenttityön yhdeksi kutsuksi.
- SOURCE-MANIFEST.json:ia ei ole päivitetty 0.12.0:n jälkeen. Seuraamaton Fxtive-0.12.0-handoff-source.zip on operaattorin tiedosto, älä commitoi sitä.

## Ylläpitoistunnon käynnistys

Operaattori ajaa ylläpitoistunnot Kipinä Softwaren Team-tilauksella. Oletuskansion `~/.claude` kirjautuminen on eri organisaatio.

```sh
CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable
```

`./dev setup` on ajettu, joten `./dev full` toimii.

## Seuraava tehtävä

**Operaattorin linjaukset:** vain Claude Kipinä Softwaren Team-tilauksella tilaukseen kuuluvan käytön rajoissa, ei API-avainta. Agenttia ei ajeta isäntäkoneella, vain Isolagentissa, joka asennetaan myöhemmin. D12:n neljä linjausta (testimuutossääntö, aikaraja ja vuorokatto, rajattu verkko, testien ajo vieraassa) on hyväksytty 24.12.2026.

1. Kun Isolagent on asennettu (operaattorin tehtävä): `fxtive vm-init`, `fxtive vm-build claude`, `fxtive login claude`, sitten yksi pieni `/delegate`-tehtävä pelissä operaattorin luvalla. Tarkista oikeassa VM:ssä Claude Coden liput (`--max-turns`, `--tools`, `--dangerously-skip-permissions`), vuororajan täyttymisen paluukoodi, verkon rajaus ja se, ettei vieras näe muuta kuin kopion. Korjaa rajat ja kehote tuloksen perusteella.
2. Ilman Isolagentia tehtävissä: **operaattorin kokeilu vaatimustenhallinnalle pelissä** (`~/code/retkipeli`): `/req adopt`, `/req baseline`, yksi suojattu kriteeri ja yksi tarkoituksellinen muutos. Kirjaa kitka ja päätä D13:n avoimet kohdat (lähtötaso ilman Gitiä, koko sisältöön sidottu näyttö, mitkä kriteerit suojataan). Sen jälkeen puuttuvat testit yllä listatuille kohdille.
3. Myöhemmin: Codex CLI:n asennus ja kirjautuminen (operaattorin tehtävä), Codex-pyyntö ja mallinvaihto.

## Myöhempi järjestys

- Tuo Studio-vertailu yhteiseen komentorajapintaan (C1, aloita vain lukevista komennoista).
- B3:n jatko: vertailu HTML-raporttiin ja mittaukset, joita ei vielä kerätä.
- Erillisen luotetun tarkistimen valvoma omakehitys (B5). Operaattori haluaa käyttää Fxtiveä sen omaan kehitykseen, kun perusta on kunnossa. Pidä ohjainreporajaus voimassa.
