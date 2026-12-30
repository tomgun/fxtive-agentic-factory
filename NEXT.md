# Fxtive Agentic Factory · jatko 0.12.0

**Aktiivinen suunta on agenttitekijä eristyksessä (ROADMAP E4, DECISIONS D12). Isolagent 1.15.0 on asennettu ja käytössä: koko ketju on ajettu oikealla Isolagentilla ja oikeilla malleilla 28.12.2026 kahdessa kokeiluprojektissa (8 agenttiajoa virtuaalikoneessa, katso alla). Automaattiset testit käyttävät yhä väärennettyä Isolagentia. 27.–28.12.2026 valmistui vaatimustenhallinta jatkokehityksineen (ROADMAP B1, DECISIONS D13–D17, [VAATIMUSTENHALLINTA.md](VAATIMUSTENHALLINTA.md)), joka odottaa operaattorin kokeilua ja hyväksyntää.** Lue [työjonosta](ROADMAP.md) vain kyseinen kohta ja [päätösperusteluista](DECISIONS.md) sen viitteet. Muissa tehtävissä seuraa niiden omia viitteitä. Työjono erottaa jo toimivat osat, suunnitellun työn ja avoimet valinnat. [Tekninen kartta](ARCHITECTURE.md) auttaa löytämään muutettavat moduulit.

> **Tili ensin.** Ylläpitoistunto ajetaan Kipinä Softwaren Team-tilauksella: `CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable`. Agentti: tarkista istunnon alussa `echo "$CLAUDE_CONFIG_DIR"`. Jos arvo ei pääty `.claude-kipinateam`, kerro se operaattorille heti ja odota ennen muuta työtä.

## Missä olemme

Yhden kehittäjän paikallinen työkalu MacBookille ja Linuxille. Ei pakollista VPS:ää, Isolagentia, GitHubia tai tietokantaa projektin tarkistamiseen. Tavoite on pitää mallikutsut ja konteksti pieninä ja siirtää laadunvarmistus deterministisiin tarkistuksiin. Fable ja Codex voivat vuorotella ylläpitäjänä tässä repossa. Älä avaa tätä kansiota Fxtiven tuotantoprojektiksi.

- Aloitus ja komennot ovat ALOITA-0.12.md:ssä. Katso tarpeen mukaan ARCHITECTURE.md ja quality/requirements.json. Työpuu ja viimeisimmät testit kertovat ajantasaisen tilanteen.
- Julkaisun Linux-tarkistuksessa läpäistiin 142 testiä ja kaikki 40 kohdistettua mutaatiota. Vaatimuksia oli 30. Nyt rekisterissä on 89 vaatimusta ja 374 mutaatiota.
- 0.12 lisää päätteen, Codex-sovittimen, ylläpitokomennot, suoran vaikutushaun ja agenttien yhteisen jatkon. Claude Code ja Codex on testattu simuloiduilla vastauksilla. Aito kirjautuminen, käyttörajat, macOS ja Docker vaativat kohdeympäristön kokeen.
- Suosi itsenäisesti loppuun vietyjä, testattavia muutoksia ja lyhyttä raporttia. Älä rakenna ylimääräistä agenttien arviointisilmukkaa.

## Valmistunut 23.–24.12.2026 (Fable, macOS arm64)

Kaikki on commitoitu ja julkaistu myöhemmin (katso alla). Yksityiskohdat ovat ROADMAP.md:ssä, DECISIONS.md:ssä ja commit-viesteissä.

- **A1–A3, kontekstivalinta, B3:** vaikutusanalyysi (FX-DEV-02), nimetty Claude-asetuskansio ja tilin näyttö (FX-MODEL-03), rinnakkaisten istuntojen vastauksen säilytys (FX-CMD-08), tuontiin perustuva konteksti (FX-CTX-04), `./dev history` (FX-DEV-03).
- **A2 oikean koneen kokeet:** Docker-integraatio, yksi oikea Fable-pyyntö Pulsessa, virhetilanne ilman uusintaa ja selaimen tilirivi. Codex ja mallinvaihto ovat kokeilematta.
- **A2 pilotti `~/code/retkipeli`:** uusi peli-repo starter-pohjasta. RETKI-2 toteutettiin yhdellä Fable-kutsulla Fxtiven kautta. Operaattorin linjaus: peli on keino kehittää Fxtiveä. Operaattorin liitteetön selainviesti "jatka kunnes voin testata selaimessa" näytti, että yhden vuoron tila on liian kömpelö.
- **Pilotin korjaukset:** tiedostonimet jokaisessa syötteessä (FX-CTX-05), testiprofiilin esimerkki virheilmoituksessa, `starter/fxtive.tests.json`, koodimerkinnät selaimessa.
- **E4 agenttitekijän vastaanottopää:** ehdotus voi luoda toteutustiedoston (FX-EDIT-04). `/workcopy KANSIO` tekee tekijälle kopion ilman Git-tietoja ja yksityisiä tiedostoja (FX-EDIT-08). `/candidate KANSIO [VAATIMUS…]` tuo kopion muutokset ehdotuksiksi (FX-EDIT-05): enintään 64 muutosta, toteutustiedoston poisto on kumottavissa. Olemassa oleva testi muuttuu vain nimetyn vaatimuksen osalta omana, ensin hyväksyttävänä ehdotuksenaan, jonka pitää epäonnistua nykyisellä koodilla (FX-EDIT-06). Nimetty uusi vaatimus saa tuoda omat testitiedostonsa ja vain laajentaa profiilia (FX-EDIT-07). Lähtötila muistetaan kopion vieressä (`KANSIO.fxtive-base.json`), joten tuonti tuo vain tekijän omat muutokset ja pysähtyy päällekkäiseen muutokseen; `/worktree KANSIO [HAARA]` tekee Git-työpuun luotettua paikallista työtä varten (FX-EDIT-09). Sama selaimessa painikkeessa Tekijän työkopio.
- **E4 agenttityö** (FX-WORK-01): `fxtive chat --vm --edit` ja `/delegate [VAATIMUS…] TEHTÄVÄ`. Ketju: `control/guest.py` `work()` → `vm.go` `vmWork` → `fxtive _factory-work` → `provider.mjs` `work` → moottorin `delegate` → tuonti ehdotuksiksi. Kokeiltu oikealla ohjelmalla ja väärennetyllä `isolagent`-komennolla pelin kopiossa: tehtävä, yhteenveto, ehdotus, testit, tallennus, VM:n sammutus.
- **C5 tilannenäkymä:** `/status` ja selaimen Tilanne (FX-CMD-09).

## Valmistunut 27.12.2026 · vaatimustenhallinta (Fable, macOS arm64)

Julkaistu operaattorin pyynnöstä: https://github.com/tomgun/fxtive-agentic-factory, commit 206bfa1 (historian tekijäosoite vaihdettu noreply-osoitteeksi, paikallinen varmuuskopio haarassa `backup-before-noreply`). Operaattorin pyynnöstä 28.12.2026 pushattu commitiin 993c6e1 asti ja tämä merkintä sen päällä (`main`; mukana etäkäyttö FX-REMOTE-01, yksi kenttä FX-TRACE-26 ja D19). Sen jälkeiset commitit ovat paikallisia, kunnes operaattori pyytää pushia. Ensimmäinen toteutus (FX-TRACE-01–07, D13) ja ulkopuolisen katselmoinnin korjaukset (FX-TRACE-08–11, D14, commit 05066a9, sopimus fxtive-trace 2.0) on kuvattu päätöksissä D13–D14.

## Valmistunut 28.12.2026 · vaatimustenhallinnan jatkokehitys (Fable, macOS arm64)

Operaattorin toimeksianto: helppokäyttöinen, deterministinen ja ylläpidettävä vaatimustenhallinta, P0–P4. Commitit 9da7680…5e4d91a, pushattu 28.12.2026. Operaattori ei ole kokeillut eikä hyväksynyt ratkaisuja: D15–D17 ovat ylläpitäjän ehdotus. Käyttö ja säännöt: [VAATIMUSTENHALLINTA.md](VAATIMUSTENHALLINTA.md), jonka alussa on 15 minuutin kokeiluohje.

- **Rakenne:** `trace.mjs` jaettu puhtaisiin moduuleihin `trace-model`, `-scan`, `-decide`, `-impact`, `-view`, `-propose`, `-trust`. `trace.mjs` on ainoa julkinen sisäänkäynti. JSDoc-tyypit ja `tsc --checkJs` osana `./dev quick` -ajoa.
- **Ehdotus ja ryhmähyväksyntä** (FX-TRACE-16–17): `fxtive-proposal 1` mallin vastaukselle (`/req ask`, selaimen työtapa Vaatimusmuutos), tiedostolle (`/req propose`, `fxtive req propose`) ja toiselle työkalulle. Käyttäjän pyytämät kohdat erillään ehdottajan lisäyksistä, yksi päätös hyväksyy täsmälleen näytetyn. Tietomalliin `why`, `kind`, `depends`, `debt`.
- **Näyttö** (FX-TRACE-12–13): tulos kuuluu testitiedostolle ja pysyy voimassa, kun sen tuontisulkeuma on ennallaan. Rekisteri poistetaan testikopiosta. `/verify stale` ajaa vain vanhentuneet. Läpäisty mutta muuttumaton testi muuttuneelle kriteerille on tilassa `unassessed`, kunnes testi muuttuu tai ihminen vahvistaa kattavuuden (`/req covers`).
- **Käyttöönotto** (FX-TRACE-18): `/req adopt` näyttää inventaarion ja kirjaa testeistä havaitun käyttäytymisen luonnoksiksi (OBS-n), joita lähtötason vahvistus ei hyväksy. Tunnettu virhe on kriteerin `debt`.
- **Vaikutus ja konteksti** (FX-TRACE-19): varmennettu, mahdollinen ja tuntematon vaikutus erikseen. Tekijän kontekstissa aina invariantit, rajoitteet ja valmistumisen ehdot.
- **Luottamus ja siirto** (FX-TRACE-14, 20): luotetun tilan lukko ja versiotarkistus, keskeytyneen hyväksynnän loppuunvienti, `/req carry out|in` toiselle koneelle.
- **Sopimukset** (FX-TRACE-22): fxtive-trace 2.1 (vain valinnaisia lisäyksiä), sisältötunnisteen laskentaohje, vertailuaineisto ja Python-viitetoteutus, ehdotusten tuontimuodon skeema ja esimerkki.
- **Sovittimet** (FX-TRACE-23): `factory/adapters.mjs` ja Python unittest toisena sovittimena, ajolupa `--python-tests`.
- **Testit:** yleiset invariantit satunnaisilla tilasiirtymillä kiintein siemenin (`factory/tests/invariants.mjs`, FX-TRACE-15), päätteen `/req`-alikomennot, selaimen ehdotus- ja hyväksyntädialogit selainkokeessa, 21 vaiheen kokeilu mittareineen (`factory/tests/journey.mjs`, FX-TRACE-21).
- **Löydetyt ja korjatut viat:** rekisterin järjestyksen muutos vanhensi kaiken näytön; samanaikainen kirjoitus luotettuun tilaan saattoi kadottaa toisen ikkunan hyväksynnän; tunnettu epäonnistuva testi esti jokaisen muutoksen tarkistuksen; testivalinnan testitiedoston poisto kaatoi `/req`-komennon tiedostovirheeseen; siirron yhdistäminen tulkitsi molemmilla koneilla olevan saman päätöksen ristiriidaksi; uusi vaatimus sai havaitun käyttäytymisen tunnistesarjan.
- **Tarkoitukselliset rajamuutokset:** hyväksytyn tekstimuutoksen jälkeen havainto on EVIDENCE-UNASSESSED eikä EVIDENCE-STALE. Ajoasetuksiin ei enää kuulu testivalinta: valinnan ulkopuolisella testillä ei ole näyttöä. Perustilan komentolista sai lukevan komennon `propose`. `package.json` on vaikutuksessa asetustiedosto (valitsee kaikki testit) eikä tuntematon tiedosto. Uusi rekisteri saa kentän `project`. Mutaatiohiekkalaatikko kopioi myös kansion `contract/`.

Ajettu 28.12.2026: `./dev quick` (105 Node-testiä, tyyppitarkistus, Go, portin testit), `./dev full` (67 vaatimusta, kaikki 161 mutaatiota kaadettu, 48 Python-tarkistusta, selainkoe läpi), `python3 -m unittest discover -s checks` (48 ok, mukana sisältötunnisteen Python-viitetoteutus) ja `python3 checks/integration.py` (Docker läpi). Kaikki ajettiin uudelleen dokumenttimuutosten jälkeen.

Riskit ja rajat (jatkokehitys):

