# fxtive-trace 1.0 · luettava tietonäkymä

Pieni versioitu JSON-näkymä, jonka toinen työkalu (esimerkiksi Atlas) voi lukea paikallisesta tiedostosta. Yhteistä palvelinta, tietokantaa tai ajonaikaista riippuvuutta ei ole. Fxtiven sisäinen malli (`fxtive.requirements.json`, luotettu tila) pysyy itsenäisenä: tämä on sen projektio.

| Osa | Polku |
| --- | --- |
| Koneellisesti validoitava sopimus | `contract/fxtive-trace-1.schema.json` (JSON Schema 2020-12) |
| Esimerkkivienti laskutusesimerkistä | `contract/example-billing.json` |
| Tuottaja ja lukija | `factory/trace.mjs`: `exportView`, `readView`, vakio `contract` |
| Yhteensopivuustestit | `factory/tests/trace.mjs`: "the exported view is deterministic, private and readable; an unknown major version is refused" ja "the checked-in billing example is the current export of the fictional project" |
| Tuottaminen | `fxtive req export KANSIO` tai keskustelussa `/req export` |

Ajo: `node --test --test-name-pattern='exported view|checked-in billing' factory/tests/trace.mjs`.

## Sisältö

- **Juuri:** `contract`, `schema` (pää- ja sivuversio), `project.id` (omistajan antama pysyvä tunniste rekisterin kentästä `project`), `sources` (lähteen tunniste, laji ja täsmällinen revisio: työhakemiston sisältötunniste `sha256:…`), `producer`, `coverage`, `authority`, `items`, `relations`. Kellonaikaa ei ole vertailtavassa sisällössä. Sille on varattu valinnainen `meta`.
- **Viittaus:** `{ project, source, id }`. `id` on muotoa `tyyppi:omistajan tunniste`, esimerkiksi `criterion:R-17/C-1` tai `test:tests/reject.test.mjs#T101 rejects 101 rows`. Otsikko, rivinumero tai absoluuttinen polku ei ole identiteetti. Version sisältö on erikseen kentässä `digest`.
- **Kohteet:** `requirement`, `criterion`, `component`, `test`, `document`, `evidence`. Skeema sallii myös tyypin `capability`, jota Fxtive ei tuota.
- **Suhteet:** suunnattu `from → to`: `contains` (vaatimus → kriteeri), `implements` (komponentti → kriteeri), `verifies` (testi → kriteeri), `concerns` (ajonäyttö → testi), `describes` (dokumentti → vaatimus), `contradicts` (dokumentti → kriteeri), `supersedes`. Jokaisella on `origin` (register, profile, run, doc), `basis` ja tarvittaessa `at`. Suhteita voi olla monta molempiin suuntiin.
- **Tiedon laji** kentässä `basis`: `observation` (havainto tiedostosta tai ajosta), `claim` (lähteen väite, kuten linkki tai ohjeen rivi), `inference` (päätelmä, Fxtive ei tuota) ja `decision` (ihmisen hyväksymä, vain vahvistetun lähtötason mukaan).
- **Akselit** kentässä `axes`: `intent` (accepted, proposed, draft, retired), `implementation`, `verification` (passed, failed, skipped, missing, stale, invalid, unlinked), `protection` (protected, none) ja `deployment`. `unknown` on sallittu arvo jokaisella. Fxtive ei tiedä käyttöönotosta, joten `deployment` on aina `unknown`: vihreä testi ei kerro tuotantoonviennistä. `implements`-linkki on väite, eikä toteutusta päätellä siitä.
- **Kattavuus** kentässä `coverage`: mistä vaatimukset ja testit luettiin, kartoittamattomien määrä ja luettelo siitä, mitä ei tunnisteta.
- **Toimivalta** kentässä `authority`: Fxtive päättää hallitsemansa hyväksynnät, suojauksen ja todentamisen. `trust` on `baseline`, kun lähtötaso on vahvistettu, muuten `advisory`, jolloin yhtään kohdetta ei viedä päätöksenä.

## Lukijan säännöt

1. Tuntematon pääversio hylätään virheellä. Saman pääversion uudempi sivuversio luetaan.
2. Tuntemattomat kentät ja tuntemattomat tila-arvot ohitetaan. Tuntematon tila on `unknown`.
3. Suhde, jonka pää ei löydy kohteista, palautetaan erikseen rikkinäisenä eikä koskaan varmennettuna.
4. Tuotu tiedosto on tuottajansa väite. `readView` palauttaa aina `trusted: false`: tiedosto ei ole todiste hyväksynnästä.

## Mitä ei viedä

Lähdekoodia, testien sisältöä, raakaa lokia, salaisuuksia, konekohtaisia polkuja, tarkastajan nimeä tai kellonaikaa. Testi varmistaa tämän esimerkillä.

## Ero ehdotettuun vähimmäissisältöön

- Tuottajan versio ja kattavuusrajat ovat mukana. Repo-ID ja Git-revisio puuttuvat: lähde on työhakemiston sisältötunniste, koska Fxtive ei vaadi Gitiä ja tunniste kattaa commitoimattomat muutokset.
- Kyvykkyyttä ja käyttöönoton tilaa ei tuoteta. Molemmille on paikka skeemassa.
- "Kuka saa vahvistaa" on näkymän tasolla (`authority`), ei kohdekohtaisesti: Fxtivessä kaikki hyväksynnät tekee paikallinen operaattori.
- Atlaksen ehdotusten tuontia ei ole. Lähteistetty ehdotus kirjataan luonnokseksi komennolla `/req add @LÄHDE LAUSE`, eikä se muuta voimassa olevaa tietoa ennen hyväksyntää.
