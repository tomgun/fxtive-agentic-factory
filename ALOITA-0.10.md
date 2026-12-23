# Fxtive Agentic Factory 0.10.0

## Kokeile Macilla ilman mallikutsuja

Asenna Node.js 24 ja pura Mac-paketti. Mac-versio on ristiinkäännetty Intelille ja Apple Siliconille. Se ei ole Applen notarisoima. Tarkista lähde ja paketti ennen käyttöä. Avaa Avaa.command tai suorita alla olevat komennot. Käynnistimen vaihtoehto 1 luo Pulse-harjoituksen, jos sitä ei vielä ole. Valitse aluksi Claude-kysymykseen ei ja kirjoituskysymykseen kyllä.

```sh
cd ~/Downloads/fxtive-mac
shasum -a 256 -c SHA256SUMS
node --version
./fxtive version
./fxtive quality-demo harjoitus
./fxtive verify harjoitus
./fxtive serve --open --edit harjoitus
```

quality-demo tarvitsee uuden kansion. Myöhemmin riittää viimeinen komento. Linuxissa käytä fxtive-amd64 tai fxtive-arm64 ja avaa päätteen tulostama osoite. Pidä terminaali auki. Lopeta Ctrl-C:llä. Palvelin kuuntelee koneen osoitteessa 127.0.0.1. Älä jaa avaimen sisältävää osoitetta.

1. Valitse **Tarkista projekti → Aja projektitestit**. Pulse tarkistaa kolme vaatimusta ja 70 syötettä.
2. Valitse **Käsin** ja **Ehdota muutosta**. Kirjoita “Selkeytä PULSE-01 ja PULSE-02 raja-arvot säilyttäen kokonaislukujen pisteet”. Valitse **Kokoa konteksti → Liitä valitut**. Tarkista, että score.ts ja finished.ts ovat mukana. Avaa lähetysnuolesta syöte ja liitä vastauskenttään seuraava tahallisesti virheellinen esimerkki aaltoviivoineen.

```text
~~~fxtive
{"edits":[{"file":"src/domain/score.ts","before":"distance <= 10","after":"distance < 10"},{"file":"src/domain/finished.ts","before":"hits >= 5","after":"hits > 4"}]}
~~~
```

3. Valitse **Tallenna vastaus → Testaa ehdotus**. Etäisyys 10 antaa nyt kopiossa 50 pistettä vaaditun 100 sijaan. Alkuperäiset tiedostot säilyvät ennallaan. Valitse **Korjaa rajatusti**. Avaa koko syöte nähdäksesi mitä mallille menisi. Liitä tällä kertaa korjattu vastaus.

```text
~~~fxtive
{"edits":[{"file":"src/domain/score.ts","before":"distance <= 10","after":"distance < 11"},{"file":"src/domain/finished.ts","before":"hits >= 5","after":"hits > 4"}]}
~~~
```

4. Tallenna vastaus ja testaa uusi ehdotus. Tarkasta molemmat muutokset, valitse **Tarkista ja hyväksy → Vahvista kirjoitus**. Kokeile **Kumoa muutos**. Esimerkin vastaavuus koskee vain projektin määrittelemää kokonaislukualuetta.

## Oma projekti ja Claude Code

Tee ensin Git-tarkistuspiste tai käytä erillistä työkopiota. Aloita halutessasi ilman --edit-valintaa. Käytä --claude-valintaa vain, kun Claude Code on asennettu, kirjautuminen ja laskutus tarkistettu ja projekti sopii lähetettäväksi. Katso mukana olevan ALOITA-0.9.md:n yhteysohje. Aiemman version yhden tiedoston ohjeen korvaa yllä kuvattu työnkulku.

```sh
claude auth status
./fxtive serve --open --claude --edit "$HOME/Projects/RELID"
```

Valitse Fable tai Claude ja kokeile ensin Keskustele-tilaa. Kokoa konteksti paikallisesti. Lue koko syöte, myös lähdekoodi ja testivirheet, ennen jokaista lähetystä. Automaattinen nimisuodatus ja virhelokien siistiminen eivät tunnista kaikkia salaisuuksia. Tarkista Claude Coden omat asetukset ja kulutus. Kutsuraja ei ole euromääräinen raja. Käsin-tilassa voit käyttää omaa mallipalveluasi kopioimalla syötteen ja vastauksen.

Keskustelut, testitiivistelmät ja hyväksyttyjen muutosten palautussisällöt tallentuvat paikallisesti tiedostoon ~/.fxtive/factory.sqlite. Sulje vanha palvelin ja varmuuskopioi tietokanta ennen päivitystä. Saman projektipolun historia avautuu uudelleen. Vie viestit JSON-tiedostoon toista konetta varten. Automaattista synkronointia ei ole. Testikopiot ovat väliaikaisia. Komento verify toimii ilman keskustelutietokantaa.

## Projektikohtaiset testit

Fxtiven schema 1 -vaatimusprojekti käyttää oletuksena strict-tarkistusta. Omat Node-testit otetaan käyttöön projektin juuressa tiedostolla fxtive.tests.json. Esimerkiksi Pulse-harjoituksessa seuraava ottaa mukaan toisen, itsenäisen testisarjan.

```json
{"schema":1,"audit":"strict","node":["native-tests.mjs"],"minTests":18}
```