- Testin riippuvuuksien rajaus on merkkitasoinen, ei jäsennin. Tiedostoja lukeva koodi, jota lukija ei tunnista, voi säilyttää tuloksen aiheetta. Täysi `/verify` on aina oikea vertailu.
- `unassessed` tunnistaa vain muuttumattoman testin. Muutettu testi voi olla väärä testi. Automaattista rikkomiskoetta ei ole, `/req probe` on käsin kohdistettu.
- Siirtopaketti ei ole allekirjoitettu (D16). Yhteinen historia tunnistetaan enintään 400 viimeisestä päätöksestä.
- Python-testin prosessia ei rajata, sen riippuvuuksia ei analysoida, Python-versio ei kuulu ajoympäristön tunnisteeseen eikä työkopio voi tuoda uusia Python-testejä.
- Tyyppitarkistus ei ole tiukka: se kattaa nimetyt rakenteet.
- Samalla käyttäjätunnuksella toimiva ohjelma voi yhä kirjoittaa kansioon `~/.fxtive/trust`, ja testiprosessi voi väärentää raporttinsa. Riippumaton varmennus (B5) puuttuu.
- `/delegate` vaatii yhä Isolagentin (asennettu operaattorin koneelle 28.12.2026). Toistettava kokeilu `journey.mjs` ajaa tekijän väärennettynä. Ilman Isolagentia tekijän työ tuodaan komennoilla `/workcopy` ja `/candidate`.
- Selaimessa ei ole lomakkeita linkitykselle, kattavuuden vahvistukselle, tunnetulle puutteelle eikä tilan siirrolle.
- Ennen 28.12. tallennettu testinäyttö on vanhassa muodossa ja näkyy ajamattomana: aja `/verify` kerran.

## Valmistunut 28.12.2026 · ulkopuolisen katselmoinnin 5e4d91a korjaukset (Fable, macOS arm64)

Commitit 3a999f0, 86e36e3 ja dokumentit 409ec1b, pushattu 28.12.2026. Perustelut D18.

- **Väärä vihreä valikoivassa ajossa** (FX-TRACE-24): tunnistamaton tuonti katosi hiljaa. Nyt riippuvuusjoukko on tunnettu vain, kun jokainen `import` ja `from` on selitetty, kohde on olemassa täsmälleen sillä nimellä eikä tekstissä ole tavoittavaa sanaa. Näyttö on sidottu myös käyttöjärjestelmään, suorittimeen ja Node-versioon.
- **`verify only=stale`**: `ok` on tosi vain, kun myös uudelleenkäytetyt tulokset ovat läpäistyjä. Uudet kentät `ran`, `reused`, `ranOk`, `failed`, `complete`, `passed`, `decision`.
- **Riippumaton vertailu** `factory/tests/oracle.mjs`: generoidut projektit, viisitoista riippuvuuden muotoa, oikeat testiajot.
- **Kootut päätökset** (FX-TRACE-25): hyväksytty ehdotus rajaa tehtävän, vastaus `toteuta` antaa sen tekijälle, `/land` testaa, tallentaa, linkittää ja sulkee yhdellä vahvistuksella samoin portein. Kokeilussa toimet 10 → 3.
- Tarkoituksellinen rajamuutos: kommentissa tai merkkijonossa oleva sana kuten `process` tai `import` avaa riippuvuusjoukon. Ennen tätä tallennettu näyttö on vanhentunut (ajoalusta puuttuu): aja `/verify` kerran.
- Ajettu: `./dev full` commitilla 86e36e3 (69 vaatimusta, kaikki 172 mutaatiota kaadettu, selainkoe läpi), `./dev quick` (109 Node-testiä, tyyppitarkistus), `python3 -m unittest discover -s checks` (48 ok), `python3 checks/integration.py` (Docker läpi).
- Riskit: sanalistaan perustuva sulkeminen ei ole todistus tahallista kiertoa vastaan; avoimia joukkoja voi oikeassa projektissa olla paljon, jolloin valikoiva ajo säästää vähän (mittaa pilotissa); selaimessa ei ole koottua katselmointia; `toteuta` vaatii Isolagentin.

## Valmistunut 28.12.2026 · selainkäyttö kännykältä (Fable, macOS arm64)

- **FX-REMOTE-01**: `serve --port=PORTTI --origin=https://NIMI` hyväksyy paikallisen osoitteen lisäksi yhden nimetyn https-osoitteen (tarkoitettu `tailscale serve` -välitykselle samalla koneella). Kuuntelu on yhä vain 127.0.0.1. Avain säilyy tiedostossa `~/.fxtive/remote.key` (0600). Testi `factory/tests/adapters.mjs` (named private address) epäonnistui ensin viestillä Tuntematon valinta ja löysi toteutuksen aikana virheen, jossa pyyntö ilman Origin-otsaketta meni läpi.
- Kapealla näytöllä viestikenttä taittuu yhdeksi riviksi, kun keskustelua luetaan, ja avautuu napautuksesta (selainkoe, vaihe mobile; `./dev full` läpi tämän jälkeen). Operaattorin havainto kännykältä: malli ei näe tiedostojen sisältöä, ellei tiedostoja valita. Korjattu selaimessa: lähetys ilman omaa valintaa (Keskustele ja Vaatimusmuutos) hakee tiedostot samalla paikallisella haulla kuin Kokoa konteksti ja näyttää ne esikatselussa poistettavina (selainkoe, vaihe mobile). Sama koskee tilaa Ehdota muutosta: operaattorin linjaus 28.12.2026 on, ettei käyttäjän tarvitse tuntea koodia eikä valita muokattavia tiedostoja. Muutos rajautuu yhä mallille näytettyihin tiedostoihin, ja diffi, testit ja hyväksyntä ovat ennallaan. Pääte ei tee samaa.
- Kosketusnäytön tyylit: kentät 16 px, painikkeet vähintään 40 px. Tarkistettu kuvakaappauksista 390 px leveydellä, ei automaattista testiä.
- Ajettu: `./dev full` (70 vaatimusta, kaikki 176 mutaatiota kaadettu, selainkoe läpi), `./dev quick` (110 Node-testiä, tyyppitarkistus), `python3 -m unittest discover -s checks` (ok), `python3 checks/integration.py` (Docker läpi).
- Operaattori kokeili 28.12.2026: `tailscale serve --bg 4173` Macilla ja Safari iPhonessa avasivat työtilan etäosoitteesta. Kännykän pitää olla samassa tailnetissä. Työnkulkua (ehdotus, hyväksyntä, `/land`) ei ole vielä käyty kännykällä läpi. ROADMAP C3 ja E2 sisältävät operaattorin linjaukset GitHub-hyväksyjistä ja etäkäytöstä.

## Valmistunut 28.12.2026 · yksi kenttä ja yksi polku (Fable, macOS arm64) · D19

- **FX-TRACE-26**: selaimen oletus on yksi kenttä (tila `auto`): kysymys saa vastauksen, muutospyyntö vaatimusehdotuksen, eikä tilasta ole polkua tiedoston muuttamiseen. Työtavat ovat asetuksessa Näytä työtavat (selaimen muisti, osoitekohtainen).
- **M-NOREQ** (FX-TRACE-03): lähtötason omaavassa projektissa muutosjoukon tallennus vaatii nimetyn, hyväksytyn kriteerin. Tarkoituksellinen rajamuutos: testi "ordinary refactoring…" nimeää nyt kriteerin ja tarkistaa, että ilman sitä tallennus hylätään.
- Selain: Katselmoi ja tallenna kaikki (`land`), esikatselun tekniset luvut koko syötteen alla.
- Ajettu: `./dev full` (71 vaatimusta, kaikki 181 mutaatiota kaadettu, selainkoe läpi), `python3 -m unittest discover -s checks` (48 ok), `python3 checks/integration.py` (Docker läpi).
- Kokeilematta oikealla mallilla: tulkitseeko malli kysymyksen ja muutospyynnön oikein yhden kentän ohjeella. Tekemättä: `toteuta` selaimessa, yksi tilanäkymä, päätteen yhden kentän tila.

- **FX-MODEL-04** (28.12.2026): `--codex=MALLI[:TASO]` välittää Codexille mallin ja päättelytason; ilman valintaa käytössä on Codexin oma oletus ja vastaus sanoo sen. Operaattorin koneella Codex CLI 0.180.0 on asennettu ja kirjautunut, ja sen mallilistassa on `gpt-6.3-astra` (oletustaso low). Oikeaa Codex-kutsua ei ole tehty. Operaattorin toive: paras malli suunnitteluun, designiin ja katselmointiin, kevyempi triviaaliin; yksi käynnistyskomento ja asetustiedosto (ei toteutettu).

- **FX-MODEL-05** (28.12.2026): `fxtive serve` ilman valintoja lukee `~/.fxtive/config.json`; roolit `chat` ja `review` valitsevat selaimen oletusmallin, Opus on valittavissa (`--claude`), tilauskohtainen käyttö lasketaan tiedostoon `~/.fxtive/usage.json` ja täysi tilaus pysäyttää uuden kutsun (D19 tarkennus). Kokeilematta oikeilla palveluilla: rajan tunnistus palvelun virheviestistä on arvaus sanoista (usage limit, rate limit, quota). Rooli `work` on asetuksessa mutta pääte käyttää yhä mallia vm-fable. Gemini: operaattori toivoo sovitinta, CLI ei ole asennettu.

- **Palvelun omat rajatiedot** (28.12.2026, FX-MODEL-05): Claude Coden taustatila (`--output-format stream-json`) palauttaa tapahtuman `rate_limit_event` (5 h ja viikko: käyttöaste, nollausaika, tila). Varmennettu yhdellä oikealla Fable-kutsulla operaattorin luvalla. Fxtive lukee ne jokaisesta vastauksesta. Codex: ensimmäinen oikea kutsu epäonnistui viestiin "Your workspace is out of credits"; operaattorin täytettyä krediitit kutsu mallilla `gpt-6.3-astra` ja valinnalla `--effort low` onnistui. `codex exec --json` ei kerro rajoja, mutta `codex app-server` vastaa pyyntöön `account/rateLimits/read` ilman mallikutsua (5 h ja viikko: usedPercent, resetsAt). Fxtive kysyy sen esikatselussa enintään kerran minuutissa. Rajapinta on Codexin kokeelliseksi merkitsemä. Palvelun kieltäytymisviesti näytetään nyt sellaisenaan ja Codexin verkkohaku suljetaan valinnalla `--web-search disabled` (0.180.0).

- **Operaattorin ensimmäinen päätekokeilu oikealla Isolagentilla** (28.12.2026): `fxtive chat --vm` ja malli vm-fable vastasivat kahdesti, eli keskustelukutsu virtuaalikoneen läpi toimii oikeasti. `toteuta`-ajoa ei vielä tehty. Palaute: pääte tulosti mallin koko ohjetekstin, vaati sanan kyllä joka viestille, `/req` oli käsittämätön eikä mistään nähnyt, mitä ollaan rakentamassa. Korjattu (FX-TRACE-26): opastus alussa, yksi kenttä, lyhyt esikatselu (`/input` näyttää koko syötteen), Enter lähettää, tiedostot haetaan itse, ehdotus tuodaan heti hyväksyttäväksi. Ohjeeni "/req ask PYYNTÖ" oli lisäksi paikkamerkki, jonka operaattori kirjoitti sellaisenaan.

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

## Valmistunut 28.12.2026 · aloitusnäkymä päätteeseen ja selaimeen (Fable, macOS arm64) · FX-HOME-01

Syy: operaattorin ensimmäinen päätekokeilu ("mistä tiedän mitä ollaan rakentamassa tai mihin tarttua"). Codexilta (`gpt-6.3-astra`, high) pyydettiin operaattorin luvalla yksi arvio suunnitelmasta; siitä otettiin järjestys (tavoite → yksi seuraava askel → muu odottava → käynnissä → kunto), tehtävän nimeäminen pyynnön mukaan, tyhjien osioiden piilotus ja se, ettei jokaista keskustelua pakoteta vaiheisiin.

- `factory/home.mjs` (puhdas) laskee näkymän; moottorin lukukomento `home` kokoaa sille README:n ensimmäisen kappaleen, vaatimuspäätöksen, keskustelut ja tilausten tilan. Ei mallikutsua, ei kirjoitusta.
- Pääte alkaa näkymästä. Enter avaa seuraavan askeleen, numero muun odottavan kohdan, `/home` näyttää näkymän uudelleen. Askel on sama komento, jonka käyttäjä voisi kirjoittaa (`/req review N`, `/land`, `/req approve`, `/req baseline`, `/delegate …`), joten jokainen päätös kysytään edelleen omassa kohdassaan.
- Selain alkaa näkymästä eikä enää avaa viimeisintä keskustelua itse (tarkoituksellinen muutos; selainkoe päivitetty). Logon painallus palaa näkymään.
- Tarkoitukselliset odotusmuutokset: päätteen alkutekstin kaksi väitettä (`Projektissa on 0 vaatimusta`, `Kirjoita kysymys…`) korvattu näkymän teksteillä; `commands.mjs`-testin oletuskomentoihin lisätty `home`; selainkokeen uudelleenkäynnistyskohta avaa keskustelun näkymän painikkeesta.
- Ei tehty Codexin ehdotuksista: käyttäjän vahvistama projektin tavoite omana tietonaan (nyt README), ehdotusdialogin painikkeet "Pyydä korjausta / Jätä myöhemmäksi", selkokielinen kuvaus muutoksesta ennen tallennusta, keskeytyneen tai epäonnistuneen työn oma tila näkymässä. Codex ehdotti myös mallikutsun vahvistukseksi "l = lähetä, Enter = peru"; pidettiin Enter lähettää, koska operaattori nimenomaan valitti ylimääräisestä vahvistussanasta.
- Selaimessa askel `work` vain avaa tehtävän: `toteuta`-painike odottaa taustatyötä (ROADMAP E5).

