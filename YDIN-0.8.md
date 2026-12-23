# Fxtive Agentic Factory 0.8.0 · Itsenäinen laadunvarmistus

**Tavoite** on pitää tuotantoprojekti kehityskelpoisena myös työkalun vaihtuessa. Ensimmäinen irrotettu kokonaisuus kattaa vaatimusten riippuvuudet, rajatun TypeScript-analyysin ja hyväksymissääntöjen tarkistukset. Käyttöliittymästä, keskusteluista, SQLite-tietokannasta, mallien valinnasta ja synkronoinnista ei tarvita mitään tähän polkuun. Myös verkko, Git, Docker ja GitHub voivat puuttua.

## Kokeile MacBookilla

Pura paketti ja siirry sen fxtive-mac-kansioon. Tarkistukset käyttävät Nodea 24. TypeScript 5.9.3 sisältyy tarkistimeen. Linuxissa käytä ohjelmanimiä fxtive-amd64 ja fxtive-check-amd64 tai vastaavia arm64-nimiä.

```sh
shasum -a 256 -c SHA256SUMS
node --version
./fxtive quality-demo harjoitus
./fxtive-check --plan harjoitus
./fxtive-check --strict harjoitus
(cd harjoitus && node --test native-tests.mjs)
```

Ensimmäinen fxtive-komento kirjoittaa esimerkin uuteen kansioon. Voit siirtää tämän kansion erikseen ja ajaa viimeisen rivin ilman kumpaakaan fxtive-ohjelmaa. Esimerkissä on 18 omaa testiä. Erillinen tarkistin käy läpi 70 vertailusyötettä ja tekee lisäksi mutaatiotarkistuksia. Oman projektin testit suorittavat koodia, joten aja niitä vain luotetulle aineistolle. Tarkistin käsittelee TypeScript-lähteitä staattisesti.

## Suunnittele ennen toteutusta

Lisää halutessasi requirements.json-tiedostoon PULSE-03-vaatimuksen id-rivin jälkeen seuraava kenttä.

```json
"dependsOn": ["PULSE-01", "PULSE-02"],
```

Aja `./fxtive-check --plan harjoitus`. Vaiheeseen 1 tulevat PULSE-01 ja PULSE-02, vaiheeseen 2 PULSE-03. Riippumattomat kohteet lajitellaan tunnisteella. Toistuva, puuttuva tai omaan tunnisteeseen osoittava riippuvuus ja syklit aiheuttavat virheen. Riippuvuudet kuvaavat suunniteltua järjestystä. Ne eivät todista edeltävien töiden valmistumista.

Suunnitteluun riittää pelkkä requirements.json. Kuvaa jo siinä suunnitellut tiedostot sekä testattava funktio tai käsintarkistuksen ohje. Suunnittelutila tarkistaa manifestin perusrakenteen ja riippuvuudet. Vain täysi auditointi tarkistaa toteutuksen, testiaineiston ja odotusarvojen vastaavuuden. Suunnittelun JSON-raportin mode on plan ja stages kertoo järjestyksen. Sen digest kattaa ainoastaan manifestin.

## Sama tulos kahdesta käyttöliittymästä

```sh
./fxtive audit --strict --json harjoitus > koko.json
./fxtive-check --strict --json harjoitus > erillinen.json
cmp koko.json erillinen.json
```

Molemmat käyttävät samaa tarkistinta. Jos teet julkaisuehdon, vaadi onnistunut paluukoodi ja täysi tarkistus. Pelkkä --plan tai --sources ei riitä. Aiemmat valinnat --refactor, --base, --expect ja --evidence ovat edelleen käytettävissä [laatuohjeen](LAATU-0.6.md) mukaan. Esimerkin native-tests.mjs ja muut tarkistusalueen ulkopuoliset tiedostot eivät kuulu auditoinnin tiivisteeseen. Alue kattaa requirements.json-tiedoston ja hakemistot src, tests ja docs.

## Moduulien vastuut

| Osa | Vastuu |
|---|---|
| Tuotantoprojekti | Omat lähteet, vaatimukset, arkkitehtuuripäätökset ja testit. Säilytä myös oma käännös- ja testikomento projektissa. |
| core/plan.cjs | Vaatimusrakenne ja riippuvuusjärjestys muistissa. Ei ulkoisia moduuleja. |
| core/audit.cjs, source.cjs, integer.cjs, table.cjs | Tarkistussäännöt syötetystä aineistosta. Tulos palautetaan kutsujalle. |
| internal/audit | Tiedostojen rajaus, paikallisen kääntäjän valmistelu, Node-ajo ja raportointi. |
| cmd/eng-check | Pieni käynnistin erilliselle tarkistimelle. |
| fxtive | Muut työnkulut, kuten Studio, GitHub-jono ja mallikutsut. |

Lähdepaketista voi kääntää tarkistimen erikseen Go 1.24+:lla komennolla `go build -trimpath -o fxtive-check ./cmd/eng-check`. Testaa rajat komennolla `go test ./... -run 'TestCheckerBoundary|TestRules|TestIndependentProject|TestQualityDemoNative|TestPlanBeforeImplementation'`. Testit valvovat käännettyä Go-riippuvuuspuuta, sääntöjen sallittuja JavaScript-tuonteja, suunnitelman virhetilanteita ja esimerkkien omaa ajettavuutta. Riippuvuustestit ovat kehityksen apuväline, eivät turvahiekkalaatikko.

## Päivitys ja rajat

Säilytä vanha versio keskeneräisille töille. Viimeistele aiemmat Issue-haarat ja Studio-valinnat vanhalla versiolla tai muodosta uudet suunnitelmat ja vertailusivut uudella ohjelmalla. Aiemmat Studio-valintatiedostot ovat versiosidonnaisia. Älä korvaa alkuperäistä projektia laatuesimerkillä.

Erillinen tarkistin tukee tässä vaiheessa rajattua TypeScript-profiilia. Laajan sovelluksen omat build-, integraatio- ja selaintestit kuuluvat edelleen projektille. GitHub- ja mallityönkulut ovat vielä samassa pääohjelmassa. Selainkeskustelu ja koneiden välinen synkronointi ovat myöhempiä lisäosia.
