# Fxtive Agentic Factory 0.6.0 | Laadunvarmistus

## Viiden minuutin kokeilu

Pura paketti ja siirry sen kansioon. Käytä Macilla ohjelmaa ./fxtive ja Linuxissa ./fxtive-amd64 tai ./fxtive-arm64. Tarkista tiedostot komennolla `shasum -a 256 -c SHA256SUMS` tai `sha256sum -c SHA256SUMS`. Mac-jakelua ei ole notarisoitu. Lähdepaketista voit kääntää ohjelman Go 1.24+:lla komennolla `go build -trimpath -o fxtive .`.

Paikallinen audit tarvitsee Node.js 24:n PATHissa. Binääri sisältää TypeScriptin 5.9.3 ja ES2023-tyyppimääritykset. Npm-asennusta, mallia, verkkoa, Dockeria, GitHubia tai tilauskirjautumista ei tarvita.

```sh
./fxtive version
node --version
./fxtive quality-demo harjoitus
./fxtive audit --strict harjoitus
./fxtive audit --json harjoitus > tulos.json
```

Odotettu tulos on kolme vaatimusta, 18 testiesimerkkiä ja 70 vertailusyötettä. Viidestä vertailu- tai logiikkaoperaattorin muutoksesta testit havaitsevat neljä. Viides antaa kaikilla sille määritellyillä syötteillä saman tuloksen. Tarkista eri versioissa tulokset uudelleen.

### Kokeile rikkoa toiminnallisuus

```sh
cp -R harjoitus kokeilu
sed 's/distance <= 20/distance >= 12 \&\& distance <= 20/' harjoitus/src/domain/score.ts > kokeilu/src/domain/score.ts
./fxtive audit --base harjoitus kokeilu
```

Työkalun pitäisi pysähtyä. Vaatimus PULSE-01 edellyttää syötteelle 11 tulosta 50, mutta toteutus palauttaa 0. Poista vielä kokeilun tests/score.json-tiedostosta koko rivi, jolla on syöte 11. Tarkistus tunnistaa virheellisen tuloksen lisäksi puuttuvan rajatestin ja vanhan testin poistamisen. Alkuperäinen harjoitus säilyy ennallaan.

## Valitse tarkistustapa

| Komento | Mitä se tekee |
| --- | --- |
| `fxtive audit --sources projekti` | Lukee vain src/-hakemiston. Tarkistaa tuetut TypeScript-moduulit ilman vaatimusluetteloa. |
| `fxtive audit projekti` | Tarkistaa lähdekoodin, vaatimukset, tapausaineistot, dokumenttilinkit ja testien erottelukyvyn. Varoitukset jäävät näkyviin. |
| `fxtive audit --strict projekti` | Myös varoitus palauttaa virhekoodin. Käytä esimerkiksi ennen julkaisua. |
| `fxtive audit --base vanha uusi` | Vertaa uutta versiota erilliseen, luotettuun lähtökansioon. |
| `fxtive audit --base vanha --refactor uusi` | Varmistaa ensin lähtötason. Sallii vain src/-muutokset tarkistuksen kattamissa tiedostoissa ja arvioi uudet toteutukset samoja vaatimuksia vasten. |
| `fxtive audit --expect TIIVISTE projekti` | Hylkää muutoksen tarkastettuun sisältöön. Käytä aiemmasta raportista saatua digest-arvoa. |
| `fxtive audit --evidence havainnot.json projekti` | Liittää erilliset manuaalitestien havainnot oikeaan sisältöversioon. |

Kirjoita valinnat ennen projektihakemistoa. Lisää --json saadaksesi koneellisesti luettavan raportin. Ohjaa se tarkistettavien hakemistojen ulkopuolelle. Paluukoodi 0 tarkoittaa valitun tason läpäisyä ja 1 hylkäystä tai suoritusvirhettä. Tarkista myös varoitukset, raportin mode ja vaatimusten status. Lähdekooditarkistuksessa vaatimuksia ei arvioida.

### Mitä tarkistus kattaa?