## Valmistunut 28.12.2026 · aloitusnäkymän ulkoasu ja tiedostot keskustelussa (Fable, macOS arm64)

- Selaimen aloitusnäkymä piirretään: seuraava askel korttina, tehtävän vaihe viisiportaisena janana, kolme lukua (osoitetut kriteerit, testien tila, odottavien määrä). Luvut tulevat `home`-komennon kentästä `health` ja vaihe odottavan kohdan kentästä `stage` (FX-HOME-01, yksikkötesti).
- Vastauksessa mainittu projektitiedosto on painike, joka avaa tiedoston. Muutoksen otsikko avaa koko tiedoston niin, että poistuvat rivit ovat punaisia ja tulevat vihreitä paikallaan. Vain selainkokeessa (`capture/factory.mjs`), ei mutaatiota.
- Operaattorin linjaus D20 (yleiskäyttöinen työkalu, projektista erillinen, Isolagent suositus) kirjattu; puuttuva työ on ROADMAP A4. Mitään D20:n kohtaa ei ole vielä toteutettu.
- Tekemättä: "mitä muuttui viimeksi" aloitusnäkymään, päätteen vastaava tiedostonäkymä.

## Valmistunut 28.12.2026 · käyttöönoton tarkistus ja agenttityö taustalla (Fable, macOS arm64)

Operaattorin lupa: jatka suunniteltuja töitä itsenäisesti ja käytä Codexia suunnittelun ja katselmoinnin tukena. Codexilta (`gpt-6.3-astra`, high) pyydettiin suunnitelma-arvio ja koodikatselmointi, yksi kutsu kumpaankin.

- **`fxtive doctor` (FX-SETUP-01, D20, ROADMAP A4 kohta 1):** asennukset ryhmittäin, Claude Coden ja Codexin kirjautuminen, asetustiedosto ja mitä puuttuva asia estää. Ajaa vain `claude auth status` ja `codex login status`.
- **Agenttityö taustalla (FX-WORK-02, ROADMAP E5):** `delegate` ottaa valinnan `background: true`, palaa heti ja lisää tuloksen keskustelun uusimpaan tilaan (`db.amend`). Pysäytys ei tuo mitään. Sammuneen palvelimen jälkeen työ todetaan kerran keskeytyneeksi, kun aikaraja + 5 min on ohi. Täysi tilaus ei aloita työtä ilman valintaa `over`. Kansio on valinnainen: oletus `PROJEKTI-tyo-…` projektin vieressä. Pääte odottaa työn loppuun kuten ennen.
- **Yksi jatko rajan nollauduttua (FX-WORK-02):** operaattorin pyytämä, tarkoituksellinen poikkeus sääntöön "ei automaattisia uusintoja". Vain aloituksessa annetulla luvalla (`resume: true`), vain jos palvelun viimeisin oma ilmoitus näyttää 5 h ikkunan vähintään 80-prosenttisesti käytetyksi ja antaa tulevan nollausajan ja viikko on alle 90 %. Odotus kirjataan keskusteluun kellonaikoineen, ehdot tarkistetaan uudelleen, jatko on uusi kiintiöön laskettava kutsu samassa työkopiossa, enintään kerran.
- **Selain:** hyväksyttyjen kriteerien muistiinpanossa ja aloitusnäkymässä on Toteuta agentilla. Dialogi näyttää tehtävän, katot ja kulutusvaroituksen; jatkolupa on valitsematon valintaruutu.
- **Codexin katselmoinnista korjattu:** lupa luetaan kerran aloituksessa, mittarin virhe ei voi hukata tulosta, palautettu rajavirhe kirjataan rajaksi, pelkkä virheteksti ei riitä jatkon perusteeksi, täynnä pysyvä ikkuna peruu jatkon. Ei muutettu: aikarajaan päättyneen työn osittainen tulos tuodaan yhä ehdotukseksi (vanha, tarkoituksellinen käytös).
- **Rajoitteet:** agenttityö virtuaalikoneessa ei itse tuota palvelun rajailmoitusta, joten jatko toimii vain, jos samalla tilauksella on tehty tavallinen Claude-kutsu, jonka ilmoitus on tallessa. Selaimen Toteuta-polulla ei ole selainkoetta (vaatii virtuaalikoneen); moottorin puoli on yksikkötesteissä. Palvelimen sammuessa virtuaalikoneen työ voi jäädä käyntiin omaan aikarajaansa asti. Ensimmäinen oikea agenttiajo tehtiin myöhemmin samana päivänä (katso "ensimmäinen oikea koko ketju").

## Valmistunut 28.12.2026 · viimeksi tallennettu muutos ja pääte asetustiedostosta (Fable, macOS arm64)

- Aloitusnäkymä nimeää viimeksi projektiin tallennetun muutoksen tiedostot (`changed`, FX-HOME-01, M-UNSAVEDCHANGED). Selaimessa nimet avaavat tiedoston ja Näytä muutos vie keskustelun kohtaan. README:n Markdown-linkit näytetään tekstinä.
- `fxtive chat` ilman valintoja lukee `~/.fxtive/config.json`:n: `fxtive chat` (yksi projekti) tai `fxtive chat NIMI` (kansion nimi). Luvat ja mallit tulevat tiedostosta, oletusmalli on `roles.chat`. Mikä tahansa kirjoitettu valinta tai olemassa oleva kansio toimii kuten ennen (FX-MODEL-05, `chatArgs`, M-FILEADDSFLAGS, M-ANYPROJECT).
- Tekemättä: pääte ei kirjaa kulutusta mittariin eikä näytä tilauksen rajoja; `fxtive setup` (ROADMAP A4 kohta 2); tutkimusrooli (C0).

## Valmistunut 28.12.2026 · asetukset kysymällä (Fable, macOS arm64)

- `fxtive configure` (FX-SETUP-02, D20, ROADMAP A4 kohta 2): kysyy projektit, luvat ja mallit, näyttää tiedoston ja kirjoittaa sen vain k-vastauksella (0600, tmp + rename). Nimet `setup` ja `init` ovat vanhan GitHub-kulun käytössä, siksi `configure`.
- ROADMAP A4:stä tekemättä: olemassa olevan projektin käyttöönotto (`fxtive init` on varattu, nimi päätettävä), uusi projekti pohjasta yhdellä komennolla, kovakoodattujen oletusten katselmus.

## Valmistunut 28.12.2026 · verkkotutkimus kolmessa askeleessa (Fable, macOS arm64) · FX-RESEARCH-01, ROADMAP C0

- Selaimen kentän vieressä on Tutki verkosta. (1) `brief`: valittu malli tuntee projektin ja vaatimukset, ei verkkoa, ja kirjoittaa toimeksiannon. (2) `search`: mallitunnus `web` = Claude Code Haiku-mallilla, ainoana työkaluna WebSearch, enintään 12 vuoroa ja 12 hakua, tyhjässä kansiossa; saa vain toimeksiannon. (3) Tulkitse projektin kannalta: tavallinen `auto`-viesti, jolle annetaan juuri se hakutulos merkittynä epäluotettavaksi (`research: N`).
- Hakutulos ei kuulu keskustelun historiaan eikä näy myöhemmille viesteille. `web` ei vastaa muissa tiloissa, eikä mikään muu malli hae. Jokainen askel kulkee esikatselun kautta.
- Codexin tietoturvakatselmoinnista korjattu: tulos ei enää jää kiinnitetyksi (pysyvä injektioriski), tulkinta nimeää tuloksen, hakujen määrälle oma katto (`CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION`), toimeksiantoa ei katkaista hiljaa, selaimen teksti ei lupaa liikoja. Ei muutettu: hakuvaiheen teksti voi olla myös käyttäjän oma (ei pakotettu tallennettuun toimeksiantoon), koska esikatselu näyttää täsmälleen lähtevän tekstin.
- Kokeiltu yhdellä oikealla kutsulla Fxtiven kutsupolun läpi: Haiku vastasi lähteineen, rajatiedot luettiin (5 h 11 %, viikko 9 %).
- Tekemättä: pääte ei tunne tutkimusaskelia; selainkoe ei kata niitä (moottori ja kutsun valinnat ovat yksikkötesteissä); `roles.research` asetuksiin; WebFetch ei ole käytössä (sivuja ei avata, vain hakutulosten tiivistelmät); Gemini.

## Valmistunut 28.12.2026 · ehdotusdialogin vastaukset ja verkkotutkimus päätteessä (Fable, macOS arm64)

- Vaatimusehdotuksen dialogissa on kolme vastausta: hyväksy, Pyydä korjausta (täyttää kentän aloituksella) ja Jätä myöhemmäksi. Dialogi kertoo, ettei hyväksyminen vielä muuta koodia. Hyväksynnän jälkeen avautuu Toteuta agentilla -dialogi, jos agenttityö on käytössä (selainkoe kattaa kaksi ensimmäistä).
- Päätteessä `/web KYSYMYS` vie verkkotutkimuksen kolme askelta läpi, jokainen omalla vahvistuksellaan (FX-RESEARCH-01, M-NOSEARCHER).
- ROADMAP A4 kohta 5: haku koodista ei löytänyt henkilökohtaisia polkuja, tilejä, organisaatioita tai projektinimiä (vain demosisältö ja testien esimerkkinimet). Jäljellä olevat yhden käyttäjän oletukset: suomenkielinen käyttöliittymä ainoana kielenä, vaatimustunnisteen muoto `ABC-1`, testiajurit node:test ja Python unittest, tarkistin TypeScriptille.

## Valmistunut 28.12.2026 · olemassa olevan projektin käyttöönotto näkyviin (Fable, macOS arm64) · ROADMAP A4 kohta 3

- Käyttöönotto oli jo olemassa (`/req adopt`: inventaario, testiprofiili ja luonnokset luvalla), mutta sitä ei löytänyt. Nyt aloitusnäkymä ohjaa siihen, kun projektilla ei ole vaatimuksia mutta on testitiedostoja (FX-HOME-01, M-NOADOPTSTEP, M-ADOPTBLIND). Päätteessä askel on `/req adopt`, selaimessa dialogi Ota projekti käyttöön, joka näyttää löydetyn ja kirjaa luonnokset vasta painikkeesta.
- Selaimen käyttöönottodialogilla ei ole selainkoetta; moottorin `adopt` on aiemmissa testeissä.
- A4:stä jäljellä: uusi projekti yhdellä komennolla (kohta 4).

## Valmistunut 28.12.2026 · ensimmäinen oikea koko ketju kokeiluprojektissa (Fable, macOS arm64)

Operaattorin ehdotus: puhdas kokeiluprojekti, jossa agentti toimii ihmisen roolissa. Projekti on `~/code/fxtive-kokeilu/huone` (kopio `starter/`-pohjasta), sen tila kansiossa `~/code/fxtive-kokeilu/.tila` (ei `~/.fxtive`), ajuri `~/code/fxtive-kokeilu/aja.mjs` (ei repossa). Ajuri kutsuu moottoria oikeilla `invoke`- ja `work`-toiminnoilla askel kerrallaan.

- **Ketju meni läpi oikeilla malleilla:** aloitusnäkymä → käyttöönotto (ROOM-1 luonnokseksi) → lähtötaso → pyyntö omin sanoin (Fable isännällä, 27 s) → vaatimusehdotus (2 pyydettyä, 3 lisäehdotusta, 1 kysymys, 2 ristiriitahavaintoa) → hyväksyntä (4 kriteeriä) → agenttiajo Isolagentin virtuaalikoneessa (`vm-fable`, 37 s) → tuonti kahtena muutosjoukkona (testit vaatimukselle ROOM-1 ja toteutus) → `land` (testit, tallennus, 11 testiä linkitetty nimen mukaan, tehtävä suljettu) → päätös KUNNOSSA, 5/5 kriteeriä osoitettu. Projektin omat testit erikseen ajettuna: 14/14.
- **Kokeilussa löydetyt ja korjatut:** (1) aloitusnäkymä sanoi "Este" kriteeristä, jolla ei vielä ole testiä, vaikka se on tekemätöntä työtä: nyt "N kriteeriltä puuttuu vielä testi"; (2) ehdotuksen alkuperä näkyi "tuntematon": nyt moottori kirjaa vastanneen mallin (tarkoituksellinen odotusmuutos päätetestissä: `käsin liitetty vastaus`); (3) "testejä ei ole ajettu" heti tallennuksen jälkeen toisessa prosessissa: nyt tallennettu näyttö riittää; (4) viimeksi tallennettu muutos näytti vain testit: peräkkäin tallennetut muutosjoukot ovat yksi muutos; (5) agentin yhteenveto tuli englanniksi: tehtävänanto pyytää tehtävän kielellä ja koodia lukemattomalle; (6) hauras testi paljasti oikean virheen: samalla millisekunnilla kirjattu palvelun ilmoitus ei korvannut kieltäytymistä, nyt järjestys ratkaisee.
- **Löydetty, ei korjattu:** ehdotuksen avoimeen kysymykseen ("duplicate vai banned") ei voi vastata käyttöliittymässä, vastaus jää kirjaamatta; käyttöönotto ei tunnista silmukassa nimettyjä testejä (starterin `rooms.test.mjs`), joten ROOM-1/C-1 jäi ilman testiä kunnes agentti kirjoitti uudet; agentti ei päivittänyt speksiä `docs/specs/rooms.md`; `land` kirjoittaa projektiin ilman, että ajuri näyttää diffiä (käyttöliittymät näyttävät).
- Kokeilun voi toistaa: `cd ~/code/fxtive-kokeilu && FX_REPO=… FX_BIN=…/.fxtive-dev/fxtive node aja.mjs home|ask|review|accept|work|land`. Ehdotus: tehdään tästä `./dev trial`, joka luo tuoreen projektin joka kerralla.

