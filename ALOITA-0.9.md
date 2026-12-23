# Fxtive Agentic Factory 0.9.0

Avaa MacBookilla projektikansio, keskustele koodista ja hyväksy halutessasi pieniä muutoksia. Paikallinen työtila toimii ilman VPS:ää, Mac miniä, Dockeria ja GitHubia. Fxtive käyttää Node.js 24:n sisäistä SQLitea. Ulkoista tietokantaa tai npm-asennusta ei tarvita.

## Ensimmäinen kokeilu Macilla

1. Asenna [Node.js 24](https://nodejs.org/) ja pura ZIP. Käytä fxtive-mac-kansiota. Jakelu on ristiinkäännetty, ilman Apple-notarisointia. Tarkista lähde ja paketti ennen suorittamista. Jos koneen käytäntö estää avaamisen, voit kääntää ohjelman itse lähteestä.
2. Avaa Avaa.command tai käytä alla olevia komentoja Terminalissa. Valitse ensin Pulse-esimerkki. Hyväksy molempiin lisävalintoihin oletus painamalla Enter. Käynnistin luo harjoituksen kansioon ~/Fxtive/Pulse vain jos kansiota ei vielä ole.
3. Valitse oikeasta laidasta score.ts ja tarkista sen sisältö. Voit liittää esimerkiksi rivit 1–3 syöttämällä 1-3. Tiedostorivin valintaruutu liittää koko tiedoston. Kirjoita kysymys ja paina nuolta tai ⌘ + Enter. Käsin-tilassa voit kopioida syötteen mihin tahansa keskusteluun ja liittää vastauksen takaisin. Muistiinpano tallentuu paikallisesti.
4. Valitse **Tarkista projekti → Täysi tarkistus**. Harjoituksessa on kolme vaatimusta ja 70 vertailusyötettä. Sulje palvelin päätteestä Ctrl-C:llä. Sama absoluuttinen kansiopolku avaa saman historian seuraavalla käynnistyksellä.

```sh
cd ~/Downloads/fxtive-mac
shasum -a 256 -c SHA256SUMS
node --version
./fxtive version
./fxtive quality-demo harjoitus
./fxtive serve --open harjoitus
```

quality-demo tarvitsee uuden kansion. Myöhemmin riittää viimeinen komento. Linuxissa käytä fxtive-amd64 tai fxtive-arm64 ja avaa päätteen tulostama paikallinen osoite. --open käynnistää selaimen vain Macilla. Pidä terminaali auki. Jokainen käynnistys antaa oman osoitteen ja pääsyavaimen. Älä jaa osoitetta. Palvelin kuuntelee vain osoitteessa 127.0.0.1.

## Fable ja oikea projekti

Käytä [Claude Codea](https://code.claude.com/docs/en/cli-reference) omalla tililläsi. Tarkista ensin interaktiivisessa Claude Codessa /model ja /status sekä tilin lisälaskutus. [Fablen käytöstä](https://code.claude.com/docs/en/model-config) voidaan veloittaa käyttöhyvityksiä myös tilauskirjautumisella. Automatisoitu -p ei pyydä erillistä laskutussuostumusta. Jos käyttöehdot tai kulutus ovat epäselviä, käytä Käsin-tilaa. Fxtive ei näe viikkokiintiötäsi.

```sh
claude --version
claude auth status
# Kirjaudu tarvittaessa erikseen komennolla claude auth login
./fxtive serve --open --claude "$HOME/Projects/RELID"
```

Korvaa polku projektisi polulla. Voit antaa useita kansioita samalla komennolla. Avaa vasemmalta **Yhteydet ja tallennus → Tarkista Claude-kirjautuminen**. Tämä tarkistaa kirjautumisen ilman mallikutsua. Suora yhteys vaatii Claude.ai-kirjautumisen ja tuoreen CLI:n, Fable 5.2 vähintään v2.1.321. Poista API-avain-, palveluntarjoaja- ja CLAUDE_CONFIG_DIR-ylikirjoitukset tästä pääteistunnosta. Selain ei pyydä avaimia. Tarkista koko syöte ennen Lähetä nyt -painiketta.

Suora Claude-yhteys käynnistää jokaiselle viestille erillisen Claude Code -prosessin tyhjässä väliaikaiskansiossa, työkalut poistettuina. Fxtive rakentaa jatkokontekstin omasta historiastaan. Malli ei selaa projektia, käytä terminaalia tai aja testejä. Paikallinen CLI ei ole virtuaalikone. Käytä vain luotettua konetta ja asennusta. Työtilan syötteen lisäksi palvelu voi käyttää omia järjestelmäohjeitaan. Claude-valinta käyttää oletusmallia, Fable pyytää fable-aliasta. Näytämme toteutuneen mallitiedon ja tokenimäärät, jos CLI palauttaa ne.

Aiemman VM-ympäristön käyttäjille --vm avaa Fable-, Claude- ja Codex-vaihtoehdot. Katso ALOITA.md ennen VM-kokeilua. Tämä edellyttää erikseen valmisteltua Isolagentia ja kirjautumista. Nykyinen työtila ei tuo VS Coden aiempia istuntoja automaattisesti. Aiemman version GitHub-kommentit /eng ja tila ~/.eng/v030 säilyvät yhteensopivuutta varten. Älä käytä eri versioita samaan keskeneräiseen Issue-ajoon.

## Säästä kontekstia ja rajaa kierrokset

- Aloita omalla viestiketjulla kullekin tehtävälle. Kiinnitä vain pysyvät päätökset tai kirjoita lyhyt muistiinpano ja kiinnitä se. Kiinnitetyt muistiinpanot voidaan lähettää mallille. Kiinnittämättömät muistiinpanot jätetään pois.
- **Rajat** antaa neljä historiatilaa. Voit lähettää pelkän kysymyksen liitteineen, vain kiinnitetyt viestit, lisäksi neljä viimeistä keskusteluviestiä tai enintään 24 viestiä. Oletustilassa lähihistoriaan varataan enintään 4 000 tavua. Mallia vaihdettaessa oletustila välittää historiasta vain kiinnitetyt. Laaja valinta voi välittää aiempien palveluiden viestit uudelle mallille. Tarkista aina esikatselu.
- Syötteen oletusraja on 12 000 UTF-8-tavua. Vaihtoehdot ovat 32 000 ja 96 000 tavua, VM:ssä enintään 36 000. Esikatselun arvio on tavut jaettuna kolmella, pyöristys ylöspäin. Todellinen tokenimäärä riippuu mallista. Liitteet eivät siirry automaattisesti seuraavalle kierrokselle. Vastaus voi silti sisältää lainauksia. Pitkät historiaviestit jätetään tarvittaessa pois viimeisistä alkaen kerätyn yhtenäisen jakson ulkopuolelta.
- Työtila varaa oletuksena neljä suoraa kutsuyritystä keskustelua kohti. Rajat-valinnassa voit muuttaa jäljellä olevan määrän välille 0–12. Epäonnistuminen, keskeytys ja puuttuva kirjautuminenkin kuluttavat varauksen. Uudelleenkäynnistys ei nollaa sitä. Uusi keskustelu, haara tai tuotu kopio saa oman rajan.
- Jokainen suora lähetys tarvitsee hyväksynnän. Ei automaattisia uusintoja, agenttiarviointeja eikä korjaussilmukoita. Claude Code saa --max-turns 1. Kutsuraja koskee Fxtiven työtilan käynnistämiä ajoja. Se ei ole koko tilin hinta- tai tokenkatto eikä rajoita erikseen ajettuja CLI- tai Studio-komentoja. Keskeytys ei peru jo käsiteltyä käyttöä.

## Tee ja tarkista muutos

Käytä ensimmäisellä kerralla erillistä haaraa tai testikopiota. Tallenna lähtötilanne versionhallintaan. Anna kirjoitusoikeus vain sitä tarvitsevalle projektille käynnistämällä se omana työtilanaan.

```sh
./fxtive serve --open --claude --edit harjoitus
```

Valitse score.ts ja **Ehdota muutosta**. Kokeile esimerkiksi seuraavaa.

> Selkeytä score-funktion ehtoa muuttamatta kokonaislukujen pisteytystä. Perustele ratkaisu ja kerro, mitkä rajatapaukset pitää tarkistaa.

Toiminto odottaa yhtä täsmällistä tekstikorvausta yhteen olemassa olevaan tiedostoon. Tarkista ennen- ja jälkeen-tekstit ja hyväksy erikseen. Jos lähde vaihtui, tee uusi ehdotus. Kumoa toimii, kun tiedoston sisältö vastaa edelleen hyväksyttyä lopputulosta. Mallikutsu ei julkaise koodia. Kirjoitus ei vaadi vihreitä testejä, joten tarkista Git-diffi ja aja testit ennen committia. Huomioi projektin mahdolliset automaattisesti tiedostomuutoksiin reagoivat kehityspalvelimet.

```sh
./fxtive-check --strict harjoitus
(cd harjoitus && node --test native-tests.mjs)
```

Selainkeskustelu tukee monenlaisia tekstitiedostoja. Täysi auditointi on edelleen rajattu YDIN-0.8.md-ohjeen TypeScript-profiiliin. Muissa projekteissa aja omat testit erikseen. Suuren repon näkymä rajaa skannauksen 30 000 hakemistomerkintään ja hakutuloksen 250 tiedostoon. Valitse enintään 12 UTF-8-tiedostoa, kukin enintään 128 000 tavua. Rivivalinta rajaa syötettä tämän tiedostorajan sisällä. Nimisuodatus ja linkkien esto eivät tunnista kaikkia salaisuuksia.

## Hio Fxtiveä itse

```sh
./fxtive ui-lab oma-ilme
./fxtive serve --open --claude --edit oma-ilme
```

Muokkaa style.css-tiedostoa pienissä osissa. Esimerkiksi pyydä tiivistämään keskustelulistaa kapealla näytöllä. Avaa oma-ilme/index.html staattista tyylivertailua varten. Kun olet tarkastanut tyylit, sulje palvelin ja lataa ne käyttöön.

```sh
./fxtive serve --open --theme=oma-ilme/style.css harjoitus
```

Teema luetaan käynnistyksessä. Käytä vain luotettuja tyylejä, sillä CSS voi piilottaa painikkeita. Fxtiven yksityistä ohjainrepoa ei saa liittää työntekijälle. Tyylilaboratorio on erillinen käyttöliittymän kokeiluprojekti. Varsinaisen ohjaimen lähdemuutokset tehdään ylläpitäjänä erikseen. Katso JATKO.md.

## Historia ja tietosuoja

Paikallinen SQLite-tiedosto ~/.fxtive/factory.sqlite sisältää keskustelut, vastaukset ja hyväksyttyjen tekstimuutosten palautuskopiot selväkielisinä. Työkalu ei säilytä testivideoita eikä lähetä historiaa GitHubiin. Arkistointi ei poista tietoja. Varmuuskopioi tietokanta suljettuasi kaikki Fxtive-palvelimet. Älä tallenna sitä Gitiin.

Yläpalkin vienti tuottaa Markdownin tai siirrettävän JSON-kopion. Tuo JSON toiseen projektiin Yhteydet ja tallennus -valikosta. Siirto tuo tekstit uuteen keskusteluun ilman kirjoitustoimintoja, kiinnityksiä tai käyttövaltuuksia. Rajat ovat 550 000 tavua ja 1 000 viestiä. Tarkista sisältö ennen siirtoa. Synkronointi ja etäpalvelin ovat myöhempiä ominaisuuksia.