Tavallisen Node-projektin esimerkki on alla. Vaihda tiedostopolku ja vähimmäismäärä oman projektin mukaan.

```json
{"schema":1,"audit":"off","node":["tests/physics.test.mjs","tests/score.test.mjs"],"minTests":2}
```

```sh
./fxtive verify --node-tests harjoitus
./fxtive serve --open --edit --node-tests harjoitus
```

- Aja vain luotettavaa koodia. --node-tests sallii myös muutosehdotuksen koodin suorittamisen testien kautta, ennen tallennusta. Tarkista ehdotus ensin. Node-oikeusrajat ja erillinen hakemisto eivät takaa eristystä. Käytä epäluotettavalle koodille erillistä virtuaalikonetta.
- audit voi olla off, sources tai strict. Node-profiili käyttää node:test-ajuria, enintään 20 nimettyä testitiedostoa ja yhtä prosessia. Ohitettu, peruttu, keskeneräinen tai puuttuva testi estää hyväksynnän. Aikaraja on 45 sekuntia vaihetta kohti ja tulosteraja 2 Mt. Ei vapaamuotoisia komentojonoja, npm-asennuksia, Jest- tai Vitest-sovitinta.
- Kopio sisältää Fxtiven tiedostonäkymän sallittuja lähde- ja tekstitiedostoja, enintään 4 000 tiedostoa, 2 Mt kukin ja 32 Mt yhteensä. Mukana ei ole esimerkiksi node_modules-kansiota, Git-historiaa, linkkejä, piilotiedostoja tai videoita. Riippuvuuksia tarvitsevat projektit voivat vaatia erillisen testimoduulin.
- Tarkistuksen tulos sidotaan ehdotukseen ja testikopioon sisältyvien tiedostojen sisältöön. Jos sisältö muuttuu, testaa uudelleen. Muuttunut muokkauskohde vaatii uuden ehdotuksen. Ilman profiilia verify palauttaa virhekoodin ja selain sallii erikseen vahvistetun testaamattoman kirjoituksen. Epäonnistunutta profiilia ei voi hyväksyä.
- Muutokset ovat 1–16 yksikäsitteistä korvausta enintään 12 valitussa, jo olemassa olevassa UTF-8-tiedostossa. Enintään 128 kt tiedostoa kohti. Vaatimukset, testiprofiili, nimetyt testit ja tavalliset testipolut on suojattu. Tarkista myös testien käyttämät apumoduulit. Kirjoitusvirheessä työkalu yrittää palauttaa aiemmat tiedostot. Kaatuminen kesken monen tiedoston kirjoituksen voi jättää osittaisen muutoksen.

## Konteksti ja kierrokset

Haku pisteyttää nimet, vaatimukset, linkitetyt toteutukset, testit, ohjeet, suhteelliset JS-tuonnit ja tekstiosumat. Se lukee enintään 400 tiedostoa noin 4 Mt:n rajalla ja tarjoaa enintään kuusi lisävalintaa. Tarkista itse osumat ja rivit. Keskustelun rajat ovat 12 000, 32 000 tai 96 000 UTF-8-tavua, VM-yhteydellä korkeintaan 36 000. Tokenimäärä on arvio. Oletuksena mukaan tulee enintään neljä lähiviestiä ja kiinnitykset. Suuri tehtävä tai kaukana toisistaan olevat muutokset voivat vaatia tehtävän pilkkomisen tai suuremman budjetin.

Oletuksena neljä vahvistettua mallikutsua keskustelua kohti, myös epäonnistumiset lasketaan. Säädä jäljellä olevat kutsut Rajat-valikosta. Käsin-tila ja paikalliset tarkistukset eivät vie kutsuja. Korjaukselle kootaan alkuperäinen tehtävä, kyseisten kohtien lähdeotteet, viimeisin ehdotus ja rajatut virhetiedot. Koko keskustelu ja kiinnitykset jätetään pois. Jokainen korjaus vaatii oman lähetyksen. Ketju päättyy onnistumiseen, samaan ehdotukseen, samaan virheeseen, pienentymättömään virhemäärään tai kahteen korjauskierrokseen. Virhemäärä on karkea edistymisen mittari. Tarkista tarvittaessa lähtötilanteen virheet erikseen.

## Fxtiven oma laadunvarmistus

Lähdepaketin juuressa komento `python3 release/check.py` ajaa Go-muotoilun tarkistuksen, go vetin, Go-, Python- ja Node-testit, kääntää ohjelman, vertaa kahden samanlaisen Pulse-ajon raportteja tavutasolla ja rikkoo yhden raja-arvon testikopiossa. Sekä vaatimusvertailun että Node-testien pitää havaita virhe. Tarvitaan Go 1.24+, Node 24 ja Python 3. Jos käytät täyttä TypeScript-fixturea, aseta ENG_FIXTURE_TSC osoittamaan TypeScript 5.9.3:n lib/typescript.js-tiedostoon.

```sh
(cd capture && npm ci && npx playwright install chromium)
python3 release/check.py --browser
```

Lisää --docker Docker-integraatiota varten. Selainkoe käyttää simuloitua Claude CLI:tä. Kokeet eivät todenna oikean mallin vastausten laatua, tilin laskutusta tai toimivuutta omassa macOS-ympäristössä. Pidä ohjainrepo erillään mallille avattavista tuotantoprojekteista. Käytä ui-lab-komentoa ulkoasun kokeiluun.
