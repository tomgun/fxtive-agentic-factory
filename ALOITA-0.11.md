# Fxtive Agentic Factory 0.11.0

## Aloita MacBookilla

Pura Mac-paketti. Asenna Node.js 24. Avaa Avaa.command ja valitse Pulse tai käytä alla olevia komentoja päätteessä. Mac-ohjelma on ristiinkäännetty Intelille ja Apple Siliconille. Se ei ole Applen notarisoima. Tarkista lähde ja paketti ennen käyttöä.

```sh
cd ~/Downloads/fxtive-mac
shasum -a 256 -c SHA256SUMS
./fxtive version
./fxtive quality-demo harjoitus
./fxtive serve --open --edit harjoitus
```

quality-demo tarvitsee uuden kansion. Myöhemmin riittää viimeinen komento. Linuxissa käytä fxtive-amd64 tai fxtive-arm64 ja avaa päätteen tulostama osoite itse. Pidä terminaali auki. Älä jaa avaimen sisältävää osoitetta. Lopeta Ctrl-C:llä.

1. Kirjoita **Selkeytä PULSE-01 ja PULSE-02 raja-arvot**. Valitse **Kokoa konteksti**. Tarkista lähteet ja liitä haluamasi tiedostot.
2. Valitse **Tarkista projekti → Aja projektitestit**. Pulse tarkistaa 70 vaatimuksista johdettua syötettä.
3. Kokeile mukana olevan [harjoituksen](ALOITA-0.10.md) kahden tiedoston muutosketjua Käsin-tilassa. Ohjeessa on tahallisesti väärä sekä oikea vastaus. Harjoitus ei tarvitse mallikutsuja.
4. Siirry omaan projektiin erillisessä Git-työkopiossa. Käytä aluksi komentoa `./fxtive serve --open --claude "$HOME/Projects/RELID"`, jos käytät Claude Codea ja olet tarkistanut tilisi, kulutuksen sekä lähetettävän sisällön. Muuta polku vastaamaan omaa projektiasi. Lisää --edit, kun haluat hyväksyä muutoksia. Lue myös [yhteysohje](ALOITA-0.9.md).

Aiemman version käyttäjä voi jatkaa samoilla projektipoluilla. Pysäytä vanha palvelin ja varmuuskopioi ~/.fxtive/factory.sqlite ennen päivitystä. Testaa vanhat ehdotukset uudelleen. Keskustelut ovat paikallisia. Eri koneiden välillä käytetään edelleen vientiä ja tuontia. Palvelin kuuntelee vain paikallisella koneella.

## Komentomoottori eri käyttöliittymille

Selainpalvelin, JSON-rivirajapinta ja verify käyttävät samaa factory/commands.mjs-moduulia. Se tarkistaa komennon, käytettävissä olevat ominaisuudet, keskusteluversion, syötteen hyväksynnän, kiintiön sekä kirjoitusehdot. Käynnistävä sovitin valitsee palvelut. Työtilan moduulit on pakattu Go-ohjelmaan ja ajetaan paikallisella Nodella. Itsenäinen fxtive-check, Studio ja GitHub-työjono käyttävät edelleen omia Go-komentojaan.

Kokeile toisessa terminaalissa samasta kansiosta.

```sh
./fxtive commands harjoitus <<'END'
{"v":1,"request":"ominaisuudet","op":"init"}
{"v":1,"request":"lähteet","op":"context","text":"PULSE-01","budget":"small"}
{"v":1,"request":"testit","op":"verify"}
END
```

Näet koneellisesti käsiteltävät vastaukset. Ihmiselle luettavan listan saat paketissa olevalla Python-esimerkillä.

```sh
python3 examples/command_client.py ./fxtive harjoitus "PULSE-01"
```

Samaa mallia voi käyttää esim. VS Code -lisäosassa. Käynnistä paikallinen lapsiprosessi, lähetä UTF-8-koodattuja JSON-objekteja yksi riville ja lue yksi vastaus pyyntöä kohden. Ohjelma jatkaa seuraavaan pyyntöön virheellisenkin rivin jälkeen. Sulje syöte lopuksi. Prosessi käsittelee pyynnöt peräkkäin.

