# Fxtive Agentic Factory 0.9.0 · Mac

[Avaa paikallinen selainkäyttöliittymä](ALOITA-0.9.md) komennolla `./fxtive serve --open PROJEKTI`.

[Itsenäinen tarkistin ja suunnittelu](YDIN-0.8.md) · Käytä komentoa `./fxtive-check --plan harjoitus` vaatimusten järjestämiseen ja `./fxtive-check --strict harjoitus` toteutuksen tarkistamiseen.

[Studio-vertailu ja ajohistoria](STUDIO-0.7.md) · Kokeile paikallisesti komennolla `./fxtive studio demo rata` ja tee selaimessa avattava sivu komennolla `./fxtive studio board rata vertailu.html`. Vain erikseen valittu `studio google` käyttää Gemini API -avainta ja voi aiheuttaa erillisen maksun.

**[Aloita paikallisesta laadunvarmistuksesta](LAATU-0.6.md).** Node.js 24 riittää. Luo uuteen kansioon esimerkki komennolla `./fxtive quality-demo harjoitus` ja aja `./fxtive audit --strict harjoitus`. Aiemman game-profiilin käyttäjille uusi `./fxtive goal example` näyttää lukittavan tavoitteen.

**Pikakehitys, pelidemo ja VPS** löytyvät ohjeesta [PIKAKEHITYS.md](PIKAKEHITYS.md). Kokeile heti komennolla `./fxtive pulse`. Alla käsitellään pelihuoneen rajattua harjoitusta.

**Kokeile ensin pelihuoneen paluulogiikalla.** Harjoituksessa jo mukana oleva pelaaja saa palata myös lukittuun tai täyteen huoneeseen. Ohjain tarkistaa tämän muutoksen ennen luonnos-PR:ää. Versio on rajattu pilotti yksittäisille TypeScript-funktioille. Kokonaisen sovelluksen vapaa muokkaus, toimivan sovelluksen selainautomaatio ja automaattinen yhdistäminen jäävät ulkopuolelle.

## 1. Kokeile ilman verkkoyhteyttä

Pura Mac-zip Finderissa. Avaa Pääte ja aja paketissa olevasta kansiosta

```sh
cd ~/Downloads/fxtive-mac
shasum -a 256 -c SHA256SUMS
./fxtive demo
./fxtive guide
```

Tarkistussumma havaitsee vioittumisen. Pakettia ei ole notarisoitu eikä allekirjoitettu Apple Developer ID:llä. Jos macOS estää avaamisen, tarkasta lähdepaketti ja käännä sen juuressa Go 1.24+:lla komennolla `go build -trimpath -o fxtive .`. Jatka samasta kansiosta. Älä poista koneen suojausasetuksia.

Demo näyttää hyväksynnän ja kokeilee kielletyn tiedoston torjuntaa. Se ei aja sovellustestejä. Guide alkaa samalla demolla ja pyytää luvan ennen latauksia. Halutessasi `./fxtive install` kopioi ohjelman polkuun `~/.local/bin/fxtive`. Se ei korvaa eri versiota. Kaikki alla olevat komennot olettavat, että pysyt binäärin kansiossa.

## 2. Kokeile oikeita testejä ja mallia ilman GitHubia

