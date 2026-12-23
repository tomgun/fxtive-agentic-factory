# Fxtive Agentic Factory · miksi arkkitehtuuri on tällainen

Lähtötilanne 0.12.0, 23.12.2026. Tämä on keskustelun pohjalta koottu päätösperustelu. **Linja** tarkoittaa tavoitetta, **toteutus** nykyistä teknistä valintaa ja **avoin** ratkaisua, jonka saa vielä arvioida. Uutta päätöstä tehtäessä kirjaa tähän syy, haitta ja ehto, jolla päätös arvioidaan uudelleen. [Tekninen kartta](ARCHITECTURE.md) kertoo tiedostot ja [työjono](ROADMAP.md) puuttuvat osat.

## D01 · Paikallinen, siirrettävä projekti — linja

Yhden kehittäjän on voitava aloittaa MacBookilla heti, jatkaa toisella koneella ja ajaa projektin omat testit myöhemmin muillakin välineillä. Siksi vaatimukset, testit ja oleellinen dokumentaatio kuuluvat tuotantorepoon. Tarkistus ei saa vaatia keskusteluhistoriaa, tiettyä mallia, verkkoa tai jatkuvasti käynnissä olevaa konetta. Fxtive ja sen päivitykset pidetään erillisessä yksityisessä repossa. Projektikohtaiset asetukset ovat sallittuja. Hinta on tarve hallita asetusten ja tarkistimen versioita. Säilytä itsenäinen ajopolku myös uusilla testisovittimilla.

## D02 · Go, Node ja Python — toteutus

Go valittiin pienen, helposti jaettavan ja eri arkkitehtuureille käännettävän komentoriviohjelman vuoksi. Erillinen fxtive-check rajaa tuotantoprojektin tarkistamisen riippuvuuksia. Go-jakeluun upotetaan työtilan JavaScript-lähteet. Node 24 hoitaa työtilan, SQLite-historian, projektin Node-testit ja TypeScript-tarkistuksen. Python hoitaa muun muassa ylläpitokäynnistimen ja julkaisutarkistukset. Haittana on useampi kehitystyökalu. Mac-jakelun käyttäjä tarvitsee edelleen Noden. Arvioi kielten yhdistämistä vasta mitatun asennus- tai ylläpito-ongelman perusteella.

## D03 · Yhteinen komentomoottori — linja ja osittainen toteutus

Päätteen, selaimen ja mahdollisen editorilisäosan täytyy noudattaa samoja hyväksymis-, kiintiö- ja vanhentumissääntöjä. Siksi factory/commands.mjs käsittelee työtilakomennot ja sovittimet antavat palvelut. HTTP, chat, JSON-rivit ja verify käyttävät samaa moottoria. Rajapintojen ominaisuudet voivat erota. JSON-rivit ovat käsikäyttöisiä. Studio ja GitHub-jono ovat erillisiä Go-polkuja. Kustannus on rajapinnan versiointi ja yhteensopivuustestit. Älä kopioi logiikkaa uuteen käyttöliittymään. Säilytä komentorivin käyttö ilman palvelinta.

## D04 · GitHubin ja työtilan työnjako — linja

GitHub sopii jaettuihin tehtäviin, Git-historiaan, muutosten katselmointiin ja PR-todisteisiin. Työtila palvelee iteratiivista keskustelua, syötteen esikatselua, mallivalintaa ja paikallista testausta. Kaikesta ei tarvitse tehdä Issuea. Yksin työskenneltäessä tarvitaan myös nopea paikallinen tapa edetä. Hyväksymisvaatimukset ja valittu Git-työnkulku ovat eri päätöksiä. Oletusarvo on paikallinen testaus, jotta palvelun käyttö ja CI-kulut eivät kasva huomaamatta. Älä aktivoi julkaisuja, työnkulkuja tai suoria päähaarakirjoituksia oletuksena.

## D05 · Todennettava laatu — linja

Mallin arvio omasta vastauksestaan voi toistaa saman virheen. Toteutus ja sen hyväksymisehdot on siksi erotettava. Vaadi yksilöidyt säännöt, oikeasti ajetut nimetyt testit, kriittisille säännöille tarkoituksella rikottu toteutus ja riippuvuustarkistukset. Mutaation on kaadettava sille nimetty testi. Hinta on kohdistettujen mutaatioiden ylläpito ja hitaampi julkaisuajo. Käytä nopeaa ajoa kehityksessä ja koko ajoa julkaisuun. Säilytä erillään Fxtiven oma quality/requirements.json ja kohdeprojektin requirements.json. Rekisteri ei vielä kata kaikkea vanhaa Go- tai Python-koodia. 40 havaittua mutaatiota ei todista täydellistä kattavuutta.

## D06 · Rajallinen konteksti ja mallikutsut — linja

