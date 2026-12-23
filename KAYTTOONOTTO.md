# Käyttöönotto Macilla

Tee ensimmäinen kierros synteettisellä esimerkillä. Käytä erillistä tavallista macOS-käyttäjää ilman henkilökohtaisia selain-, iCloud- tai avainnipputilejä. Aja komennot luotetun engineering-template-kansion juuresta. Älä käynnistä toteuttajaa varsinaisessa Git-kansiossa.

## 1. Tarkista työkalut

Tarvitset Gitin, Python 3.11+, Node 24:n ja paikallisen Docker Desktopin Linux-kontit. Käytä puhdasta Docker-profiilia ilman automaattisia proxy-tunnuksia tai etädaemonia. GitHub-polku tarvitsee lisäksi gh:n. Levykuvan rakentaminen tarvitsee verkkoa.

    python3 --version
    node --version
    git --version
    docker context inspect --format '{{.Endpoints.docker.Host}}'
    python3 -m unittest discover -s checks -v
    node --test starter/tests/rooms.test.mjs
    docker build --tag room-check:1 control
    python3 checks/integration.py

Odotus on 42 Python-testiä, kolme Node-testiä ja lopuksi "Docker smoke test passed". Integraatiotesti luo tilapäisen Git-projektin, ajaa harjoitusvastauksen, kokeilee kahta virhettä ja tarkistaa työpuun. Jos Docker ei käynnisty tai tarkistus jää punaiseksi, selvitä syy. Älä aja mallin kirjoittamaa koodia isännällä. Varmista Docker Desktopin tiedostonjako tilapäishakemistolle. Tarvittaessa aseta TMPDIR käyttäjäkohtaiseen tyhjään kansioon.

## 2A. Uusi projekti

    APP="$HOME/room-demo"
    python3 control/pilot.py new "$APP"
    git -C "$APP" init -b main
    git -C "$APP" add .
    git -C "$APP" commit -m "Initial room decision contract"
    python3 control/pilot.py prepare "$APP"

Lue ennakkotiedot ja hyväksyttävän commitin neljä jaettavaa tiedostoa. Kopioi tulostunut 16 merkin tunniste JOB-muuttujaan. Hyväksyntä koskee tehtävää, commitia, paikallista polkua, profiilia ja ohjaustiedostoja.

    JOB=korvaa_tunnisteella
    python3 control/pilot.py prepare "$APP" --approve "$JOB" --export

Valitse yksi polku kohdasta 3. Harjoitusvastauksen jälkeen voit kokeilla seuraavaa ajoa uudella sovelluskansiolla tai uudella tehtävällä. Ohjain ei käynnistä samaa työtä uudelleen.

## 2B. Olemassa oleva alusta ilman muutoksia sen omiin tiedostoihin

Tee erillinen haara puhtaaseen, itse luottamaasi paikalliseen repoon. Tarkista työtilan hakemistokuviot, CI-käynnistimet ja automaattiset deployt. Jos alusta kerää jokaisen alikansion paketin tai testit automaattisesti, käytä erillistä kloonia tai kohtaa 2C.

    APP="$HOME/git/oma-webbipelialusta"
    git -C "$APP" switch -c pilot/room-contract
    python3 control/pilot.py adopt "$APP"
    python3 control/pilot.py adopt "$APP" --apply
    git -C "$APP" status --short
    git -C "$APP" add -- engineering-pilot
    git -C "$APP" diff --cached --stat
    git -C "$APP" commit -m "Add isolated room policy pilot"
    python3 control/pilot.py --mode adopt prepare "$APP"
    JOB=korvaa_tunnisteella
    python3 control/pilot.py --mode adopt prepare "$APP" --approve "$JOB" --export

Vain uusi engineering-pilot/ lisätään. Juuren workflow't, riippuvuudet, AGENTS.md ja tuotantokoodi säilyvät. Ohjain kieltäytyy kirjoittamasta aiemman pilotin päälle. Tämä harjoitus ei testaa vielä oman pelipalvelimesi toimintaa.

