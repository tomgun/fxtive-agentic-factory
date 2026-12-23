# Laatukriteerit ja laajennuspolku

**[Aloita paikallisesta laadunvarmistuksesta](LAATU-0.6.md).** Node.js 24 riittää. Luo uuteen kansioon esimerkki komennolla `./eng quality-demo harjoitus` ja aja `./eng audit --strict harjoitus`. Aiemman game-profiilin käyttäjille uusi `./eng goal example` näyttää lukittavan tavoitteen.

## Mitkä tarkistukset ovat jo koodissa?

- Tarkistus kohdistuu nimettyyn riippuvuudettomaan TypeScript-moduuliin. Tyyppiasetukset tulevat ohjaimesta. strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitReturns ja käyttämättömien symbolien tarkistukset ovat käytössä.
- AST-sääntö vaatii yhden funktion sekä rajatut ylätason deklaroinnit ja kutsut. Se torjuu muun muassa importit, tavalliset tyyppipakotukset, any-tyypin, silmukat ja valittuja globaaleja palveluita. Haarautumisen budjetti on seitsemän. Nämä ovat tietoisesti kapean esimerkin rajoja. Älä levitä niitä automaattisesti koko sovellukseen.
- Agentti saa ehdottaa kolmen tiedoston koko sisältöä. Ylimääräinen polku, puuttuva avain, muutettu rajapinta, vanhan tapauksen poisto, väärä odotus tai speksin ylimääräinen muutos pysäyttää työn. Testiohjelman sijasta agentti lisää syötteitä ja odotuksia JSONina.
- Huoneprofiilissa uusi aineisto kattaa paluun vapaaseen, täyteen ja lukittuun huoneeseen. Ohjain laskee odotukset ja tarkistaa erikseen vanhalla lähteellä, että vähintään yksi uusi tapaus todella erottaa versiot. Ulkoinen aineisto sisältää kapasiteetit 1–64, raja-arvoja, lukituksen, kirjainkoon ja eri sijainteja. Syöteriveissä on myös toistoja.
- Tämä on kohdistettu regressiotesti. Se ei ole koko koodikannan mutaatiotestaus. Uusiin ominaisuuksiin vaihda hyväksytty sopimus ja tee aina vähintään yksi tarkoituksella väärä toteutus, jonka testien pitää hylätä.

## Kun ensimmäinen moduuli toimii

| Huoli | Seuraava tarkistus ennen laajempaa automaatiota |
| --- | --- |
| Riippuvuudet | Piirrä moduulirajat. Salli sovellus → domain ja adapteri → portti. Estä syklit ja sisäisiin tiedostoihin viittaaminen riippuvuusgraafista esimerkiksi dependency-cruiserilla |
| Koheesio | Rajaa moduuli yhteen muuttumissyyhyn. Pidä yhteiset käsitteet omistajamoduulissa. Katselmoi yleiskäyttöiset utils-kansiot ja uudet abstraktiot |
| Tyypit | Käytä tiukkaa tyypitystä uusissa moduuleissa. Validoi HTTP-, WebSocket- ja tallennusrajat ajonaikaisesti. Vie ulkoiset tyypit domainiin vasta validoinnin jälkeen |
| Determinismi | Syötä aika, satunnaisuus ja tunnisteet eksplisiittisesti. Käytä testeissä kiinteää kelloa, siementä ja tallennettua tapahtumavirtaa |
| Testien teho | Suorita muuttuneen liiketoimintalogiikan mutaatiotestit. Esimerkkejä ovat kapasiteettivertailun muuttaminen, lukituksen ohitus ja päällekkäisen viestin käsittely kahdesti. Arvioi henkiin jääneet mutaatiot |
| Samanaikaisuus | Aja kaksi liittymistä viimeiselle paikalle oikealla testikannalla. Vain toinen saa paikan. Tarkista myös uudelleenlähetys ja yhteyden katkeaminen |
| Tietoturva | Testaa huoneen vaihto väärällä käyttäjällä, vanhentunut istunto ja eri asiakkaan tietoihin pääsy. Pidä hyväksyntätestit erillisessä luotetussa lähteessä |
| Tehokkuus | Mittaa sama kuorma samalla koneella ja siemenellä. Raportoi mediaani, p95 ja muisti. Aseta muutokselle budjetti vasta mitatun lähtötason jälkeen |
| UI | Jos selain myöhemmin sallitaan erilliselle testipalvelulle, käytä kertakäyttöistä VM:ää ja tuoretta Playwright-profiilia ilman synkronointia. Vain paikallinen testipalvelu ja synteettiset tiedot. Pidä vertailukuvat ihmisen hyväksyttävinä |
| Vanha koodi | Tallenna nykyiset rikkomukset luotettuun vertailutasoon. Estä uusien rikkomusten lisäys ja poista korjatut poikkeukset. Älä anna toteuttajan päivittää rajaa |
| CI | Aja tarkistukset erikseen hallitusta ja kiinnitetystä versiosta. Sido tulos commitin SHA:han ja rajoita hyväksytyn tarkistuksen lähde. Agentin muokattavissa oleva npm test ei yksin riitä |

## Katselmoi muutos

Kysy mikä virhe jäisi huomaamatta, jos yksi haara poistettaisiin. Pyydä erottava testi ennen mergeä. Tarkista myös, että speksi vastaa juuri toteutettua käyttäytymistä, oikeassa järjestelmässä kaikki kutsupolut käyttävät uutta sääntöä eikä koodi tunnista testiympäristöä. Dokumentoi peruuttamattomat rajapinta- ja tietomallipäätökset ADR:ään. Pidä tiimin pysyvä ohje lyhyenä ja siirrä tehtäväkohtaiset poikkeukset tikettiin.
