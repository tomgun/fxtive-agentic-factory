# fxtive-trace 2.3 ja fxtive-proposal 1 · sopimukset toiselle työkalulle

Pieni versioitu JSON-näkymä, jonka toinen työkalu (esimerkiksi Atlas) voi lukea paikallisesta tiedostosta. Yhteistä palvelinta, tietokantaa tai ajonaikaista riippuvuutta ei ole. Fxtiven sisäinen malli (`fxtive.requirements.json`, luotettu tila) pysyy itsenäisenä: tämä on sen projektio.

| Osa | Polku |
| --- | --- |
| Koneellisesti validoitava sopimus | `contract/fxtive-trace-2.schema.json` (JSON Schema 2020-12, kattaa versiot 2.0–2.3) |
| Esimerkkivienti laskutusesimerkistä | `contract/example-billing.json` |
| Tuottaja ja lukija | `factory/trace.mjs`: `exportView`, `readView`, vakio `contract` |
| Työhakemiston sisältötunniste | sääntö alla, vertailuaineisto `contract/fixtures/workdir-digest.json`, Python-viitetoteutus `contract/workdir_digest.py` |
| Ehdotusten tuontimuoto | `contract/fxtive-proposal-1.schema.json`, esimerkki `contract/example-proposal.json` |
| Sopimustestit | `factory/tests/trace.mjs` (nimet alla), `factory/tests/journey.mjs`, `checks/test_contract.py` |
| Tuottaminen | `fxtive req export KANSIO` tai keskustelussa `/req export` |

Ajo: `node --test --test-name-pattern='exported view|checked-in billing|unapproved proposal|same name stay|contract 2|working directory identifier|proposal from another tool' factory/tests/trace.mjs` ja `python3 -m unittest checks.test_contract`.

- "contract 2.1 adds only optional fields, validates against the published schema and stays readable for a 2.0 reader"
- "contract 2.3 says who worded a text version, only when the register knows, apart from approval and for the proposal separately"
- "contract 2.2 carries the arrangement of areas and features as one optional field that changes no item, relation or approval, and tells accepted scope from drafts and proposals"
- "the working directory identifier is the published one for every fixture"
- "a proposal from another tool validates against the published schema, is read as written and gains no authority"

- "the exported view is deterministic, private and readable; an unknown major version is refused"
- "the checked-in billing example is the current export of the fictional project"
- "an unapproved proposal never changes the description of the accepted version"
- "manual checks with the same name stay separate, and evidence belongs to one check, one criterion version and one content"
- "the exported view states no more than the decision, keeps every identifier single and is the same for the same input in any order"

## Versio 2.3 · tekstiversion muotoilija

Versio 2.3 lisää yhden valinnaisen kentän `authoredBy` kohteille `requirement` ja `proposal:requirement:…`. Mikään aiempi kenttä ei muutu.

- **Arvot:** `human`, `agent`, `mixed`. Skeema sallii myös arvon `unknown`, mutta Fxtive ei kirjoita sitä: **puuttuva kenttä tarkoittaa tuntematonta**. Ennen tätä versiota kirjatuilla vaatimuksilla kenttää ei ole.
- **Mitä se kuvaa.** Kuka muotoili kyseisen tekstiversion. Se ei kerro, kuka pyysi, hyväksyi tai toteutti. Ihmisen hyväksyntä ei muuta agentin muotoilemaa tekstiä ihmisen muotoilemaksi, ja `authoredBy` on riippumaton kentistä `basis`, `category` ja `axes`.
- **Versiokohtaisuus.** Voimassa olevan version arvo on vaatimuskohteessa ja hyväksymättömän muutoksen arvo ehdotuskohteessa. Ehdotuksen arvo ei korvaa hyväksytyn version arvoa ennen hyväksyntää.
- **Mistä Fxtive tietää.** Arvo kirjataan rekisteriin, kun vaatimus syntyy tekijäagentin luonnoksesta (`agent`, tai `mixed`, jos käyttäjä muutti tekstiä ennen tallennusta) tai mallin vastauksen ehdotuksesta (samoin). Tiedostosta tai toisesta työkalusta tuodun ehdotuksen ja käsin kirjoitetun rekisterin muotoilijaa ei tiedetä, eikä sitä päätellä tekstistä. Arvoa `human` Fxtive ei vielä kirjoita itse.
- **Kriteerit.** Kenttä on vaatimuksella ja koskee sen tekstiä kriteereineen. Kriteerikohtaista tietoa ei ole: tarvetta ei ole osoitettu.
- **Yksityisyys.** Ei nimeä, käyttäjätunnusta, mallin nimeä eikä istuntotunnistetta.

## Versio 2.2 · valinnainen jäsennys

