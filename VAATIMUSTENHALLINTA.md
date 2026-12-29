# Vaatimustenhallinta · käyttö, säännöt ja rajat

Kerro mitä haluat, tarkista mitä siitä ymmärrettiin, hyväksy merkittävät muutokset yhdellä päätöksellä ja sulje tehtävä näytön perusteella. Kaikki päätökset tekee deterministinen koodi: kielimalli luonnostelee, mutta sen vastaus ei ole päätöksen syöte. Kaikki toimii paikallisesti ilman kielimallia, GitHubia tai palvelinta. Perustelut ovat [päätöksissä D13–D17](DECISIONS.md), työjono [kohdassa B1](ROADMAP.md) ja toiselle työkalulle julkaistut sopimukset kansiossa [contract/](contract/README.md).

## Kokeile oikeassa projektissa (noin 15 minuuttia)

Ota kopio tai oma haara projektista, jossa on koodia ja Node- tai Python-testejä. Fxtive kirjoittaa projektiin vain tiedostot `fxtive.requirements.json` ja `fxtive.tests.json`, ja ne vain pyynnöstä.

```sh
fxtive chat --edit --node-tests KANSIO        # Python-testeille lisää --python-tests
```

1. `/req adopt` näyttää, mitä projektissa on: löytyneet testit, testien tuoma ja kartoittamaton toteutus. Vastaa `kyllä`, niin testiprofiili ja havaitun käyttäytymisen luonnokset (OBS-1 …) kirjoitetaan. Mitään ei hyväksytä.
2. `/req baseline` ja `kyllä` vahvistaa lähtötilanteen. Sen jälkeen `/verify`.
3. Suojaa yksi tärkeä käyttäytyminen: `/req protect OBS-2/C-1`, sitten `/req accept OBS-2` ja perustelu. Jos jokin testi epäonnistuu jo valmiiksi: `/req debt OBS-1/C-2 Kuvaus virheestä` ja perustelu.
4. Kirjoita pyyntö omin sanoin: `/req ask Lisätään kilpailuun sateinen sää, joka vaikuttaa pitoon ja näkyvyyteen. Kilpailun pitää olla reilu kaikille.` Ilman mallia liitä vastaus käsin tai kirjoita ehdotus tiedostoon ja aja `/req propose TIEDOSTO.json` ([esimerkki](contract/example-proposal.json)). Lue, mitä ymmärrettiin, ja vastaa `kyllä`, `kaikki`, avaimet tai `muokkaa AVAIN TEKSTI`. Hyväksytyt kohdat ovat siitä eteenpäin keskustelun tehtävä. Valinnalla `--vm` vastaus `toteuta` antaa muutoksen samalla tekijälle.
5. Ilman tekijää toteuta muutos haluamallasi tavalla: `/edit`, oma editori tai työkopio (`/workcopy KANSIO`, sitten `/candidate KANSIO R-1`). Nimeä uudet testit kriteerin viitteellä alkaen, esimerkiksi `R-1/C-2 rain reduces grip`.
6. `/land` näyttää tallennettavat muutosjoukot ja syntyvät testilinkit. `kyllä` testaa ja tallentaa ne, linkittää testit ja sulkee tehtävän, jos näyttö riittää. Jos jokin pysäyttää, syy kerrotaan ja `/req` näyttää sen. Samat vaiheet voi ajaa yksitellen: `/verify N`, `/apply N`, `/req autolink`, `/req done`.
7. Kokeile rikkoa jotain: muuta suojattua testiä, poista testi tai heikennä toteutusta. Aja `/verify stale` ja `/req`.
8. Toinen kone: `/req carry out`, siirrä projekti (esimerkiksi `git pull`), ja toisella koneella `/req carry in`.

Arvioi erityisesti: ymmärsitkö jokaisen `/req`-rivin, pyydettiinkö hyväksyntää turhaan, ja jäikö jokin tärkeä asia huomaamatta.

## Pikaohje

Komennot ovat päätteen keskustelussa. Selaimen Tilanne-painike näyttää saman päätöksen, luonnoskentän, ehdotuksen tuonnin ja hyväksynnän. Skripteille on `fxtive req`.