## Valmistunut 28.12.2026 · toinen kokeilu: uusi projekti tyhjästä, miinapeli kaksinpelillä (Fable, macOS arm64)

Operaattorin pyyntö: testiprojektina selaimessa pelattava miinanraivauspeli, johon keksitään kaksinpeli, ja lopuksi tarkistus Fxtiven toiminnasta. Projekti `~/code/fxtive-kokeilu/miinat` aloitettiin tyhjästä (README, package.json, AGENTS.md, tyhjä testiprofiili), tila `~/code/fxtive-kokeilu/.tila-miinat`, sama ajuri (`PROJ=miinat`). Minä tein ihmisen päätökset.

- **Tulos:** 28 vaatimusta, 47 kriteeriä, kaikki hyväksytty lähtötasoon ja osoitettu testillä; päätös KUNNOSSA. Peli: `src/game.mjs` (356 riviä, puhtaat säännöt), `ui.mjs`, `index.html`, `style.css`, viisi testitiedostoa, 102 testiä läpi. 5 Fable-keskustelukutsua ja 7 agenttiajoa Isolagentissa (30–415 s, yksi hylätty tuonnissa ja ajettu uudelleen). Kokeilin peliä itse oikeassa selaimessa (Playwright, yksin- ja kaksinpeli, vaalea ja tumma, puhelinleveys): ei virheitä.
- **Käsin tehty mutaatiokoe pelin säännöille** (ei Fxtiven toiminto): 24 sääntömuutosta (naapurit, turvallinen avaus, ketju, vuorot, pisteet, sakot, liput, päättyminen, voittaja, koot), 24 kaatui testeihin.
- **Löydetty ja korjattu Fxtivessä:** (1) korjauspyyntö ei vienyt edellistä ehdotusta mallille, koska pitkä ehdotus ylitti historian 4000 tavun rajan ja putosi pois: nyt viimeisin päättämätön ehdotus kulkee kokonaisena omassa kentässään (`factory/chat.mjs`, M-OPENPROPOSAL, M-PROPOSALWHOLE); (2) saman keskustelun ehdotuksen saattoi hyväksyä kahdesti, jolloin vaatimukset kahdentuivat: jo kirjattu kohta ei ole enää valittavissa (M-TAKENONCE); (3) agentin tehtävänanto oli epäselvä ja agentti muokkasi rekisteriä ja olemassa olevaa testitiedostoa, minkä tuonti oikein hylkäsi kokonaan: tehtävänanto sanoo nyt, että nimetyn vaatimuksen testit menevät uuteen tiedostoon, rekisteriin ei kosketa ja testin nimi kirjoitetaan kokonaisena merkkijonona (silmukassa rakennettu nimi jätti R-3/C-2 ja C-3 ilman linkkiä); (4) 8 vaatimuksen raja agenttitehtävässä sanotaan virheilmoituksessa.
- **Löydetty, ei korjattu (operaattorin päätettäviä tai myöhempää työtä):**
  - Uuden projektin ensimmäinen ehdotus tuotti 28 vaatimusta, mutta agenttitehtävään mahtuu 8. Työ piti jakaa käsin neljään erään. Selaimen "Toteuta agentilla" ei tätä jaa.
  - Tehtävän kriteerit (`scope`) tulevat viimeisimmästä hyväksynnästä, eivät agentille nimetyistä vaatimuksista. `land` sulki tehtävän ja näytti rajatun päätöksen KUNNOSSA, vaikka koko projektin päätös oli ESTETTY (R-3/C-2 ja C-3 ilman testiä).
  - Jo toimivalle käytökselle ei voi tuoda todistavaa testiä agentin kautta: hyväksymistestin pitää epäonnistua vanhalla koodilla. Kiersin tuomalla testitiedoston käsin ja linkittämällä nimen mukaan (`propose auto: 'links'`). Käsin muokattu `fxtive.tests.json` (lisätty testitiedosto) ei tuottanut havaintoa.
  - Nimen mukaan linkitys hyväksyy minkä tahansa testin, jonka nimi alkaa kriteerin tunnuksella: R-3/C-1 ("pienin koko 9×9, 10 miinaa") oli "osoitettu" testillä "tuntematon koko hylätään". Vastaavuutta ei arvioi kukaan.
  - Malli käytti ehdotuksessa avainta `å`, kun a–z loppui: kohta ohitettiin virheellisenä.
  - Aloitusnäkymä sanoi "Anna hyväksytty vaatimus toteutettavaksi", kun vaatimukset olivat luonnoksia ilman lähtötasoa, ja "Viimeksi valmistui" näyttää keskustelun viimeisen pyynnön eikä tehtyä työtä.
  - Keskustelun kutsuraja täyttyi viidennellä kutsulla; agenttiajojen käyttö kirjautuu mittariin nollina (ei merkkimääriä, ei rajatietoa).
  - Tyhjän projektin aloitus vaati käsin tiedon testiprofiilin muodosta (`minTests` vähintään 1): ROADMAP A4 kohta 4 (uuden projektin komento) on yhä tekemättä.
  - Kohdeprojektille ei ole mutaatiokoetta eikä ulkoasun tarkistusta: agentti sanoi itse, ettei voinut katsoa ruutua. Tumman teeman vika, jonka raportoin, oli osin oman kuvakaappaukseni ajoitus (värisiirtymä kesken); agentti päätteli tämän oikein ja sanoi sen epävarmaksi.

## Valmistunut 29.12.2026 · kokeilun avoimet kohdat ja automaattinen rikkomiskoe (Fable, macOS arm64) · FX-TRACE-27, FX-TRACE-28, FX-SETUP-03

Operaattorin pyyntö: mutaatiokoe kohdeprojektille ainakin aika ajoin, ja toisen kokeilun "korjaamatta jäi" -kohdat.

- **Automaattinen rikkomiskoe (FX-TRACE-27):** `factory/mutants.mjs` tuottaa tiedostosta pieniä, joka kerralla samoja rikkomuksia ilman jäsennintä ja ilman mallia. Moottorin `probe {auto: true, file, max}` ajaa enintään 30 kappaletta, kunkin yksityisessä kopiossa koko testivalinnalla, kertoo huomattujen määrän ja luettelee huomaamatta jääneet rivit. Epäonnistunut testi saa riittävyysnäytön (`killed`). Tulos tallentuu luotettuun tilaan ja näkyy aloitusnäkymässä, myös vanhentuneena. Pääte: `/req probe auto TIEDOSTO [MÄÄRÄ]`. Selain: tiedostonäkymän painike Rikkomiskoe. Kokeiltu miinapelissä: `src/game.mjs` 21/30 huomattu 64 sekunnissa; huomaamatta jäi mm. miinalaskurin lippuehto, voittotekstin ehto ja `exploded`-kenttä, loput ovat satunnaisgeneraattorin vakioita ja oletusarvoja.
- **Tehtävä pitää kriteerinsä (FX-TRACE-28):** samassa keskustelussa hyväksytty toinen ehdotus lisää avoimen tehtävän kriteereihin eikä korvaa niitä. Agentille nimetyistä vaatimuksista tulee tehtävä, jos avointa ei ole. `land` palauttaa `remaining` (kriteerit ilman läpäistyä näyttöä) ja `project` (koko projektin päätös tehtävän päätöksen rinnalla). Olemassa oleva viesti "Tehtävää ei voi sulkea: …" on ennallaan.
- **Suuri tehtävä erissä:** aloitusnäkymä tarjoaa enintään kahdeksan vaatimusta kerrallaan ja vain ne, joilla on osoittamaton kriteeri, ja kertoo, montako jää seuraaviin eriin. Selaimen dialogi sanoo saman.
- **Todistavat testit:** `land {proof: true}` (pääte `/land proof`, selaimessa painike pysähdyksen jälkeen) tallentaa testit, jotka osoittavat jo toimivaa käytöstä. Tarkoituksellinen rajan muutos, käyttäjän nimenomaisella valinnalla: oletus (testin pitää epäonnistua vanhalla koodilla) on ennallaan, todistavien pitää mennä läpi nykyisellä koodilla, valinta on osa vahvistustunnistetta, jää viestiin (`proof: true`) eikä toteutuksen muutos kulje mukana. **Operaattorin hyväksyttävä:** tämä täydentää D12:n testimuutossääntöä.
- **`fxtive new KANSIO` (FX-SETUP-03, ROADMAP A4 kohta 4):** pienin projekti, jonka moottori hyväksyy. Ei kirjoita kansioon, jossa on sisältöä. Moduuli `factory/scaffold.mjs`.
- **Tarkoitukselliset testimuutokset:** M-RED, M-AUTOSCOPE ja M-LANDORDER osoittavat samaa käytöstä uudessa kohdassa; M-AUTOSCOPE siirtyi vaatimukseen FX-TRACE-28, koska agentille nimetyt vaatimukset asettavat nyt tehtävän myös ilman ehdotusta. Yhtään olemassa olevaa odotusta ei muutettu.
- Tarkistukset: `./dev full` exit 0 (81 vaatimusta, 275 mutaatiota kaadettu, selainkoe PASS), `python3 -m unittest discover -s checks` OK (48), `python3 checks/integration.py` Docker smoke test passed.
- **Yhä auki toisesta kokeilusta:** nimen mukaan linkitys ei arvioi, osoittaako testi kriteerin; ehdotuksen avain a–z loppuu 26 kohtaan; aloitusnäkymän "Viimeksi valmistui" ja luonnosvaiheen sanamuoto; agenttiajojen käyttö mittarissa nollina; selainkokeet eivät kata uusia painikkeita (Rikkomiskoe, todistava tallennus, eräilmoitus); rikkomiskoe ajetaan yksi tiedosto kerrallaan pyynnöstä, ei ajastettuna.
- **Operaattorin linjaus 29.12.2026:** CI-ajot kannattaa tehdä omalla palvelinkoneella eikä GitHubissa, jonka rajat tulevat vastaan, kun PR:iä on paljon. Sopii nykyiseen: Fxtive ei asenna isännöityä ajuria, ja testit sekä rikkomiskoe ajetaan paikallisesti. Ajastettu ajo palvelinkoneella on luonteva seuraava askel.

## Valmistunut 29.12.2026 · ajastettava rikkomiskoe ja todistavan tallennuksen hyväksyntä (Fable, macOS arm64) · FX-TRACE-29

- **Operaattori hyväksyi todistavan tallennuksen 29.12.2026** (D12:n täydennys): aina läpi menevä testi pitää estää, mutta puuttuvan testin lisäämistä toimivalle koodille ei. Operaattorin huomio: rikkomiskoe näyttää, osaako sellainen testi epäonnistua. Todistavan tallennuksen tulos (`advice`) ohjaa nyt rikkomiskokeeseen (M-PROOFADVICE).
- **Rikkomiskoe ilman nimettyä tiedostoa (FX-TRACE-29):** `probe {auto: true, next: 1–10}` ottaa toteutustiedostot, joiden nykyistä sisältöä ei ole kokeiltu (kokeilemattomat ensin, sitten vanhin koe), ja palauttaa `pending` ja `unnoticed`. Pääte: `/req probe auto` ilman tiedostoa (kolme kerrallaan). Aloitusnäkymä kertoo odottavien määrän, kun koetta on käytetty kerran.
- **`fxtive sweep --node-tests [--files=N] [--max=N] [--json] KANSIO`:** sama ajastettua työtä varten omalla koneella, operaattorin CI-linjauksen mukaisesti. Paluukoodi kertoo tilan (0 tai 3), ei vain tämän ajon uutisia. Fxtive ei ajasta itse; cron-esimerkki on VAATIMUSTENHALLINTA.md:ssä.
- Testi epäonnistui ensin viestillä "Rikkomiskoe tehdään toteutustiedostolle…" (nimetön ajo puuttui) ja todistavan neuvon testi kentän puuttumiseen.
- Rajat: luotettuun tilaan mahtuu 200 tiedoston tulos; selaimessa ei ole painiketta nimettömälle ajolle; testien muuttuminen ei vanhenna koetta, vain toteutustiedoston muutos.

