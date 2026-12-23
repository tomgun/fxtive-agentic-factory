# Speksin, toteutuksen, testien ja ohjeen vastaavuus

Versio 0.2.1 lisää paikallisen, valinnaisen tarkistuksen. Kukin kohdeprojekti valitsee tilan omassa Gitissä. Tarkistin ja sen vertailulogiikka pysyvät erillisessä engineering-template-repossa. Ei uusia mallikutsuja, ulkoisia riippuvuuksia tai GitHub Actions -ajoja.

## Valitse tarkkuus

| Tila | Vaikutus |
| --- | --- |
| off tai asetustiedosto puuttuu | Vanha työnkulku. Lisätarkistusta ei tehdä eikä tiedostoja tuoteta. Aiemmin tuotetut tiedostot jäävät projektiin, kunnes poistat ne. |
| warn | Raportoi ristiriidan. Lisätarkistuksen sisältövirhe ei yksin pysäytä PR:ää. |
| enforce | Hylkää ristiriitainen lähtötila tai ehdotus ja estä julkaisu tämän ohjaimen kautta. |

Kaikissa tiloissa säilyvät entiset pakolliset tarkistukset. Rikkinäinen asetustiedosto, tuntematon tila, vaarallinen tiedostopolku tai puuttuva suoritusympäristö pysäyttää työn. Jos samassa muutoksessa rikkoutuu myös pakollinen testi, warn ei ohita sitä.

## Uusi projekti

Aja luotetun engineering-template-kansion juuressa. Vaihda APP uudeksi kansioksi. Käytä Node 24:ää ja Python 3.11+:aa.

    APP="$HOME/pilot-consistency"
    python3 control/pilot.py new "$APP" --consistency enforce
    git -C "$APP" init -b main
    git -C "$APP" add .
    git -C "$APP" commit -m "Add executable room requirements"
    python3 control/trace.py "$APP" --static

Staattisen tarkistuksen odotus on neljä vaatimusta ja kuusi esimerkkiä. Komento lukee HEADin, ei tallentamattomia tai commitoimattomia muutoksia. Se ei suorita ehdotuksen koodia. Aja luotetun alkuesimerkin kolme tavallista ja kuusi tuotettua testiä halutessasi komennolla (cd "$APP" && npm test).

Varsinaiseen eristettyyn tarkistukseen käytä paikallista Dockeria. Vain kuvan rakentaminen tarvitsee verkkoyhteyden.

    docker build -t room-check:1 control
    python3 control/trace.py "$APP"

Tarkistin vertaa myös toiminnalliset esimerkit toteutukseen. Ehdotettua koodia tai PR:n testiohjelmia ei käynnistetä Macin isäntäjärjestelmässä. Automaattinen ajo käyttää samoja syötteitä erillisellä luotetulla ajurilla verkkoyhteydettömässä kontissa. Isäntä vertaa tuloksia. Lue myös TURVALLISUUS.md.

## Olemassa oleva alusta

Uusi erillinen kokeilumoduuli vanhan projektin puhtaaseen työpuuhun:

    python3 control/pilot.py adopt "$APP" --consistency warn
    python3 control/pilot.py adopt "$APP" --consistency warn --apply
    git -C "$APP" add -- engineering-pilot
    git -C "$APP" diff --cached --stat
    git -C "$APP" commit -m "Add advisory requirements pilot"
    python3 control/trace.py "$APP" --profile adopt --static

Tämä tarkistaa vain engineering-pilot-alikansion. Jos olet jo asentanut sen, älä aja adoptiota uudelleen. Käytä seuraavaa ohjetta alikansion poluilla ja --profile adopt -valinnalla.

### Aktivoi aiemmassa huone-esimerkissä

Lisää ennen ensimmäistä käyttäytymismuutosta projektin .engineering/consistency.json kopioimalla examples/rooms.consistency.json. Aseta mode ensin arvoon warn. Tarkista tiedosto ja commitoi se omassa haarassa. Generoi puuttuvat tiedostot uuteen ulkopuoliseen kansioon.

    OUT=$(mktemp -d)
    python3 control/trace.py "$APP" --export "$OUT/generated"
    ls -R "$OUT/generated"

Tarkista ja kopioi tests/requirements.generated.test.mjs sekä docs/requirements.generated.md samoihin suhteellisiin polkuihin kohdeprojektissa. Älä korvaa käsin kirjoitettuja tiedostoja. Commitoi tuotokset sekä mahdollinen muutos tilaan enforce. Aja trace.py uudestaan ilman --export-valintaa. Valitse pilotin, jonon ja doctorin profiili KAYTTOONOTTO.md:n mukaan.

### Oma pienikokoinen TypeScript-moduuli

