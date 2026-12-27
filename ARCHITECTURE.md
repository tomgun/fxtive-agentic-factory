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
| JSON-rivisovitin | factory/stdio.mjs, examples/command_client.py | node --test factory/tests/adapters.mjs |
| Yhteiset komennot, kiintiö ja hyväksyntä | factory/commands.mjs | node --test factory/tests/commands.mjs |
| Historian pysyvyys | factory/store.mjs | node --test factory/tests/check.mjs |
| Syöte ja konteksti | factory/chat.mjs, context.mjs, workflow.mjs | node --test factory/tests/workflow.mjs |
| Tiedostorajat, ehdotukset ja testikopio | factory/project.mjs, batch.mjs, verify.mjs | node --test factory/tests/workflow.mjs |
| CLI-mallikutsut | factory/provider.mjs | node --test factory/tests/adapters.mjs factory/tests/terminal.mjs |
| Arkkitehtuurisäännöt | quality/architecture.mjs, architecture_test.go | ./dev quick |
| Vaatimusten päätös, vaikutus, konteksti ja vienti (puhdas) | factory/trace.mjs | node --test factory/tests/trace.mjs |
| Rekisterin ja luotetun tilan tiedostot | factory/ledger.mjs, contract/ | node --test factory/tests/trace.mjs |
| Tietonäkymän sopimus fxtive-trace 2.0 (D14) | contract/README.md, contract/fxtive-trace-2.schema.json, contract/example-billing.json | node --test --test-name-pattern='exported view\|checked-in billing' factory/tests/trace.mjs |
| Laadunvarmistus | quality/requirements.json, gate.py, events.mjs, render.py, release/check.py | ./dev full |
| Itsenäinen tarkistin | cmd/eng-check, internal/audit, core | go test ./internal/audit |
| Aiemmat erilliset Go-toiminnot | queue.go, vm.go, goal.go, studio*.go | go test ./... TypeScript-asetuksella |

## Sopimukset

- Selaimen HTTP, päätteen chat, JSON-rivit ja verify kutsuvat samaa createEngine-funktiota. Sille annetaan tarvittavat sovittimet. Käyttöliittymä tarkistaa käyttäjän tarkoituksen. Moottori tarkistaa operaation oikeudet ja esiehdot.
- Työtilan HTTP- ja JSON-operaatioiden kuvaukset ovat ALOITA-0.11.md:ssä. JSON-rivit ovat edelleen manual-tilassa. Sovittimien oikeudet voivat poiketa. Kysy init ensin.
- Käytä pin-toimintoa yhteisiin päätöksiin. Mallin vaihtuessa recent-historia rajataan kiinnityksiin. Budjettirajat lasketaan UTF-8-tavuina. Suora kutsu lasketaan, vaikka se epäonnistuisi. Oletus on neljä käynnistystä per keskustelu ja enintään kaksi erikseen hyväksyttyä korjausta yhtä ehdotusketjua kohti.
- Ehdotuksia ei suoriteta tai hyväksytä automaattisesti. Tarkista lähteet ja muutos ennen testejä. Node-testit vaativat erillisen luvan. Projektin kopiointi on rajattu, ulkoisia riippuvuuksia ei asenneta testikopioon. Monen tiedoston palautus on paras yritys, ei kaatumisen kestävä transaktio.
- Fxtiven oma lähde on rajattu kohdeprojektien ulkopuolelle. Päätteen ja selaimen historia on samassa paikallisessa SQLite-tiedostossa. Mallikohtaiset alkuperäiset CLI-istunnot ja eri koneet eivät synkronoidu tällä mekanismilla.
- Vaatimusten tila, hyväksyntä ja `/apply`-portti käyttävät samaa `decide`-funktiota (VAATIMUSTENHALLINTA.md, D13). Projektin `fxtive.requirements.json` on ehdokas. Hyväksytty lähtötaso, hyväksynnät ja näyttö ovat kansiossa `~/.fxtive/trust` ja kulkevat moottorille `trust`-sovittimena. Ilman sitä mitään ei voi hyväksyä.
- Kaikki julkaistavat tiedostot luodaan puhtaasta Git-versiosta. release/source.py tuottaa lähdepaketin ja tiedostoluettelon Git-alustusta varten. release/mac.py ja release/linux.py luovat jakelupaketit. Älä sisällytä käyttäjädataa, testiraportteihin kirjoitettuja yksityisiä lokitietoja tai tunnuksia.