## Valmistunut 29.12.2026 · Git-historia tallennuksista (Fable, macOS arm64) · FX-GIT-01, ROADMAP C6–C7

- Operaattorin linjaus: uuteen projektiin `git init` ja paikalliset commitit. `factory/vcs.mjs` (kiinteät git-komennot, ei verkkoa): `fxtive new` tekee repon ja ensimmäisen commitin; `land` tekee yhden commitin kirjoittamistaan tiedostoista sekä rekisteristä ja testiprofiilista, viestinä tehtävän otsikko ja vaatimustunnisteet. Käyttäjän muu työ jää koskematta, repoton kansio jää repottomaksi, hylätty commit kerrotaan eikä kumoa tallennusta. Moottori saa toiminnon valintana `vcs` (pääte ja selain antavat sen, JSON-rivirajapinta ei).
- **Oletus, jonka operaattori voi kumota:** commit tehdään aina, kun projekti on repo, ilman erillistä asetusta. Kysytty operaattorilta, vastausta ei vielä ole.
- **Tarkoituksellinen testimuutos:** `factory/tests/scaffold.mjs` odottaa uuteen kansioon nyt myös `.git`-kansion.
- Kirjattu työjonoon, ei toteutettu: uusi projekti selaimesta ja GitHub-repon luonti luvan takana (C6), yleiset keskustelut ja koko ruudun pääte (C7).
- Rajat: commit käyttää käyttäjän omaa Git-identiteettiä ja ajaa repon hookit; allekirjoitus, joka kysyy salasanaa, epäonnistuu 20 sekunnin aikarajaan ja kerrotaan. Otsikko "Uusi keskustelu" päätyy viestiin sellaisenaan, jos keskustelua ei ole nimetty.

## Valmistunut 29.12.2026 · katselmointihaara (Fable, macOS arm64) · FX-GIT-02, ROADMAP C3a

- Operaattorin linjaus: PR-polku ja agentin kanssa keskustelu siellä on tärkeimpiä ominaisuuksia, sama pitää onnistua ilman GitHubia, päähaaran historia selkeänä. Fxtive ei luo eikä hallinnoi GitHub-repoja.
- `branch` (pääte `/branch`): avoimet muutosjoukot yhtenä commitina haaraan `fxtive/tehtava-TUNNUS` nykyisen HEADin päälle Gitin putkikomennoilla ja omalla indeksillä. Kansio, käyttäjän indeksi ja valittu haara eivät muutu, hookeja ei ajeta. `land` poistaa haaran, kun kaikki avoimet muutosjoukot on tallennettu.
- Käyttäjä voi jo nyt puskea haaran itse ja avata PR:n; Fxtive ei puske.
- Rajat: selaimessa ei ole painiketta; jos muokattavassa tiedostossa on käyttäjän oma commitoimaton muutos, se näkyy haarassa, koska muutosjoukko on tehty työpuun tiedostoa vasten; haara rakennetaan joka kerta uudestaan, joten kierrosten välinen ero ei vielä näy; sovitusvirheelle ("ei enää sovi projektin nykyiseen tilaan") ei ole omaa testiä.
- Seuraava askel: ROADMAP C3a kohta 1 (diffi ja rivikommentit selaimessa, kommenteista korjauspyyntö agentille).

## Valmistunut 29.12.2026 · katselmointikierros ilman GitHubia (Fable, macOS arm64) · FX-REVIEW-01, ROADMAP C3a askel 1

- Moottorin `delegate` ottaa `comments` (1–20, tiedosto ja rivi valinnaisia): agentti ajetaan uudestaan samassa työkopiossa kommenttien ja alkuperäisen tehtävän kanssa, onnistunut tuonti korvaa katselmoidut työkopion muutosjoukot ja merkitsee uusiin `round` (kierros, edellisestä muuttuneet tiedostot) sekä kirjaa muistiinpanon. Epäonnistunut ajo tai tuonti jättää vanhan ehdotuksen avoimeksi. `work.changes` tallentuu nyt viestiin, jotta kierros saa samat testiluvat; vanhoissa keskusteluissa se puuttuu ja kierros ajetaan ilman testilupia.
- Pääte: `/review [TIEDOSTO[:RIVI]] KOMMENTTI`, `/review send`, `/review clear`. Selain: Kommentoi tätä kohtaa, Kommentoi koko ehdotusta, Lähetä N kommenttia agentille korjattavaksi, Näytä Git-haarana.
- Operaattorin linjaus 29.12.2026: GitHubissa oleva PR yhdistetään GitHubin kautta, paikallinen katselmointi tallennetaan Fxtivessä ilman GitHubia.
- Operaattorin linjaus 29.12.2026, tehty (FX-GIT-02 muutettu tarkoituksella): `/branch` uudestaan lisää korjaukset haaraan uutena commitina eikä rakenna haaraa uudestaan; edennyt päähaara tulee yhdistämiscommitina; squash vasta tallennuksessa. Testin odotus "yhä yksi commit" vaihdettiin tämän linjauksen mukaiseksi.
- Rajat: kommentit koskevat vain agentin (työkopion) ehdotuksia, eivät mallin yksittäisiä muutosehdotuksia. Selaimen kommentit ovat muistissa lähetykseen asti ja katoavat sivun latauksessa. Uusia painikkeita ja `/review`-komentoa ei ole kokeiltu käsin eikä selainkokeessa; oikealla Isolagentilla kierrosta ei ole ajettu. Kierroksen ero näytetään tiedostotasolla, ei rivitasolla.

## Valmistunut 29.12.2026 · koko ruudun pääte ja rajojen näyttö (Fable, macOS arm64) · FX-TUI-01, FX-HOME-01, ROADMAP C7

- Operaattorin palaute kuvakaappauksesta 29.12.2026, tehty: näkymä on oletus päätteessä (`--plain` pitää rivit, putki saa aina rivit); viestit piirretään kirjoittajan ja numeron kanssa muotoiltuina (`factory/web/prose.mjs`, sama jäsennin selaimessa dynaamisella tuonnilla), ehdotuksen JSON-häntä ei näy, keskustelun vaihto tyhjentää ruudun; värit, työskentelyanimaatio, yläpalkissa rajat lyhyesti oikealla; Toiminnot-lista, yhden näppäimen kyllä/ei, välilyönti liittää tiedoston, kohdistin ja historia viestikentässä, väritetty diffi, leveät merkit. Kokeiltu pseudopäätteessä käsin-tilassa. Kokeilematta: oikea mallikutsu, SSH, selaimen uusi muotoilu käsin (selainkoe meni läpi, mutta se ei tarkista muotoilua).
- `fxtive chat --full`: `factory/tui.mjs` (puhdas: näppäimet, tila, piirto) ja `factory/screen.mjs` (raakatila, vaihtoehtoinen ruutupuskuri). `terminal.mjs`:n komentosilmukka käyttää nyt `io.ask`/`out`-paria, jonka antaa joko readline tai koko ruutu, joten kaikki komennot toimivat molemmissa. Oma ANSI-toteutus, ei riippuvuuksia. Kokeiltu pseudopäätteessä (aloitusnäkymä, tiedostolista, tiedoston avaus, /help, Ctrl-C), ei oikealla mallikutsulla eikä SSH:n yli.
- Operaattorin pyynnöstä samana päivänä: oma viesti piirretään viestinä, käsin-tilan syöte menee tiedostoon `~/.fxtive/manual-input.txt`, vaatimusehdotuksen vastaukset ovat valikko (`io.choose`), hiiri (rulla, painallus; `FXTIVE_MOUSE=0` pois), `NO_COLOR`. Vaatimusehdotuksen valikko kokeiltu pseudopäätteessä (`/req propose`), hiiri vain testeissä.
- Rajat: hiiri vie päätteen oman tekstinvalinnan (macOS-päätteissä Option tai Fn pohjassa valinta toimii); muut tekstikysymykset kuin vaatimusehdotus (esimerkiksi perustelu, rikottu versio, käsin-tilan vastaus) kirjoitetaan yhä; valikkoa ei voi napsauttaa hiirellä; yhdistelmäemojit (ZWJ) voivat yhä siirtää reunaa.
- Rajojen näyttö: aloitusnäkymä näyttää aina jokaisen palvelun uusimman oman ilmoituksen (5 h, viikko, kellonaika) tai sen puuttumisen. `usageMeter` siirtyi `ledger.mjs`:ään ja pääte käyttää samaa `~/.fxtive/usage.json`-tiedostoa kuin selain. Seuraus: päätteessäkin täysi Claude-tilaus estää `/delegate`-aloituksen, eikä päätteessä ole vielä ohitusvalintaa. Codexin rajoja ei kysytä päätteessä erikseen (selain kysyy esikatselussa).

## Valmistunut 29.12.2026 · projektinäkymä (Fable, macOS arm64) · FX-PLAN-01, D21, ROADMAP C10

- `factory/plan.mjs` (puhdas: `change`, `view`, `lines`, `valid`), `planStore` tiedostossa `factory/ledger.mjs` (`~/.fxtive/plan/PROJEKTI.json`, versio, haltijan nimeävä varaus, kokonainen korvaus), moottorin `plan`-komento (kysely, `open`, `find`, `change` + `rev`), päätteen `/plan`, `/idea`, `/next`, selaimen Projekti-painike ja näkymä.
- Varauksen omistajuus tarkistetaan nyt myös luotetun tilan tallennuksissa (`lockedFile`, sama korjaus kuin suunnitelmalle).
- GPT-Astralta (Codex, tilauksen kautta, synteettinen aineisto) pyydettiin suunnittelukritiikki ja toteutuksen katselmus; tulokset D21:ssä.
- Testit: `node --test factory/tests/plan.mjs` (10 testiä: laskutusesimerkki moottorin läpi, 1 000 kohdetta, kaksi samanaikaista muutosta, keskeytynyt tallennus, väärä projekti, katkennut viite), `factory/tests/terminal.mjs` (projektinäkymä päätteessä), selainkoe `capture/factory.mjs` (kohta project view; kuvat `SHOTS=KANSIO node capture/factory.mjs .fxtive-dev/fxtive`).
- Ulkoasu uusittu operaattorin palautteesta (29.12.): leveä ikkuna, vasemmalla lista ja oikealla ehdotus ja Seuraavaksi-lista, tilapalkki, rivit tilapisteellä, tyhjän projektin opastus, jäsennyslomake avattavana, kännykässä koko ruutu. Vain `factory/web/app.js`, `style.css` ja selainkokeen valitsimet muuttuivat. Ajettu: `./dev quick`, selainkoe PASS, Python-tarkistukset OK, Docker smoke test passed. `./dev full` ajamatta tämän muutoksen jälkeen. Ei kokeiltu oikealla projektilla, jossa on kymmeniä vaatimuksia.
- Operaattorin löytämät viat 29.12.: tulokseton haku jätti umpikujaan, ja ulkoasu-uudistus perui kirjoituksen kentissä (käsittelijä palautti false). Korjattu. Uudet tarkistukset: `factory/tests/web.mjs` (FX-WEB-01, M-WEBKEYCANCEL), selainkoe kirjoittaa kaikki kentät näppäin kerrallaan ja tarkistaa, että projektinäkymä mahtuu ikkunaansa leveällä ja kännykän leveydellä. `./dev quick` ajaa selainkokeen, kun `factory/web/` tai `capture/factory.mjs` on muuttunut eikä commitoitu (`--browser` pakottaa). Ajettu: `./dev full` exit 0 (88 vaatimusta, 368 mutaatiota kaadettu) ennen quick-muutosta; quick kokeiltu ilman selainmuutosta ja sen kanssa. Commit a107fdc on historiassa selainkoe punaisella, 7bbe143 korjaa. Avoin: yleinen umpikujatarkistus näkymille, vanhentuneen palvelimen varoitus, retkipelin kaltaisen projektin (speksit ilman rekisteriä) tunnistus projektinäkymässä.
- Rajat ja seuraavat askeleet: ROADMAP C10. Tärkein puuttuva on C9:n kytkentä (agentin tekemättä jääneet kohdat ideoiksi).

## Valmistunut 29.12.2026 · resurssitiedostot työkopion tuonnissa (Fable, macOS arm64) · FX-EDIT-10, D22, ROADMAP D4

Operaattorin hyväksyntä 29.12.2026: binääriresurssit kuuluvat hyväksyntäpolkuun. Samalla linjattu: maksullisia äänipalveluita ei integroida, ja Claude Design kytketään automaattisesti vain, jos se onnistuu kätevästi.