Suosittelen ensimmäiseksi Apple Silicon -Macia. Asenna ja käynnistä paikallinen [Docker](https://docs.docker.com/desktop/setup/install/mac-install/). Asenna [Isolagent](https://isolagent.dev/manual.html) sen ohjeella. Intelillä Isolagent voi edellyttää lähdekäännöstä. Jos käytät Homebrew'ta, Apple Siliconilla voit asentaa työkalut näin

```sh
brew install kipinasoftware/tap/isolagent
brew install gh
./fxtive doctor
./fxtive guide
```

GitHub CLI:tä tarvitaan vasta vaiheessa 3. Valitse guidessa yksi palvelu. Käy toisessa pääteikkunassa läpi tulostetun vm-hakemiston config.toml ja flavors ennen rakentamista. Varmista tyhjä työjako, rajatut verkkokohteet ja ettei omia avaimia, profiileja tai selaimen tietoja jaeta. Tee mahdollinen käsin vahvistettava kirjautuminen erillisessä luotetussa selainprofiilissa. Älä kopioi evästeitä tai avaimia vieraskoneeseen.

Opastuksen vaiheet voi myös ajaa yksitellen. Jos guide onnistui, siirry suoraan viimeiseen komentoon. Korvaa claude sanalla codex, jos käytät ChatGPT-kirjautumista.

```sh
./fxtive build
./fxtive test
./fxtive vm-init
./fxtive vm-build claude
./fxtive login claude
./fxtive try claude
```

- Build lataa riippuvuuksia. Test ajaa valmiin esimerkkivastauksen Dockerissa ilman mallia. Tarkistukset toimivat ilman verkkoa ja isännän hakemistojakoja. Käytä paikallista Unix-socketia ilman DOCKER_HOST- ja DOCKER_CONTEXT-ylikirjoituksia.
- Try lähettää synteettisen tehtävän mallille Isolagentissa ja tarkistaa ehdotuksen paikallisesti. Se tulostaa tallennuskansion. Pelkkä yhteyskoe `./fxtive smoke claude` kuluttaa myös tilausta.
- Tarkista **ennen mallin käyttöä** työtilan käyttöoikeudet ja poista maksullinen lisäkäyttö, automaattinen krediittien osto ja mahdollinen ylityslaskutus. Tilauspolku tarkistaa CLI-kirjautumistavan ja kieltäytyy API-avaimista. Se ei pysty tarkistamaan organisaation laskutusta. Yksi CLI-ajo voi kuluttaa useita palvelupyyntöjä. Jos oikeus tai kirjautuminen puuttuu, pysähdy tähän.
- Ohjain ja gh toimivat Macilla. Toteutusmalli saa tiketin otsikon ja kuvauksen sekä kolme tiedostoa. Se palauttaa JSON-ehdotuksen tai kysymyksen. Testit ajaa erillinen paikallinen Docker-kontti. Agentille ei anneta työkalua henkilökohtaisen selaimen ohjaamiseen. Pidä luottamuksellinen aineisto poissa pilotista, kunnes olet varmistanut eristyksen omalla koneellasi.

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

## 3. Ensimmäinen GitHub-kierros

Luo selaimessa tyhjä **private**-repo ilman README:tä. Kytke Actions kokonaan pois kohdassa Settings → Actions → General ennen ensimmäistä pushia. Tarkista myös muut integraatiot. Ohjain tarkistaa Actions-asetuksen ennen GitHub-kirjoituksia. Se ei hallitse ulkoisia CI-palveluita.

Kirjaudu omana käyttäjänäsi `gh auth login` ja tarkista `gh auth status`. Varaa ohjaimelle vain pilotin repo. Tarvittavat oikeudet ovat Administration read, Contents write, Issues write ja Pull requests write sekä metatietojen luku. HTTPS-esimerkki edellyttää toimivaa Git-kirjautumista, tarvittaessa `gh auth setup-git`. Vaihda REPO omaksi nimeksi.

```sh
REPO=oma-tunnus/room-demo
gh api "repos/$REPO/actions/permissions" --jq .enabled
```

Jatka vain, jos tulos on `false`. Tarvitset tähän osaan Gitin sekä asetetut commit-nimen ja sähköpostin.

```sh
./fxtive init room-demo
git -C room-demo init -b main
git -C room-demo add .
git -C room-demo commit -m "Add room pilot"
git -C room-demo remote add origin "https://github.com/$REPO.git"
git -C room-demo push -u origin main
./fxtive setup
./fxtive task | gh issue create --repo "$REPO" --title "Pelaajan paluu huoneeseen" --body-file -
caffeinate -i ./fxtive start
```

Valitse setupissa sama OWNER/REPO, koneeksi mini, palveluksi claude tai codex ja profiiliksi new. Tarkista main-commit ja hyväksy tallennus sanalla **kyllä**. Setup lukitsee paikallisesti tilin, lähtöcommitin ja testikuvan. Se ei muuta GitHubin haarasuojausta.

1. Kirjoita uuteen Issueen omalta tililtäsi erillinen kommentti `/eng plan mini claude` tai `/eng plan mini codex`.
2. Odota enintään noin kaksi minuuttia seuraavaa jonotarkistusta. Plan antaa hyväksyntäyhteenvedon ilman mallikutsua. Lue myös itse tiketti ja tarkista lähetettävät tiedostot. Kopioi vastauksen koko `/eng run ...` omaksi **uudeksi** kommentikseen. Älä editoi aiempaa kommenttia.
3. Seuraa Issuea. Onnistunut ajo avaa luonnos-PR:n ja lisää siihen tarkistusten yhteenvedon. Tarkista diffi, testien mielekkyys ja commit itse. Aja halutessasi `./fxtive review 1` käyttäen Issuen numeroa. Yhdistä GitHubissa vasta oman katselmoinnin jälkeen.
4. Jos agentti kysyy, lue kysymys ajokoneelta komennolla `./fxtive status`. Täydennä Issuen kuvausta ja tee uusi plan sekä hyväksyntä. Keskusteluketjua ei lähetetä mallille.

Start käsittelee oletuksena yhden hyväksytyn työn. Käytä `./fxtive start 3` korkeintaan kolmeen tai `./fxtive once` yhteen jonotarkistukseen. Virhe pysäyttää ajon. Ctrl-C pysäyttää kuuntelun. Uusi oma kommentti kuten `/eng cancel` mitätöi aiemman hyväksynnän seuraavassa tarkistuksessa. Jo alkanut mallikutsu voi silti kuluttaa kiintiötä. Käytä tuoreita tikettejä, sillä jono tarkastelee 50 viimeisintä kommenttia ja rajaa yhden Issuen 100 kommenttiin.

## 4. MacBook varakoneena

Ota käyttöön sama versio, repo, main ja sopimus. Anna koneelle eri nimi, esimerkiksi book. Tee paikallinen build ja setup myös siellä. Review ja resume eivät tarvitse mallikirjautumista.

| Katkos | Toimi näin |
| --- | --- |
| Haaran tallennus jäi tekemättä | Pysäytä ensimmäinen ajo tai peru hyväksyntä. Pyydä uusi plan koneelle book ja hyväksy uudestaan. Työ alkaa alusta. |
| GitHubissa on eng/issue-…-haara, PR puuttuu | Suorita toisella koneella `./fxtive resume 1` oikealla Issue-numerolla. Se tarkistaa haaran ja testit uudelleen ennen julkaisukysymystä. |
| PR on jo olemassa | Jatka GitHubissa. |
| main tai testikuva vaihtui | Tarkista muutos ja tee uusi setup yhteensopivalla lähtötilalla. |

Älä aja samaa tikettiä kilpaa kahdella koneella. Keskeneräinen malli-istunto ei siirry. Paikallinen tila on hakemistossa `~/.eng/v030`. Se voi sisältää yksityistä koodia. Älä synkronoi sitä tai kirjautumistietoja koneiden välillä.

## 5. Liitä oma webbipelialusta

Käytä aluksi yksityistä testikopiota ilman salaisuuksia, tuotantoyhteyksiä tai Actionsia. Pidä ohjaimen lähdekoodi erillisessä repossa. Valitse uusi nimi komennolla `export ENG_PROJECT=pelialusta` ennen opastusta ja kaikissa kyseisen projektin pääteistunnoissa. Uusi paikallinen profiili tarvitsee oman alustuksen. Oletusprofiiliin palaat komennolla `unset ENG_PROJECT`.

- **adopt** sopii kokeeseen nykyisen projektin rinnalla. Aja `./fxtive init /polku/testikopioon/engineering-pilot`, tarkasta tiedostot ja vie uusi alihakemisto testikopion main-haaraan. Valitse setupissa adopt. Tämä testaa työnkulkua erillisellä huonemoduulilla.
- **contract** soveltuu omaan pieneen puhtaaseen funktioon. Katso lähdepaketin example-existing ja control/contract.json. Kirjoita luotettuun sijaintiin repon ulkopuolelle oma sopimus, johon sisältyvät polut, allekirjoitus, sallitut kutsut, vanha ja uusi speksirivi sekä ennen/jälkeen-esimerkit. Anna sen polku setupissa. Muokkaa Issue vastaamaan sopimusta. Ohjain ei päättele odotettua käyttäytymistä tiketin vapaasta tekstistä.
- **new** ja **adopt** ovat yhden määritellyn ROOM-2-muutoksen harjoituksia. Yhdistämisen jälkeen seuraava muutos tarvitsee uuden sopimuksen tai uuden harjoitusrepon.

Harjoituksen .engineering/consistency.json on enforce-tilassa. Warn sallii varoitukset, off poistaa vastaavuustarkistuksen. Katso lähdepaketin VAATIMUKSET.md tiedostomuodosta. Tarkistin vertaa määriteltyjä vaatimuksia, esimerkkejä, käyttäytymistä ja generoituja dokumentteja. Huonekokeessa on lisäksi 2 512 riippumatonta vertailusyötettä. Tämä ei takaa kaiken vapaan tekstin, koodin tai testien oikeellisuutta.

Päivitä hallitusti vaihtamalla tarkastettu binääri jokaiselle Macille. Projektin omat sopimukset pysyvät erillään. Automaattista päivitystä ei ole. Tämä esiversio on ristiinkäännetty ja sen rajapintoja on testattu simuloidusti. Varmista Docker, Isolagent, tilauskirjautuminen ja GitHub ensin harjoitusrepolla.