| Tarve | Komento |
| --- | --- |
| Pyyntö omin sanoin, malli luonnostelee | `/req ask PYYNTÖ` (selaimessa työtapa Vaatimusmuutos) |
| Sama ilman mallia tai toisesta työkalusta | `/req propose TIEDOSTO.json` · selaimessa Tuo ehdotus · `fxtive req propose TIEDOSTO KANSIO` tarkistaa kirjoittamatta |
| Luonnos yhdellä lauseella | `/req add Tuonti hylkää yli 100 riviä.` · lähde: `/req add @docs/specs/tuonti.md LAUSE` |
| Uusi kriteeri, muutos, poisto | `/req add R-17 LAUSE` · `/req change R-17/C-1 UUSI LAUSE` · `/req retire R-17 SYY` |
| Linkit | `/req autolink` (testin nimen alun mukaan) · `/req link R-17/C-2 tests/reject.test.mjs#T101 rejects 101 rows` · `manual:Vertaa näkymää malliin` · `component:src/importer.mjs` |
| Suojaus, lukitus, tunnettu puute | `/req protect R-17/C-2` · `/req lock src/limits.mjs` · `/req debt R-17/C-2 KUVAUS` |
| Vanha projekti | `/req adopt` (inventaario ja luonnokset) · `/req baseline` (lähtötilanne) |
| Hyväksy | `/req accept R-17` tai `/req approve`. Täsmällinen muutos näytetään ensin ja perustelu kysytään |
| Mitä muutos vaarantaa | `/req impact` (työpuu) tai `/req impact N` (ehdotus N) |
| Tila ja syy | `/req` näyttää poikkeamat ensin · `/req why R-17/C-2` avaa jäljitysketjun ja hyväksyntöjen perustelut |
| Näyttö | `/verify` (kaikki) · `/verify stale` (vain vanhentuneet) · `/req manual UI-1/C-1 pass HUOMIO` |
| Testin riittävyys | `/req probe R-17/C-2 src/limits.mjs` (reagoiko testi rikottuun toteutukseen) · `/req probe auto src/limits.mjs [MÄÄRÄ]` (automaattinen rikkomiskoe: enintään 30 pientä rikkomusta, montako testit huomasivat ja mitkä rivit jäivät vahtimatta; selaimessa tiedostonäkymän painike Rikkomiskoe) · `/req covers R-17/C-1 PERUSTELU` (sama testi kattaa muuttuneen tekstin) |
| Lopputuloksen katselmointi | `/land`: testaa ja tallentaa avoimet muutosjoukot, linkittää testit, sulkee tehtävän |
| Tehtävä käsin | `/req scope R-17/C-2` · `/req done` (hyväksytty ehdotus rajaa tehtävän itse) |
| Tekijän konteksti ja vienti | `/req brief R-17` · `/req export` |
| Toinen kone | `/req carry out` · `/req carry in` |

Skripteissä: `fxtive verify --node-tests KANSIO && fxtive req --json KANSIO`. Paluukoodit: 0 kunnossa tai vain varoituksia, 2 estävä poikkeama, 3 tarvitaan ihmisen tarkastus, 1 käyttövirhe. Alikomennot: `status`, `why VIITE`, `impact`, `brief VIITE…`, `export`, `propose TIEDOSTO`.

## Mitä ihminen ylläpitää

Tavallisessa työssä ei mitään käsin: rekisterin rivit syntyvät hyväksytyistä ehdotuksista ja olemassa olevista testeistä. Yhden vaatimuksen voi silti kirjoittaa yhdellä lauseella. Tunniste, versio, tila, sisältötiiviste, kattavuus, näytön ajantasaisuus ja historia johdetaan.

```json
{ "id": "R-18", "text": "Tyhjä tiedosto tuottaa selkeän virheen." }
```

Rekisteri on projektin `fxtive.requirements.json`. Kaikki muut kentät ovat valinnaisia:

| Kenttä | Merkitys |
| --- | --- |
| `criteria` | Hyväksymiskriteerit, kun niitä on useita. Muuten lause itse on kriteeri C-1 |
| `checks`, `components` | Testi (`TIEDOSTO#NIMI`), käsin tehtävä tarkistus (`manual:KUVAUS`) ja toteuttava tiedosto. Linkki on väite |
| `protected` | Kriteerin testi, sen apukoodi ja testidata vartioidaan |
| `why` | Perustelu. Ei vaikuta näyttöön |
| `kind` | Vapaa laji. Merkitys on arvoilla `invariant` ja `constraint` (aina tekijän kontekstissa) sekä `observed` (testeistä luettu nykyinen käyttäytyminen) |
| `depends`, `supersedes` | Vaatimus, jonka varaan tämä rakentuu, ja vaatimus, jonka tämä korvaa |
| `debt` | Tunnetuksi hyväksytty puute: kriteerin puuttuva tai epäonnistuva näyttö varoittaa eikä estä |
| `source`, `refs` | Lähdeviite ja viitteet tavoitteeseen, päätökseen, UI-esikuvaan tai hylättyyn ratkaisuun |
| `retired` | Käytöstä poiston peruste. Merkintä ja tunniste säilyvät |
| juuressa `project`, `locked` | Projektin pysyvä nimi (tunnistaa projektin toisella koneella) ja lukitut tiedostot |

Erilaiset vaatimukset samalla rakenteella, ilman erikoistyyppejä:

| Laji | Esitys |
| --- | --- |
| Toiminnallinen, liiketoimintasääntö, yhteensopivuus | Vaatimus ja kriteerit, tarvittaessa `kind` nimeää lajin |
| Ei-toiminnallinen (suorituskyky, muisti, saavutettavuus) | Kriteeri, jonka tarkistus on mittaava testi tai `manual:` |
| Invariantti | `kind: "invariant"` ja suojattu kriteeri. Kulkee jokaisen tehtävän kontekstissa |
| Arkkitehtuurirajoite | `kind: "constraint"`, tarkistuksena projektin oma arkkitehtuuritesti. Tiedoston muokkauskielto on `locked` |
| Käyttöliittymä | Kriteeri, `refs` osoittaa kuvaan tai hyväksyttyyn suunnitelmaan, tarkistus `manual:` |
| Kielteinen vaatimus | Kriteeri, jonka testi odottaa hylkäystä. Odotetun hylkäyksen poistuminen suojatusta testistä nimetään |
| Käsin arvioitava | `manual:`-tarkistus: tulos vaatii nimetyn ihmisen ja koskee yhtä sisältöä ja yhtä kriteerin versiota |
| Olemassa oleva käyttäytyminen | `kind: "observed"`: luonnos, kunnes ihminen hyväksyy sen nimeltä |