- **Tehty:** `/candidate` ja agenttityön tuonti tuovat uuden resurssitiedoston (png, jpg, webp, gif, avif, ico, svg, glb, ogg, mp3, wav, m4a, flac, woff, woff2, ttf, otf, mp4, webm; enintään 24 Mt, muutosjoukossa 64 Mt) samaan muutosjoukkoon. Muutos kantaa nimen, koon ja tavujen SHA-256-tiivisteen; tavut pysyvät työkopiossa ja luetaan sieltä vasta hyväksynnässä, katselmointihaarassa ja tallennuksessa. Eri tavut samalla nimellä hylkäävät koko tallennuksen. Kumoaminen poistaa resurssin vain, kun sisältö on yhä kirjoitettu. `/branch` ja `/land` vievät tavut Gitiin sellaisinaan. Pääte ja selain näyttävät nimen, koon ja polun työkopiossa. Agentin tehtävänanto kertoo säännöt.
- **Rajat:** projektissa jo olevaa resurssia ei voi korvata eikä poistaa (kumoaminen vaatisi vanhojen tavujen säilytyksen, D3). Tekijän työkopiossa ei ole projektin nykyisiä resursseja, joten agentti ei näe niitä. Resurssit eivät kuulu testikopioon eivätkä näyttöön: testi ei voi lukea resurssia, eikä resurssin muutos vanhenna tulosta. Selaimessa ei ole esikatselua: kuva katsotaan polusta. Työkopion poistaminen ennen hyväksyntää pysäyttää tallennuksen virheilmoitukseen. Mallin yhden vuoron ehdotus ei voi tuoda resurssia. Muutosjoukon 64 muutoksen katto koskee myös resursseja.
- **Tarkoituksellinen rajamuutos:** `list()` palauttaa resurssit omana listanaan, eikä niitä enää lasketa viestiin "joita Fxtive ei lue". Agentin tehtävänanto ei enää sano, että kuvat pudotetaan.
- **Claude Design, kokeiltu 29.12.2026 operaattorin luvalla:** Design on Claude Coden interaktiivisen istunnon työkalu (claude.ai-tilin Design-tyyppi, tulos on tilin yksityinen sivu). Isännän interaktiivisessa istunnossa työkalut ovat käytössä. Virtuaalikoneen taustatilassa niitä ei ole: yksi oikea `claude -p` -kutsu kertakäyttöisessä VM:ssä (Claude Code 2.1.353, Team-kirjautuminen, ilman `--strict-mcp-config`-valintaa) ilmoitti, ettei sillä ole yhtään artifact-työkalua eikä design-komentoa. Fxtiven nykyinen agenttiajo ei siis voi tehdä designia. Kokeilematta: interaktiivinen istunto virtuaalikoneessa. Toimiva reitti nyt käsin: oma interaktiivinen Claude Code -istunto työkopiossa (`/workcopy`), design ja toteutus sinne, tulos `/candidate`-tuonnilla kuvineen. Operaattorin päätettävä ennen yhden komennon kytkentää: ajetaanko design-istunto isännällä (toimii varmasti, poikkeus D12:n rajaan, sama avoin valinta kuin D20:n eristämätön agenttityö) vai virtuaalikoneessa (säilyttää rajan, vaatii yhden interaktiivisen kokeen).
- **Tilin liittimet virtuaalikoneessa, havaittu ja suljettu 29.12.2026 (FX-WORK-03):** virtuaalikoneen Claude-kirjautuminen on koko claude.ai-tilin kirjautuminen, ja tilin liittimet (Gmail, Drive, Docs, Calendar, Meetings ja muut) kuuluvat tiliin, eivät koneeseen. `claude mcp list` VM:ssä näytti ne yhdistettyinä. Tarkennus samana päivänä: "yhdistetty" tarkoittaa, että liittimen palvelin vastasi, ei että tilillä olisi lupa sen tietoihin. Isännän istunnossa Googlen liittimet (Gmail, Drive, Docs, Sheets, Slides, Calendar) tarjosivat vain kirjautumistyökalun, eli niihin ei ollut annettu pääsyä; toimivat työkalut olivat liittimillä Meetings, Claude Docs ja Claude Data, joten todellinen altistus koski niitä. Verkkolokin mukaan ne kulkevat osoitteen `mcp-proxy.anthropic.com` kautta, joka kuului sallittuun alueeseen `.anthropic.com`. Korjaus: VM-profiilin sääntöihin kielto `!mcp-proxy.anthropic.com` (`vm.go`), joka voittaa sallivat säännöt. Todennettu oikeassa VM:ssä: jokainen liitin epäonnistuu (403), yhdistettyjä 0, ja `fxtive smoke claude` vastaa yhä (yksi mallikutsu). Operaattorin asennettu profiili `~/.eng/v030/vm/flavors/claude-eng-claude/isolagent.toml` on päivitetty käsin, vanha tiedosto vieressä päätteellä `.ennen-liitinestoa`. Toisella koneella sama pitää tehdä itse: `vm-init` ei korvaa olemassa olevaa tiedostoa. Rajat: ei tiedetä, käyttikö mikään aiempi agenttiajo liittimiä; agenttiajon `--strict-mcp-config` jätti ne todennäköisesti lataamatta, mutta sitä ei ole kokeiltu. Kielto nojaa yhteen isäntänimeen: jos palvelu vaihtaa reittiä, liittimet voivat palata, joten tunnuksen siirto pois koneesta (`claude setup-token`, D23) on yhä pysyvämpi korjaus. Codex-profiilia ei ole tarkistettu vastaavasti.
- **Testit:** `./dev quick` (selainkoe mukana, läpi), `./dev check` (89 vaatimusta, kaikki 374 mutaatiota kaadettu, mukana M-ASSETBOUND, -KEEP, -LOCK, -UNDO, -SIZE, -BLOB), `python3 -m unittest discover -s checks` (ok), `python3 checks/integration.py` (Docker läpi). `./dev full` ajamatta tämän muutoksen jälkeen.
- **Operaattorin linjaus 29.12.2026 (D23):** Isolagentin ulkopuolella mallilla ei ole työkaluja. Verkkotutkimuksen hakuaskel isännällä (WebSearch, WebFetch) on linjauksen vastainen poikkeus ja odottaa päätöstä. Design-istunto kuuluu tämän vuoksi virtuaalikoneeseen.
- **Operaattorin uusi pyyntö 29.12.2026, kirjattu ROADMAP C11:** uusin versio ajoon kehitys- tai testiympäristöön käyttöliittymästä. Ei toteutettu; ensimmäinen kohdetyyppi on operaattorin valinta.
- **Seuraava pieni askel:** nykyiset resurssit tekijän työkopioon ja testikopioon kokorajalla (avoin valinta: mitä tehdään, kun projektin resurssit ylittävät rajan), sitten kuvan esikatselu selaimen muutosjoukossa. Sen jälkeen yksi käsin tehty Design-kierros retkipelissä kitkan kirjaamiseksi.

## Valmistunut 29.12.2026 · uusi projekti selaimesta (Fable, macOS arm64) · FX-SETUP-04, ROADMAP C6

- **Tehty:** asetusten uusi kenttä `root` nimeää yhden kansion, johon käyttöliittymä saa luoda projektin. Selaimen painike Uusi projekti kysyy nimen, luo pohjan ja Git-repon, avaa projektin heti ja kirjaa sen asetustiedostoon. Moottorin komento `create` on tarjolla vain kirjoitusluvalla ja sovittimen kanssa; nimi on pelkkä nimi (ei polkua, pistettä, välilyöntiä), juuri ei saa olla linkki, olemassa olevaan kansioon ei kirjoiteta, ja täysi 12 projektin lista hylkää luonnin ennen kirjoitusta.
- **Tarkoituksellinen rajamuutos:** `server.mjs` saa tuoda `scaffold.mjs`:n (quality/architecture.mjs), koska palvelin on sovitin, joka antaa moottorille luontitavan. Selainkoe saa asetustiedoston ja Git-nimen omaan väliaikaiseen kotikansioonsa.
- **Rajat:** jos asetustiedostoon kirjaus epäonnistuu, projekti on käytössä vain palvelimen käynnissäolon ajan ja siitä kerrotaan. Päätteen näkymässä ei ole luontia. `fxtive configure` ei kysy `root`-kenttää: se lisätään tiedostoon käsin.
- **Havainto selainkokeesta, korjaamatta:** yksi ajo kaatui kerran vanhassa vaiheessa "Ehdotus tai projekti muuttui" (capture/factory.mjs, hyväksyntä projektin muututtua dialogin aikana); neljä seuraavaa ajoa meni läpi. Mahdollinen ajoitusriippuvuus kokeessa, syytä ei selvitetty.
- **Operaattorin suunta 29.12.2026 seuraavaksi (a–e):** keskustelut helposti palattavina kysymys–vastaus-pareina; suunnitelmat näkyvissä ja "tee seuraava", myöhemmin itsenäinen eteneminen; Claude ja Codex yhteistyössä eristettyinä; edistymisen seuranta, kuvat Playwright-testeistä ja oma kokeilu; sujuva Git (katselmointi haarana tai PR:nä, tai sovittu nopea tila suoraan päähaaraan). Ylläpitäjän järjestys: (1) selain ja Playwright virtuaalikoneen kuvaan, agentin kuvakaappaukset näkyviin muutosjoukossa, staattinen esikatseluosoite (C11); (2) keskustelun kysymysluettelo ja lukemattomat; (3) usean tehtävän ajo peräkkäin luvalla ja katolla; (4) Codex-työtila virtuaalikoneessa; (5) projektikohtainen Git-työtapa.

## Valmistunut 29.12.2026 · esikatselu omasta portistaan (Fable, macOS arm64) · FX-PREVIEW-01, ROADMAP C11 kohdetyyppi 1

- **Tehty:** asetusten `preview: { port, origin? }` käynnistää `fxtive serve`n yhteydessä toisen kuuntelijan osoitteessa 127.0.0.1. Se tarjoaa käynnissä olevan projektilistan projektit polusta `/NIMI/` (kansio avaa `index.html`:n), tekstitiedostot koosta riippumatta ja resurssit tavuina. Selaimessa projektivalikon alla linkki Kokeile selaimessa, joka käyttää etäosoitetta, kun ohjausnäkymä on avattu etänä. Käynnistys tulostaa esikatselun osoitteen.
- **Rajat:** vain staattiset tiedostot levyltä, eli tallennettu tila; avointa ehdotusta ei voi esikatsella ennen hyväksyntää. Palvelinta tarvitsevaa sovellusta ei käynnistetä (kohdetyyppi 2: käynnistyskomento virtuaalikoneessa ja portin julkaisu). Esikatselussa ei ole avainta: sen näkee jokainen, joka pääsee osoitteeseen, eli oma kone ja oma Tailscale-verkko. Jokainen pyyntö käy projektin tiedostolistan läpi, mikä on hidasta suuressa projektissa. Asetus luetaan vain asetustiedostosta, komentorivivalintaa ei ole. `fxtive configure` ei kysy kenttää.
- **Selainkokeen ajoitusvika korjattu:** vaihe "Ehdotus tai projekti muuttui" muutti projektia ennen kuin dialogin uudelleenpiirto oli valmis; koe odottaa nyt verkon hiljenemistä. Neljä peräkkäistä ajoa läpi.
- **Operaattorin linjaukset 29.12.2026:** etäkäyttö vähintään selaimella käytettävään localhost-kehityspalvelimeen; GitHub-push on projektikohtainen asetus (ei toteutettu, C6). Tunnus `claude setup-token` luodaan isännällä Team-tilin asetuskansiolla; profiilin muutos odottaa operaattorin ilmoitusta.

## Valmistunut 29.12.2026 · virtuaalikone ilman tilin kirjautumista (Fable, macOS arm64) · FX-WORK-03, D23

- **Tehty:** operaattori loi tunnuksen (`claude setup-token`, Team-tilin asetuskansio) ja tallensi sen avainnippuun. Claude-profiili ei enää estä tunnusta (`vm.go`, `[secrets]`), sallii verkosta vain osoitteen `api.anthropic.com` ja kieltää yhä liittimien välityspalvelimen nimeltä. `control/guest.py` hyväksyy tunnuksen vain Isolagentin paikkamerkkinä (`isolagent-…`); oikea tunnus vieraassa hylätään. `fxtive login claude` tulostaa ohjeen eikä avaa kirjautumista.
- **Todennettu oikeassa VM:ssä:** vieraan ympäristössä on vain paikkamerkki; `claude auth status` kertoo `oauth_token`; `claude mcp list` kertoo, ettei liittimiä ole; `fxtive smoke claude` vastaa ja verkkolokissa on vain `api.anthropic.com`. Vanha tallennettu claude.ai-kirjautuminen poistettu koneen tilakansiosta (`.credentials.json`), minkä jälkeen tila oli `loggedIn: false` ilman tunnusta. Operaattorin asennettu profiili päivitetty käsin; vanhat tiedostot vieressä (`config.toml.ennen-tunnusta`, `isolagent.toml.ennen-liitinestoa`). Käytetty kolme pientä mallikutsua.
- **Rajat:** oikeaa agenttiajoa (`/delegate`) ei ajettu uudella profiililla, vain `smoke`. Tunnuksen tilausta ei voi tarkistaa koodista: se on se tili, jolla operaattori kirjautui selaimessa luontihetkellä. Tunnus vanhenee aikanaan (Claude Coden mukaan pitkäikäinen), jolloin se luodaan uudelleen. Codex-profiili on ennallaan: kirjautuminen on yhä vieraassa.
- **Claude Design, interaktiivinen koe VM:ssä (operaattorin pyytämä):** ohjasin interaktiivista Claude Code -istuntoa virtuaalikoneessa näennäispäätteen kautta, kun koneessa oli vielä claude.ai-kirjautuminen. Komentovalikossa näkyivät `/design` ja `/design-sync`, ja malli luetteli `mcp__claude-artifacts__*`-työkalut, vaikka liittimien välityspalvelin oli kielletty. Design-artifaktin luontia ei kokeiltu. Johtopäätös: Design toimii VM:ssä vain interaktiivisena ja vain claude.ai-kirjautumisella, eli ei tunnuksella toimivassa agenttiprofiilissa. Ehdotus: erillinen design-profiili omalla Isolagent-asetuksellaan (kirjautuminen vieraassa, `.claude.ai` sallittu, liittimet kielletty), käytössä vain operaattorin käynnistämässä design-istunnossa. Toteuttamatta.

