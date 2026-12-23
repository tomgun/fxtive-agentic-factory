# Tuotteen suunta ja keskeneräinen työ · 0.12.0

**Päämäärä.** Pysty työskentelemään aidossa projektissa MacBookilla, keskustelemaan valitun mallin kanssa ja tarkistamaan muutokset toistettavasti. Jatka myöhemmin toisella mallilla tai koneella. Suojaa työ, käyttäjän tiedot ja kiintiöt. RELID on hyödyllinen pilotti, työkalun tulee sopia myös muille projekteille.

**Käyttö.** [NEXT.md](NEXT.md) sisältää aktiivisen tehtävän. Tämä dokumentti säilyttää myös pidemmän aikavälin tavoitteet. Lue aiheen tunnisteen mukainen kohta ja [päätösten](DECISIONS.md) vastaava D-kohta. Ryhmittely, järjestys ja hyväksymiskokeet ovat ylläpitoa varten tehty ehdotus. Avoin ratkaisu edellyttää erillisen valinnan ennen pysyvää sitoutumista. Älä toteuta koko listaa yhdellä toimeksiannolla. Valmiin työn kohdalla päivitä tila ja viittaa näyttöön. Lisää koneellinen FX-vaatimus vasta, kun käyttäytyminen voidaan todentaa.

## A · Seuraavat pienet askeleet

**A1 · Vaikutusanalyysi, valmis 0.12:n jälkeen · D05–D06.** ./dev impact näyttää suorat rekisterilinkit ja erikseen factory-moduulit, jotka tuovat muuttuneen tiedoston suoraan tai välillisesti. Lyhin polku, vakaa järjestys, syklit, puuttuva tiedosto ja `--json` on testattu (FX-DEV-02, M-REVERSE). Graafi kattaa vain factory/-tuotantomoduulit, ei testejä, Go:ta eikä Pythonia. Avoin jatko: kokeile saman tiedon käyttöä kontekstivalinnassa. Älä jätä täysiä testejä ajamatta pelkän vaikutusarvion perusteella.

**A2 · Oikean koneen käyttöönotto, todentamatta · D02, D07.** Varmista Macin puhtaassa hakemistossa ensin ./dev quick ja ./dev full. Kokeile käyttäjän valitsemalla tilillä yksi pieni hyväksytty Fable- ja Codex-pyyntö erillisessä Pulse-harjoituksessa. Tarkista virhetilanteet ja mallinvaihto ilman automaattista uusintaa. Käynnistä oikean projektin pilotti erillisessä Git-työkopiossa. Kirjaa toimivat versiot ja rajat ilman yksityisiä lokitietoja. Macin allekirjoitus, notarisaatio ja helppo päivitys ovat myöhempiä jakelukysymyksiä. Tilivalinta on toteutettu (FX-MODEL-03): nimetty asetuskansio FX_CLAUDE_CONFIG_DIR-valinnalla ja tilin näyttö ennen vahvistusta. Docker-integraatio ja yksi oikea Fable-pyyntö Pulse-harjoituksessa onnistuivat macOS:llä 23.12.2026. Virhetilanne ilman uusintaa ja selaimen tilirivi on kokeiltu. Codex, mallinvaihto ja oikean projektin pilotti ovat vielä kokeilematta.

**A3 · Rinnakkaiset istunnot, pääosin valmis · D03, D09.** Mallikutsun vastaus tallennetaan keskustelun uusimpaan tilaan yhdessä SQLite-tapahtumassa, joten toisen prosessin samaan aikaan tekemä kirjoitus ja maksettu vastaus säilyvät molemmat (FX-CMD-08, M-LATEST). Kahden oikean prosessin testi kattaa pitkän kutsun, toisen prosessin uudelleennimeämisen ja muistiinpanon sekä tapetun palvelimen: kutsu jää näkyvästi keskeneräiseksi eikä mallia kutsuta uudelleen. Avoimet valinnat: toinen prosessi ei erota käynnissä olevaa kutsua kadonneesta, se voi aloittaa samaan keskusteluun toisen kutsun, ja pitkän paikallisen tarkistuksen aikana tehty toisen prosessin kirjoitus hylkää tarkistuksen tuloksen virheilmoituksella.

## B · Laatu ja hallittu autonomia

**B1 · Vaatimukset koko elinkaaren läpi, kesken · D01, D05.** Laajenna speksi–toteutus–testi–ohje-jäljitettävyyttä vanhempiin Go- ja Python-toimintoihin sekä uusiin kohdeprojekteihin. Erota käyttäjän vaatimus, hyväksymisehto, ehdotettu muutos ja todistettu toteutus. Tunnista puuttuva, vanhentunut tai ristiriitainen dokumentti. Lisää pieni harjoitus, jossa väärä rajatapaus kaataa sekä vaatimustarkistuksen että projektin omat testit. Säilytä suunnittelun käyttö ennen toteutusta.

