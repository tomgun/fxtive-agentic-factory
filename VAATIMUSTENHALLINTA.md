# Vaatimustenhallinta · käyttö, säännöt ja rajat

Kirjoita vaatimus yhdellä lauseella, näe mitä sen muuttaminen vaarantaa ja sulje tehtävä näytön perusteella. Kaikki toimii paikallisesti ilman kielimallia, GitHubia tai palvelinta. Perustelut ovat [päätöksessä D13](DECISIONS.md), työjono [kohdassa B1](ROADMAP.md) ja toiselle työkalulle luettava näkymä kansiossa [contract/](contract/README.md).

## Pikaohje

Komennot ovat päätteen keskustelussa (`fxtive chat --edit --node-tests KANSIO`). Selaimen Tilanne-painike näyttää saman päätöksen, luonnoskentän ja hyväksynnän. Skripteille on `fxtive req`.

| Tarve | Komento |
| --- | --- |
| Luonnos yhdellä lauseella | `/req add Tuonti hylkää yli 100 riviä.` Lähteeksi tulee avoin tehtävä, tai anna se itse: `/req add @docs/specs/tuonti.md LAUSE` |
| Jaa laaja vaatimus kriteereihin | `/req add R-17 Tuonti hylkää 101 riviä.` Ensimmäinen lause on C-1 ilman kopiointia |
| Liitä testi, käsin tehtävä tarkistus tai komponentti | `/req link R-17/C-2 tests/reject.test.mjs#T101 rejects 101 rows` · `manual:Vertaa näkymää malliin` · `component:src/importer.mjs` |
| Suojaa käyttäytyminen tai lukitse tiedosto | `/req protect R-17/C-2` · `/req lock src/limits.mjs` |
| Vahvista vanhan projektin lähtötaso | `/req adopt` näyttää speksien ja testiprofiilin vaatimukset luonnoksina, `/req baseline` vahvistaa nykytilan |
| Hyväksy luonnos tai muutos | `/req accept R-17` tai `/req approve`. Täsmällinen muutos näytetään ensin ja perustelu kysytään |
| Muutosehdotus tai poisto | `/req change R-17/C-1 UUSI LAUSE` · `/req retire R-17 SYY` |
| Mitä muutos vaarantaa | `/req impact` (työpuu) tai `/req impact N` (ehdotus N) |
| Tila ja syy | `/req` näyttää poikkeamat ensin, `/req why R-17/C-2` avaa jäljitysketjun |
| Näyttö | `/verify` ajaa testit ja tallentaa tulokset. `/req manual UI-1/C-1 pass Vertasin malliin` kirjaa käsin tehdyn tarkistuksen |
| Reagoiko testi rikottuun toteutukseen | `/req probe R-17/C-2 src/limits.mjs` |
| Tehtävän rajaus ja sulkeminen | `/req scope R-17/C-2` · `/req done` |
| Tekijän konteksti ja vienti | `/req brief R-17` · `/req export` |

Skripteissä: `fxtive verify --node-tests KANSIO && fxtive req --json KANSIO`. Paluukoodit: 0 kunnossa tai vain varoituksia, 2 estävä poikkeama, 3 tarvitaan ihmisen tarkastus, 1 käyttövirhe. Alikomennot ovat `status`, `why VIITE`, `impact`, `brief VIITE…` ja `export`.

## Mitä ihminen ylläpitää

Yhden vaatimuksen tapauksessa käsin kirjoitetaan **yksi lause**. Testilinkki on yksi komento tarkistusta kohti, suojaus yksi valinnainen lippu. Tunniste, lähdeviite tehtävästä, versio, tila, sisältötiiviste, kattavuus, näytön ajantasaisuus ja historia johdetaan.

```json
{ "id": "R-18", "text": "Tyhjä tiedosto tuottaa selkeän virheen.", "source": "tehtävä: tuonnin virheet" }
```