Versio 2.2 lisää yhden valinnaisen juurikentän `organization`. Mikään aiempi kenttä ei muutu, eikä kenttä lisää kohteita (`items`) tai suhteita (`relations`): versiota 2.0 tai 2.1 lukeva työkalu lukee saman tiedoston kuin ennenkin. Testi varmistaa, että näkymä ilman kenttää on täsmälleen sama näkymä.

```json
"organization": {
  "basis": "claim",
  "areas": [{ "id": "a1", "title": "Tuonti" }],
  "features": [
    { "id": "f2", "areaId": "a1", "title": "Rivirajat",
      "requirements": [{ "project": "laskutus-esimerkki", "source": "workdir", "id": "requirement:R-17" }] }
  ]
}
```

- **Mitä se on.** Fxtiven projektinäkymän alueet ja ominaisuudet (DECISIONS.md D21): käyttäjän oma jäsennys lukemista varten. Se on tallessa Fxtiven omassa tilassa tällä koneella, ei projektikansiossa eikä hyväksytyssä lähtötasossa. Siksi `basis` on `claim`, eikä kenttä kuulu lähteen `sources[].revision` kattamaan sisältöön: sama työhakemisto voi tuottaa eri jäsennyksen toisella koneella.
- **Tunnisteet.** `a1`, `f2` ja niin edelleen ovat Fxtiven antamia, projektikohtaisia ja pysyviä. Nimen muutos tai siirto toiselle alueelle ei vaihda tunnistetta, eikä tunnistetta käytetä uudelleen. Alueet ja ominaisuudet jakavat yhden numeroinnin.
- **Järjestys** on käyttäjän oma ja säilyy sellaisenaan.
- **Jäsenyys.** Sama vaatimus voi olla usean ominaisuuden alla, ja vaatimus voi olla jäsentämättä. Jäsenyys ei muuta vaatimuksen tunnistetta, sisältötunnistetta, hyväksyntää, suojausta eikä näyttöä. `areaId` puuttuu, kun ominaisuus ei ole minkään alueen alla.
- **Ei omaa tilaa.** Alueella ja ominaisuudella ei ole hyväksyntää, suojausta eikä todentamistilaa. Yhteenveto lasketaan vaatimus- ja kriteerikohteista, kukin kerran, ja hyväksytty kokonaisuus (`basis: decision`) erillään luonnoksista.
- **Puuttuva ja tyhjä.** Kenttä puuttuu, kun jäsennystä ei toimitettu. Fxtive jättää sen pois, kunnes projektissa on vähintään yksi alue tai ominaisuus. Tyhjät listat tarkoittavat toimitettua tyhjää jäsennystä.
- **Rikkinäinen jäsenyys.** Fxtive vie jäsenyydet sellaisina kuin ne on tallennettu, myös viitteen vaatimukseen, joka on sittemmin poistunut rekisteristä. Lukija (`readView`) palauttaa erikseen jäsenyyden, jonka viite ei ole tämän näkymän vaatimuskohde (myös toisen projektin viite), ja ominaisuuden, jonka `areaId` ei ole listassa. Sama alueen tai ominaisuuden tunniste kahdesti hylätään virheellä.
- **Mitä ei viedä.** Ideoita, henkilökohtaista Seuraavaksi-listaa, ohituksia eikä näkymäasetuksia.

Harkittu ja jätetty pois:

- **Jäsennyksen oma revisio tai tiiviste.** Käyttöä ei vielä ole. Lukija voi laskea tiivisteen kentästä itse.
- **Alueet ja ominaisuudet kohteina tai suhteina.** Ne rikkoisivat lukijan, joka validoi tuntemansa tyypit tarkasti.
- **Jäsennysehdotusten paluusuunta** (uusi alue, uusi ominaisuus, jäsenyys). fxtive-proposal 1 on ennallaan. Jos paluusuunta tehdään, se käsitellään erillään vaatimusten hyväksynnästä, ja ehdotus viittaa alueeseen ja ominaisuuteen näillä tunnisteilla.

Koko: Fxtive ei katkaise vientiä. Rekisterin lukija ottaa enintään 500 vaatimusta ja 50 kriteeriä kustakin, ja jäsennyksessä on enintään 40 aluetta ja 600 ominaisuutta. Suurin mahdollinen vienti voi siis ylittää lukijan rajat (esimerkiksi 20 000 kohdetta); lukijan pitää silloin hylätä tiedosto eikä lukea siitä osaa.

## Versio 2.1 · vain valinnaisia lisäyksiä