**B2 · Projektikohtaiset testisovittimet, kesken · D05, D08.** Nykyiset polut ovat Fxtiven tarkistukset ja rajattu node:test. Valitse seuraava sovitin todellisesta projektista. Ehdokkaita ovat Vitest, Jest, Go, Python ja Playwright. Vakioi aikaraja, ympäristö, raportti, vähimmäismäärä, ohitetut testit ja lähtötilanteen vertailu. Älä salli mallin määräämää vapaata komentojonoa. Ensimmäisen sovittimen pitää havaita myös nolla ajettua testiä.

**B3 · Laadun historia, suunniteltu · D05.** Nykyiset HTML- ja JSON-raportit ovat yksittäisiä ajoja. Vertaa kahta versiota paikallisesti. Näytä muuttuneet vaatimukset, selvinneet mutaatiot, riippuvuudet, kompleksisuus ja kattavuus vain saatavilla olevista mittauksista. Kohdistettujen mutaatioiden määrä ei ole koodikattavuus. Harkitse kytkennän ja moduulien vastuiden tarkistuksia. Testaa poistettu testi ja muuttunut mittausjoukko.

**B4 · Säädettävä arviointi ja kustannukset, osittain valmis · D06.** Pidä tavallinen polku lyhyenä. Riskialtis muutos, toistuva virhe tai eksplisiittinen valinta voi perustella toisen mallin riippumattoman katselmoinnin. Vertaa hyötyä samalla kiinteällä tehtäväsarjalla. Erota vuorot, käynnistykset, tokenit, välimuisti ja mahdolliset maksut. Testaa nollakiintiö ja palvelun vaihto. Uusia rooleja tai alagenttisilmukoita ei oletuksena tarvita. Nykyiset kaksi korjauskierrosta ovat toteutuksen yläraja.

**B5 · Luotettu omakehitys, suunniteltu · D08, D11.** Arvioi erillisen, versiolukitun tarkistimen ja ehdokastyöpuun käyttöä. Vanhan hyväksymisehdon heikentäminen samassa muutoksessa ei saa muuttaa hylkäystä hyväksynnäksi. Kokeile tarkoituksellista testin poistoa sekä hyväksyttyä sääntömuutosta erillisinä tapauksina. Tee palautuksesta näkyvä myös kesken jääneen tiedostokirjoituksen jälkeen. Säilytä ohjainrepon suojaus.

**B6 · Kehyskohtaiset laatuohjeet, jatkuva · D05–D06.** Vanha https://github.com/tomgun/agentic-af-for-claude on vertailuaineisto. Arvioi säännön alkuperäinen ongelma ja siirrä hyödyllinen osa testiksi tai tarkistukseksi, kun se on mahdollista. Pidä tuotantokoodin ohjeet erillään tätä kehystä koskevista säännöistä. Älä tuo vanhoja agenttirooleja tai yleisohjeita automaattisesti jokaiseen syötteeseen.

## C · Käyttöliittymät ja työnkulut

**C1 · Yhteisen komentorajapinnan laajennus, kesken · D03–D04.** Aloita Studion vain lukevista komennoista. Lisää myöhemmin suunnittelu, valinta, vienti ja GitHub-jonon tilakyselyt. Pidä hyväksynnät moottorissa ja valtuudet sovittimissa. Tarkista samat tulokset kahdesta käyttöliittymästä. Mahdollinen VS Code -lisäosa ja muut asiakkaat käyttävät versionoitua rajapintaa. Editorilisäosaa ei vielä ole.

**C2 · Keskusteleva suunnittelu, osittain valmis · D03, D06, D09.** Keskustelut, haku, kiinnitykset ja mallin vaihtaminen ovat käytössä. Yhdistä keskustelusta hyväksytty päätös vaatimukseen tai tehtävään käyttäjän tarkistamalla siirrolla. Malli voi pyytää puuttuvan tiedon ja työ jatkuu myöhemmin. Todista, että seuraava vaihe saa päätöksen ja tarvittavat lähteet ilman koko lokia. Säilytä suoran keskustelun mahdollisuus yhden komennon rinnalla.