- Jokaisella pyynnöllä on v=1 ja op. Vapaaehtoinen request on enintään 80 merkkiä pitkä merkkijono. Rivin enimmäiskoko on 649 999 tavua ilman rivinvaihtoa.
- Vastauksessa on v, request, ok ja joko result tai error. Tarkista aina ok. Onnistuneesti suoritettu verify voi palauttaa hylätyt testit. Tarkista erikseen result.ok. Testausehto komentorivillä onnistuu helpoimmin komennolla `./fxtive verify harjoitus`, jonka paluukoodi on 0 vain hyväksytystä tarkistuksesta.
- Käynnistys rajataan yhteen projektikansioon. init palauttaa käytettävissä olevat operations ja models. Älä päättele oikeuksia pelkästään versionumerosta. Vakioasetuksilla ei avata HTTP-palvelinta, malliyhteyttä tai SQLite-tietokantaa.
- --history avaa saman paikallisen keskusteluhistorian kuin selain. JSON-riveillä malli on manual. Suorat mallikutsut ja kirjautuminen hoidetaan selaimessa. --edit edellyttää --history-valintaa. Käytä kirjoitusoikeutta vain luotetulle käyttöliittymälle, joka näyttää muutokset käyttäjälle ja pyytää vahvistuksen.
- --node-tests sallii projektikoodin ja ehdotetun koodin suorittamisen testien kautta paikallisesti. Käytä vain luotetussa projektissa. Tilapäinen kopio ja Node-oikeusrajat eivät takaa eristystä. Katso [projektitestien asetukset ja rajoitukset](ALOITA-0.10.md).
- Saman keskustelun muokkaukset kannattaa tehdä vuorotellen. Odota mallivastauksen valmistumista ennen kirjoittavan käyttöliittymän vaihtoa. Käynnissä olevan työn tila ja keskeytys ovat prosessikohtaisia. Päivitä keskustelu get-komennolla ennen uutta muutosta. Älä uusi epäonnistunutta lähetystä tai kirjoitusta automaattisesti.

### JSON-rivien komennot

| Komennot | Käyttö |
|---|---|
| init, list, profile | Ominaisuudet, tiedostot ja mahdolliset keskustelut sekä projektin testiasetukset |
| read | name on list-komennosta saatu tiedostopolku |
| context | text kuvaa tehtävän. Valinnaiset files, budget, history ja keskustelun id |
| verify | Ilman id:tä nykyinen projekti. Ehdotukselle id, rev ja vastausviestin index. Ehdotuksen tulos on palautetun keskustelun body[index].report |
| new, get, find, import | Uusi keskustelu, avaus id:llä, haku query-kentällä ja data-kentän fxtive-chat-v1-tuonti |
| pin, fork, archive, rename, quota | id ja rev sekä komennon mukaan index, title tai amount (0–12 jäljellä olevaa kutsua) |
| preview, send | id, rev, model, mode, text, files, budget ja history. Lähetykseen sama sisältö ja esikatselun digest sekä käsin liitetty answer. Muistiinpanolle mode=note |
| apply, undo | id, rev, index ja digest, jonka arvo on body[index].batch.id. Testiprofiilin puuttuessa vaaditaan lisäksi untested=true hyväksynnässä |
| stop | Keskeytyspyyntö nykyisessä prosessissa id:n perusteella. Peräkkäinen JSON-luku ei keskeytä kesken olevaa verify-pyyntöä |

Esikatselun mallipyyntö on alla. Käytä new-komennon palauttamia arvoja id- ja rev-kentissä. Indeksit alkavat nollasta ja rivinumerot yhdestä.

```json
{"v":1,"op":"preview","id":"KORVAA","rev":0,"model":"manual","mode":"edit","text":"Selkeytä rajaa","files":[{"name":"src/domain/score.ts","start":1,"end":3}],"budget":"small","history":"none"}
```