Rekisteri on projektin `fxtive.requirements.json`. Valinnaiset kentät: `criteria` (kun kriteerejä on useita), `checks`, `components`, `protected`, `supersedes`, `retired` (poiston peruste), `refs` (tavoite, invariantti, päätös, UI-esikuva tai hylätty ratkaisu viitteenä) ja juuressa `locked` sekä `project`. Prosentteja tai implemented-lippua ei ole. Ohje voi kertoa käsityksensä kriteeristä rivillä, joka alkaa `[R-17/C-1]`. Rivi on lähteen väite: ristiriita näytetään, vaatimusta ei muuteta.

Pysyvä vaatimus ja vaihtuva tehtävä ovat eri asioita. Tehtävä on keskustelu, joka nimeää kriteerinsä (`/req scope`). Sama kriteeri voi olla monessa tehtävässä, eikä sulkeminen poista mitään. Refaktorointi ei tarvitse vaatimusta eikä rajausta.

## Miten päätös syntyy

`decide` tiedostossa `factory/trace.mjs` on puhdas funktio. Syötteet: ehdokkaan tila (rekisteri, testiprofiili, testien rakenne, tiedostojen tiivisteet, tarkistimen versio, sisältötunniste, ajoasetukset), luotettu lähtötaso, hyväksynnät, testiajon tulokset, käsin tehdyt tarkistukset, rikkomiskokeet ja ohjeiden väitteet. Tulos (JSON-skeema 2): järjestetyt havainnot syykoodeineen, kriteerien ja vaatimusten tila ja päätös. Kielimallin vastaus ei ole syöte.

Prioriteetti: **estävä (✖, paluukoodi 2) voittaa tarkastuspyynnön (?, 3), joka voittaa varoituksen (!, 0).** Havainnot järjestetään tason, koodin ja kohteen mukaan.

| Koodi | Taso | Ehto |
| --- | --- | --- |
| DUP-ID, BAD-ENTRY, BAD-CHECK | estävä | Sama tunniste kahdesti, puuttuva teksti tai virheellinen tarkistuksen muoto |
| BROKEN-REF | estävä | Linkitettyä testiä tai komponenttia ei löydy, tai korvattava vaatimus on tuntematon |
| ID-REUSED | estävä | Rekisteristä poistetun vaatimuksen tunniste on otettu uudelleen käyttöön. Käytöstä poistettu vaatimus säilyttää merkintänsä ja tunnisteensa |
| LOCKED-WRITE | estävä | Lukittu tiedosto muuttui ilman hyväksyntää |
| EVIDENCE-FAILED, -SKIPPED, -INVALID | estävä hyväksytylle, varoitus luonnokselle | Testi epäonnistui, ohitettiin, tai ajo ei kelpaa (nolla testiä, sama nimi kahdesti) |
| EVIDENCE-MISSING, -STALE, NO-CHECK | estävä hyväksytylle, varoitus luonnokselle | Testiä ei ajettu, näyttö koskee toista sisältöä, tarkistinta tai asetuksia, tai tarkistusta ei ole |
| NO-BASELINE | tarkastus | Lähtötasoa ei ole vahvistettu: valvonta on vain neuvoa antava |
| CRITERION-CHANGED, -REMOVED, REQUIREMENT-CHANGED, -RETIRED, -REMOVED | tarkastus | Hyväksytty teksti muuttui tai poistui. Hyväksytty versio pysyy voimassa |
| LINK-REMOVED, LINK-CHANGED, PROTECTION-REMOVED, LOCK-REMOVED | tarkastus | Hyväksytty linkki, suojaus tai lukitus muuttui. Hyväksytty linkki ja suojaus ovat voimassa hyväksyntään asti |
| TEST-CHANGED, TEST-REMOVED | tarkastus | Suojatun kriteerin testi muuttui, katosi tai sen nimi vaihtui |
| HARNESS-CHANGED, TESTDATA-CHANGED | tarkastus | Suojatun testin apukoodi, tuonnit, testidata tai tilannekuva muuttui |
| SELECTION-NARROWED, CHECKER-CHANGED | tarkastus | Testivalinta kapeni, vähimmäismäärä laski tai tarkistin vaihtui |
| DRAFT, UNCONFIRMED | varoitus | Luonnos odottaa hyväksyntää, tai speksissä on vaatimus rekisterin ulkopuolella |
| DOC-CONFLICT, DOC-ORPHAN | varoitus | Ohjeen väite poikkeaa voimassa olevasta tekstistä tai viittaa tuntemattomaan kriteeriin. Vertailu on kirjoitusasun mukainen: vain sanavälit ja lopun piste jätetään huomiotta |
| TEST-INSENSITIVE | varoitus | Testi meni läpi tarkoituksella rikotulla toteutuksella |
| UNMAPPED-TEST | tieto | Testi ei liity mihinkään kriteeriin |