## Valmistunut 29.12.2026 · välitykset käynnistyksessä (Fable, macOS arm64) · FX-REMOTE-02

- **Tehty operaattorin pyynnöstä:** asetus `tailscale: true` antaa `fxtive serve`n käynnistykselle luvan lisätä nimettyjen ts.net-osoitteiden välitykset (`tailscale serve --bg --https=PORTTI PAIKALLINEN`). Suunnitelma on puhdas funktio (`factory/tailnet.mjs`): oikein oleva välitys jätetään, muualle johtavaa porttia ei korvata, vain `serve` (ei `funnel`), mitään ei poisteta. Käynnistys tulostaa, mitä lisättiin tai miksi ei.
- **Operaattorin asetuksiin lisätty:** `preview` (portti 4174, etäosoite portissa 8443), `root: ~/code/fxtive-projects` (kansio luotu) ja `tailscale: true`. Varmuuskopio `~/.fxtive/config.json.ennen-esikatselua`.
- **Rajat:** palvelimen puolen ajoa (komennon suoritus ja asetuksen portti) ei kata yksikkötesti eikä mutaatio; vain suunnitelma ja asetuksen lukija on testattu. Välityksiä ei poisteta, kun palvelin sammuu tai asetus poistetaan: ne jäävät Tailscaleen, kunnes ne poistaa itse (`tailscale serve --https=PORTTI off`).

## Valmistunut 29.12.2026 · projektin poisto (Fable, macOS arm64) · FX-SETUP-05

- **Tehty operaattorin pyynnöstä:** moottorin komento `remove` ja selaimen painike Poista projekti. Ensin katsaus (keskustelujen määrä, uusi kansionimi), sitten vahvistus katsauksen vahvisteella ja projektin nimellä. Kansio nimetään ensin uudelleen (`NIMI-DELETED`, varattuna `-DELETED-2` jne.); vasta sen onnistuttua poistetaan keskustelut (`store.drop`), suunnitelma ja luotettu tila, ja projekti lähtee käynnissä olevasta listasta ja asetuksista.
- **Rajat:** keskustelujen poisto on pysyvä eikä siitä tehdä vientiä ensin. Projektin työkopiot ja Git-työpuut muualla levyllä jäävät paikalleen. Jos asetuksista poisto epäonnistuu, siitä kerrotaan. Päätteessä komentoa ei ole. Uudelleen nimetty kansio ei palaudu projektiksi itsestään: se lisätään asetuksiin käsin, ja keskustelut ovat silloin poissa.
- **Operaattorin huomio 29.12.2026:** eri projektien kehityspalvelimet ovat eri porteissa. Staattinen esikatselu käyttää yhtä porttia ja projektikohtaista polkua; kehityspalvelimille (C11 kohdetyyppi 2) tulee projektikohtainen portti ja välitys. Toteuttamatta.

## Valmistunut 29.12.2026 · selain virtuaalikoneessa ja kuvakaappaukset näytöksi (Fable, macOS arm64) · FX-SHOT-01

- **Tehty:** Claude-virtuaalikoneen kuvassa on Chromium ja Playwright 1.56.1 (`vm.go`, `vmBrowser`): komento `playwright` ja paketti, jonka työkopion skripti löytää asentamatta mitään (`/node_modules` on linkki). Operaattorin kuva rakennettu uudelleen (1 min 55 s) ja kokeiltu: komento ja ESM-skripti ottivat kuvan virtuaalikoneessa, ja kuva näkyi isännällä. Työkopion kansion `fxtive-shots/` kuvat tuodaan näytöksi viestiin (`m.shots`), tallennetaan `~/.fxtive/media/PROJEKTI/TIIVISTE` (`mediaStore`), haetaan komennolla `shot` ja näytetään selaimessa muutosjoukon vieressä; napsautus avaa kuvan suurena. Kansio ei koskaan tule muutosjoukkoon. Projektin poisto poistaa myös kuvat.
- **Oikea agenttiajo uudella profiililla, 29.12.2026:** yksi `delegate` moottorin läpi väliaikaisessa projektissa (laskurisivu, 44 s, 14 vuoron ja 8 minuutin katto). Agentti muutti kolme tiedostoa, kokeili sivua selaimessa tietokoneen ja kännykän leveydellä ja jätti neljä kuvaa; tuonti toi muutosjoukon ja kuvat erikseen, eikä projektiin tullut `fxtive-shots`-kansiota. Samalla todentui tunnuksella toimiva profiili ja pelkkä `api.anthropic.com` oikeassa agenttityössä. Ajoa ei tehty selaimen kautta: kuvien näkyminen selaimessa on selainkokeessa synteettisellä kuvalla.
- **Tarkoituksellinen muutos:** tekijän tehtävänanto tiivistetty, koska selainohje nosti sen yli kokeilun 3000 tavun rajan (nyt 2696). Resurssityyppien luettelo on tehtävänannossa enää yleisnimin.
- **Rajat:** kuvia ei siivota (ne poistuvat vain projektin poistossa), ei viedä haaraan tai PR:ään eikä näytetä päätteessä. Kuvan sisältöä ei tarkisteta: pääte ratkaisee tyypin. Avointa ehdotusta ei vieläkään voi kokeilla ennen hyväksyntää, eikä kehityspalvelimia käynnistetä (C11 kohdetyyppi 2, projektikohtaiset portit). Codex-kuvassa ei ole selainta. Isännän Playwright-testisovitinta ei ole: selain on agentin käytössä, ei hyväksynnän ratkaisevassa tarkistuksessa.

## Valmistunut 30.12.2026 · ehdotuksen kokeilu ennen tallennusta (Fable, macOS arm64) · FX-PREVIEW-01

Operaattorin ensimmäinen oma kokeilu selaimesta (`~/code/fxtive-projects/browser-3d-effects`) toi kaksi havaintoa: agentti sanoi, ettei ympäristössä ole selainta, ja Kokeile selaimessa näytti tyhjää.

- **Syyt:** palvelin oli käynnistetty ennen kuin selainohje tuli agentin tehtävänantoon (käynnissä oleva palvelin käyttää käynnistyshetken koodia), ja esikatselu näytti vain tallennetun tilan, vaikka työ oli vielä hyväksymättä työkopiossa. Tyhjä projekti vastasi pelkällä "Ei löydy".
- **Tehty:** esikatselu näyttää myös projektin vieressä olevat tekijän työkopiot (`copies`: kansio, jonka `.fxtive-base.json` on sen vieressä), etusivu erottelee tallennetun tilan ja tallentamattomat työkopiot, ja työkopiosta tuodussa muutosjoukossa on linkki Kokeile tätä ehdotusta selaimessa (`m.copy`). Kansio ilman `index.html`-tiedostoa kertoo syyn ja listaa tiedostonsa. Kokeiltu uudella koodilla operaattorin oikeaa työkopiota vasten koskematta käynnissä olevaan palvelimeen: demo aukeaa.
- **Rajat:** vain projektin kanssa samassa kansiossa oleva työkopio näkyy. Mallin yhden vuoron ehdotusta (ei työkopiota) ei voi kokeilla ennen tallennusta. Työkopion sivu on agentin kirjoittamaa koodia: se ajetaan operaattorin selaimessa esikatselun osoitteessa, jolla ei ole pääsyä ohjausnäkymään. Vanhoja työkopioita ei siivota, joten lista kasvaa.
- **Opittua käytöstä:** koodimuutos ei tule voimaan käynnissä olevaan palvelimeen. Operaattorille pitää sanoa uudelleenkäynnistyksestä joka kerta, tai palvelimen pitää kertoa itse, että uudempi versio on rakennettu.

## Valmistunut 30.12.2026 · tiedostosivu, tiedostot ilman valintaa ja historian läpikäynti (Fable, macOS arm64) · FX-PREVIEW-01, FX-CTX-05, ROADMAP F

- **Tiedostosivu:** jokaisella projektilla ja työkopiolla on esikatselussa sivu `/NIMI/?tiedostot`; työkopion sivu merkitsee tallennetusta tilasta poikkeavat tiedostot (muuttunut, uusi) ja kertoo niiden määrän. Tyhjä projektisivu linkittää suoraan projektin omaan tallentamattomaan työhön.
- **Tiedostot ilman valintaa:** operaattorin huomautus 30.12.2026, että selaimessa pitää yhä valita tiedostoja. Haku liitti jo osumat itse, mutta kun viestin sanat eivät osuneet mihinkään, mukaan tuli vain yleiskuva (README, package.json) ja näkymä kehotti valitsemaan tiedostot. Nyt yleiskuvan rinnalle liitetään enintään kolme päätason lähdetiedostoa (`workflow.mjs` `suggest`), ja kehotus on poistettu. Tarkkaa tilannetta, jossa operaattori joutui valitsemaan, ei toistettu: korjaus koskee sitä polkua, jonka koodista löysin.
- **Historian läpikäynti:** operaattorin omat viestit neljästä istunnosta käytiin läpi. Puuttuneet asiat ovat ROADMAPin uudessa osassa F (F1–F6).
- **Testit:** `./dev quick`, `./dev check` (kaikki 412 mutaatiota kaadettu), Python-tarkistukset. Docker-integraatio ajamatta tämän muutoksen jälkeen.

## Valmistunut 30.12.2026 · kehitysideat selaimesta ylläpitoon (Fable, macOS arm64) · FX-FEEDBACK-01, ROADMAP F7 vaihe 0

- **Miksi:** operaattori haluaa kehittää Fxtiveä itseään selaimesta ja arvioi, että etäkäytössä syntyy paljon kehitysideoita. Koko omakehitys (F7) vaatii kolme puuttuvaa osaa, joten ensin tehtiin ideoiden talteenotto.
- **Tehty:** moottorin komento `feedback`, selaimen painike Idea Fxtiven kehittämiseen, tallennus `~/.fxtive/feedback.jsonl` (`feedbackBox`), ja ylläpitäjän `./dev feedback [--done]`. `./dev handoff` kertoo, jos ideoita odottaa.
- **Ylläpitäjälle:** aja istunnon alussa `./dev feedback`, kirjaa ideat työjonoon ja siirrä ne sivuun valinnalla `--done`. Ideat ovat operaattorin omaa tekstiä ja voivat mainita hänen projektejaan: älä kopioi niitä testiaineistoon.
- **Rajat:** päätteen näkymässä ei ole kirjausta. Ideaan ei liity kuvakaappausta eikä keskustelua, josta se syntyi.

## Valmistunut 30.12.2026 · projektin oma palvelin virtuaalikoneessa (Fable, macOS arm64) · FX-SERVE-01, ROADMAP C11 kohdetyyppi 2 ja F7 vaihe 1