- Lähteet ovat riippuvuudettoman TypeScript-kokonaisuuden .ts-tiedostoja. Suhteelliset paikalliset importit ovat sallittuja. Projektilta ei lueta tsconfigia, npm-paketteja, selaimen DOM- tai Node-tyyppejä. TSX ja .d.ts eivät ole tuettuja lähteitä.
- Käytössä ovat tiukka tyyppitarkistus, käyttämättömien paikallismuuttujien ja parametrien tarkistus, valinnaisten ominaisuuksien täsmällisyys, indeksoinnin tarkistus ja paluupolkujen tarkistus.
- Estäviä havaintoja ovat mm. riippuvuussykli, kielletty tuontisuunta, any-tyyppi, non-null-pakotus sekä tietyt tarkistusten ohitusmerkinnät. Sykleihin lasketaan myös tyyppituonnit. Ohitusmerkinnät haetaan tekstistä, joten myös esimerkkiteksti voi osua.
- Varoituksia tuottavat mm. useat boolean-parametrit, tyhjä catch, tyyppipakotus, eräät epätarkat funktionimet ja budjettien ylitys. Haaraluku alkaa yhdestä. Sitä kasvattavat ehtolauseet, silmukat, case-haarat, ehtolausekkeet ja loogiset operaattorit. Se on suuntaa antava mittari.
- Oletusrajat ovat 7 haaralukuna ja 10 erillistä paikallista riippuvuutta tiedostoa kohti. Muuta ne requirements.json-tiedoston policy-osassa. forbid kuvaa kielletyt suorat riippuvuudet hakemistopareina. Esimerkiksi [["src/domain/", "src/ui/"]] kieltää toimialalogiikan suoran riippuvuuden käyttöliittymästä.
- Vakiomuotoiset polut ovat requirements.json, src/, tests/ ja docs/. Muu sisältö jää tarkistuksen ja tiivisteen ulkopuolelle. Käytä poluissa ASCII-kirjaimia, numeroita, alaviivaa, pistettä ja yhdysmerkkiä. Hakemistojen sisäiset symlinkit hylätään. Rajat ovat 512 tiedostoa, 256 KiB tiedostoa kohti ja 4 MiB yhteensä.

## Vaatimus, toteutus, testit ja dokumentti

Kopioi pohja komennolla `fxtive quality-demo uusi`. Tunniste säilyy vaatimuksen koko eliniän. Jokainen tarkistuksen piiriin kuuluva lähde, testi ja dokumentti kytketään vähintään yhteen vaatimukseen. Yhdelle automaattivaatimukselle varataan oma testitiedosto. Listan code ensimmäisessä tiedostossa on tarkistettava funktio. Muut polut osoittavat siihen liittyviä moduuleita. Niiden yhteistoiminta tarvitsee erilliset integraatiotestit.

Kirjoita vaatimus jokaisessa siihen liitetyssä dokumentissa täsmälleen kerran omalle rivilleen muodossa `[PULSE-01] Vaatimuksen teksti.` Tekstin on vastattava must-kenttää. Vapaa proosa edellyttää edelleen sisällön katselmointia.

### Automaattinen vertailu

