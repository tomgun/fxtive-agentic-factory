# Fxtive Agentic Factory 0.7.0 · Valitse vaihtoehdoista

Studio kerää yhdestä tehtävästä 2–8 ehdotusta. Vertaa niitä selaimessa ensin tekijöitä näkemättä. Valitse yksi, perustele halutessasi päätös ja tallenna selection.json. Vienti tekee uuden kansion. Projekti, Git ja käytössä oleva oletusmalli säilyvät ennallaan.

## Kokeile Macilla ilman kirjautumista

Pura Mac-paketti ja siirry päätteessä fxtive-mac-kansioon. Linuxissa käytä oman arkkitehtuurisi ohjelmanimeä fxtive-amd64 tai fxtive-arm64.

```sh
./fxtive studio demo rata
./fxtive studio board rata vertailu.html
open vertailu.html
# Tallenna valinta selaimessa ennen seuraavaa komentoa.
./fxtive studio export rata ~/Downloads/selection.json jatkoon
```

Jos latasit RELID-studio-examples.zip-paketin, pura se samaan työkansioon. Avaa sen HTML-sivut paikallisessa selaimessa. Käytä 3D-valintaan komentoa `./fxtive studio export auto ~/Downloads/selection.json valittu-auto` ja UI-valintaan hakemistoa `ui`. Tarkista tiedostonimi, jos selain lisää järjestysnumeron. Kokeilujen luonnokset on tehty tätä esimerkkiä varten. Niillä ei arvioida mallien keskinäistä paremmuutta.

## Sama tilaus usealle tekijälle

1. Kirjoita brief.txt. Kerro käyttäjän tehtävä, pakolliset tiedot, rajat ja 2–4 valintaperustetta. Pyydä esimerkiksi samaa peliä, rataa, ennätystä ja säätä jokaisessa käyttöliittymässä.
2. Luo yksi tehtävä. Tarkista syntynyt prompt.txt. Älä liitä tunnuksia, henkilötietoja tai aineistoa, jonka lähettämiseen sinulla ei ole lupaa.
3. Valitse haluamasi kanavat. Kaksi ehdotusta riittää alkuun. Tilauksia ei toisteta tai arvostella automaattisesti.
4. Muodosta kuvat, tee vertailu ja vie valintasi uuteen kansioon. Käytä uutta tulostiedoston nimeä, kun päivität vertailua.

```sh
./fxtive studio new valikko ui brief.txt
# Valinnainen, edellyttää ALOITA.md:n VM-asetuksia ja tilauskirjautumisia
./fxtive studio run valikko fable,codex
# Valinnainen kolmas ehdotus omasta kansiosta
./fxtive studio add valikko design tuonti
# Asenna alla kuvatut kuvaustyökalut ensin
node capture/all.mjs valikko
./fxtive studio board valikko vaihtoehdot.html
./fxtive studio export valikko ~/Downloads/selection.json uusi-valikko
```

run käyttää Macilla valittuja claude-, fable- ja codex-kohteita peräkkäin. Sallitut tehtävät ovat ui, plan ja code. Yksi hyväksyntä kattaa näytetyt kohteet. Sama kohde voi esiintyä kerran. Epäonnistuminen jättää onnistuneet tulokset talteen. Mallikutsujen syötteen raja on 36 000 tavua. Pelkkä paikallinen add, board ja export ei käynnistä mallia.

## Muut palvelut