Käyttäjän tavoite on pyyntö (`request`) ja lähdeviite, hyväksytty vaatimus on lähtötasossa, tekninen ratkaisu on koodissa ja `refs`-viitteissä, kehitystehtävä on keskustelu (`/req scope`), testi on linkki, näyttö on luotetussa tilassa ja arkkitehtuuripäätös on `refs`-viite tai `constraint`. Sama kriteeri voi olla monessa tehtävässä, eikä tehtävän sulkeminen poista mitään.

## Ehdotus: mitä ymmärrettiin ja mitä hyväksyt

Ehdotus (`fxtive-proposal 1`, [skeema](contract/fxtive-proposal-1.schema.json)) on yksi muoto mallin vastaukselle, käsin kirjoitetulle tiedostolle ja toiselle työkalulle. Tarkastelu on deterministinen eikä kirjoita mitään. Se näyttää:

- pyynnön ja sen, mitä ymmärrettiin
- **Pyysit:** kohdat, joita pyyntösi itse pyytää (`by: "user"`). Nämä ovat valittuina
- **Lisäehdotukset:** ehdottajan omat lisäykset. Mukaan vain valitsemalla
- muutoksesta voimassa olevan ja ehdotetun tekstin, vaikutuksen alaiset kriteerit, testit ja komponentit sekä sen, että näyttö on uusittava
- noudatettavat nykyiset rajoitteet, mahdolliset ristiriidat ja päätöstä vaativat kysymykset

Koneellisesti tunnistetaan: tuntematon tai poistettu kohde, sama teksti jo voimassa, kaksi kohtaa samaan kohteeseen, rajoite jota ehdotus itse muuttaa, riippuvuus poistettavaan vaatimukseen ja kohde, jolla on jo hyväksymätön muutos. Merkitysristiriitaa kahden lauseen välillä ei päätellä: se näkyy vain ehdottajan nimeämänä havaintona.

Yksi päätös hyväksyy täsmälleen näytetyt kohdat näytetyllä sanamuodolla. Valinnan tai sanamuodon muutos piirtää ehdotuksen uudelleen, ja vahvistus on sidottu piirrettyyn ehdotukseen ja projektin tilaan: jos kumpi tahansa muuttui, vahvistus hylätään. Ilman vahvistettua lähtötasoa kohdat kirjataan luonnoksina. Jako, yhdistäminen ja korvaus ovat uusi vaatimus, joka nimeää korvaamansa (`supersedes`), sekä vanhan poisto perusteluineen.

## Miten päätös syntyy

`decide` (`factory/trace-decide.mjs`) on puhdas funktio. Syötteet: ehdokkaan tila (rekisteri, testiprofiili, testien rakenne, tiedostojen tiivisteet, testien riippuvuudet, tarkistimen versio, ajoympäristö), luotettu lähtötaso, hyväksynnät, testiajon tulokset, käsin tehdyt tarkistukset, rikkomiskokeet, kattavuuden vahvistukset ja ohjeiden väitteet. Tulos: järjestetyt havainnot syykoodeineen, kriteerien ja vaatimusten tila, näytön ajantasaisuus ja päätös. Sama syöte missä tahansa järjestyksessä antaa saman tuloksen.

Prioriteetti: **estävä (✖, paluukoodi 2) voittaa tarkastuspyynnön (?, 3), joka voittaa varoituksen (!, 0).**

| Koodi | Taso | Ehto |
| --- | --- | --- |
| DUP-ID, BAD-ENTRY, BAD-CHECK | estävä | Sama tunniste kahdesti, puuttuva teksti tai virheellinen tarkistuksen muoto |
| BROKEN-REF | estävä | Linkitettyä testiä tai komponenttia ei löydy, tai korvattava tai edellytetty vaatimus on tuntematon |
| ID-REUSED | estävä | Rekisteristä poistetun vaatimuksen tunniste on otettu uudelleen käyttöön |
| LOCKED-WRITE | estävä | Lukittu tiedosto muuttui ilman hyväksyntää |
| EVIDENCE-FAILED, -SKIPPED, -INVALID | estävä hyväksytylle, varoitus luonnokselle ja tunnetulle puutteelle | Testi epäonnistui, ohitettiin, tai ajo ei kelpaa (nolla testiä, sama nimi kahdesti) |
| EVIDENCE-MISSING, -STALE, NO-CHECK | samoin | Testiä ei ajettu tai se ei ole testivalinnassa, tulos on vanhentunut (syy kerrotaan), tai tarkistusta ei ole |
| EVIDENCE-UNASSESSED | samoin | Kriteerin teksti muuttui, mutta sen läpäisty testi on sama kuin ennen: tulos ei osoita uutta tekstiä |
| NO-BASELINE | tarkastus | Lähtötasoa ei ole vahvistettu: valvonta on vain neuvoa antava |
| CRITERION-CHANGED, -REMOVED, REQUIREMENT-CHANGED, -RETIRED, -REMOVED | tarkastus | Hyväksytty teksti muuttui tai poistui. Hyväksytty versio pysyy voimassa |
| LINK-REMOVED, LINK-CHANGED, PROTECTION-REMOVED, LOCK-REMOVED | tarkastus | Hyväksytty linkki, suojaus, tunnetun puutteen merkintä tai lukitus muuttui |
| TEST-CHANGED, TEST-REMOVED | tarkastus | Suojatun kriteerin testi muuttui, katosi tai sen nimi vaihtui |
| HARNESS-CHANGED, TESTDATA-CHANGED | tarkastus | Suojatun testin apukoodi, tuonnit, testidata tai tilannekuva muuttui |
| SELECTION-NARROWED, CHECKER-CHANGED | tarkastus | Testivalinta kapeni, vähimmäismäärä laski tai tarkistin vaihtui |
| DRAFT, UNCONFIRMED | varoitus | Luonnos odottaa hyväksyntää, tai speksissä on vaatimus rekisterin ulkopuolella |
| KNOWN-DEBT, DEBT-CLEARED | varoitus | Tunnettu puute on voimassa, tai se näyttää korjatulta ja merkinnän voi poistaa |
| DOC-CONFLICT, DOC-ORPHAN | varoitus | Ohjeen merkitty rivi (`[R-17/C-1] …`) poikkeaa voimassa olevasta tekstistä tai viittaa tuntemattomaan kriteeriin |
| TEST-INSENSITIVE | varoitus | Testi meni läpi tarkoituksella rikotulla toteutuksella |
| UNMAPPED-TEST | tieto | Testi ei liity mihinkään kriteeriin |