Määritä ensin control/contract.json kuten KAYTTOONOTTO.md:n kohdassa 2C. Esimerkki on example-existing/. Kopioi sen yhteyteen examples/seat.consistency.json polkuun .engineering/consistency.json ja käytä trace.py-komentojen kanssa --profile contract. Korvaa esimerkki-ID ja syötteet omaan funktioosi sopivilla arvoilla. Syötteiden on löydyttävä luotetusta totuustaulukosta, ja jokaisen requiredNew-syötteen tulee sisältyä aineistoon. Tässä profiilissa yksi sopimus kuvaa yhtä vaatimustekstiä ja sen muutosparia. specBefore ja specAfter ovat kokonaisia yksittäisiä rivejä. Uudet yleiset sovellusalueet tarvitsevat oman ajurinsa.

## Miten jäljitettävyys toimii?

Huoneprofiilin esimerkki yhdistää tunnisteen ROOM-RETURN speksin yksikäsitteiseen riviin, vastauksen järjestysnumeroon (alkaen nollasta) ja kolmeen esimerkkisyötteeseen. Numeroitujen sääntörivien jokaiselle pienaakkosista koostuvalle koodilitteraalille tarvitaan täsmälleen yksi kytkentä. Uusi numeroitu rivi ilman kytkentää pysäyttää enforce-tarkistuksen. Yksittäistä sääntöä ei tunnisteta rivinumeron perusteella vaan sille asetetulla tekstin alulla. Vapaa proosa jää ihmisen arvioitavaksi.

1. Speksistä tunnistetaan osallistuva lause ja tulos. Ulkoinen vertailusääntö tarkistaa odotuksen.
2. Ohjain tuottaa syötteistä ajettavan Node-testin sekä ohjeen, jossa ovat vaatimus, syöte, tulos ja linkit speksiin, toteutukseen ja testeihin.
3. Tarkistuksessa verrataan tiedostojen sisältöä tavuilleen tuotettuun versioon. Erillinen ajuri vertaa lähdekoodin käyttäytymistä esimerkeillä myös silloin, kun testitiedosto itsessään näyttää oikealta.
4. pilot.py run ja dispatch.py watch lukevat asetukset hyväksytystä lähtöcommitista. Agentin kirjoitusoikeudet eivät laajene. Ohjain generoi muutokset itse ja ottaa ne mukaan ehdotukseen sekä luonnos-PR:ään. Tulokset löytyvät verified.json-tiedostosta consistency-kohdasta. Generoidut tiedostot eivät kasvata mallikontekstia.
5. pilot.py review vertaa commitia hyväksyttyyn ehdotukseen ja tarkistaa tuotokset uudelleen. Asetuksen vaihtaminen tai muun ylimääräisen tiedoston lisääminen PR:ssä pysäyttää katselmoinnin.

Tavallinen refaktorointi, joka säilyttää käyttäytymisen, ei edellytä tekstimuutoksia trace.py-tarkistuksessa. Vanha pilot.py-toteutustehtävä edellyttää edelleen konkreettista käyttäytymismuutosta ja sen paljastavaa regressiotestiä.

## Tarkista jo tehty muutos

Kun arvioit esimerkin sovittua ennen–jälkeen-muutosta HEADissa, anna hyväksytyn lähtöcommitin täysi tunniste. Tämä pitää käytetyn asetuksen kiinni lähtöversiossa.

    python3 control/trace.py "$APP" --before "$BASE_SHA" --static
    python3 control/trace.py "$APP" --before "$BASE_SHA"

Lisää --export ja uusi tuloskansio, jos tarvitset muokatun version tuotokset käsin tehtyä muutosta varten. Ilman --before-valintaa käytetään lähtövaiheen odotuksia. Huone-esimerkissä muutos on duplicate → resume. Yhdistämisen jälkeen päivitä luotetun profiilin lähtöodotukset seuraavaa erilaista tehtävää varten tai käytä tätä lähtö-SHA:ta saman muutoksen arviointiin. Ohjain ei opi odotuksia uudesta koodista.

## Rajat

Tarkistus ei todista luonnollisella kielellä kirjoitetun speksin oikeellisuutta, mielivaltaisen käsikirjan ajantasaisuutta tai kaikkien syötteiden toimintaa. Se kattaa valitut säännöt, esimerkit ja kaksi generoitua tiedostoa. Väärä mutta yhteisesti hyväksytty sääntö voi tuottaa keskenään johdonmukaisen väärän lopputuloksen. Pidä siksi vaatimus, esimerkit ja ulkoinen vertailusääntö ihmisen hyväksyttävinä. Suoja koskee tätä ohjainta. Se ei ole GitHubin palvelinpuolinen merge-esto.