**Claude Design.** Vie prompt.txt itse Claude Designiin. Voit hyödyntää projektin omaa komponenttikirjastoa Claude Coden /design-sync-komennolla. Tuo kuvakaappaukset samaan tapaan nimettyinä kuin muissa ehdotuksissa. Jos prototyyppi tarvitsee JavaScriptiä, kuvaa se omassa luotetussa ympäristössä. Säilytä muokattava alkuperäinen Designissa. Käytä valinnan jälkeen Hand off to Claude Code -toimintoa varsinaiseen toteutukseen. Studio ei ohjaa Designin istuntoa. [Palvelun ohje](https://support.claude.com/en/articles/14604416-get-started-with-claude-design)

**Gemini ja Nano Banana.** Voit käyttää verkkopalvelua käsin ja tuoda tuloksen add-komennolla. Vaihtoehtoisesti erillinen google-komento tekee yhden Google Gemini API -kutsun vasta vastauksella `kyllä`. Se vaatii GEMINI_API_KEY-ympäristömuuttujan ja voi aiheuttaa erillisen maksun. Anna avain vain tähän prosessiin salaisuuksien hallinnan kautta. Kutsu lähettää koko näytetyn tekstin, code-tilassa myös rajatun lähtöprojektin. Pyynnössä on store=false. Tarkista palvelun tietoehdot. Automaattista siirtymistä maksulliseen palveluun ei ole.

```sh
./fxtive studio new rakenne plan arkkitehtuuri.txt
./fxtive studio google rakenne gemini-helium
./fxtive studio add rakenne toinen omasuunnitelma
./fxtive studio board rakenne ratkaisut.html

./fxtive studio new tyyli image autot.txt
./fxtive studio google tyyli gemini-nano-banana-3
./fxtive studio add tyyli oma luonnoskansio
./fxtive studio board tyyli luonnokset.html
```

Mallien saatavuus riippuu tilistä. [Tekstimallit](https://ai.google.dev/gemini-api/docs/text-generation) ja [kuvamallit](https://ai.google.dev/gemini-api/docs/image-generation). Sovitin käsittelee tekstisyötteen ja teksti- tai kuvavastauksen. Kuvareferenssien lähetys tehdään tarvittaessa käsin. Valitse ensin kuvista tyyli, tee sitten samalla ohjeella todellisia 3D-vaihtoehtoja.

## Kuvakaappaukset ja 3D

Kuvaamiseen tarvitaan Node 24, npm ja Chromium. Asennus lataa riippuvuuksia. Video vaatii lisäksi FFmpegin, jossa on libx264 ja libvpx-vp9. Aja tuntemattomat aineistot kertakäyttöisessä eristetyssä ympäristössä ilman tunnuksia. Työkalu käyttää ohjelmistopohjaista WebGL:ää. Se ei ole turvahiekkalaatikko.

```sh
(cd capture && npm ci --ignore-scripts && npx playwright install chromium --only-shell)
./fxtive studio new autot asset autot.txt
# Kummassakin tuontikansiossa pelkkä model.glb
./fxtive studio add autot eka coupe
./fxtive studio add autot toka maasturi
node capture/all.mjs autot --video
./fxtive studio board autot autot.html
```

UI-kuvaus käyttää yhtä index.html-tiedostoa, sisäisiä tyylejä ja näkymiä 1440 × 900 sekä 390 × 844. Skriptit ja ulkoiset resurssit on estetty. Tarkista toimiva sovellus erikseen. GLB 2.0 saa olla enintään 24 MiB. Sisällytä resurssit tiedostoon. Käytä yhtä mallia tai koko malliston yhteistä kohtausta per ehdotus. Lähtöasennossa etusuunta on +Z ja ylös +Y. Kamera sovittaa kohteen kuvaan, joten älä päättele kokoa kuvasta. Vertaa neljää kuvakulmaa ja valinnaista neljän sekunnin kierrosta. Kolmio- ja piirtomäärät ovat ensimmäisestä renderöinnistä. Ne eivät mittaa pelin ruudunpäivitystä.

Kuvaus ohittaa jo renderöidyt kansiot. Tee muutetusta lähteestä uusi ehdotus. render.json sitoo esikatselut lähdetiedostoon tiivisteillä. Käsin tuodut kuvat merkitään erikseen. Tiiviste ei todista tekijää eikä kuvan aitoutta.

## Tuonnin sopimus ja tarkistukset

| Laji | Kansioon tuotava aineisto |
|---|---|
| ui | index.html tai kuvakaappaukset tai video. Valinta vaatii mediaa. |
| asset | model.glb ja ennen valintaa kuvat tai video. Mallin luonti tapahtuu ulkoisessa työkalussa. |
| image | Vähintään yksi PNG, JPEG, WebP, MP4 tai WebM. |
| plan | proposal.txt ja haluttaessa kaavio kuvana. Pyydä myös vikatilanteet ja hyväksymistestit. |
| code | Vain muuttuneet olemassa olevat src-polun TypeScript-tiedostot hakemistorakenteineen. |

Visuaalisiin ehdotuksiin voi lisätä proposal.txt-tiedoston ja kaikkiin muihin kuin code-ehdotuksiin source.zip-tiedoston. Studio ei pura arkistoa. Käytä yhtä kansiotasoa, yksinkertaisia tiedostonimiä ja samoja näkymänimiä kuten 01-desktop.png ja 02-mobile.png. Yhdessä ehdotuksessa voi olla enintään 24 mediatiedostoa ja 64 MiB dataa. Yhteensä mediaa sallitaan 96 MiB. HTML sisältää kuvat, videot, tekijät ja näytetyn tekstin, myös vertailtavan koodin. Sokkotila piilottaa nimet käyttöliittymässä. Säilytä tiedosto yksityisenä.

```sh
./fxtive quality-demo pohja
./fxtive studio new korjaus code muutos.txt pohja
./fxtive studio run korjaus fable,codex
./fxtive studio board korjaus koodi.html
```

Tässä versiossa code on rajattu [audit-profiiliin](LAATU-0.6.md) ja vaatii läpäisevän lähtötason. Työkalu säilyttää lähdekoodin, testit, vaatimukset ja dokumentit vertailun pohjana. Jokainen vaihtoehto käy läpi tiukan tarkistuksen samaa pohjaa vasten. Testejä tai vaatimuksia muuttavaa ehdotusta ei tuoda. Hylätty koodi näkyy havaintoineen. Vienti tarkistaa valinnan uudestaan ja sisältää koko rajatun projektin. Jos tehtävä, sisältö, versio tai tulostila vaihtuu, tee uusi vertailu. Viety selection.json dokumentoi valinnan. Valinta ei hyväksy tuotantojulkaisua.

## Mallien pidemmän ajan seuranta

Aja `./fxtive report ~/.eng/v030/runs` aiempien try- ja compare-ajojen jälkeen. Jos ENG_PROJECT on käytössä, valitse ~/.eng/v030/projects/PROJEKTI/runs. Raportti lukee paikalliset results.json-tiedostot ja erottelee ohjelmaversion, tehtävän tiivisteen ja Docker-kuvan. Mediaanissa ovat mukana onnistuneiden ajojen VM- ja mallikutsujen kestot. Vanhoista yksittäistuloksista ei voi päätellä, keskeytyikö pari. Studio-valintoja ei yhdistetä teknisen harjoituksen tuloksiin.