### Hyväksytty versio ja ehdotus

Jokaisella kriteerillä ja vaatimuksella on kaksi erillistä kuvausta: `accepted` (luotetusta lähtötasosta) ja `proposed` (rekisteritiedostosta, kun se poikkeaa). Hyväksytyn version teksti, suojaus, linkit ja näyttö luetaan aina lähtötasosta. Hyväksymätön muutos, poisto tai käytöstä poisto ei siis muuta mitään voimassa olevaa. Koodin, testin tai dokumentin poistaminen ei poista vaatimusta: hyväksytty kriteeri pysyy voimassa ja puuttuva testi on poikkeama.

### Testin läpäisy ja riittävyys ovat eri asioita

Jokaisesta tarkistuksesta kerrotaan erikseen:

| Ulottuvuus | Mistä se tiedetään |
| --- | --- |
| 1 Testi on olemassa | Testin nimi löytyy tiedoston rakenteesta, tai ajo raportoi sen (`exists`) |
| 2 Linkitetty kriteeriin | Rekisterin linkki. Hyväksytyn version linkit luetaan lähtötasosta |
| 3 Suoritettu, 4 läpäisty | Testitiedoston tulos (`result`: passed, failed, skipped) |
| 5 Tulos on ajantasainen | Tarkistin ja ajoympäristö ovat samat eikä mikään testin osoitettavasti käyttämä ole muuttunut |
| 6 Reagoi rikkoutumiseen | Rikkomiskoe `/req probe` (`adequacy`: killed, survived, unknown). Yksi havaittu rikkomus ei todista kattavuutta |
| 7 Arvioitu kattavaksi | `coverage`: `unassessed`, kun testi on sama kuin ennen kriteerin tekstin muutosta, `attested`, kun nimetty ihminen on vahvistanut kattavuuden (`/req covers`), muuten `unknown` |
| 8 Näyttö riittää | Kriteerin `verification` on heikoimman tarkistuksen tila. `unassessed` ei ole läpäisty |

Katselmoinnin tapaus: 200 rivin hyväksymistä koskevaan muutokseen linkitetty testi, joka tarkistaa 101 rivin hylkäämisen, menee läpi mutta näkyy tilassa "läpäisty, kattavuus uudelle tekstille arvioimatta" sekä ehdotuksessa että hyväksynnän jälkeen. Saman testin uusi ajo ei muuta tilaa. Se poistuu, kun testi kirjoitetaan uudelle tekstille tai ihminen vahvistaa kattavuuden perustellen. Malli ei voi antaa vahvistusta. Jos käyttäytymisen merkitystä ei voi arvioida koneellisesti, se sanotaan: jokainen vastaus luettelee, mitä ei tunnisteta.

### Näytön ajantasaisuus ja valikoiva ajo

Näyttö kuuluu yhdelle testitiedostolle. Vaatimusrekisteri poistetaan testikopiosta, joten mikään testi ei voi riippua siitä.

| Muutos | Vaikutus näyttöön |
| --- | --- |
| Uusi luonnos, perustelu, rekisterin järjestys | Ei mitään |
| Ohje tai muu tiedosto, jota mikään testi ei tuo | Ei mitään testeille, joiden riippuvuudet voidaan rajata |
| Kriteerin teksti | Sen läpäisty mutta muuttumaton testi on tilassa `unassessed` |
| Testitiedosto tai sen tuoma moduuli, suoraan tai ketjun kautta | Sen testitiedoston tulos vanhenee. Syy nimeää tiedoston |
| `package.json` testin yläpuolella | Sitä käyttävien testien tulos vanhenee |
| Mikä tahansa tiedosto, kun testin riippuvuuksia ei voi rajata | Sen testitiedoston tulos vanhenee. Python-testi on aina rajaamaton |
| Tarkistimen versio, käyttöjärjestelmä, suoritin, Node-versio, tarkistustaso | Kaikki tulokset vanhenevat |
| Testi poistuu testivalinnasta | Sillä ei ole näyttöä |

**Tuntematon riippuvuus ei ole puuttuva riippuvuus.** Testin riippuvuusjoukko on tunnettu vain, kun kaikki seuraavat pätevät testitiedostolle ja jokaiselle sen tuomalle tiedostolle. Muuten joukko on avoin ja tulos sidotaan koko sisältöön:

