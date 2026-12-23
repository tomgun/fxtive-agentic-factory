# Fxtive Agentic Factory 0.9.0 · pikakehitys

[Avaa paikallinen selainkäyttöliittymä](ALOITA-0.9.md) komennolla `./fxtive serve --open PROJEKTI`.

[Itsenäinen tarkistin ja suunnittelu](YDIN-0.8.md) · Käytä komentoa `./fxtive-check --plan harjoitus` vaatimusten järjestämiseen ja `./fxtive-check --strict harjoitus` toteutuksen tarkistamiseen.

[Studio-vertailu ja ajohistoria](STUDIO-0.7.md) · Kokeile paikallisesti komennolla `./fxtive studio demo rata` ja tee selaimessa avattava sivu komennolla `./fxtive studio board rata vertailu.html`. Vain erikseen valittu `studio google` käyttää Gemini API -avainta ja voi aiheuttaa erillisen maksun.

**[Aloita paikallisesta laadunvarmistuksesta](LAATU-0.6.md).** Node.js 24 riittää. Luo uuteen kansioon esimerkki komennolla `./fxtive quality-demo harjoitus` ja aja `./fxtive audit --strict harjoitus`. Aiemman game-profiilin käyttäjille uusi `./fxtive goal example` näyttää lukittavan tavoitteen.

## Kokeile minuutissa

Macilla pura paketti, siirry kansioon ja käynnistä pelattava Pulse. Linuxissa valitse uname -m -tuloksen mukaan x86_64 → fxtive-amd64 tai aarch64 → fxtive-arm64 ja käytä sitä eng-nimen tilalla. Linux-paketin ensisijainen tarkoitus on esikatselu.

```sh
cd ~/Downloads/fxtive-mac
shasum -a 256 -c SHA256SUMS
./fxtive pulse
```

Avaa tulostettu osoite omassa testiselaimessa. Napauta viisi osumaa tai paina välilyöntiä. Ctrl-C sulkee palvelimen. Demo ei käytä GitHubia, Dockeria eikä mallia. Mac-pakettia ei ole notarisoitu. Lähteestä voi kääntää komennolla `go build -trimpath -o fxtive .` (Go 1.24+).

**Kokeile myös omaa peliäsi** ajamalla `./fxtive preview /polku/peliin/dist`. Anna vain valmis, tarkastettu staattinen julkaisu, jonka juuressa on index.html. Palvelin lukee kerralla enintään 128 MiB ja 4 096 tiedostoa. Se kieltäytyy piilotiedostoista ja symlinkeistä. Älä sisällytä salaisuuksia, yksityisiä JSON-aineistoja tai lähdekoodirepoa. Käytä suhteellisia asset-polkuja kuten ./game.js. Käynnistä uudestaan muutosten jälkeen.

Tämä versio sopii itsenäiselle HTML/JS-pelille. Ulkoiset kartta- ja API-palvelut, service workerit ja useat WASM-käännökset eivät toimi esikatselun rajoituksilla. Palvelin ei aja pelin backendiä. Älä käytä samaa selainprofiilia tai palvelinosoitetta kuin tuotannossa. Esikatseltava JavaScript suoritetaan testaajan selaimessa.

## Mallin kokeilu ja vaihto 0.6.0:ssa

Jos päivität 0.4.0:sta tai 0.5.0:sta, pysäytä vanha jonoprosessi ja viimeistele keskeneräiset Issue-haarat vanhalla versiolla. Versionumero vaikuttaa haaran nimeen ja hyväksyntäkoodiin. Tee uusille töille uusi plan. Projektiasetukset, muistiot, VM-profiilit ja Docker-kuvan tunniste eng-local:0.4.0 säilyvät. Aja uutta binääriä sen omasta kansiosta ja tarkista `./fxtive version`.

### Vertaa samalla harjoituksella

Tee ensin Mac-ohjeen vaiheen 2 valmistelut molemmille palveluille. Tarkista käyttöoikeudet ja kulurajat. Fable käyttää samaa Claude Code -kuvaa ja kirjautumista kuin claude. Valinta fable lisää vivun `--model fable`. Valinta claude jättää mallin CLI:n oletukseksi, joka saattaa olla sama. Kumpikaan valinta ei varmista palvelimen käyttämää tarkkaa malliversiota.

