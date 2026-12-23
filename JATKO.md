# Fxtive Agentic Factory 0.12.0 · kehitys

**Ylläpitäjän jatko** · [Aktiivinen tehtävä](NEXT.md) · [Pidempi työjono](ROADMAP.md) · [Arkkitehtuurivalintojen perustelut](DECISIONS.md). Versioitujen vanhojen ohjeiden jatkoehdotukset ovat historiallisia.

**[Aloita tästä](ALOITA-0.12.md)** · [Nykyinen tehtävä](NEXT.md) · [Arkkitehtuuri](ARCHITECTURE.md)

Ylläpitäjä voi käyttää komentoja `./dev doctor`, `./dev init`, `./dev quick` ja `./dev fable` tai `./dev codex`. Koko tarkistus ajetaan komennoilla `./dev setup` ja `./dev full`. Tuotantoprojektin käyttöliittymät käynnistyvät komennoilla `./fxtive chat PROJEKTI` ja `./fxtive serve --open PROJEKTI`.

[Komentorajapinta ja toistettava laadunvarmistus](ALOITA-0.11.md) · [Vaatimusrekisteri](quality/requirements.json) · [Python-esimerkki](examples/command_client.py). Asenna ensin ohjeen testiriippuvuudet. Aja sitten `python3 release/check.py --browser --report /tmp/fxtive-quality`. Tuotantoprojektin testit toimivat itsenäisesti komennolla `./fxtive verify PROJEKTI`.

[Itsenäinen tarkistin ja suunnittelu](YDIN-0.8.md) · Käytä komentoa `./fxtive-check --plan harjoitus` vaatimusten järjestämiseen ja `./fxtive-check --strict harjoitus` toteutuksen tarkistamiseen.

[Studio-vertailu ja ajohistoria](STUDIO-0.7.md) · Kokeile paikallisesti komennolla `./fxtive studio demo rata` ja tee selaimessa avattava sivu komennolla `./fxtive studio board rata vertailu.html`. Vain erikseen valittu `studio google` käyttää Gemini API -avainta ja voi aiheuttaa erillisen maksun.

**[Aloita paikallisesta laadunvarmistuksesta](LAATU-0.6.md).** Node.js 24 riittää. Luo uuteen kansioon esimerkki komennolla `./fxtive quality-demo harjoitus` ja aja `./fxtive audit --strict harjoitus`. Aiemman game-profiilin käyttäjille uusi `./fxtive goal example` näyttää lukittavan tavoitteen.

Auditin lähteet ovat core-hakemiston säännöt sekä internal/audit-hakemiston sovitin. TypeScript 5.9.3 ja tyyppimääritykset on pakattu julkaisuun. Kun päivität kääntäjää, tarkista jakelu ja lisenssit, päivitä versiolukitus ja luo resurssit uudelleen komennolla `python3 release/pack_ts.py /polku/node_modules/typescript`. Tarkista myös Docker-kuvan ja testien versiot. Lähdepaketin kääntäminen ei edellytä tätä uudelleenpakkausta.

---

**Historiallinen aineisto 0.8–0.9.** Seuraavat kokeilut ja tehtävät eivät ole aktiivinen työjono.

## Missä kehitystä tehdään

Pidä ohjaimen lähdekoodi omassa yksityisessä Git-repossa. Jos käytössä on jo 0.8.0-työkopio, tarkista puhdas lähtötila, pura uusi versio erilliseen kansioon ja vertaa ennen päivitystä. Lähdepaketti sisältää myös piilotiedostot. Tee 0.9.0:sta oma tarkistuspiste ja käytä kokeiluille erillisiä haaroja.

Lue AGENTS.md. Ohjain, sen sisäinen testioraakkeli ja julkaisuvaltuudet kuuluvat ylläpitäjälle. Pidä ne erillään engin käynnistämästä työntekijästä. Käytä mallivertailuun synteettistä esimerkkiä ja varsinaiseen pilottiin erillistä sovellusrepoa. Ohjaimen kehityksessä ulkopuolisella mallilla voi suunnitella hyväksymistestejä julkisen komentokuvauksen perusteella. Älä anna työntekijälle ohjaimen repoa, omia asetustiedostoja tai käyttöoikeuksia.