- Jokainen sanan `import` ja `from` esiintymä raakatekstissä on selitetty staattiseksi tuonniksi, uudelleenvienniksi tai kirjaimelliseksi `import('…')`-kutsuksi, jonka kohde on pelkkä merkkijono. Sana kommentissa tai merkkijonossa avaa joukon, koska vastaus ei saa riippua siitä, ymmärsikö lukija tiedoston.
- Suhteellinen kohde on olemassa täsmälleen sillä nimellä. Päätteen arvausta, hakemistotuontia, kyselyosaa, aliasta (`#nimi`) tai paketin nimeä ei ratkaista: ne avaavat joukon.
- Muu kuin suhteellinen kohde on yksi vaarattomista (`node:test`, `node:assert`, `node:util`, `node:path`, `node:url`, `node:events`, `node:buffer`, `node:timers`). `node:test`-moduulista saa tuoda vain testien määrittelyn: ajuri ja tilannekuvat lukevat muita tiedostoja.
- Tekstissä ei ole sanaa, jolla koodi tavoittaa tiedostoja, prosessin tai muuta koodia ilman tuontia: `process`, `require`, `module`, `globalThis`, `eval`, `Function`, `fetch`, `WebAssembly`, `navigator`, `WebSocket`, `__dirname`, `__filename`, `snapshot`, eikä sanaa `constructor` muuna kuin metodin määrittelynä.
- Tiedosto on JS-, TS- tai JSON-tiedosto, luettavissa kokonaan, ja sen rakenne voidaan seurata.

Joukkoon kuuluvat myös tiedostojen yläpuoliset `package.json`-tiedostot. Poistettu tai uudelleennimetty riippuvuus avaa joukon, ja uusi `package.json` muuttaa sitä.

**Milloin ajetaan kaikki:** `/verify` aina, ehdotuksen ja työkopion muutosjoukon tarkistus aina, ja `/verify stale` jokaiselle testitiedostolle, jonka joukko on avoin tai muuttunut. Valikoiva ajo on siis optimointi vain testeille, joiden riippuvuudet on osoitettu.

`/verify stale` yhdistää tulokset aiempiin ja vastaa erikseen: mitä ajettiin (`ran`) ja menivätkö ne läpi (`ranOk`), mitä käytettiin uudelleen (`reused`), mitkä testit ovat ajantasaisesti epäonnistuneet (`failed`), onko jokaisella valitulla testillä ajantasainen tulos (`complete`), ovatko ne kaikki läpäistyjä (`passed`) ja mikä vaatimuspäätös on (`decision`). `ok` on tosi vain, kun ajetut ja uudelleenkäytetyt tulokset ovat kaikki läpäistyjä: ajantasainen epäonnistunut tulos on epäonnistunut, vaikka mitään ei ajettu uudelleen. `/req` kertoo, mikä vanheni, miksi, mikä on yhä voimassa ja mitä pitää ajaa.

Täysi ajo on vertailukohta kahdella tasolla. Satunnaiset tilasiirtymät tarkistavat säännön itsensä (`factory/tests/invariants.mjs`). Riippumaton vertailu (`factory/tests/oracle.mjs`) generoi projekteja, joissa tiedostosta riippuvuus on kirjoitettu viidellätoista tavalla, muuttaa yhden tiedoston kerrallaan ja ajaa testit oikeasti: se, mikä epäonnistuu, tiedetään projektin rakentamisesta eikä lukijasta, ja valikoivan ajon pitää päätyä täyden ajon tulokseen.

## Vaikutus ja tekijän konteksti

`/req impact` vastaa, mitä muutos voi rikkoa, ja erottaa kolme varmuutta: **varmennettu** (linkki tai staattinen tuontiketju, polku näytetään), **mahdollinen** (testi, joka voi lukea tiedostoja tai ympäristöä) ja **tuntematon** (tiedosto, jonka käyttäjiä ei voi selvittää: kaikki testit valitaan). Uudelleennimetty tiedosto on yksi muutos, poistettu tiedosto ja tuonti löytyvät luotetun version graafista, muuttunut asetustiedosto valitsee kaikki testit, ja muuttunut ohje listataan mahdollisesti vanhentuneena. Tyhjä tulos ei todista turvallisuutta.

`/req brief` kokoaa tekijän kontekstin säännöillä samasta päätöksestä. Pakollista ja aina mukana: nimetyt kriteerit suojauksineen ja tarkistuksineen, odottava ehdotus, avoimet poikkeamat, jokainen voimassa oleva invariantti ja rajoite, tiedostot ja testit joita ei saa muuttaa, valmistumisen ehdot ja se, mitä näyttö ei osoita. Valinnaista budjetin rajoissa: komponentit, perustelu, riippuvuudet ja saman vaatimuksen muut kriteerit. Koko rekisteriä, keskusteluhistoriaa tai dokumentaatiota ei lähetetä. Jos pakollinen osa ei mahdu, tulos sanoo sen ja ehdottaa jakoa vaatimuksittain. Lisää saa pyytämällä (`fxtive req why VIITE`). Tekijän ilmoitus valmistumisesta ei ole näyttö.

## Työnkulut ja käyttäjän toimet

