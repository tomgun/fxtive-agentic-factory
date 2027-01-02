# Fxtiven tekninen kartta

**Ylläpitäjän jatko** · [Aktiivinen tehtävä](NEXT.md) · [Pidempi työjono](ROADMAP.md) · [Arkkitehtuurivalintojen perustelut](DECISIONS.md). Versioitujen vanhojen ohjeiden jatkoehdotukset ovat historiallisia.

## Käyttötavat

Ylläpitäjä kehittää tätä repoa suoraan Claude Codessa tai Codexissa. ./dev on Pythonin standardikirjastolla tehty työkalun käynnistin. Se ei käytä Fxtiven mallisovittimia. Tuotantoprojektia käsitellään erillisenä kohteena Fxtiven käyttöliittymistä. Nämä istunnot ja niiden käyttöoikeudet on erotettu.

## Toteutuspolut

| Tarve | Aloita tästä | Tarkistus |
|---|---|---|
| Go-komennot ja upotetun työtilan käynnistys | main.go, factory.go | go test -run TestPackageEdges . |
| Keskustelu selaimessa | factory/web/app.js, factory/server.mjs | node capture/factory.mjs .fxtive-dev/fxtive |
| Keskustelu päätteessä | factory/terminal.mjs | node --test factory/tests/terminal.mjs |
| Projektinäkymä: ominaisuudet, ideat, Seuraavaksi-lista (puhdas malli; tallennus `planStore` ledgerissä) | factory/plan.mjs | node --test factory/tests/plan.mjs |
| Koko ruudun pääte (`chat --full`): puhdas tila ja piirto, ruudun ohjaus | factory/tui.mjs, factory/screen.mjs | node --test factory/tests/tui.mjs |
| JSON-rivisovitin | factory/stdio.mjs, examples/command_client.py | node --test factory/tests/adapters.mjs |
| Yhteiset komennot, kiintiö ja hyväksyntä | factory/commands.mjs | node --test factory/tests/commands.mjs |
| Aloitusnäkymä: tavoite, yksi seuraava askel, odottavat asiat (puhdas) | factory/home.mjs | node --test factory/tests/home.mjs |
| Asetustiedosto: lukija, kysymällä tehty tiedosto, päätteen käynnistys, tilausten käyttö (puhdas) ja `fxtive configure` | factory/settings.mjs, factory/configure.mjs | node --test factory/tests/settings.mjs |
| Esikatselu: projektin tiedostot omasta portistaan, vain luku (puhdas vastausfunktio; kuuntelija `server.mjs`:ssä) | factory/preview.mjs | node --test factory/tests/preview.mjs |
| Yksityisverkon välitykset käynnistyksessä (puhdas suunnitelma; ajo `server.mjs`:ssä) | factory/tailnet.mjs | node --test factory/tests/tailnet.mjs |
| Projektin oman palvelimen ajo virtuaalikoneessa kopiosta, portin varaus ja valmiuden odotus (sovitin; koneen käynnistys `vm.go` `vmRun`) | factory/runner.mjs | node --test factory/tests/runner.mjs ja go test -run TestVMRun . |
| Käyttäjän oman karttaohjelman (Software Atlas) avaus projektin tietonäkymällä: viennin atominen kirjoitus projektin ulkopuolelle, käynnistys ilman komentotulkkia, vain tämän koneen osoite (sovitin) | factory/atlas.mjs | node --test factory/tests/atlas.mjs |
| Työtaulu: vaatimukset ja tehtävät sarakkeissa työn vaiheen mukaan (puhdas), siirto jonoon ja pois moottorin komennolla `board` | factory/home.mjs (`board`), factory/commands.mjs | node --test factory/tests/home.mjs factory/tests/board.mjs |
| Tiedostot kansiopuuna: yksi taso kerrallaan, avatut kansiot mukana (puhdas), moottorin komento `tree` | factory/home.mjs (`tree`), factory/commands.mjs | node --test factory/tests/home.mjs factory/tests/terminal.mjs |
| Katselmointi kuin pull request: rivikohtainen ero (puhdas) ja moottorin komento `changes`; pysähtyneen tallennuksen jatkotavat `ways` | factory/diff.mjs, factory/commands.mjs | node --test factory/tests/diff.mjs factory/tests/commands.mjs |
| Työn kulku tietona: tilat, askeleet ja työtavat (puhdas), moottorin komento `flow`, ohjeen kaavio | factory/flow.mjs, factory/commands.mjs | node --test factory/tests/flow.mjs |
| Historian pysyvyys | factory/store.mjs | node --test factory/tests/check.mjs |
| Syöte ja konteksti | factory/chat.mjs, context.mjs, workflow.mjs | node --test factory/tests/workflow.mjs |
| Tiedostorajat, ehdotukset ja testikopio | factory/project.mjs, batch.mjs, verify.mjs | node --test factory/tests/workflow.mjs |
| CLI-mallikutsut | factory/provider.mjs | node --test factory/tests/adapters.mjs factory/tests/terminal.mjs |
| Arkkitehtuurisäännöt | quality/architecture.mjs, architecture_test.go | ./dev quick |
| Vaatimustenhallinnan julkinen sisäänkäynti (puhdas, vain uudelleenvienti) | factory/trace.mjs | node --test factory/tests/trace.mjs |
| Rekisterin lukija, tunnisteet, tiivisteet | factory/trace-model.mjs | sama |
| Testitiedoston rakenne (node:test, Python unittest), tuonnit ja tuontisulkeuma | factory/trace-scan.mjs | --test-name-pattern='fingerprints\|can read other files\|Python unittest' |
| Päätös, näytön ajantasaisuus, lähtötason siirto eteenpäin | factory/trace-decide.mjs | node --test factory/tests/trace.mjs factory/tests/invariants.mjs |
| Vaikutus ja tekijän konteksti | factory/trace-impact.mjs | --test-name-pattern='impact\|worker context' |
| Vientinäkymä, sen lukija ja tekstimuoto | factory/trace-view.mjs | --test-name-pattern='exported view\|contract 2.1' |
| Rakenteinen ehdotus ja rekisterin muutokset | factory/trace-propose.mjs | --test-name-pattern='proposal' |
| Hyväksytyn tilan siirtopaketti ja yhdistäminen | factory/trace-trust.mjs | --test-name-pattern='accepted state moves' |
| Testikehyssovittimet (node:test, Python unittest) | factory/adapters.mjs | --test-name-pattern='Python unittest' |
| Rekisterin ja luotetun tilan tiedostot, lukitus | factory/ledger.mjs | --test-name-pattern='two windows' |
| Yleiset invariantit satunnaisilla tilasiirtymillä | factory/tests/invariants.mjs | node --test factory/tests/invariants.mjs |
| Toistettava end-to-end-kokeilu mittareineen | factory/tests/journey.mjs | node --test factory/tests/journey.mjs |
| Sopimukset toiselle työkalulle: fxtive-trace 2.1, fxtive-proposal 1, sisältötunniste | contract/ | --test-name-pattern='contract 2.1\|working directory identifier\|proposal from another tool' ja python3 -m unittest checks.test_contract |
| Vaatimusmoduulien tyyppitarkistus | quality/tsconfig.trace.json, quality/trace-env.d.ts | ./dev quick |
| Laadunvarmistus | quality/requirements.json, gate.py, events.mjs, render.py, release/check.py | ./dev full |
| Itsenäinen tarkistin | cmd/eng-check, internal/audit, core | go test ./internal/audit |
| Aiemmat erilliset Go-toiminnot | queue.go, vm.go, goal.go, studio*.go | go test ./... TypeScript-asetuksella |