Käytä kohdassa 3 aina komentoa **python3 control/pilot.py --mode adopt run** ja sen jälkeen halutut argumentit. Harjoitusvastaukseen saat polkujen etuliitteen komennolla **python3 checks/demo.py --adopt**. Haaralla toimiva kokeilu on paikallinen. GitHub-julkaisu edellyttää, että hyväksytty lähtöcommit on etärepon main. Harjoitushaaraa ei tarvitse yhdistää tuotantoprojektiin.

## 2C. Ensimmäinen oikea ominaisuus nykyisessä koodissa

Tee luotetusta template-kansiosta projektikohtainen kopio erilleen projektista. Kokeile ensin valmista toista esimerkkiä tyhjässä kohteessa.

    APP="$HOME/seat-demo"
    cp -R example-existing "$APP"
    git -C "$APP" init -b main
    git -C "$APP" add .
    git -C "$APP" commit -m "Baseline seat policy"
    python3 control/pilot.py --mode contract prepare "$APP" --task control/seat.txt
    JOB=korvaa_tunnisteella
    python3 control/pilot.py --mode contract prepare "$APP" --task control/seat.txt --approve "$JOB" --export

Oman alustan kohdalla vaihda control/contract.json. Valitse esimerkiksi jonon paikkalaskenta. Rajana on yksi itsenäinen nimetty TypeScript-funktio ilman importteja. Funktio ottaa yksinkertaisia JSON-argumentteja ja palauttaa pienen skalaariarvon. Käytä aluksi kokonaislukuja, merkkijonoja tai booleaneja. Jos alustasi on toisella kielellä, tarvitset sille oman ajurin, tyyppitarkistuksen ja tarkistuskuvan.

1. Kirjaa code, cases ja spec olemassa olevien seurattujen .ts-, .json- ja .md-tiedostojen poluiksi. Poluissa hyväksytään yksinkertaiset nimet. cases on lista olioista, joissa on args-taulukko ja expected. Lisää pohjat ensin käsin, jos niitä ei ole.
2. Aseta function ja signature täsmälleen lähteen mukaisiksi. Pidä calls tyhjänä tai salli tarkasti nimetty puhdas kutsu. Tarkista lint.cjs ennen käyttötavan laajentamista.
3. Aseta specBefore ja specAfter yhden yksikäsitteisen vaatimuksen tekstiksi. Muun speksin on pysyttävä muuttumattomana.
4. Kirjoita examples-taulukkoon vanhat, uudet ja muutama tehtävän ulkopuolelle jätetty rajatapaus. before todentaa lähtötilan ja after uuden. Sisällytä vanhat säilyvät tapaukset. requiredNew sisältää vain uusia syötteitä, joilla vastaus oikeasti muuttuu. Kerro tiketin tekstissä nämä syötteet. Kaikkien ehdotettujen tapausten täytyy löytyä taulukosta.
5. Päivitä control/seat.txt, vaihda APP oman projektin juureksi ja aja prepare uudelleen. Tarkista jokainen jaettava tiedosto. Tässä profiilissa jaetaan vain kolme nimettyä tiedostoa.

Käytä run- ja review-komennoissa valintaa **--mode contract** ennen alikomentoa. Mukautetun sopimuksen jälkeen alkuperäiset esimerkkitestit tulee ajaa muuttamattomassa template-kopiossa. Pidä omalle sopimuksellesi omat positiiviset ja negatiiviset testit.

## 3. Valitse yksi toteutustapa

### A. Harjoitus ilman mallia

Uudessa huoneprojektissa saat oikean esimerkkivastauksen näin.

    DEMO=$(mktemp -d)
    python3 checks/demo.py > "$DEMO/answer.json"
    python3 control/pilot.py run "$JOB" --answer "$DEMO/answer.json"

Odotus on kuusi projektitapausta, 2 512 ulkoista syöteriviä ja red_green=True. Ehdotukset ovat hakemistossa ~/.engineering-pilot/JOB/candidate. Projektin työpuu on koskematon. Tutki esimerkiksi seuraava ero. Diffin paluukoodi 1 tarkoittaa eroa.

    diff -u "$APP/src/domain/join.ts" "$HOME/.engineering-pilot/$JOB/candidate/src/domain/join.ts"

### B. Isolagent ja nykyinen agenttitilaus