Selaimessa on oletuksena yksi kenttä: kysymys saa vastauksen ja muutospyyntö vaatimusehdotuksen, eikä työtapaa valita (D19). Kun projektilla on lähtötaso, koodimuutos tallennetaan vain tehtävässä, joka nimeää hyväksytyn kriteerin. Hyväksytty ehdotus nimeää sen itse; refaktoroinnille tai korjaukselle nimeä kriteeri komennolla `/req scope VIITE`.

Tavallisessa työssä käyttäjä kuvaa, hyväksyy ja katselmoi. Muu on automaattista tai tekijän työtä. Jokainen koottu toiminto ajaa samat komennot samoin portein kuin yksittäiset vaiheet, joten valvonta ei kevene, ja vaiheet voi edelleen ajaa käsin.

| Työnkulku | Käyttäjän toimet | Mikä pysäyttää |
| --- | --- | --- |
| Virheenkorjaus voimassa olevan vaatimuksen mukaan | Kuvaus tekijälle (`/delegate R-17 …` tai oma muutos), `/land` | Epäonnistunut testi. Vaatimuspäätöstä ei tarvita |
| Refaktorointi ilman käyttäytymismuutosta | Muutos, `/land` | Epäonnistunut testi. Suojattuun testiin koskeminen |
| Uusi itsenäinen ominaisuus | Pyyntö, vaatimusten hyväksyntä (`kyllä` tai `toteuta`), `/land` | Kriteeri ilman testiä, epäonnistunut testi |
| Olemassa olevan käyttäytymisen muutos | Sama. Lisäksi `/req covers`, jos vanha testi jätetään ennalleen | Muuttumaton testi ei osoita uutta tekstiä |
| Suojatun ominaisuuden heikennys tai poisto | Sama ja erillinen `/req approve N` suojatun testin muutokselle tai poistolle | `/land` pysähtyy, kunnes juuri se muutos on hyväksytty perustellen |

Tekijä ei voi valita kevyempää polkua: se ei voi kutsua komentoja, sen työkopion tuonti hylkää testimuutoksen, jota käyttäjä ei nimennyt, ja suojatun testin muutos vaatii hyväksynnän riippumatta siitä, mitä polkua käytetään. Selaimessa koottu katselmointi ei vielä ole käytössä: siellä vaiheet ajetaan painikkeista yksitellen.

## Luottamusraja

Luotettu tila on kansiossa `~/.fxtive/trust/`, projektin ja jokaisen työkopion ulkopuolella: vahvistettu lähtötaso, hyväksynnät perusteluineen, käsin tehdyt tarkistukset, kattavuuden vahvistukset ja viimeisin näyttö. Rekisteritiedosto on ehdokas. Hyväksyntä sitoo kohteen, lähtötilan tiivisteen, ehdotetun tilan tiivisteen ja perustelun.

| Osapuoli | Saa | Ei saa |
| --- | --- | --- |
| Kehittäjä (operaattori) | Kaiken: hyväksyä, vahvistaa lähtötason, siirtää tilan | Hyväksyä näkemättä: jokainen hyväksyntä näyttää muutoksen ensin ja sitoutuu siihen |
| Komentoydin | Lukea projektin, laskea päätöksen, kirjoittaa rekisterin ja luotetun tilan operaattorin vahvistuksesta | Hyväksyä mitään itse. Ilman `--edit`-valintaa se ei kirjoita lainkaan |
| Suunnitteluagentti (malli, työtapa Vaatimusmuutos) | Nähdä voimassa olevat kriteerit rajattuna ja palauttaa ehdotuksen tekstinä | Kutsua komentoja, kirjoittaa tiedostoja, hyväksyä |
| Toteutusagentti (työkopio, Isolagent) | Muuttaa toteutusta kopiossa. Nimetyn vaatimuksen testejä omana, ensin hyväksyttävänä muutosjoukkonaan | Muuttaa rekisteriä, testiprofiilia, lukittua tiedostoa, suojattua testiä, lähtötasoa, hyväksyntöjä tai näyttöä. Kopion ulkopuolelle se ei näe |
| Testiprosessi | Lukea testikopion (Node: vain lukuoikeus kopioon, ei kirjoitusta eikä aliprosesseja) | Nähdä rekisteriä tai luotettua tilaa. Python-testin prosessia ei rajata |
| Tarkistin (Fxtiven oma koodi) | Tulkita tulokset ja päättää | Tulla korvatuksi työkopiosta: tarkistin ajetaan Fxtiven omasta asennuksesta, ei projektista |
| Hyväksyjä | Sama henkilö kuin operaattori | Erillistä hyväksyjän roolia tai tunnistautumista ei ole |

Kolme käyttötilaa, eikä ohjelma väitä valvontaa vahvemmaksi kuin tila sallii:

- **Neuvoa antava** (ei lähtötasoa): päätös on aina vähintään TARKASTETTAVA, mikään ei esty.
- **Paikallisesti valvottu** (lähtötaso vahvistettu): mallin ehdotus tai työkopion tuonti ei voi muuttaa suojattua, `/apply` ei tallenna muutosta, joka tuo uuden poikkeaman, ja `/req done` vaatii näytön. Raja: samalla käyttäjätunnuksella isäntäkoneella toimiva ohjelma voi muokata projektia suoraan (näkyy poikkeamana) ja kirjoittaa myös kansioon `~/.fxtive` (ei näy). Testiprosessi suorittaa ehdokkaan koodia, joka voi tulostaa väärän raportin.
- **Riippumattomasti varmennettu:** ei vielä toteutettu. Vaatii tekijän eristyksessä (Isolagent, D12) ja tarkistuksen toisella käyttäjällä tai koneella (ROADMAP B5).