### Hyväksytty versio ja ehdotus

Jokaisella kriteerillä ja vaatimuksella on päätöksessä kaksi erillistä kuvausta: `accepted` (luotetusta lähtötasosta) ja `proposed` (rekisteritiedostosta, kun se poikkeaa). Hyväksytyn version teksti, suojaus, linkit ja näyttö luetaan aina lähtötasosta. Hyväksymätön muutos ei siis voi poistaa suojausta, vaihtaa testiä tai muuttaa sitä, mitä näyttö koskee. Sama koskee poistoa ja käytöstä poistoa: kriteeri on voimassa ja sen näyttöä vaaditaan, kunnes poisto on hyväksytty. Kenttä `change` kertoo ehdotuksen lajin (`edit`, `retire`, `remove`). Estävät näyttöhavainnot lasketaan hyväksytyn version omista tarkistuksista. Pääte, selain, komentorivi, tekijän konteksti ja vienti näyttävät hyväksytyn version ensin ja ehdotuksen omalla rivillään.

Käsin annettu tulos koskee yhtä kriteerin versiota ja yhtä sisältöä. Hyväksytylle tekstille annettu tulos ei siirry ehdotukselle eikä hyväksynnän jälkeen uudelle versiolle.

### Testin tunnistus

Testin sisältötunniste lasketaan täsmälleen kirjoitetusta tekstistä testikutsun alusta sen sulkevaan sulkeeseen. Kaikki testien ulkopuolinen koodi on tiedoston jokaisen testin apukoodia, myös kahden testin välissä oleva. Vain tyhjä väli kahden lauseen välissä jätetään pois, joten uuden testin lisääminen suojatun viereen ei vaadi hyväksyntää. Seurauksena suojatun testin uudelleenmuotoilu ja kommentin muutos vaativat hyväksynnän: valinta on tarkoituksella varovainen, koska ilman syntaksipuuta välilyönnin merkityksettömyyttä ei voi todeta.

Jos tiedoston rakennetta ei voi seurata varmasti (sulkeet eivät täsmää, merkkijono tai kommentti jää auki, säännöllisen lausekkeen ja jakolaskun eroa ei voi päätellä), koko tiedosto suojataan: mikä tahansa muutos siinä nousee tarkastettavaksi jokaiselle suojatulle testille. Tunnistus on merkkitasoinen lukija, ei JavaScript-jäsennin, ja se toimii vain `node:test`-tiedostoille.

TEST-CHANGED nimeää rakenteellisen syyn, kun se tunnistetaan: ohitus lisätty, odotettu hylkäys tai virhe poistunut, tarkistuksia aiempaa vähemmän. Muuten se sanoo, ettei merkityksen säilymistä voi todeta. Jokainen vastaus luettelee myös sen, mitä ei tunnisteta: kirjaamattomat käyttötapaukset, tekstin ja testin merkitysvastaavuus ja testin riittävyys ilman rikkomiskoetta.