```sh
./fxtive compare fable,codex
./fxtive status
```

Compare yrittää kahta peräkkäistä CLI-ajoa, vaikka ensimmäinen epäonnistuisi. Yksi ajo voi kuluttaa useita palvelupyyntöjä. Kumpikin saa saman sisäänrakennetun huonetehtävän ja saman lähtökoodin. Projektin omia tietoja ei käytetä eikä GitHubia kutsuta. Lähtötason testien epäonnistuminen pysäyttää molemmat. Yksittäistä ajoa varten käytä `./fxtive try fable`.

Avaa tulostetusta kansiosta results.json. Tarkista ensin kummankin tila. Vain passed tarkoittaa hyväksyttyä ratkaisua. question on tarkennuspyyntö. invoke-error, invalid-reply, verification-error ja storage-error kertovat, missä vaiheessa ajo keskeytyi. Tarkistuksen virhe voi johtua myös testiympäristöstä. Vertaa hyväksyttyjen ratkaisujen candidate-kansioista erityisesti lisättyjä testitapauksia ja muutoksen laajuutta. ModelMS mittaa VM:n ja mallikutsun yhteisajan ilman testejä. Epäonnistuneen kutsun nolla ei ole nopeustulos. Yksi harjoitus ei osoita mallien yleistä paremmuutta.

### Kokeile yhtä oikeaa tehtävää

Kun setup on tehty ja haluat säilyttää projektin oletuksen, käytä esimerkiksi game-profiilissa seuraavaa komentoa.

```sh
./fxtive draft fable "Anna etäisyyksistä 11–20 puolet pisteistä. Säilytä muut pisteet ja lisää rajatestit."
```

Anna kohteeksi claude, fable tai codex. Jos palveluntarjoaja vaihtuu, ohjelma pyytää luvan ennen tehtävän, kolmen tiedoston ja enintään neljän main-muistion lähetystä. Tarkista muistiot ensin komennolla `./fxtive context`. Julkaisu vaatii vielä erillisen vahvistuksen. Hylkääminen tässä vaiheessa ei peru jo tehtyä mallikutsua. Hyväksyminen luo haaran ja luonnos-PR:n. Oletus säilyy. Pysyvän valinnan voi tehdä setupissa, jolloin myös Issue-komennossa käytetään valittua nimeä, esimerkiksi `/eng plan mini fable`.

## Työtapa ja tarkistukset valitaan erikseen

| Työ alkaa | Julkaisu | Komento |
| --- | --- | --- |
| Suora tehtävä | main, yksi vahvistus | ./fxtive quick "tehtävä" |
| Suora tehtävä | luonnos-PR, yksi vahvistus | ./fxtive draft "tehtävä" |
| GitHub Issue | hyväksyntäkommentin jälkeen luonnos-PR | ./fxtive start |
| Suunnittelumuistio | main, yksi vahvistus | ./fxtive note "teksti" |
| Valittu Claude JSONL | tiivistelmä mainiin kahdella vahvistuksella | ./fxtive recap tiedosto.jsonl |

Quick ja draft käyttävät samoja tarkistuksia. Main-kirjoitusta ei voi käynnistää Issue-kommentilla. Jos päähaara on suojattu, pidä suojaus ja käytä draftia. Ohjain tekee muutoksen GitHubissa, paikallinen Git-työkopio säilyy ennallaan. Päivitä puhdas kopio komennolla `git pull --ff-only`.

- **light** hyväksyy yhden puhtaan TypeScript-funktion, JSON-esimerkit ja Markdown-kuvauksen. Ei ennakkoon kirjoitettua totuustaulua. Allekirjoitus ja vanhat testit säilyvät. Uuden tapauksen on erotettava vanha ja uusi toteutus. Tyypit, syntaksipuu, uudet tulokset ja dokumentin muutos tarkistetaan paikallisesti. Mallin ehdottama odotusarvo voi olla väärä. Tarkista semantiikka itse.
- **game** valitsee valmiit light-polut Pulse-pelin pisteytykselle. Muun pelin käyttöliittymä on binäärissä.
- **contract** lisää itse kirjoitetut odotukset ja määrätyn speksimuutoksen. **new** ja **adopt** ovat aiemman pelihuoneharjoituksen profiileja. Näissä voi ottaa käyttöön myös vaatimusten vastaavuuden tiloilla off, warn tai enforce. Light pysähtyy, jos warn tai enforce on jo käytössä. PR-valinta ei muuta suojausta.

