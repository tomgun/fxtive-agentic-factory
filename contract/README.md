# fxtive-trace 2.0 · luettava tietonäkymä

Pieni versioitu JSON-näkymä, jonka toinen työkalu (esimerkiksi Atlas) voi lukea paikallisesta tiedostosta. Yhteistä palvelinta, tietokantaa tai ajonaikaista riippuvuutta ei ole. Fxtiven sisäinen malli (`fxtive.requirements.json`, luotettu tila) pysyy itsenäisenä: tämä on sen projektio.

| Osa | Polku |
| --- | --- |
| Koneellisesti validoitava sopimus | `contract/fxtive-trace-2.schema.json` (JSON Schema 2020-12) |
| Esimerkkivienti laskutusesimerkistä | `contract/example-billing.json` |
| Tuottaja ja lukija | `factory/trace.mjs`: `exportView`, `readView`, vakio `contract` |
| Sopimustestit | `factory/tests/trace.mjs`, nimet alla |
| Tuottaminen | `fxtive req export KANSIO` tai keskustelussa `/req export` |

Ajo: `node --test --test-name-pattern='exported view|checked-in billing|unapproved proposal|same name stay' factory/tests/trace.mjs`.

- "the exported view is deterministic, private and readable; an unknown major version is refused"
- "the checked-in billing example is the current export of the fictional project"
- "an unapproved proposal never changes the description of the accepted version"
- "manual checks with the same name stay separate, and evidence belongs to one check, one criterion version and one content"
- "the exported view states no more than the decision, keeps every identifier single and is the same for the same input in any order"

## Miksi 2.0 eikä 1.1

Versio 1.0 (commit 206bfa1) on vedetty pois virheellisenä. Ulkopuolinen katselmointi osoitti kolme vikaa: kriteerin kohde saattoi yhdistää hyväksytyn tekstin ehdotuksen sisältötunnisteeseen, suojaukseen, linkkeihin ja tuloksiin; kaksi samannimistä käsin tehtävää tarkistusta sai saman tunnisteen; ja testiajo sekä käsin annettu tulos jakoivat yhden näyttökohteen.

Korjaus muuttaa olemassa olevien kenttien merkitystä: kriteerin `digest`, `axes` ja linkit kuvaavat nyt aina voimassa olevaa versiota, ja ehdotus on oma kohteensa. Versiota 1 lukeva työkalu tulkitsisi saman tiedoston väärin huomaamattaan, eikä se tuntisi tyyppejä `proposal` ja `check`. Siksi pääversio vaihtui. Lukija hylkää version 1.x samalla virheellä kuin minkä tahansa tuntemattoman pääversion. Versiolla 1.0 ei ollut tiedossa yhtään lukijaa.

## Sisältö