Jokainen ylimääräinen mallikierros kuluttaa kiintiötä ja toistaa helposti tarpeetonta historiaa. Kokoa konteksti paikallisesti tehtävän, vaatimuslinkkien, testien ja tuontien avulla. Näytä lähteet ja rajat ennen lähetystä. Kun malli vaihtuu, recent välittää vain kiinnitetyn historian. Oletus on neljä suoraa CLI-käynnistystä keskustelussa, säädettävissä. Korjausketjun enimmäismäärä on kaksi. Toistuva ehdotus, sama virhe tai virhemäärän pysähtyminen katkaisee ketjun. Tavubudjetti on todennettava raja, tokenit arvio ja CLI-käynnistys eri asia kuin laskutus. Natiivien ylläpitoistuntojen kulutusta Fxtive ei rajaa. Mallin syöte sisältää aina projektin tiedostonimet ilman sisältöä, matalimmat polut ensin ja enintään 1500 tavua (23.12.2026, FX-CTX-05). Pilotissa liitteetön viesti tuotti maksetun vastauksen, jossa malli ei tiennyt projektista mitään. Nimet näkyvät esikatselussa ennen lähetystä, joten raja on edelleen käyttäjän tarkistettavissa; tiedostojen sisältö lähtee yhä vain valituista liitteistä. Pisteytyksen järjestys (23.12.2026, FX-CTX-04): kohteen tuova testi, kohteen tuonnit, kohdetta suoraan käyttävät tiedostot ja vasta sitten testit, jotka vain mainitsevat kohteen nimen. Aiemmin pelkkä maininta täytti kuuden liitteen rajan yleisnimisillä tiedostoilla. Lyhyt konteksti voi jättää riippuvuuden pois. Siksi mukana ovat käsivalinta ja esikatselu. Lisää erillisiä katselmoijia vasta näytetyn laatuongelman perusteella.

## D07 · Mallit ja eristys — linja

Käyttäjällä on Claude- ja ChatGPT-tilaukset ja tavoitteena on välttää tarpeettomat API-kulut. Käsin-tila ja erikseen valitut paikalliset CLI:t mahdollistavat aloituksen. Käyttäjä tarkistaa tilin ja laskutuksen. Älä tee maksullista varakutsua tai siirrä kontekstia toiseen palveluun automaattisesti. Isolagent on valinnainen vahvempaa eristystä tarvitseville töille. Paikallinen testikopio suojaa tavallisilta työkopiovirheiltä, mutta testit voivat suorittaa ehdotettua koodia. Epäluotettava suoritus tarvitsee eristystä. Suunnittelu- tai toteutusagentille ei anneta käyttäjän selaimen istuntoja, tunnuksia tai julkaisuvaltuuksia. Toinen Claude-asetuskansio sallitaan vain nimettynä FX_CLAUDE_CONFIG_DIR-valintana (23.12.2026, FX-MODEL-03), koska operaattorin työtili on eri kansiossa kuin oletuskirjautuminen. Ympäristöstä peritty CLAUDE_CONFIG_DIR, API-avaimet ja välityspalvelimet estävät kutsun kuten ennen. Hintana on yksi ylimääräinen `claude auth status` -ajo ennen vahvistusta ja riippuvuus sen orgName- ja configDirectory-kentistä. Jos kentät puuttuvat, kutsu estetään.

## D08 · Muutosten hyväksyminen — toteutus

Mallin ehdotus rajataan valittuihin olemassa oleviin tiedostoihin, jotta epäselvä korvaus voidaan hylätä ennen kirjoitusta. Poikkeus 24.12.2026 (FX-EDIT-04): ehdotus voi luoda uuden toteutustiedoston, koska pilotissa jokainen uusi moduuli piti tehdä käsin työkalun ulkopuolella. Luonti ei korvaa olemassa olevaa tiedostoa, ei seuraa linkkejä, ei koske testi- tai asetuspolkuihin, ja kumoaminen poistaa tiedoston vain, jos sen sisältö on yhä täsmälleen kirjoitettu. Testien luonti jää käyttäjälle, jotta ehdotus ei voi itse määritellä hyväksymisehtoaan. Monen tiedoston muutos tarkistetaan yhdessä. Testitulos sidotaan projektin tilaan ja ehdotukseen. Testien puuttuminen on erillinen näkyvä poikkeus, epäonnistunut tarkistus estää hyväksynnän. Palautus voi epäonnistua kaatumisen tai muun kirjoittajan vuoksi. Käytä Git-tarkistuspistettä. Arvioi erillisen työpuun ja palautuslokin tarve ennen laajempia automaattisia muutoksia.

## D09 · Historia ja useat koneet — toteutus ja avoin valinta