## Ensimmäinen peli GitHubiin

1. Tee ALOITA.md:n kohdat 1–2. Versiosta 0.3.0 päivitettäessä pysäytä edellinen kuuntelija ja aja uudella binäärillä build, test ja setup uudelleen. Paikallinen asetushakemisto on edelleen ~/.eng/v030. Eri projekteille käytä esimerkiksi `export ENG_PROJECT=pulse` kaikissa niiden komentotulkeissa jo ennen alustusta. Mallitilausten käyttöoikeudet ja kulurajat on tarkistettava itse.
2. Luo tyhjä yksityinen GitHub-repo ilman README:tä. Kytke Actions pois. Tarkista gh-kirjautuminen ja Gitin HTTPS-kirjautuminen. Muuta alla oleva nimi omaksesi.

```sh
REPO=oma-tunnus/pulse
gh api "repos/$REPO/actions/permissions" --jq .enabled
```

Jatka vain vastauksella false.

```sh
./fxtive game pulse
git -C pulse init -b main
git -C pulse add .
git -C pulse commit -m "Initial Pulse rules"
git -C pulse remote add origin "https://github.com/$REPO.git"
git -C pulse push -u origin main
./fxtive setup
```

Valitse repo, kone mini, palvelu claude tai codex ja profiili **game**. Setup ei kirjoita GitHubiin. Valitse seuraavista A tai B samalle muutokselle.

### A. Pikakierros

```sh
./fxtive quick "Etäisyys 11–20 antaa 50 pistettä. Muut pisteet ennallaan. Lisää rajatestit 11, 20 ja 21 ja päivitä ohje."
./fxtive context
./fxtive export main
```

Lue ehdotus ennen vahvistusta. Kyllä luo main-commitin ilman PR:ää, päivittää paikallisen lähtöversion ja säilyttää muistiot. Komennolla draft saat saman työn haaraan. Vie se testiin antamalla exportille tarkka tulostettu haaranimi eng/quick-… . Mahdollinen kysymys pysäyttää ajon. Anna täydennetty tehtävä seuraavaan komentoon.

### B. Ohjaa puhelimesta GitHubissa

Käynnistä Mac minillä `caffeinate -i ./fxtive start`. Tee GitHubissa yllä olevan tehtävän sisältävä Issue. Kirjoita oma uusi kommentti `/eng plan mini claude` tai `/eng plan mini codex`. Lue hyväksyntäyhteenveto ja kopioi saatu run-komento uutena kommenttina. Odota luonnos-PR:ää. Issue-polulla tilannetieto on tiketin kommenteissa ja tarkistukset PR:ssä. Erillinen jatkomuistio syntyy quick-, draft-, recap- ja note-komennoilla.

```sh
./fxtive export 1
```

Käytä Issuen numeroa, ei PR-numeroa. Pidä Issue avoimena, sen sisältö ja main ennallaan. Export tarkistaa version uudestaan ja vie pisteytyksen ja sisäänrakennetun pelin kansioon pulse- ja commitin ensimmäiset 12 merkkiä. Käynnistä tulostettu preview-komento. Testaa ennen yhdistämistä. Yhdistämisen tai toisen koneen main-muutoksen jälkeen suorita setup uudelleen. Export ei ylikirjoita vanhaa kansiota.

## Siirrettävä konteksti

Quick ja draft pyytävät mallilta lyhyen loppuvastauksen, päätökset ja seuraavat askeleet samalla CLI-ajolla. Ohjain tallentaa ne muutoksen mukana tiedostoon .engineering/handoff.json. Neljä uusinta merkintää kulkee seuraavaan quick- tai draft-tehtävään. Vanhemmat säilyvät Git-historiassa. Draftin muistio näkyy mainissa vasta yhdistämisen jälkeen. Tarkastele komennolla `./fxtive context`. Muistiota ei pidä tulkita testiraportiksi.