Kriteerillä on kolme erillistä tietoa tarkistusta kohti: löytyykö testi, onko sen riittävyys osoitettu, ja mikä oli ajon tulos. Näyttö on sidottu koko tarkistetun sisällön tunnisteeseen, tarkistimen versioon ja ajoasetuksiin (testivalinta, vähimmäismäärä, Noden pääversio). Rekisteri ja testit kuuluvat sisältöön, joten kriteerin tai testin muutos vanhentaa näytön. Näyttö tallennetaan projektin ulkopuolelle, joten se ei vaikuta tunnisteeseen.

## Luottamusraja

Luotettu tila on kansiossa `~/.fxtive/trust/`, projektin ja jokaisen työkopion ulkopuolella: vahvistettu lähtötaso, hyväksynnät perusteluineen, käsin tehdyt tarkistukset ja viimeisin näyttö. Rekisteritiedosto on ehdokas, lähtötaso on se mikä on hyväksytty. Siksi tiedoston muokkaaminen ei hyväksy mitään.

Hyväksyntä sitoo kohteen, lähtötilan tiivisteen, ehdotetun tilan tiivisteen ja perustelun. Toinen muutos samaan kohteeseen vaatii uuden arvion. Hyväksyntä ei ole näyttö: testit ajetaan uuden sopimuksen mukaan.

**Paikallinen työkalu estää:** mallin ehdotus tai työkopion tuonti ei voi muuttaa rekisteriä, testiprofiilia, lukittua tiedostoa tai linkitettyä testiä (testi avautuu vain nimetylle vaatimukselle omana, ensin hyväksyttävänä ehdotuksenaan). Lukittu tiedosto on työkopiossa vain luettava. `/apply` ei tallenna muutosta, joka tuo uuden poikkeaman, ja `/req done` vaatii hyväksytyt kriteerit ja läpäistyn näytön samalle sisällölle. Malli ei voi kutsua komentoja.

**Paikallinen työkalu ei estä:** samalla käyttäjätunnuksella isäntäkoneella toimiva ohjelma voi muokata projektia suoraan ja kirjoittaa myös kansioon `~/.fxtive`. Suora muokkaus näkyy poikkeamana, luotetun tilan väärennös ei. Testiprosessi suorittaa ehdokkaan koodia, joka voi tulostaa väärän raportin. Näihin tarvitaan ulkopuolinen valvonta: tekijä eristyksessä (D12), tarkistus toisella käyttäjällä tai koneella, tai palvelinpuolen suojattu haara. Lähtötaso on konekohtainen, ja uudella koneella se vahvistetaan uudelleen. Ilman lähtötasoa päätös on aina vähintään TARKASTETTAVA.

## Esimerkki: laskutus

Kuvitteellinen projekti on testissä `factory/tests/trace.mjs`. R-17/C-1 sallii täsmälleen 100 riviä, C-2 vaatii 101 rivin hylkäämisen. Vain T100 on testivalinnassa, ja ohje väittää rajaksi 200.

```text
Päätös: ESTETTY · lähtötaso vahvistettu
✖ EVIDENCE-MISSING R-17/C-2 · Tarkistusta ei ole ajettu: tests/reject.test.mjs#T101 rejects 101 rows → Lisää testi profiiliin ja aja /verify.
! DOC-CONFLICT R-17/C-1 · docs/ohje.md väittää: "Tuonti hyväksyy täsmälleen 200 riviä.". Hyväksytty: "Tuonti hyväksyy täsmälleen 100 riviä.". Luvut eroavat: 100 ≠ 200. → Korjaa ohje tai ehdota vaatimuksen muutosta.
R-17/C-1 [suojattu] · hyväksytty v1 · näyttö läpäisty · Tuonti hyväksyy täsmälleen 100 riviä.
R-17/C-2 [suojattu] · hyväksytty v1 · näyttö ei ajettu · Tuonti hylkää 101 riviä.
```