SQLite mahdollistaa haun, keskustelujen avaamisen ja jatkamisen samalla koneella ilman tietokantapalvelinta. Selain ja pääte käyttävät samaa paikallista kantaa. Mallikohtaiset natiivi-istunnot ovat erillisiä. Absoluuttiseen polkuun sidottu tunniste ei yksin riitä eri koneilla. Nyt siirretään viestejä JSON-viennillä ja -tuonnilla. Siirto ei saa synnyttää hyväksyntäoikeuksia. Automaattisen synkronoinnin väline on auki. Arvioi erillistä yksityistä Git-repoa pienille siirrettäville tapahtumille, Mac miniä myöhemmin ja valinnaista pientä palvelua vain osoitettuun tarpeeseen. Käyttäjä ei halua videoita tai raskasta tietokantaa jaetulle OVH-palvelimelle. Älä versioi elävää SQLite-tiedostoa tai salasanoja.

## D10 · Vertailu ja media — linja

Ulkoasua, 3D-mallia ja käyttötuntumaa ei ratkaista yksikkötesteillä. Sama tehtävä ja samat kuvakulmat mahdollistavat rinnakkaisen vertailun. Tekijät voidaan piilottaa ensimmäisen valinnan ajaksi. Käyttäjä päättää voittajan, tekniset ehdot tarkistetaan erikseen. Studio osaa jo koota vaihtoehtoja ja viedä valinnan. Mallien määrä kasvattaa kuluja. Aloita kahdesta ja pyydä jokaiselle ulkoiselle lähetykselle oma lupa. Tallenna pitkäksi aikaa ensisijaisesti valinta, perustelu, asetukset ja todisteiden viitteet. Median säilytyspaikka ja poistokäytäntö ovat avoimia.

## D11 · Fxtiven oma kehitys — linja

Ylläpitäjä tarvitsee oikeuden kehittää ohjainta suoraan Fablella tai Codexilla. Tuotantoprojektin työntekijä ei saa samalla oikeutta muuttaa omia sääntöjään. Siksi ./dev-istunnot ovat erillään fxtive chat- ja serve-kohteista. Jaettu NEXT.md, Git-työpuu ja pienet testit tekevät mallinvaihdosta mahdollisen ilman koko keskustelua. Paikallinen tilannekuva säilyy ilman erillistä palvelinta. Nykyinen julkaisutarkistus on samassa repossa. Vahvemmin valvottua omakehitystä varten tarvitaan erikseen luotettu lähtötaso. Älä poista ohjainrepon kohderajausta tämän tavoitteen saavuttamiseksi.

## D12 · Tekijät agentteina eristyksessä — suunta, ei vielä toteutettu

Operaattorin linjaus 23.–24.12.2026 pilotin jälkeen: yhden vuoron ehdotustila on liian kömpelö varsinaiseen toteutustyöhön, ja alkuperäinen tavoite on, että Claude Code ja Codex hoitavat työn Issuesta PR:ään operaattorin koneella. Claude Codea ja Codexia käytetään siis jatkossa monivaiheisina tekijöinä, ja Fxtive pysyy ohjaajana ja riippumattomana tarkistajana: tehtävä, hyväksymisehdot, testit, hyväksyntä, historia ja kulutus. Omaa agenttia ei rakenneta nyt, koska tilauksiin kuuluva käyttö kulkee vain valmistajien omien CLI-ohjelmien kautta (D07) ja koska tiedostojen haku, muokkaus ja korjaussilmukka ovat valmistajien jatkuvasti parantamaa osaa.

Ehdoton rajaus: agentti ei toimi isäntäkoneella. Se ajetaan Isolagentin virtuaalikoneessa ilman SSH-avaimia, selainistuntoja, GitHub-tunnuksia tai pääsyä isännän työkopioon. Isolagentia ei ole vielä asennettu, joten agenttiajoa ei kokeilla ennen sitä.

Havainto nykytilasta: myös vanha VM-polku (control/guest.py) ajaa mallin yhdellä vuorolla ilman työkaluja (`--tools '' --max-turns 1`, Codex read-only ilman komentotyökalua). Agenttityötä ei siis ole vielä missään polussa, ja vieras ei saa repoa lainkaan.

Ehdotettu muoto, tarkennettava ennen toteutusta: isäntä vie tehtävän ja projektin tilannekuvan vieraaseen, agentti työskentelee siellä omassa kopiossaan, ja ulos tulee vain rajattu muutosjoukko. Isäntä käsittelee muutosjoukon epäluotettavana syötteenä samalla polulla kuin nykyisen ehdotuksen: polkurajat, suojatut testit, testikopio, hyväksyntä ja kumoaminen (D08). Yhden vuoron tila säilyy keskusteluun ja suunnitteluun. Avoimet kysymykset: agenttiajon kulutusraja ilman tavubudjettia, verkko-oikeudet vieraassa, testien lisääminen hallitusti ja se, saako agentti ajaa projektin testejä vieraassa ennen isännän tarkistusta.