- **Tehty:** `fxtive _factory-run KOPIO ISÄNNÄN_PORTTI VIERAAN_PORTTI MINUUTIT` (`vm.go` `vmRun`) käynnistää virtuaalikoneen, julkaisee yhden portin isännän osoitteeseen 127.0.0.1 ja ajaa käyttäjän komennon (`timeout N sh -c KOMENTO`, ympäristössä `PORT` ja `HOST`). `_factory-stop NIMI` sammuttaa koneen. `factory/runner.mjs` tekee kertakäyttöisen kopion (teksti ja resurssit), varaa vapaan portin, odottaa oikeaa vastausta ja siivoaa. Moottorin komento `server` (tila, käynnistys, pysäytys), asetukset `~/.fxtive/projects/TUNNISTE.json` (`projectPrefs`), selaimen painike Kehityspalvelin. Tailscale-välitys portille lisätään asetuksen `tailscale` luvalla.
- **Kokeiltu oikealla virtuaalikoneella:** Node-palvelin käynnistyi 2 sekunnissa, vastasi isännän portista 4200, pysäytys sulki portin ja sammutti koneen, projektiin ei kirjoitettu mitään ja komento jäi muistiin. Selaimen dialogia ei ole ajettu oikeaa konetta vasten: selainkoe tarkistaa vain, että painike on piilossa ilman virtuaalikonetta.
- **Kaksi löydettyä vikaa matkalla:** isännän portti hyväksyy yhteyden ennen kuin vieraan palvelin on ylhäällä, joten valmius todetaan vasta vastauksesta; ja portti 4190 on selainten estolistalla, joten estetyt portit ohitetaan ja alue on 4200–4219.
- **Rajat:** virtuaalikoneessa ei ole verkkoa, eikä riippuvuuksia asenneta: `npm install` ei toimi, joten palvelimen pitää pärjätä kuvan Nodella ja Pythonilla. Palvelin elää enintään viikon (operaattorin pyyntö 30.12.2026, aiemmin 120 minuuttia) ja vain niin kauan kuin `fxtive serve` on käynnissä; jos `serve` tapetaan, kone sammuu vasta aikarajaansa. Palvelimen tulostetta ei näytetä käynnissä ollessa. Koneessa on sama tunnuksen paikkamerkki kuin agentilla, eli projektin koodi voisi kutsua mallipalvelua tilauksella (sama asema kuin agentilla itsellään). Yksi palvelin projektia kohti.
- **Seuraavaksi F7:ssä:** ehdokasohjelman rakennus työkopiosta ja käynnistys omalla tilakansiollaan (vaihe 2). Se tarvitsee Go-kääntäjän ja Node-riippuvuudet virtuaalikoneeseen tai rakennuksen isännällä, mikä on oma päätöksensä: isännällä rakentaminen ajaisi agentin kirjoittamaa koodia isännällä.

## Valmistunut 30.12.2026 · vanhentuneen palvelimen huomautus ja kehityspalvelimen viimeistely (Fable, macOS arm64) · FX-HOME-02, FX-SERVE-01

- **Vanhentunut palvelin (ROADMAP F1):** `init` kertoo kentässä `stale`, kun ohjelmatiedosto on rakennettu uudelleen palvelimen käynnistyksen jälkeen. Selain näyttää huomautuksen pääsarakkeen yläosassa (ei sivupalkissa, joka on kännykällä piilossa). Selainkoe ajaa nyt ohjelman kopiota, jotta se voi vanhentaa sen koskematta operaattorin käyttämään tiedostoon.
- **Kehityspalvelin:** tilan yhteydessä näkyy palvelimen viimeisin tuloste (12 riviä) ja Päivitä-painike; työkopiosta tuodussa muutosjoukossa on painike Käynnistä tämä ehdotus palvelimena.
- **Rajat:** huomautus perustuu tiedoston muutosaikaan, joten pelkkä tiedoston koskettaminen laukaisee sen. Päätteen näkymässä huomautusta ei ole.

## Valmistunut 30.12.2026 · kysymysluettelo ja näkemättömät (Fable, macOS arm64) · FX-CHAT-01, ROADMAP F4

- **Tehty:** selaimen otsikkorivillä Kysymykset: omat viestit luettelona (aika, ensimmäinen rivi, "ei vastausta"), valinta vierittää viestiin ja korostaa sen hetkeksi. Keskustelulistassa "● uutta" niissä keskusteluissa, joiden versio on uudempi kuin viimeksi avattu. Avattaessa sen jälkeen tulleet viestit saavat reunamerkin. Puhtaat apufunktiot `outline` ja `unseen` ovat `web/prose.mjs`:ssä yksikkötestein; selainkoe avaa luettelon ja valitsee kysymyksen.
- **Rajat:** nähty-tieto on selaimen omassa muistissa (`localStorage`, 400 viimeisintä), ei palvelimella: toisella laitteella merkinnät alkavat tyhjästä. Merkintää ja korostusta ei ole selainkokeessa. Luettelo ei hae keskustelujen yli.

## Valmistunut 30.12.2026 · projektikohtainen työtapa ja push luvalla (Fable, macOS arm64) · FX-GIT-03, ROADMAP F5

- **Tehty:** jokaisella projektilla on oma työtapa projektin ulkopuolella (`~/.fxtive/projects/TUNNUS.json`, kenttä `work`): `review` (oletus) tai `direct`, ja erikseen push-lupa (oletus ei). Valinta tehdään Uusi projekti -dialogissa ja sitä muutetaan painikkeesta Työtapa. Katselmoidussa työtavassa agentin ehdotus viedään saapuessaan automaattisesti haaralle `fxtive/tehtava-TUNNUS` ja siitä jää rivi keskusteluun; kokeilevassa haaraa ei tehdä. Moottorin komennot `policy` ja `push`; `vcs.mjs` sai funktiot `outgoing` (lukee vain repoa) ja `push`.
- **Push:** vain luvalla ja kaksivaiheisesti. Ensin näytetään etärepo, haara ja lähtevät commitit; vahvistus lähettää täsmälleen näytetyn commitin (`git push ETÄ SHA:refs/heads/HAARA`). Ei pakotusta, ei haarojen poistoa, osoitteen salasanaa ei näytetä. Etärepo on käyttäjän itse lisäämä `origin` (tai ainoa etärepo); Fxtive ei luo sitä. Katselmointihaaran voi puskea Katselmointihaara-dialogista, nykyisen haaran Työtapa-dialogista.
- **Rajan muutos, tarkoituksellinen:** `vcs.mjs` oli tähän asti kokonaan verkoton. Nyt yksi funktio käyttää verkkoa ja käyttäjän omia Git-tunnuksia, vain vahvistuksella. Pushissa ajetaan repon oma `pre-push`-hook isännällä; `.git` ei näy agentille, joten hook on käyttäjän oma.
- **Tarkistettu:** `./dev quick` selainkokeineen (koe luo projektin kokeilevana push-luvalla, puskee paikalliseen paljaaseen repoon ja vaihtaa työtavan), `./dev check` (kaikki mutaatiot, 11 uutta), Python-tarkistukset, Docker-integraatio.
- **Puuttuu:** PR:n avaus ja PR-kommenttien nouto (C3a askeleet 2–3), GitHubissa yhdistetyn PR:n tuloksen haku, sama päätteessä (päätteellä ei ole projektikohtaisia asetuksia), automaattinen haara mallin yksittäisille muutosehdotuksille (nyt vain agentin ehdotuksille), kuvat haaraan. Kokeileva tila ei vielä eroa tallennuksessa: tallennus menee molemmissa paikallisena commitina valittuun haaraan, ero on vain haaran automaattinen teko. Oikeaa GitHub-etärepoa vasten kokeilematta.

## Operaattorin avoimet päätökset 29.12.2026 (yhdessä paikassa)

1. TEHTY 29.12.2026 (operaattori): tunnus luotu ja tallennettu avainnippuun kohteeseen `claude-code-oauth-token`. Profiilin siirto tunnukseen on ylläpitäjän työ, kesken.
2. Verkkotutkimuksen hakuaskel: pysyy isännällä nimettynä poikkeuksena, kunnes hakukone on tehty (D23). Ylläpitäjän oletus, ellei toisin sanota.
3. TEHTY 29.12.2026: resurssitiedostojen rajat ovat asetus `assets: { fileMb, totalMb }`, oletus 100 Mt tiedostoa ja 512 Mt tuontia kohti (aiemmin kiinteät 24 ja 64 Mt). Ylitys nimeää nostettavan asetuksen. Huomio: GitHub hylkää yli 100 Mt tiedoston tavallisessa repossa, ja jokainen resurssi luetaan kokonaan muistiin.
4. Design-istunto virtuaalikoneessa vaatii yhden interaktiivisen kokeen (D22, D23).
5. PÄÄTETTY 29.12.2026: käyttöliittymän muutoksista kuvat katselmointiin (haara tai PR), ja operaattori kokeilee ehdotettua muutosta itse ennen hyväksyntää: selainsovellus localhostissa tai asennettuna VPS:lle tai pilveen, muu ohjelma (mobiilisimulaattori, VST-isäntä) projektikohtaisella käynnistyskomennolla omalla koneella. Staattinen esikatselu tallennetusta tilasta on tehty (FX-PREVIEW-01), muu toteuttamatta.
6. PÄÄTETTY 29.12.2026: Playwright ajetaan virtuaalikoneessa ja kuvat tuodaan työkopiosta tiedostoina. Toteuttamatta.
7. PÄÄTETTY 29.12.2026: oletus on katselmoitu työtapa (haara tai PR). Projektin voi aloittaa kokeilevassa tilassa, jolloin tallennus menee suoraan päähaaraan, ellei toisin valita. Valinta tehdään projektia luotaessa ja on vaihdettavissa; se ja GitHub-push-lupa ovat projektikohtaisia asetuksia projektin ulkopuolella. TEHTY 30.12.2026 (FX-GIT-03); PR:n avaus puuttuu.
8. Itsenäisen etenemisen katto: operaattori 29.12.2026: "riittävän monta", ei osaa nimetä lukua. Ylläpitäjän oletus, säädettävä: jatketaan, kunnes 5 h ikkunasta on käytetty 80 % tai viikosta 90 % (samat rajat kuin FX-WORK-02), enintään 10 tehtävää käynnistystä kohti, ja pysähdytään ensimmäiseen tehtävään, joka ei läpäise testejä tai tarvitsee päätöksen. Toteuttamatta.
9. Vaatimustenhallinnan D13–D17 hyväksyntä ja siirtopaketin allekirjoitus (D16): operaattori 29.12.2026 haluaa ensin kehittää jotain itse nähdäkseen, millaisia vaatimukset käytännössä ovat. Odottaa operaattorin omaa kokeilua selaimesta; ei kysytä uudelleen ennen sitä.

## Ylläpitoistunnon käynnistys

Operaattori ajaa ylläpitoistunnot Kipinä Softwaren Team-tilauksella. Oletuskansion `~/.claude` kirjautuminen on eri organisaatio.

```sh
CLAUDE_CONFIG_DIR="$HOME/.claude-kipinateam" ./dev fable
```

`./dev setup` on ajettu, joten `./dev full` toimii.

## Seuraava tehtävä

**Operaattorin linjaukset:** vain Claude Kipinä Softwaren Team-tilauksella tilaukseen kuuluvan käytön rajoissa, ei API-avainta. Agenttia ei ajeta isäntäkoneella, vain Isolagentissa (asennettu ja käytössä 28.12.2026 alkaen). D12:n neljä linjausta (testimuutossääntö, aikaraja ja vuorokatto, rajattu verkko, testien ajo vieraassa) on hyväksytty 24.12.2026.

1. Isolagent 1.15.0 on asennettu ja käytössä (profiili `~/.eng/v030/vm`, kuva `claude-eng-claude`, kirjautuminen tehty): 28.12.2026 ajettiin oikeat agenttiajot virtuaalikoneessa kahdessa kokeiluprojektissa. Erikseen todentamatta oikeassa VM:ssä: vuororajan täyttymisen paluukoodi, verkon rajaus ja se, ettei vieras näe muuta kuin kopion. Operaattorin oma `toteuta`-ajo päätteestä tai selaimesta on kirjaamatta. Codex-työtila puuttuu.
2. Ilman Isolagentia tehtävissä: **operaattorin kokeilu vaatimustenhallinnalle pelissä** (`~/code/retkipeli`) VAATIMUSTENHALLINTA.md:n kokeiluohjeen mukaan. Kirjaa kitka. **Operaattorin päätettävät:** (a) hyväksytäänkö D13–D17 sellaisinaan, (b) siirtopaketin allekirjoitus: pysytäänkö tarkistussummassa vai otetaanko SSH-allekirjoitus tai Ed25519 (D16), (c) saako testitiedoston lukijaksi ottaa oikean JavaScript-jäsentimen, joka olisi ensimmäinen ajonaikainen npm-riippuvuus (D14, D15).
3. Ulkopuolinen katselmointi tehdään julkaistusta commitista 409ec1b. Atlas-projektille uutta: `contract/README.md` (2.1, sisältötunniste, ehdotusmuoto).
4. Kokeilussa mitattava: kuinka moni oikean projektin testitiedostoista saa suljetun riippuvuusjoukon (`/req adopt` listaa avoimet). Jos harva, valikoiva ajo ei hyödytä ja jäsentimen käyttö kannattaa arvioida uudelleen (D18). Seuraava pieni tekninen tehtävä sen jälkeen: koottu katselmointi selaimeen, automaattinen rikkomiskoe (raja-arvot ja vertailuoperaattorit linkitetyssä komponentissa) tai selaimen lomakkeet, sen mukaan kumpi kitka osoittautuu suuremmaksi.
5. Myöhemmin: mallinvaihto kesken työn ja Codex-pyyntö Fxtiven keskustelussa (Codex CLI 0.180.0 on asennettu ja kirjautunut, sitä on käytetty katselmointiin).

## Myöhempi järjestys

- Tuo Studio-vertailu yhteiseen komentorajapintaan (C1, aloita vain lukevista komennoista).
- B3:n jatko: vertailu HTML-raporttiin ja mittaukset, joita ei vielä kerätä.
- Erillisen luotetun tarkistimen valvoma omakehitys (B5). Operaattori haluaa käyttää Fxtiveä sen omaan kehitykseen, kun perusta on kunnossa. Pidä ohjainreporajaus voimassa.