Kun T101:n odotettu hylkäys vaihdetaan pelkäksi kutsuksi, kaikki testit menevät läpi ja päätös on silti TARKASTETTAVA:

```diff
-test('T101 rejects 101 rows',()=>assert.throws(()=>importRows(Array(101).fill(0)),RangeError))
+test('T101 rejects 101 rows',()=>{importRows(Array(101).fill(0))})
```

```text
? TEST-CHANGED tests/reject.test.mjs#T101 rejects 101 rows · Odotettu hylkäys tai virhe poistui testistä. → /req approve SYY
```

Kun 200 hyväksytään tarkoituksella, vanha teksti pysyy voimassa hyväksyntään asti ja aiempi näyttö vanhenee:

```diff
-        { "id": "C-1", "text": "Tuonti hyväksyy täsmälleen 100 riviä.", …
+        { "id": "C-1", "text": "Tuonti hyväksyy täsmälleen 200 riviä.", …
```

```text
? CRITERION-CHANGED R-17/C-1 · Hyväksytyn kriteerin teksti muuttui. Hyväksytty versio on voimassa: Tuonti hyväksyy täsmälleen 100 riviä.
… /req accept R-17, perustelu "Asiakas sopi 200 rivin rajasta" …
✖ EVIDENCE-STALE R-17/C-1 · Näyttö koskee vanhaa sisältöä → Aja /verify.
```

## Vanha projekti

Projekti ilman rekisteriä toimii kuten ennen. `/req` kertoo, että valvonta on neuvoa antava, ja listaa speksien otsikoista ja testiprofiilista löytyvät vaatimukset. `/req adopt` näyttää niistä tehtävät luonnokset ja kirjoittaa ne vasta pyynnöstä. Mitään ei muunneta massana eikä merkitä hyväksytyksi. `/req baseline` vahvistaa nykytilan erikseen. Sen jälkeen testivalinnan kaventaminen vaatii hyväksynnän, vaikka kartoitus olisi vajaa. Aiemmat säännöt (suojatut testipolut, nimetyn vaatimuksen testimuutos, punainen näyttö vanhalla koodilla) ovat voimassa muuttumattomina.

Fxtiven oma `quality/requirements.json` luetaan samaan muotoon sovittimella ilman muunnosta: `./dev req FX-CMD-09` ajaa vaatimuksen testit ja näyttää päätöksen. Pilotilla ei ole lähtötasoa, joten sitä ei esitetä ihmisen hyväksymänä.

## Jätetty pois yksinkertaisuuden vuoksi

- Erillinen tehtävätietokanta ja hallintaportaali. Tehtävä on keskustelu, näkymä on tehtävänäkymän avattava yhteenveto.
- Prosentit, implemented-lippu ja käsin ylläpidettävä tila.
- Git lähtötason lähteenä. Lähtötaso on vahvistettu tilannekuva, joka toimii myös ilman Gitiä ja kattaa commitoimattomat muutokset.
- Hyväksyntäloki repossa. Loki on koneen luotetussa tilassa. Repoon kirjoitettu loki olisi vain väite.
- Luonnollisen kielen merkitysvertailu. Ohjeen väite verrataan merkittyyn riviin, ei vapaaseen tekstiin.
- Massamigraatio ja Fxtiven oman laaturekisterin muunto.
- Testirakenteen tunnistus muille kuin `node:test`-tiedostoille ja tuontigraafi muille kuin JS- ja TS-tiedostoille. Muun muutoksen riippuvuuksia ei rajata, vaan ajettavaksi valitaan kaikki testit.
- Kyvykkyystaso, käyttöönoton tila ja Atlaksen ehdotusten automaattinen tuonti. Ehdotus kirjataan luonnokseksi lähdeviitteellä (`/req add @LÄHDE LAUSE`).
- Selaimen lomakkeet linkitykselle, rikkomiskokeelle ja tehtävän rajaukselle. Ne ovat päätteessä ja JSON-rivirajapinnassa.