- **Juuri:** `contract`, `schema` (pää- ja sivuversio), `project.id` (omistajan antama pysyvä tunniste rekisterin kentästä `project`), `sources` (lähteen tunniste, laji ja täsmällinen revisio: työhakemiston sisältötunniste `sha256:…`), `producer`, `coverage`, `authority`, `items`, `relations`. Kellonaikaa ei ole vertailtavassa sisällössä. Sille on varattu valinnainen `meta`.
- **Viittaus:** `{ project, source, id }`. `id` on muotoa `tyyppi:omistajan tunniste`. Otsikko, rivinumero tai absoluuttinen polku ei ole identiteetti. Yksi tunniste nimeää yhden kohteen: tuottaja kieltäytyy viemästä kahta eri kuvausta samalla tunnisteella, ja lukija hylkää tiedoston, jossa tunniste on kahdesti.
- **Voimassa oleva versio ja ehdotus.** Kohde `requirement:R-17` tai `criterion:R-17/C-1` on aina voimassa oleva versio: lähtötasossa hyväksytty, tai luonnos, jos mitään ei ole hyväksytty. Sen `title`, `digest`, `version`, `axes` ja kaikki siihen osoittavat suhteet kuuluvat tälle versiolle. Hyväksymätön muutos on erillinen kohde `proposal:criterion:R-17/C-1` (tai `proposal:requirement:R-17`), jolla on oma tekstinsä, sisältötunnisteensa, suojauksensa, linkkinsä ja näyttönsä, kenttä `change` (`edit`, `retire`, `remove`) ja suhde `proposes` kohteeseensa. Poistoehdotuksella ei ole tekstiä ja sen `digest` on `null`.
- **Kohteet:** `requirement`, `criterion`, `proposal`, `component`, `test`, `check`, `document`, `evidence`. Skeema sallii myös tyypin `capability`, jota Fxtive ei tuota.
- **Tarkistukset.** `test:TIEDOSTO#NIMI` on yksi automaattinen testi, vaikka moni kriteeri linkittäisi sen. `check:R-1/C-1#manual:Katso loki` on yhden kriteerin käsin tehtävä tarkistus: sama kuvaus toisessa kriteerissä on eri kohde.
- **Suhteet:** suunnattu `from → to`: `contains` (vaatimus → kriteeri), `implements` (komponentti → kriteeri tai ehdotus), `verifies` (testi tai tarkistus → kriteeri tai ehdotus), `concerns` (näyttö → testi tai tarkistus), `describes` (dokumentti → vaatimus tai ehdotus), `contradicts` (dokumentti → kriteeri), `supersedes`, `proposes` (ehdotus → kohde). `origin` kertoo, mistä suhde luettiin: `baseline` (hyväksytyn version osa), `register` (luonnos tai ehdotus), `run`, `doc`.
- **Näyttö.** Tarkistuksen tila tietylle versiolle on suhteen `verifies` kentässä `state`. Kohde `evidence` on joko yksi testiajo (`kind: run`, kentät `content`, `checker`, `settings`) tai yksi käsin annettu tulos (`kind: manual`, kentät `content`, `criterion` eli sen kriteeriversion sisältötunniste, jolle tulos annettiin, ja `result`). Suhde `concerns` kertoo tuloksen tarkistuskohtaisesti kentässä `result`. Ketju näytöstä kriteeriin on siis yksiselitteinen: näyttö → yksi tarkistus → se versio, jonka `digest` täsmää. Näyttöä viedään vain tarkistetun sisällön tuloksesta: vanhentuneesta ajosta ei synny näyttökohdetta, ja tila on `stale`. Mukana on vain viimeisin testiajo ja kunkin tarkistuksen viimeisin käsin annettu tulos.
- **Tiedon laji** kentässä `basis`: `observation` (havainto tiedostosta tai ajosta), `claim` (lähteen väite: linkki, luonnos, ehdotus tai ohjeen rivi), `inference` (päätelmä, Fxtive ei tuota) ja `decision` (ihmisen hyväksymä: vain lähtötasossa hyväksytty vaatimus tai kriteeri). Linkki on väite myös hyväksytyssä versiossa: hyväksyntä koskee sitä, että linkki kuuluu vaatimukseen, ei sitä, että komponentti toteuttaa sen.
- **Akselit** kentässä `axes`: `intent` (accepted, draft, retired; ehdotuksella proposed tai approved), `implementation`, `verification` (passed, failed, skipped, missing, stale, invalid, unlinked, retired), `protection` (protected, none) ja `deployment`. `unknown` on sallittu arvo jokaisella. Fxtive ei tiedä käyttöönotosta, joten `deployment` on aina `unknown`.
- **Muuttunut suojattu testi.** Jos hyväksytyn version suojattu testi tai sen apukoodi on muuttunut ilman hyväksyntää, suhteessa `verifies` on `altered: true`: tulos on olemassa, mutta se ei ole hyväksytyn testin tulos.
- **Kattavuus** kentässä `coverage`: mistä vaatimukset, testit ja näyttö luettiin, kartoittamattomien määrä ja luettelo siitä, mitä ei tunnisteta.
- **Toimivalta** kentässä `authority`: Fxtive päättää hallitsemansa hyväksynnät, suojauksen ja todentamisen. `trust` on `baseline`, kun lähtötaso on vahvistettu, muuten `advisory`, jolloin yhtään kohdetta ei viedä päätöksenä.

Hyväksytyn tilan saa näkymästä näin: kohteet, joiden `basis` on `decision`, ja suhteet, joiden `origin` on `baseline`. Testi varmistaa, että tämä osa on sama ehdotuksen kanssa ja ilman.

## Lukijan säännöt

1. Tuntematon pääversio hylätään virheellä, myös vanhempi. Saman pääversion uudempi sivuversio luetaan.
2. Tuntemattomat kentät ja tuntemattomat tila-arvot ohitetaan. Tuntematon tila on `unknown`.
3. Suhde, jonka pää ei löydy kohteista, palautetaan erikseen rikkinäisenä eikä koskaan varmennettuna.
4. Sama tunniste kahdesti hylätään virheellä.
5. Tuotu tiedosto on tuottajansa väite. `readView` palauttaa aina `trusted: false`: tiedosto ei ole todiste hyväksynnästä.

## Mitä ei viedä

Lähdekoodia, testien sisältöä, raakaa lokia, salaisuuksia, konekohtaisia polkuja, tarkastajan nimeä tai kellonaikaa. Testi varmistaa tämän esimerkillä. Myöskään havaintoja (poikkeamien luetteloa) ei viedä: mukana on vain kokonaispäätös kentässä `authority.decision`.

## Ero ehdotettuun vähimmäissisältöön

- Tuottajan versio ja kattavuusrajat ovat mukana. Repo-ID ja Git-revisio puuttuvat: lähde on työhakemiston sisältötunniste, koska Fxtive ei vaadi Gitiä ja tunniste kattaa commitoimattomat muutokset.
- Kyvykkyyttä ja käyttöönoton tilaa ei tuoteta. Molemmille on paikka skeemassa.
- "Kuka saa vahvistaa" on näkymän tasolla (`authority`), ei kohdekohtaisesti: Fxtivessä kaikki hyväksynnät tekee paikallinen operaattori.
- Atlaksen ehdotusten tuontia ei ole. Lähteistetty ehdotus kirjataan luonnokseksi komennolla `/req add @LÄHDE LAUSE`, eikä se muuta voimassa olevaa tietoa ennen hyväksyntää.