Työtilassa muutettu tarkistin ei saa toimivaltaa: työkopion tuonti hylkää testiprofiilin ja rekisterin muutokset, projektin omat tiedostot eivät voi korvata Fxtiven koodia, ja tarkistimen version vaihtuminen on tarkastettava poikkeama (CHECKER-CHANGED), joka vanhentaa näytön. Luotettua tilaa kirjoittaa yksi prosessi kerrallaan ja vain siitä tilasta, jonka se luki: toisen ikkunan samanaikainen hyväksyntä ei katoa, vaan myöhempi saa virheen. Keskeytynyt hyväksyntä jättää vanhan version voimaan.

## Toinen kone

Lähtötaso on koneen luotetussa tilassa, ei Gitissä. `/req carry out` kirjoittaa sen tiedostoon `.fxtive-trust.json` (ei kuulu projektin sisältöön, voi kulkea Gitin mukana tai erikseen): lähtötaso historioineen ja ihmisen antamat lausumat, ei konekohtaista testinäyttöä. Toisella koneella `/req carry in` tarkistaa muodon, projektin nimen ja tarkistussumman, näyttää paketin tuomat päätökset perusteluineen ja ottaa ne käyttöön yhdellä vahvistuksella. Vaatimuksia ei hyväksytä uudelleen yksitellen. Testit ajetaan koneella kerran.

Kahdella koneella tehdyt päätökset eri kohteista yhdistetään. Sama kohde tai sama tunniste hyväksyttynä kahdella koneella eri tavoin on ristiriita, joka estää tuonnin muuttamatta paikallista tilaa, samoin erikseen vahvistettu lähtötaso. **Paketti ei ole allekirjoitettu.** Sen toimivalta toisella koneella tulee siitä, että ihminen katsoo, mitä se toisi, ja vahvistaa sen. Allekirjoituksiin perustuva vaihtoehto usealle kehittäjälle on avoin päätös (D16).

## Vanha projekti

Projekti ilman rekisteriä toimii kuten ennen. `/req adopt` näyttää inventaarion (testit valinnassa ja sen ulkopuolella, testien tuoma ja kartoittamaton toteutus, testit joiden riippuvuuksia ei voi rajata) ja ehdottaa luonnoksia: spekseistä löytyvät vaatimukset ja jokaisesta linkittämättömästä testitiedostosta havaittu käyttäytyminen (OBS-n, kriteerinä testin nimi). Testiprofiili kirjoitetaan vain, kun sitä ei ole. Olemassa olevaa profiilia ei muuteta.

| Tila | Esitys |
| --- | --- |
| Havaittu käyttäytyminen | Luonnos lajilla `observed`. Lähtötilanteen vahvistus ei hyväksy sitä |
| Säilytettäväksi vahvistettu | Sama hyväksyttynä nimeltä (`/req accept OBS-2`), tarvittaessa suojattuna |
| Hyväksytty vaatimus | Tavallinen hyväksytty vaatimus |
| Tunnettu virhe | Hyväksytty kriteeri, jolla on `debt`: näkyy joka kerta, ei estä muuta työtä, ja sen epäonnistuva testi saa epäonnistua tarkistuksessa. Mikään muu epäonnistuminen ei kelpaa |
| Myöhemmin muutettava | Hyväksymätön muutosehdotus tai perustelu kentässä `why` |

Fxtiven oma `quality/requirements.json` luetaan samaan muotoon sovittimella: `./dev req FX-CMD-09`.

## Testikehykset

Testikehys on sovittimen takana (`factory/adapters.mjs`). Sovitin tietää neljä asiaa: mitkä tiedostot ovat sen testejä, miten yksi tiedosto käynnistetään, miten tuloste muuttuu nimetyiksi tuloksiksi ja mistä testi osoitettavasti riippuu. Ajon eristys, tuloksen merkitys, hyväksyntä ja riittävyys ovat yhteisiä.

| Sovitin | Testiprofiilin kenttä | Ajolupa | Riippuvuuksien rajaus | Suojatun testin rakenne |
| --- | --- | --- | --- | --- |
| `node:test` | `node` | `--node-tests`, prosessilla vain lukuoikeus kopioon | Staattiset suhteelliset tuonnit | Merkkitasoinen lukija, epäselvä rakenne suojaa koko tiedoston |
| Python `unittest` | `python` | `--python-tests`, prosessia ei rajata | Ei analysoida: tulos on voimassa vain samalle sisällölle | Luokan `test_`-metodit sisennyksen mukaan dekoraattoreineen |

Uusi sovitin on yksi olio samassa tiedostossa. Laajennuskehystä ei ole.

## Kokeilun mittarit

`factory/tests/journey.mjs` ajaa 21 vaihetta pienellä ajopelisimulaatiolla, jossa on koodia ja testejä mutta ei vaatimuksia: käyttöönotto, inventaario, lähtötaso, pyyntö "Lisätään kilpailuun sateinen sää…", ehdotus, hyväksyntä, tehtävä, konteksti, testit ja toteutus tekijältä, näyttö, sulkeminen, riippumaton luonnos, refaktorointi, regressio, testin heikennys, tarkoituksellinen muutos, poistoehdotus, samanaikainen hyväksyntä, toinen kone ja vienti. Malli ja tekijä ovat kiinteitä skriptejä. Rajat ovat osa testiä.

