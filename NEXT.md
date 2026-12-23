# Fxtive Agentic Factory · jatko 0.12.0

**Aktiivinen tehtävä on A1.** Lue [työjonosta](ROADMAP.md) vain kyseinen kohta ja [päätösperusteluista](DECISIONS.md) D05–D06. Muissa tehtävissä seuraa niiden omia viitteitä. Työjono erottaa jo toimivat osat, suunnitellun työn ja avoimet valinnat. [Tekninen kartta](ARCHITECTURE.md) auttaa löytämään muutettavat moduulit.

## Missä olemme

Yhden kehittäjän paikallinen työkalu MacBookille ja Linuxille. Ei pakollista VPS:ää, Isolagentia, GitHubia tai tietokantaa projektin tarkistamiseen. Tavoite on pitää mallikutsut ja konteksti pieninä ja siirtää laadunvarmistus deterministisiin tarkistuksiin. Fable ja Codex voivat vuorotella ylläpitäjänä tässä repossa. Älä avaa tätä kansiota Fxtiven tuotantoprojektiksi.

- Aloitus ja komennot ovat ALOITA-0.12.md:ssä. Katso tarpeen mukaan ARCHITECTURE.md ja quality/requirements.json. Työpuu ja viimeisimmät testit kertovat ajantasaisen tilanteen.
- Julkaisun Linux-tarkistuksessa läpäistiin 142 testiä ja kaikki 40 kohdistettua mutaatiota. Vaatimuksia on 30.
- 0.12 lisää päätteen, Codex-sovittimen, ylläpitokomennot, suoran vaikutushaun ja agenttien yhteisen jatkon. Claude Code ja Codex on testattu simuloiduilla vastauksilla. Aito kirjautuminen, käyttörajat, macOS ja Docker vaativat kohdeympäristön kokeen.
- Suosi itsenäisesti loppuun vietyjä, testattavia muutoksia ja lyhyttä raporttia. Älä rakenna ylimääräistä agenttien arviointisilmukkaa.

## Ensimmäinen tehtävä · vaikutusanalyysin laajennus

Laajenna `./dev impact POLKU` näyttämään suoran osuman lisäksi työtilan JavaScript-moduulit, jotka tuovat muuttuneen moduulin suoraan tai välillisesti. Käytä olemassa olevaa `node quality/architecture.mjs` -tuontigraafia. Aloita komennosta `./dev impact factory/context.mjs`. Nyt näkyvät vain suorat rekisterilinkit.

Hyväksymisehdot

1. Erota suora osuma ja mahdollinen vaikutus. Näytä lyhin selityspolku, esimerkiksi context.mjs → workflow.mjs → commands.mjs → terminal.mjs.
2. Järjestys on vakaa, kukin moduuli esitetään kerran, syklit eivät jumita. Älä laajenna yksittäistä node:-tuontia projektitiedostoksi. Puuttuva tai poistettu tiedosto säilyy raportissa.
3. Lisää JSON-tulostus ohjelmalliseen käyttöön. Pidä yhteensopiva tekstitila. Ei mallikutsuja, tietokantaa tai kirjoituksia.
4. Kirjoita rikki menevä testi ensin. Lisää vaatimustunniste ja mutaatio, joka havaitsee käänteisen reunan katoamisen. Säilytä kaikki täyden julkaisun tarkistukset. Käytä `./dev quick` ja `./dev full`.
5. Päivitä tämä tiedosto. Älä päätä pelkän vaikutushaun perusteella, mitkä testit voidaan jättää julkaisuajosta pois.

## Myöhempi järjestys

- Kokeile käyttäjän luvalla oikeassa Mac-ympäristössä yksi pieni keskustelu kummallakin CLI:llä. Kirjaa ainoastaan versiot, tulokset ja siistityt virheet.
- Paranna kahden prosessin samanaikaisten keskustelukirjoitusten käsittelyä. Nyt rev torjuu vanhentuneen päivityksen ja käynnissä olevien töiden tila on prosessikohtainen.
- Tuo Studio-vertailu yhteiseen komentorajapintaan. Lisää laaturaporttien kehityshistoria paikallisesti.
- Suunnittele erillisen luotetun tarkistimen valvoma omakehitys. Pidä tuotantotyöntekijöiden ohjainreporajaus voimassa.