**C3 · GitHub-polku ja kevyt työ, osittain valmis · D04, D07.** Hyödynnä nykyisiä Go-toimintoja. Tavoitteena on valinnainen Issue → tarkennus → suunnitelma → toteutus → paikalliset testit → PR, johon liitetään sopiva yhteenveto ja tarvittaessa kuvakaappaus. Säilytä myös suora paikallinen työ ilman Issue-pakkoa. Suora commit päähaaraan on käyttäjän valittava työnkulku. Erota julkaisuvaltuudet. Testaa muuttunut tehtävä, vanhentunut hyväksyntä, toistuva tapahtuma ja keskeytys ilman oikeita julkaisuja. Käytä GitHubia ja CI-aikaa vain tarpeeseen.

**C4 · Yhteiset päivitykset, suunniteltu · D01–D02.** Kehyksen päivitys pitäisi saada usealle projektille ilman ohjainrepon kopiointia. Kokeile projektin versiovalintaa, asetusten yhteensopivuustarkistusta, esikatseltua migraatiota ja palautusta kahdella eri-ikäisellä projektilla.

## D · Monimallivertailu ja media

**D1 · Studio keskustelun jatkoksi, osittain valmis · D03, D10.** Nykyinen Studio kerää 2–8 ehdotusta ja tukee sokkovertailua sekä valinnan vientiä. Kytke sama tehtävänanto ja arviointiperusteet keskusteluun. UI ja 3D tarvitsevat samat kuvakulmat, mitat ja tarvittaessa videon. Arkkitehtuurille näytä perustelut, riippuvuudet ja riskit. Toteutukselle näytä diffi ja samat testit. Yhden ehdokkaan virhe ei saa peittää toista. Säilytä valinta ja perustelu muuttamatta projektia tai oletusmallia automaattisesti.

**D2 · Ulkoiset suunnittelupalvelut, osittain valmis · D07, D10.** Katso STUDIO-0.7.md. Claude Designin ja kuvapalveluiden käsinsiirtoa sekä erikseen luvitettua Google-sovitinta on jo kuvattu. Yhtenäistä Gemini-, Nano Banana- ja Claude Design -aineistojen vienti ja tuonti. Tallenna lähtöaineiston viite, versio, tuotostyyppi ja muokattavan alkuperäisen sijainti. Arvioi rajapintojen saatavuus, käyttöehdot ja kulut vasta toteutushetkellä. Testaa myös täysin käsin tehtävä siirto ilman avainta.

**D3 · Suuret aineistot, avoin ratkaisu · D09–D10.** Käyttäjä haluaa välttää testivideoiden säilyttämistä kannettavalla ja jaetulla VPS:llä. Kokeile pieniä esikatselukuvia, lyhytikäisiä työaineistoja, siivousta ja erikseen valittua ulkoista säilytystä. Määrittele vanhentuneen linkin tila ja tallennuskulujen rajat. Älä synkronoi binäärejä keskustelujen mukana tai siirrä niitä palveluun ilman lupaa. Paikallinen testiajo saa tarvita väliaikaista levytilaa.

## E · Jatkaminen toisella koneella

**E1 · Historian automaattinen synkronointi, avoin ratkaisu · D09.** Ensimmäinen kokeilu voi käyttää kahta paikallista kopiota ja tiedostovientiä. Tarvitaan vakaa projektitunniste eri poluissa, duplikaattien esto, rinnakkaisten haarojen käsittely ja poistojen merkitys. Vertaile sen jälkeen erillistä yksityistä Git-repoa ja pientä palvelua. Älä julkaise keskusteluja oletuksena. Varmista offline-kirjoitus, saman viennin tuonti kahdesti ja kahden koneen ristiriita. Keskustelun siirto ei saa siirtää suoritusoikeutta.

**E2 · Suorituksen siirto, suunniteltu · D01, D07, D09.** Kannettava toimii nyt paikallisesti. Mac mini voi myöhemmin hoitaa jatkuvasti käytettävää jonoa. OVHCloud VPS-1 on muussakin käytössä, joten sitä ei oleteta tarvittavaksi. Koneen nukahtaminen ei saa käynnistää samaa maksullista työtä toisella koneella ilman tietoa ensimmäisen tilasta. Arvioi määräaikainen työvaraus, kuittaus ja turvallinen jatkaminen. Erottele selaimen etäkäyttö, projektin esikatselu ja ohjausoikeudet. Älä avaa paikallista ohjauspalvelinta julkiseen verkkoon.

**E3 · Eristetty autonomia, osittain valmis · D07, D11.** Säilytä ensimmäinen käyttökerta ilman Isolagentia. Arvioi erikseen luotetut paikalliset projektit, rajattu tarkistus ja itsenäisesti komentoja suorittavat työntekijät. Tee näkyväksi tiedosto-, verkko- ja tunnusoikeudet. Testaa eristys aidossa kohdeympäristössä ennen laajempaa automaatiota. Eristetyn suorittajan puuttuessa älä siirrä työtä huomaamatta isäntäkoneelle.