Versiota 2.0 lukeva työkalu lukee 2.1-tiedoston sellaisenaan: jokainen 2.0:n kenttä on samassa paikassa samalla merkityksellä, ja testi varmistaa, että 2.1-näkymä ilman lisäyksiä on täysi 2.0-näkymä. Lisäykset on tehty vain tiedolle, jota Fxtive nyt oikeasti tuottaa:

| Lisäys | Paikka | Merkitys |
| --- | --- | --- |
| `rationale` | vaatimus | Kirjoittajan perustelu vaatimukselle |
| `category` | vaatimus | Vapaa laji. Fxtive antaa merkityksen arvoille `invariant`, `constraint` ja `observed` (testeistä luettu nykyinen käyttäytyminen, ei normatiivinen ennen hyväksyntää) |
| `debt` | kriteeri | Tunnetuksi hyväksytty puute: puuttuva tai epäonnistuva näyttö varoittaa eikä estä |
| suhde `depends` | vaatimus → vaatimus | Vaatimus rakentuu toisen varaan. Väite kuten muutkin linkit |
| `coverage` | suhde `verifies` | `unassessed`: testi on sama kuin ennen kriteerin tekstin muutosta, joten läpäisty tulos ei osoita uutta tekstiä. `attested`: nimetty ihminen on vahvistanut kattavuuden. Puuttuu, kun kattavuus on tuntematon, kuten aina muulloin |
| tila `unassessed` | `verifies.state`, kriteerin `axes.verification` | Testi meni läpi, mutta sen kattavuutta uudelle tekstille ei ole arvioitu. Testin oma `axes.verification` on silti `passed` |
| `findings` | juuri | Päätöksen takana olevat poikkeamat vakavimmasta alkaen: `level`, `code`, `about`, `message` ja `ref`, kun kohde on näkymässä |

Harkittu ja jätetty pois, koska todellista käyttöä ei vielä ole: lasketut vaikutussuhteet (Atlas muodostaa oman graafinsa, ja Fxtiven vaikutus lasketaan pyydettäessä), arkkitehtuurirajoitteen koneellinen muoto (rajoite on vaatimus lajilla `constraint` ja sen tarkistus on testi), hyväksyntähistoria ja kellonajat.

Näytön kenttä `content` tarkoittaa edelleen sisältöä, jolle tulos on voimassa. Fxtive pitää testitiedoston tuloksen voimassa, kun mikään testin osoitettavasti käyttämä ei ole muuttunut ([VAATIMUSTENHALLINTA.md](../VAATIMUSTENHALLINTA.md)), joten näyttö voi olla voimassa sisällölle, jota varten testejä ei ajettu uudelleen.

## Työhakemiston sisältötunniste

`sources[].revision` on `sha256:` ja 64 heksamerkkiä. Arvo lasketaan näin, ja Atlas voi laskea saman ilman Fxtiveä:

1. **Tiedostojoukko.** Käy projektikansio läpi rekursiivisesti enintään 20 tason syvyyteen. Symbolista linkkiä ei seurata eikä lueta. Polun osa (kansion tai tiedoston nimi) ohitetaan, jos se alkaa pisteellä, on jokin nimistä `node_modules`, `vendor`, `target`, `dist`, `build`, `coverage`, `out`, `cache`, `venv`, `Pods`, `DerivedData`, `__pycache__`, sisältää jonkin yksityiseltä näyttävän osan (`credential`, `secret`, `passwd`, `password`, `token`, `keychain`, `id_rsa`, `private-key` eri välimerkein, tai alkaa `auth.`, `config.local`, `package-lock`, `pnpm-lock`, `yarn.lock`, tai sisältää `.min.`) tai sisältää ohjausmerkin tai kenoviivan. Vertailut eivät erota isoja ja pieniä kirjaimia. Tiedosto on mukana vain, jos sen suhteellinen polku päättyy johonkin luetelluista tekstitiedoston päätteistä. Täsmälliset säännölliset lausekkeet ovat tiedostossa `contract/workdir_digest.py` (`IGNORED`, `PRIVATE`, `ALLOWED`, `CONTROL`) ja samat tiedostossa `factory/project.mjs`.
2. **Nimet.** Suhteellinen polku kauttaviivoin, ilman alkukauttaviivaa.
3. **Järjestys.** Nimet järjestetään UTF-16-koodiyksiköiden mukaan, kuten JavaScriptin oletuslajittelu. Tämä poikkeaa koodipistejärjestyksestä Unicode-perustason ulkopuolisilla merkeillä. Pythonissa: `sorted(names, key=lambda s: s.encode('utf-16-be'))`.
4. **Tiedoston tiiviste.** SHA-256 tiedoston tavuista sellaisenaan, pienin heksamerkein. Rivinvaihtoja tai merkistöä ei muunneta.
5. **Kokonaisuus.** Muodosta lista pareista `[nimi, tiiviste]`, kirjoita se JSONiksi ilman välilyöntejä ja ilman ASCII-pakotusta (Pythonissa `json.dumps(pairs, separators=(',', ':'), ensure_ascii=False)`), koodaa UTF-8:ksi ja laske SHA-256. Tyhjän joukon arvo on merkkijonon `[]` tiiviste.