```sh
./fxtive note "Seuraavaksi kokeillaan kahden pelaajan vuorottelua. Verkkopeli jää myöhemmäksi."
./fxtive extract /polku/valittuun.jsonl
./fxtive recap /polku/valittuun.jsonl
```

Extract näyttää vain tunnistetut Claude Code -muotoiset assistant-tekstiosat paikallisesti. Recap näyttää ennen lähettämistä viimeiset kokonaiset tekstiosat noin 12 kilotavun rajalla. Käyttäjäviestit, työkalukutsut, sivuketjut ja ajattelukentät jätetään pois. Tekstivastaus voi silti sisältää lainauksia ja salaisuuksia. Tarkista se itse. Ensimmäinen kyllä lähettää valitut osat profiilin palvelulle, joka voi olla myös toinen palveluntarjoaja kuin alkuperäinen. Toinen kyllä julkaisee tiivistelmän. Jos et halua lähettää aineistoa, käytä notea. Ohjain ei selaa automaattisesti kotihakemiston sessioita. Note ja recap muuttavat vain muistiota, ilman kooditestejä.

## VPS ja puhelin

Pidä agentti, gh ja mallikirjautuminen Macilla. Esikatselu toimii myös suoraan Macilta. VPS-käytössä kopioi Linux-binääri ja vain valmis pelihakemisto rajatulle käyttäjälle. Esimerkissä palvelin on x86_64. Valitse ARM64-koneella fxtive-arm64. Korvaa esimerkkihakemisto oman vientisi nimellä.

```sh
scp ./fxtive-linux/fxtive-amd64 play@oma-vps:eng
scp -r ./pulse-0123456789ab play@oma-vps:
ssh -t play@oma-vps 'chmod 700 ./fxtive && ./fxtive preview pulse-0123456789ab'
```

Palvelin kuuntelee vain osoitteessa 127.0.0.1 portissa 4173. Pidä istunto auki. URL:n satunnainen polku vaihtuu joka käynnistyksellä. Älä avaa porttia internetiin. Suojaa pääsy erikseen.

- Tietokoneella avaa toinen pääte ja aja `ssh -N -L 4173:127.0.0.1:4173 play@oma-vps`. Avaa palvelimen tulostama koko localhost-osoite oman koneen testiselaimessa.
- Puhelimella käytä [Tailscale Serveä](https://tailscale.com/kb/1242/tailscale-serve). Liitä palvelin ja puhelin omaan yksityisverkkoon, rajaa pääsy testaajille ja käytä erillistä testipalvelinta. Aja esikatselukoneen toisessa päätteessä `tailscale serve localhost:4173`. Lisää näytetyn HTTPS-osoitteen perään engin tulostama satunnainen polku loppukauttaviivoineen. Avaa se puhelimessa. Lopeta molemmat prosessit testin jälkeen. Vältä julkista Funnel-jakoa.

Siirto ja esikatselun käynnistys ovat käsin tehtäviä. GitHub-kommentti ei suorita VPS:llä vapaata komentoa. VPS ei tarvitse tässä mallissa Isolagentia, GPU:ta, GitHubia, Dockeria eikä mallikirjautumista. Täyden agentin ajamista VPS:llä ei ole varmennettu.

## Siirtyminen tiukempaan työnkulkuun

Vaihda quick ensin draftiksi. Seuraavaksi siirrä tehtävät Issueihin. Kirjoita kriittiselle funktiolle oma luotettu sopimus control/contract.json-esimerkin mukaan ja tee setup profiililla contract. Ota vastaavuustarkistus erikseen käyttöön VAATIMUKSET.md:n mukaisesti. Säilytä jo käytössä olevat tiedostopolut ja lisää nykyiset esimerkit sopimukseen. Aloita warn-tilasta ennen enforcea. Aiemmat commitit ja muistiot säilyvät. Yhden funktion profiili ei korvaa koko sovelluksen integraatiotestejä.