1. **ranges** kuvaa yhden kokonaisluvun funktion. Anna min, max ja aukottomat, järjestetyt välit muodossa [alku, loppu, tulos]. Molemmat rajat sisältyvät väliin. Ohjain tarkistaa kaikki arvot ja vaatii jokaisen välin molemmat päätepisteet testeihin.
2. **table** kuvaa 1–8 skalaariparametrin funktion. Määrittele jokaiselle tarkistettavalle syötteelle args ja expected. Luettele required-kentässä vähintään yksi pakollinen argumenttilista. Testit voivat kattaa osan taulukosta. Toteutus arvioidaan koko taulukolla. Käytä kokonaislukuja, merkkijonoja tai totuusarvoja.
3. **tests/*.json** sisältää listan {args, expected} -tapauksia. Puuttuvat pakolliset syötteet, kaksoiskappaleet ja väärät odotukset ovat virheitä.

Tarkistettava funktio on nimetty export function, jonka parametreilla ja paluuarvolla on eksplisiittiset tyypit. Runko on yksi return-lauseke. Tuetut operaattorit ovat vertailut <, <=, >, >=, ===, !==, logiikka && ja ||, ehtolauseke ?: sekä kokonaislukujen +, - ja *. Taulukkotilassa voi käyttää myös negaatiota !. Automaattisesti arvioitavassa moduulissa sallitaan funktio- ja tyyppimäärittelyt sekä pelkät tyyppituonnit. Toimintoa ei voi käyttää vapaamuotoisen sovelluksen suoritustestinä.

Ohjain tulkitsee lausekkeen TypeScriptin syntaksipuusta. Se ei käynnistä projektin koodia, asennusskriptejä eikä testikomentoja. Rajat ovat 128 vaatimusta, 4096 syötettä vaatimusta kohti ja 65536 syötettä yhteensä. Lausekkeessa voi olla 128 solmua ja 32 muunnoskohtaa. Ajonaikainen yhteensopivuus, sivuvaikutukset ja sovelluksen oikeasti käyttämä kutsupolku on varmennettava erikseen.

### Testien erottelukyky

Ensin alkuperäisen funktion on tuotettava odotetut tulokset. Sitten työkalu muuttaa yhden vertailun tai loogisen operaattorin kerrallaan ja vertaa tuloksia samoilla syötteillä.

| Tulos | Tulkinta |
| --- | --- |
| killed | Vähintään yksi projektin oma testisyöte paljastaa muuttuneen tuloksen. killedBy kertoo esimerkin. |
| survived | Vaatimusaineisto paljastaa virheen, mutta testit eivät. Lisää raportin witness-syöte ja tarkista sen odotus. |
| equivalent | Muutos ei vaikuttanut tuloksiin tutkitulla alueella. Muiden syötteiden vastaavuus jää avoimeksi. |

Käännösvirhe tai tulkinnan keskeytys ei kelpaa mutaation havaitsemiseksi. Nolla muunnoskohtaa on mahdollinen tulos. Vertailu ei takaa kattavaa testisarjaa.

## Muutoshallinta ja manuaalinen näyttö

--base estää tunnisteen poistamisen, automaattisen tarkistuksen vaihtamisen manuaaliseksi, vanhan testisyötteen poistamisen ja tarkistuspolitiikan muuttamisen samassa vertailussa. Vaatimuksen tai siihen liitettyjen tiedostojen muuttaminen vaatii uuden reason-kentän perusteluineen. Jos testit tai dokumentit pysyvät silloin ennallaan, raporttiin tulee varoitus. Refaktoroinnissa tarkistetaan sovitun aineiston säilyminen. Lähtökansio ja vaatimusten oikeellisuus ovat ylläpitäjän vastuulla. Perustelun olemassaolo ei todista sen riittävyyttä.

Manuaalista vaatimusta varten anna id, must, code, docs ja manual. Kirjoita manual-kenttään konkreettinen toistettava tarkistus. Tila manual-open ilmaisee avointa työtä. Erillinen havaintotiedosto voi sisältää esimerkiksi seuraavan rakenteen, kun olet itse tehnyt kokeen.

```json
{
  "digest": "kopioi audit-raportin digest tähän",
  "reviews": [
    {
      "id": "PLAY-01",
      "reviewer": "testaajan tunnus",
      "observation": "Kirjaa laitteen tiedot, tehdyt vaiheet ja havainto.",
      "passed": true
    }
  ]
}
```

Hylätty havainto estää hyväksymisen. Sisältötiivisteen muutos vanhentaa havainnot. Tiiviste koskee vain tarkistettujen tiedostojen sisältöä ja polkuja. Se ei sido ympäristöä, suorittajaa eikä työkalun versiota. Säilytä havainnot ja hyväksytty vertailuversio toteuttajan kirjoitusoikeuksien ulkopuolella. Tiedostot ovat luotetun ylläpitäjän syötteitä. Henkilöllisyyttä ei varmenneta sähköisellä allekirjoituksella.

## Mallin tekemä Pulse-muutos

Erillinen game-profiili käyttää edelleen Isolagentia, GitHubia ja Dockeria. Se testaa todellisen TypeScript-funktion kaikki 51 mahdollista etäisyyttä. Se vaatii turvallisen ei-negatiivisen kokonaislukutuloksen sekä testit muuttuneen pistealueen reunoille ja niiden naapureille. Ilman lukittua tavoitetta se ei voi tietää, onko jokainen pistemäärä halutun säännön mukainen.

Kun setup on tehty game-profiilille ja lähtötilanne on alkuperäinen Pulse, voit lukita seuraavan tehtävän tavoitteen ennen mallikutsua.

```sh
./fxtive goal example > tavoite.json
cat tavoite.json
./fxtive goal tavoite.json
./fxtive goal
./fxtive draft "Toteuta lukittu pisteytys ja säilytä nykyiset testit."
```

Tarkista tavoite ennen tallennusta. Tavoite sisältää id-, must- ja ranges-kentät. Pidä se erillään sovelluksen lähteistä. Toteutusmalli saa tavoitteen sisällön. Ohjain tarkistaa jokaisen tuloksen, kaikki välien päätepisteet ja ohjerivin itse. Aiemmat testit säilyvät, joten uusi tavoite ei voi kumota niiden odotuksia tässä työnkulussa.

Tavoite koskee uusia muutosehdotuksia. Se pysyy valittuna, kunnes vaihdat sen, ajat `fxtive goal off` tai teet uuden setupin. Pysäytä jono ennen vaihdosta ja jatka uudella plan-kommentilla. Viimeistele aiemmat Issue-haarat alkuperäisillä asetuksilla. Tavoite vaikuttaa hyväksyntäkoodiin ja Issue-haaran tunnisteeseen. Pelkkä mainin vienti ei todenna tulevaa muutostavoitetta.

Paikallinen audit ja GitHubin rajattu kolmen tiedoston työnkulku ovat erillisiä. Uusi audit ei automaattisesti tarkista koko GitHub-repoa. Mallikutsujen tai katselmointikierrosten määrä ei lisäänny.