Rajat: Fxtive ei laske tunnistetta, jos tiedostoja on yli 4000, yksittäinen tiedosto on yli 2 Mt, sisältö yhteensä yli 32 Mt tai tiedostolla on kovia linkkejä. Vaatimusrekisteri ja testiprofiili kuuluvat sisältöön kuten muutkin tiedostot. Tiedostonimen Unicode-normalisointia ei tehdä: nimi on se, jonka tiedostojärjestelmä palauttaa. Vertailuaineisto kattaa ohitetut ja yksityiset nimet, järjestyksen, lainausmerkin nimessä, CRLF-rivinvaihdot ja tyhjän joukon. `checks/test_contract.py` ajaa Python-viitetoteutuksen jokaista tapausta vasten, ja Node-testi sitoo Fxtiven oman laskennan samoihin arvoihin.

## Ehdotusten tuonti · fxtive-proposal 1

Toinen työkalu voi ehdottaa Fxtivelle muutoksia vaatimusrekisteriin samassa muodossa, jossa kielimalli vastaa ja jonka ihminen voi kirjoittaa käsin. Skeema on `contract/fxtive-proposal-1.schema.json` ja esimerkki `contract/example-proposal.json`.

- **Mitä voi ehdottaa:** uusi vaatimus (`add`, myös havaittu käyttäytyminen lajilla `observed`), uusi kriteeri (`criterion`), sanamuodon muutos (`change`), käytöstä poisto (`retire`), testin, käsin tehtävän tarkistuksen tai komponentin linkki (`link`), suojaus (`protect`), noudatettavat rajoitteet (`constraints`), mahdolliset ristiriidat (`conflicts`), päätöstä vaativat kysymykset (`questions`) ja muut huomiot kuten dokumentointipuutteet (`notes`).
- **Ei hyväksyntävaltaa.** Ehdotus on tuottajansa väite. Fxtive tarkistaa sen projektia vasten, näyttää sen ihmiselle ja kirjoittaa vain ne kohdat, jotka ihminen hyväksyy näkemässään muodossa. Kohta on oletuksena valittu vain, jos `by` on `user`, eli ihmisen oma pyyntö pyytää sitä. Työkalun omasta aloitteestaan tekemä ehdotus merkitään `by: "agent"`, eikä siitä valita mitään oletuksena. Tuntematon kenttä, myös hyväksyntää väittävä, ohitetaan ja nimetään.
- **Käyttö:** `fxtive req propose TIEDOSTO KANSIO [--json]` tarkistaa tiedoston kirjoittamatta mitään (paluukoodi 0 kunnossa, 2 käyttökelvoton kohta, 3 ristiriita tai kysymys odottaa ihmistä). Hyväksyntä tehdään keskustelussa (`/req propose TIEDOSTO`) tai selaimen Tilanne-näkymässä (Tuo ehdotus).
- **Riippuvuus:** Atlas ei ole Fxtiven riippuvuus. Muoto toimii ilman kumpaakaan työkalua.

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

Lähdekoodia, testien sisältöä, raakaa lokia, salaisuuksia, konekohtaisia polkuja, tarkastajan nimeä tai kellonaikaa. Testi varmistaa tämän esimerkillä. Poikkeamien luettelo on mukana versiosta 2.1 alkaen kentässä `findings`. Sen viestit nimeävät tiedostoja ja testejä, jotka ovat näkymässä muutenkin, ja ohjeen ristiriidasta kyseisen rivin tekstin.

## Ero ehdotettuun vähimmäissisältöön

- Tuottajan versio ja kattavuusrajat ovat mukana. Repo-ID ja Git-revisio puuttuvat: lähde on työhakemiston sisältötunniste, koska Fxtive ei vaadi Gitiä ja tunniste kattaa commitoimattomat muutokset.
- Kyvykkyyttä ja käyttöönoton tilaa ei tuoteta. Molemmille on paikka skeemassa.
- "Kuka saa vahvistaa" on näkymän tasolla (`authority`), ei kohdekohtaisesti: Fxtivessä kaikki hyväksynnät tekee paikallinen operaattori.
- Atlaksen ehdotukset tuodaan muodossa fxtive-proposal 1 (yllä). Ne eivät muuta voimassa olevaa tietoa ennen ihmisen hyväksyntää.