## Tarkistukset

Käytä Go 1.24+:aa, Pythonia ja Nodea. Aseta ENG_FIXTURE_TSC osoittamaan TypeScript 5.9.3:n lib/typescript.js-tiedostoon, jotta TestGateRealTools ajetaan. Ilman muuttujaa testi ohitetaan.

```sh
go test -count=1 -v ./...
go vet ./...
python3 -m unittest discover -s checks
python3 checks/integration.py
go build -trimpath -o fxtive .
./fxtive demo
```

Vanhan Python-polun integraatiotesti tarvitsee Docker-kuvan room-check:1. Tarkista Go-polku erikseen Macilla komennoilla `./fxtive build` ja `./fxtive test`. Katso ALOITA.md ennen oikeaa mallikutsua. Tässä julkaisussa VM-kutsuketjua ja mallivalintaa kokeiltiin testikorvikkeilla. Oikea kirjautuminen, käyttörajat, GitHub-julkaisu, Docker ja macOS-ajo ovat avoimia tarkistuksia.

## Ensimmäinen kokeilu ja seuraava muutos

1. Aja sama harjoitus molemmilla kohteilla. Tarkista kummankin tulos, muutoksen selkeys ja uudet rajatestit. Kirjaa myös tilauksen kulutus palvelusta, jos se on saatavilla.
2. Kokeile game-profiilissa yhtä luonnosta per kohde samasta main-versiosta. Pidä tehtävä samana. Älä yhdistä ensimmäistä ennen toisen kokeilua. Vertaa hyväksyntään tarvittuja käsikorjauksia ja omaa katselmointiaikaa. Toista erityyppisillä tehtävillä ennen oletuksen vaihtoa.
3. Vertaa tuloksia komennolla `./fxtive report ~/.eng/v030/runs`. Kokeile Studio-gallerian selaintestiä kuvaustyökalujen asennuksen jälkeen komennolla `node capture/check.mjs ./eng`. Lisää toiseksi parametriksi esimerkkipaketin auto-kansion polku videotestiä varten.

## Mallille annettava ensimmäinen katselmointitehtävä

> Suunnittele mustan laatikon hyväksymistestit komentoriviohjelmalle, joka ajaa saman synteettisen koodaustehtävän kahdella valitulla kohteella. Kummallakin on itsenäinen tulos. Yhden epäonnistuminen ei saa peittää toista. Lisäksi yksittäisen luonnoksen kohteen voi vaihtaa tallennettua oletusta muuttamatta. Palvelua vaihdettaessa käyttäjältä kysytään lupa ennen lähetystä. Anna 8 testiä, niille havaittava tulos ja perustelu. Käytä vain synteettistä aineistoa. Älä kutsu palveluita.

## 0.9.0-työtilan kehitys

Keskustelusovitus on erillinen hakemisto factory. Sisältöpäätökset ovat tiedostossa chat.mjs, lähderajaus ja korvaukset project.mjs, CLI-sovitus provider.mjs ja tietokanta store.mjs. Työtila upotetaan Go-ohjelmaan käännöksessä. Käännä muutoksen jälkeen uudelleen. Pidä palvelimen asetukset erillään projektin omista tiedostoista.

```sh
go build -trimpath -o fxtive .
node --test factory/tests/check.mjs
(cd capture && npm ci --ignore-scripts && npx playwright install chromium --only-shell)
node capture/factory.mjs ./fxtive
python3 release/preview.py /tmp/Fxtive-0.9-demo.html
```

Selaintesti käyttää tilapäistä kotihakemistoa ja omaa claude-testikorviketta. Tarkista Macilla erikseen allekirjoitus, käynnistys, Claude Code -kirjautuminen ja ensimmäinen rajattu kutsu. Älä anna agentille ohjaimen lähteitä, historiaa tai julkaisuvaltuuksia.