## Sopimukset

- Selaimen HTTP, päätteen chat, JSON-rivit ja verify kutsuvat samaa createEngine-funktiota. Sille annetaan tarvittavat sovittimet. Käyttöliittymä tarkistaa käyttäjän tarkoituksen. Moottori tarkistaa operaation oikeudet ja esiehdot.
- Työtilan HTTP- ja JSON-operaatioiden kuvaukset ovat ALOITA-0.11.md:ssä. JSON-rivit ovat edelleen manual-tilassa. Sovittimien oikeudet voivat poiketa. Kysy init ensin.
- Käytä pin-toimintoa yhteisiin päätöksiin. Mallin vaihtuessa recent-historia rajataan kiinnityksiin. Budjettirajat lasketaan UTF-8-tavuina. Suora kutsu lasketaan, vaikka se epäonnistuisi. Oletus on neljä käynnistystä per keskustelu ja enintään kaksi erikseen hyväksyttyä korjausta yhtä ehdotusketjua kohti.
- Ehdotuksia ei suoriteta tai hyväksytä automaattisesti. Tarkista lähteet ja muutos ennen testejä. Node-testit vaativat erillisen luvan. Projektin kopiointi on rajattu, ulkoisia riippuvuuksia ei asenneta testikopioon. Monen tiedoston palautus on paras yritys, ei kaatumisen kestävä transaktio.
- Fxtiven oma lähde on rajattu kohdeprojektien ulkopuolelle. Päätteen ja selaimen historia on samassa paikallisessa SQLite-tiedostossa. Mallikohtaiset alkuperäiset CLI-istunnot ja eri koneet eivät synkronoidu tällä mekanismilla.
- Vaatimustenhallinnan riippuvuussuunta: `trace-model` ← `trace-scan`, `trace-decide`, `trace-propose`, `trace-trust` ← `trace-impact`, `trace-view` ← `trace.mjs` ← `adapters`, `verify`, `ledger`, `commands`. Puhtaat `trace-*`-moduulit eivät käytä tiedostoja, prosessia, kelloa eivätkä mallia, ja `quality/architecture.mjs` valvoo tämän. Ajonaikaisia riippuvuuksia on yksi: Node 24. Python tarvitaan vain Python-testien ajoon.
- Vaatimusten tila, hyväksyntä ja `/apply`-portti käyttävät samaa `decide`-funktiota (VAATIMUSTENHALLINTA.md, D13). Projektin `fxtive.requirements.json` on ehdokas. Hyväksytty lähtötaso, hyväksynnät ja näyttö ovat kansiossa `~/.fxtive/trust` ja kulkevat moottorille `trust`-sovittimena. Ilman sitä mitään ei voi hyväksyä.
- Kaikki julkaistavat tiedostot luodaan puhtaasta Git-versiosta. release/source.py tuottaa lähdepaketin ja tiedostoluettelon Git-alustusta varten. release/mac.py ja release/linux.py luovat jakelupaketit. Älä sisällytä käyttäjädataa, testiraportteihin kirjoitettuja yksityisiä lokitietoja tai tunnuksia.