Korjauksessa anna repair-kentässä epäonnistuneen testatun vastausviestin indeksi. Käytä samaa arvoa esikatselussa ja lähetyksessä. Moottori kokoaa korjaussyötteen. Enintään kaksi korjausta yhtä ketjua kohden. Tuotu viestihistoria ei anna kirjoituskelpoisia ehdotuksia.

## Fxtiven omat testit ja vaatimukset

Aja seuraavat komennot puretun lähdepaketin Fxtive-kansion juuressa. Tarvitset Go-työkalut (testattu 1.26.6), Node.js 24:n, npm:n, Python 3.11+ ja Gitin. Ensiasennus hakee testiriippuvuuksia verkosta. Mallitunnuksia ei tarvita.

```sh
tools="$(mktemp -d)"
npm install --prefix "$tools" --ignore-scripts typescript@5.9.3
export ENG_FIXTURE_TSC="$tools/node_modules/typescript/lib/typescript.js"
(cd capture && npm ci && npx playwright install chromium)
python3 release/check.py --browser --report "$tools/Fxtive-quality"
```

Uusi polku ilman päätettä tuottaa HTML- ja JSON-raportit onnistuneesta ajosta. Aiempia raportteja ei korvata. Ilman --browser-valintaa selainkoe ohitetaan. Lisää --docker erikseen Docker-integraatioon. Pelkkä arkkitehtuuritarkistus onnistuu nopeasti seuraavilla komennoilla.

```sh
node --test quality/architecture.test.mjs
go test -run 'TestPackageEdges|TestCheckerBoundary' .
```

- **Vaatimukset.** quality/requirements.json sisältää tunnisteen, säännön, toteutustiedostot, nimetyt testit ja mutaatiot. Julkaisutarkistus edellyttää toteutustiedostojen olemassaoloa ja kunkin nimetyn testin läpäisyä täsmälleen kerran. Jokainen työtilan JavaScript-moduuli ja tarkistettu Node-testi tarvitsee linkin vaatimukseen. Go-testeistä on linkitetty valittu osa. Vanhoja Python-testejä ajetaan erikseen. Tiedostolinkki ei yksin osoita kaikkien sen koodipolkujen kattavuutta.
- **Mutaatiot.** Valitse yksi virhe, anna alkuperäinen yksikäsitteinen tekstikohta, sen korvaava teksti ja vaatimuskohtainen testi. JavaScript ajetaan väliaikaisessa kopiossa ja Go käyttää overlay-tiedostoa. Lähteet eivät muutu. Jos oikea testi ei havaitse virhettä, ajon pitää epäonnistua. Myös puuttuva kohde, aikakatkaisu ja käännösvirhe estävät hyväksynnän. Käsin valittujen mutaatioiden tulos koskee vain niitä.
- **Arkkitehtuuri.** quality/architecture.mjs tarkistaa tuonnit syntaksipuusta. Uusi moduuli tai sallittujen ulkopuolinen tuonti vaatii katselmoinnin. Komentomoottori ei saa tuoda suoraan HTTP:tä, SQLitea eikä mallisovitinta. Se voi käyttää testien suorittajaa. architecture_test.go tarkistaa Go-pakettien tuonnit sekä erillisen tarkistimen riippuvuudet nykyisellä käännösalustalla. Staattinen tarkistus ei ole ajonaikainen suojaus.
- **Kehittäminen.** Lisää hyväksymistesti ja vaatimustunniste ennen uutta ominaisuutta. Varmista ensin, että testi havaitsee puutteen. Tee toteutus ja liitä mutaatio. Muuta sallittuja riippuvuuksia vain, jos uusi arkkitehtuuripäätös sitä edellyttää. Pidä ohjainrepo erossa mallien käsittelemistä tuotantoprojekteista. Älä anna mallille oikeutta muuttaa oman työnsä hyväksymisehtoja.