Suositeltu ensimmäinen oikea kokeilu Apple Silicon -Macilla. Lue TURVALLISUUS.md ennen käyttöä. Asennuksen ja käyttäjäkohtaisen konfiguraation alustus tehdään kerran. Lue syntyvä konfiguraatio ennen käyttöä.

    brew install kipinasoftware/tap/isolagent
    isolagent init
    isolagent build claude-sandbox

Salli ainoastaan mallin vaatimat palvelut. Poista ylimääräiset hakemistot, integraatiot ja selaintyökalut. Käytä erillistä agenttitunnistautumista. Valitse EXCHANGE-muuttujaan täsmälleen prepare --export -komennon tulostama yksittäinen isolated-alkuinen kansio. Älä jaa sen yläkansiota.

    EXCHANGE="$HOME/.engineering-pilot/isolated-korvaa"
    (cd "$EXCHANGE" && isolagent run)

Anna agentille tehtävä ”Lue TASK.txt. Kirjoita vain sen pyytämä JSON tiedostoon answer.json nykyisessä kansiossa ja lopeta.” Sammuta istunto valmistajan ohjeiden mukaan ennen tuontia. Älä käynnistä toista istuntoa samaan kansioon.

    python3 control/pilot.py run "$JOB" --answer "$EXCHANGE/answer.json"

### C. Tilauskirjautumisella toimiva vastaanotin

Seuraa [Mac-ohjetta](MAC-PIKAOPAS.md) uuden vaihtohakemiston ja VM-vastaanottimen käynnistämiseksi. Älä käytä vastaanottimelle samaa kansiota kuin --export. Voit kokeilla yhtä etukäteen paikallisesti hyväksyttyä työtä seuraavasti.

    python3 control/pilot.py run "$JOB" --engine claude --exchange "$BRIDGE"

Valitse tarvittaessa codex. Ilman --publish-valintaa ohjain ei kirjoita GitHubiin.

## 4. GitHub Issue ja luonnos-PR

Seuraa [Mac-ohjetta](MAC-PIKAOPAS.md). Käytä vaihtoehtoisesti prepare-komennon --repo ja --issue -valintoja paikalliseen yksittäiseen hyväksyntään ja lisää vastaavaan run-komentoon --publish. Se on suora paikallinen julkaisuvalinta, joka ei käytä kommenttijonoa. Molemmat reitit vaativat Actionsin poistamista käytöstä.

Tarkista PR:n nykyinen commit ilman checkoutia. Alla PR tarkoittaa pull requestin numeroa.

    PR=13
    git -C "$APP" fetch origin "refs/pull/$PR/head"
    SHA=$(git -C "$APP" rev-parse FETCH_HEAD)
    python3 control/pilot.py review "$JOB" "$SHA"

Varmista, että GitHubissa näkyy yhä sama SHA ja main on yhä hyväksytty lähtöversio. Aja myös koko palvelun omat testit eristetyssä paikallisessa ympäristössä ennen mergeä. Paikallinen raportti ei rekisteröi GitHubin required checkiä. Uusi commit, rebase tai muokattu PR edellyttää uutta tarkistusta. Ohjain ei yhdistä eikä julkaise tuotantoon.

## 5. Keskeytys ja siivous

Alkanut työ lukitaan started-tiedostolla. Jos tekninen vika vaatii uusinnan, tarkista ensin job.json, vastaus, mahdollinen etähaara ja kustannukset. Arkistoi koko kyseisen tunnisteen hakemisto käsin muualle ja hyväksy uudestaan. Älä poista pelkkää lukkoa. Usea GitHub-kutsu ei ole yksi transaktio. Epäonnistuneen PR-luonnin jälkeen haara voi jo olla olemassa. Poista tarpeettomat vaihtokansiot ja tulokset oman säilytyskäytäntösi mukaan.

Adopt-kokeilun voi perua vaihtamalla takaisin alkuperäiseen haaraan, jos muutoksia ei ole yhdistetty. Jos ne on yhdistetty, käytä tarkistettua revert-PR:ää. Ohjain ei muuta globaaleja asetuksia eikä asenna taustapalvelua.