| Mittari | Ennen (5e4d91a) | Nyt |
| --- | --- | --- |
| Käyttöönoton vaiheet | 3 | 3 |
| Käyttäjän toimet pyynnöstä suljettuun tehtävään | 10 | 3 (pyyntö, hyväksy ja toteuta, katselmointi) |
| Käyttäjän kirjoittamat lauseet ominaisuutta varten | 2 | 1 (pyyntö) |
| Käyttäjän vahvistukset samalla välillä | 2 vaatimuspäätöstä ja 2 muutosjoukon hyväksyntää | 2 (vaatimukset, lopputulos) |
| Automaattisesti suoritetut vaiheet samalla välillä | 0 | 9 (rajaus, tehtävänanto, 2 testiajoa, 2 tallennusta, linkkien tarkistus ja kirjaus, sulkeminen) |
| Käsin kirjoitetut rekisterin rivit | 0 | 0 |
| Testiajot koko kokeilussa | ei mitattu | 10 |
| Ajetut testitiedostot | 34, kun aina täysi ajo olisi ajanut 53 | 34 / 53 |
| Uudelleenkäytetyt testitiedostojen tulokset | ei mitattu | 19 |
| Tarpeettomasti uusitut testitiedostot | 0 | 0 |
| Luonnostelusyötteen koko | 2,9 kt | 2,9 kt |
| Tekijän konteksti ja koko tehtävänanto | 0,7 kt ja 1,8 kt | 0,7 kt ja 1,9 kt |
| Havaitut regressiot | 4 / 4 | 4 / 4 |
| Väärät hyväksynnät | ei mitattu | 0 |
| Aiheettomat estot | 0 | 0 |

Mittarien määritelmät ovat samat kuin ennen: toimi on jokainen käyttäjän käynnistämä komento tai vahvistus.

Kokeilun löytämät ja korjatut ongelmat: tunnettu epäonnistuva testi esti jokaisen muutoksen tarkistuksen, poistettu testitiedosto kaatoi tilakyselyn, testit piti linkittää yksi kerrallaan, ja uusi vaatimus sai havaitun käyttäytymisen tunnistesarjan.

## Mitä ei voida todentaa

- Kirjaamattomia käyttötapauksia ei tunnisteta.
- Kriteerin tekstin ja testin merkitysvastaavuutta ei todisteta. Kattavuuden vahvistus on ihmisen lausuma.
- Testin riittävyys on tuntematon ilman rikkomiskoetta, ja yksi koe ei todista kattavuutta. Automaattinen rikkomiskoe ajetaan pyydettäessä (`/req probe auto TIEDOSTO`, tai ilman tiedostoa niille, joilta koe puuttuu tai on vanhentunut) tai ajastettuna omalla koneella (`fxtive sweep --node-tests KANSIO`, esimerkiksi cron-rivillä `0 3 * * * fxtive sweep --node-tests --files=10 /polku/projektiin`; paluukoodi 3, kun jotain jäi huomaamatta tai tiedostoja odottaa). Fxtive ei itse ajasta mitään. Koe tekee vain yksinkertaisia tekstimuutoksia ilman jäsennintä, joten osa huomaamatta jääneistä ei muuta käytöstä, eikä huomattujen osuus ole kattavuusprosentti.
- Riippuvuusjoukon sulkeminen nojaa sanalistaan ja Noden moduulisääntöjen tuntemukseen. Koodi, joka tavoittaa tiedostoja tai muuta koodia rakentamalla nimen merkkijonoista ilman yhtään listan sanaa (esimerkiksi laskettu ominaisuuden nimi funktio-olion kautta), voi säilyttää tuloksen aiheetta. Tavallisessa koodissa näin ei käy, mutta tahallista kiertoa vastaan sääntö ei ole todistus. Tulevat Node-versiot voivat tuoda uusia tapoja ladata koodia.
- Testin tulos voi riippua asioista, joita mikään tiedosto ei kerro: kellonaika, satunnaisuus, verkko. Niitä ei tunnisteta.
- Luotetun tilan väärennöstä samalla käyttäjätunnuksella ei havaita, eikä testiprosessin väärää raporttia.
- Siirtopaketin alkuperää ei todenneta kryptografisesti.
- Python-version vaihtuminen ei vanhenna näyttöä.

## Jätetty pois yksinkertaisuuden vuoksi

- Erillinen tehtävätietokanta ja hallintaportaali.
- Prosentit, implemented-lippu ja käsin ylläpidettävä tila.
- Git lähtötason lähteenä ja hyväksyntäloki repossa ilman allekirjoitusta: repoon kirjoitettu loki olisi vain väite.
- Luonnollisen kielen merkitysvertailu deterministisessä ytimessä.
- Massamigraatio ja Fxtiven oman laaturekisterin muunto.
- Laajennuskehys testisovittimille, ominaisuuspohjaisen testauksen ja sopimustestien ajo kohdeprojekteille (ne ovat projektin omia testejä ja linkitetään kuten muutkin).
- Selaimen lomakkeet linkitykselle, rikkomiskokeelle, tehtävän rajaukselle ja tilan siirrolle. Ne ovat päätteessä ja JSON-rivirajapinnassa.
