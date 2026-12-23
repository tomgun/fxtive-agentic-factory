# Paikallinen Mac-työnkulku · engineering-template 0.2.1

Aloita yhdellä Apple Silicon -Macilla ja erillisellä yksityisellä harjoitusrepolla. Ohjain, GitHub CLI ja Docker Desktop ovat Macilla. **Vain mallia kutsuva ohjelma on Isolagentin Linux-VM:ssä.** Testit ajetaan erillisissä paikallisissa verkkoyhteydettömissä konteissa, jotta toteuttaja ei hallitse tarkistinta. Kumpikaan ei tarvitse GitHub Actions -runneria tai henkilökohtaista selainta. Mallipäättely tapahtuu tilauksesi palvelussa. Tarkista lähdekoodin käsittelyluvat ennen oikeaa työtä.

## 1. Estä maksullinen lisäkäyttö ensin

1. Luo tyhjä yksityinen GitHub-repo harjoitusta varten. Avaa sen Settings → Actions → General → Actions permissions, valitse **Disable actions** ja tallenna jo ennen ensimmäistä pushia. Älä poista nykyisen tuotantorepon Actionsia sokkona. Tämä voi pysäyttää deployn, Pagesin ja pakolliset tarkistukset. Käytä silloin erillistä yksityistä pilottirepoa.
2. Aseta laskutettavan tilin Billing → Budgets and alerts -kohdassa Actionsille nollan dollarin budjetti, jos käyttöliittymä sallii sen, ja valitse **Stop usage when budget limit is reached**. Tarkista kohdistus ja aiemmat kulut. Hälytys yksin ei pysäytä käyttöä. Älä luota pelkkään budjettiin. Tarkista myös webhookit, Copilot-agentit, automaattiset PR-arvostelut ja muut CI-palvelut. Ohjain ei voi estää niiden maksuja.
3. Claude Teamissa pyydä omistajaa tarkistamaan Organization settings → Usage. Pidä Usage credits / Extra usage ja automaattitäydennys poissa tältä käyttäjältä. Käytä Claude Codeen Team-tilin claude.ai-kirjautumista.
4. ChatGPT Businessissa (entinen Team) tarkista tavallinen käyttökiintiön sisältävä paikka ja työtilan käyttörajat. Estä maksullisten lisäkrediittien käyttö tälle käyttäjälle ja automaattiostot. Pelkkä automaattiostojen esto ei estä jo hankittujen krediittien kulumista. Älä käytä pelkillä krediiteillä laskutettavaa paikkaa tähän kokeiluun.
5. Jos et voi vahvistaa lisäkulutuksen estoa, pysy paikallisessa harjoitusajossa. Ohjain tarkistaa CLI-kirjautumistavan, ei valittua työtilaa, sopimusta, laskua tai tilauskiintiön saldoa.

## 2. Valmistele Mac

Pura paketti ja avaa kaksi terminaalia engineering-template-kansiossa. Pidä kansio **erillään kohdereposta**. Tarvitset Python 3.11+, Gitin, gh:n, Node 24:n, paikallisen Docker Desktopin ja Isolagentin. Käytä erillistä macOS-käyttäjää ilman omia selaintilejä, etäohjausta, avainnippuja tai henkilökohtaisia tiedostoja. Tarkista TURVALLISUUS.md ennen käyttöä.

    python3 -m unittest discover -s checks
    node --test starter/tests/rooms.test.mjs
    docker build -t room-check:1 control
    python3 checks/integration.py

Odotat 42 Python-testiä, kolmea Node-testiä ja lopuksi Docker smoke test passed. Älä jatka, jos Docker-testi ei mene läpi. Kuva rakennetaan kerran verkon avulla. Varsinaiset tehtäväkontit käyttävät paikallista image ID:tä ja valintoja --pull=never ja --network=none.

Käytä GitHubissa vain tähän yksityiseen repoon rajattua tunnistautumista. Ohjain tarvitsee Administration read -oikeuden Actions-asetuksen lukemiseen sekä Contents write ja Pull requests write luonnos-PR:ään. Issues write mahdollistaa myös paikallisesta kysymyksestä ilmoittamisen. Älä välitä GH_TOKENia VM:ään. Avaa VM eri terminaalista ilman avaimia. Huolehdi myös Gitin push-tunnistautumisesta.

Aseta omat arvot Macin ohjausterminaaliin. Tässä esimerkissä APP on uusi, vielä olematon hakemisto ja REPO valmiiksi luotu tyhjä GitHub-repo. Tarkista seuraavan kyselyn vastaus ennen pushia. Jatka vain kun se on **false**.

    REPO=oma-tunnus/pilot-demo
    APP="$HOME/pilot-demo"
    MACHINE=mini
    BRIDGE="$HOME/pilot-mini-session1"
    OWNER=$(gh api user --jq .login)
    gh api "repos/$REPO/actions/permissions" --jq .enabled

Uuden projektin synteettinen lähtöversio syntyy näin. Jos repo on jo olemassa, siirry suoraan seuraavaan kappaleeseen.

    python3 control/pilot.py new "$APP"
    git -C "$APP" init -b main
    git -C "$APP" add .
    git -C "$APP" commit -m "Initial room policy"
    git -C "$APP" remote add origin "https://github.com/$REPO.git"
    git -C "$APP" push -u origin main
    gh issue create --repo "$REPO" --title "Pelaaja voi palata huoneeseen" --body-file control/task.txt

Nykyisen alustan kohdalla lue KAYTTOONOTTO.md, erityisesti 2B ja 2C. Lisää doctor-, plan- ja watch-komentoihin kaikissa sama --mode adopt tai --mode contract. Käytä contract-profiilin omaa tikettitekstiä. Etärepon mainin ja paikallisen HEADin pitää vastata toisiaan. Ohjain ei päivitä checkoutia automaattisesti. Kukin esimerkkisopimus kuvaa yhtä käyttäytymismuutosta. Seuraavaa erilaista muutosta varten tee sille uusi sopimus. Älä oleta, että yleinen tiketti on automaattisesti tuettu.

## 3. Avaa yksi puhdas Isolagent-istunto

Ohjausterminaalissa luo uusi, vain tätä istuntoa varten tarkoitettu hakemisto. Se sisältää ainoastaan guest.py:n.

    python3 control/dispatch.py exchange "$BRIDGE"
    python3 control/doctor.py "$APP" "$REPO"

Asenna Isolagent ennen doctor-komentoa, jos se puuttuu. Isolagentin perusasennus toisessa puhtaassa Mac-terminaalissa on seuraava. Tarkista oman versiosi ohje sekä luotu konfiguraatio ennen buildia.

    brew install kipinasoftware/tap/isolagent
    isolagent init
    isolagent build claude-sandbox

Käytä vieraskuvaa, jossa on ei-root-käyttäjä, Python 3 ja valitsemasi virallinen CLI. Claude-kuvan Codex-tukea ei oleteta. Jos Codex puuttuu, lisää virallinen Linuxin Codex CLI omaan vieraskuvaan rakennusvaiheessa valmistajan asennusohjeen mukaan. Varmista sen versio ja arkkitehtuuri. Jos asennuksesi sallii vain Claude Coden, aloita pelkällä claudella. Älä avaa GitHubia, kotihakemistoa, Docker-socketia, selainta tai yleistä verkkoa VM:lle. Salli vain tilauskirjautumisen ja mallin tarvitsemat yhteydet. Älä määritä avainvälitystä mallipalveluun. Käytä omia erillisiä CLI-profiileja ilman integraatioita, proxy-tunnuksia, koukkuja tai laajennuksia.

    BRIDGE="$HOME/pilot-mini-session1"
    (cd "$BRIDGE" && isolagent run)

**Seuraavat komennot kuuluvat vieraan Linux-kuoreen jaetun kansion juuressa.** Jos Isolagent avaa Claude Coden, sen !-tila suorittaa shell-komennon suoraan. Esimerkiksi !python3 -I guest.py claude --check. Pitkäkestoiselle vastaanottimelle käytä mieluiten vieraan normaalia shell-istuntoa tai kuvan luotettua käynnistyskomentoa. Älä pyydä keskustelevaa agenttia hallitsemaan vastaanotinta. Isolagentin versio- ja kuvakohtaista käynnistysasetusta ei asenneta tällä paketilla.

    claude auth login
    claude auth status
    codex login --device-auth
    codex login status

Kirjaudu vain haluamiisi palveluihin ja varmista työtila. Hyväksy laitteen kirjautuminen itse erillisessä luotetussa selaimessa. Älä jaa selainta agentille, kopioi isännän auth.jsonia tai liitä salasanoja tai kertakoodeja agenttikeskusteluun. Jos laitekirjautuminen on estetty, tarkista organisaation käytäntö. Älä vaihda API-avaimeen.

    python3 -I guest.py claude codex --check
    python3 -I guest.py claude codex

Yhden CLI:n tapauksessa jätä toinen nimi pois molemmista komennoista. Vastaanotin tarkistaa Linuxin ja käyttäjätason, kirjautumisen sekä tavallisimmat avainmuuttujat. Nämä eivät todista VM-eristystä. Vastaanotin odottaa tehtäviä, kunnes pysäytät sen. Se ei käynnistä selainta eikä hae tehtäviä GitHubista.

## 4. Varmista yhteys ja aloita jono

Palaa **Macin ohjausterminaaliin**. Esitarkistus lukee asetuksia ja ajaa paikallisen lähtötason. Smoke lähettää yhden synteettisen viestin valitulle mallille. Se käyttää tilauskiintiötä. Näin erotat kirjautumis- ja CLI-ongelmat sovelluksen virheistä.

    python3 control/doctor.py "$APP" "$REPO" --exchange "$BRIDGE" --engine claude
    python3 control/dispatch.py smoke "$BRIDGE" claude

Codexia kokeiltaessa korvaa claude sanalla codex. Vastauksen pitää olla Round trip OK. Jos CLI ei tue valittuja rajoituksia, päivitä se tai käytä toista tuettua CLI:tä. Ei automaattista vaihtoa mallista toiseen.

Valitse Issue-numero ja luo hyväksyntä. Tämä komento vain lukee tietoja.

    ISSUE=1
    python3 control/dispatch.py plan "$APP" "$REPO" "$MACHINE" "$ISSUE" claude

Lue tiketti, lähtöcommit ja jaettavat tiedostot. Jos hyväksyt myös luonnos-PR:n avaamisen, kopioi tulostunut **/pilot**-rivi sellaisenaan tiketin uudeksi kommentiksi omalla GitHub-tunnuksellasi. Älä muokkaa vanhaa kommenttia. Voit tehdä hyväksynnän MacBookilta, vaikka toteutus tapahtuu minillä. Käytä samaa ohjainversiota, kohdecommitia, sopimusta ja kohdekoneen nimeä. Paikallinen polku voi erota.

Käynnistä kuuntelu minillä. Tämän voi tehdä myös ennen kommentin lisäämistä. Ensimmäinen käsky odottaa yhtä hyväksyntää ja päättyy käsittelyn jälkeen.

    python3 control/dispatch.py watch "$APP" "$REPO" "$MACHINE" "$BRIDGE" --owner "$OWNER" --engines claude --limit 1

Jos molemmat CLI:t on käynnistetty, käytä --engines claude codex. Vaihda --limit 1 enintään arvoon 5. --once tarkistaa jonon kerran ja käsittelee enintään yhden tehtävän. Muuten tarkistusväli on 120 sekuntia. Seuranta lukee 50 uusinta repokommenttia. Hyväksyntä vaaditaan avoimen issuen viimeiseksi kommentiksi. Yli 100 kommentin tikettiä ei käsitellä. Jonossa ei käytetä mallia ennen hyväksyntää. Estä Macin nukahtaminen tarvittaessa ajamalla watch-komento etuliitteellä caffeinate -i.

Yksi kone ja vastaanotin per yksilöllinen nimi, esimerkiksi mini, book1 ja book2. Pidä kullakin oma vaihtokansio ja yksi kuuntelija. Käytä eri laitteilla eri hyväksyntöjä. Paikallinen lukitus ei ole hajautettu lukko. Älä anna kahdelle koneelle samaa nimeä. Jos sekä Claude että Codex ovat käynnissä, älä käynnistä eri vastaanottimia saman hakemiston sisään.

## 5. Tulos ja pysäytys

Hyväksynnän tunniste sitoo tehtävän, kohderepon, lähtöcommitin, ohjainversion, profiilin, koneen ja CLI:n. Uudesta kommentista tai tehtävän muutoksesta seuraa pysäytys tarkistuksessa. Peru kirjoittamalla uusi kommentti ja tarvittaessa pysäytä myös molemmat prosessit. Jo alkanutta mallikutsua tai GitHub-kirjoitusta ei voi perua varmasti kommentilla.

Tulokset jäävät Macille hakemistoon ~/.engineering-pilot/TUNNISTE/. Jos malli kysyy, ohjain ilmoittaa GitHubissa kysymyksen sijainnin. Lue question.json, täydennä tiketin kuvausta ja aja plan uudelleen. Agenttitekstiä ei lähetetä automaattisesti GitHub-kommentteihin. Virhe pysäyttää jonon. Sama työ ei käynnisty uudelleen automaattisesti. Tarkista started, response.json, verified.json, pr.txt ja mahdollinen jo syntynyt etähaara. Säilytä työn kansio myös PR:n tarkistukseen. Paikallisen uusinnan ohje on KAYTTOONOTTO.md:n lopussa. Jonouusinta vaatii lisäksi uuden hyväksyntäkommentin.

Tarkista luonnos-PR:n sisältö ja SHA ennen yhdistämistä KAYTTOONOTTO.md:n kohdassa 4 kuvatulla tavalla. Tarkistus ei rekisteröi GitHubin required checkiä. GitHub-asetuksen luku ja kirjoitus ovat eri pyyntöjä. Älä vaihda Actions-asetusta ajon aikana. Jos jokin muu integraatio reagoi kommentteihin, pusheihin tai PR:iin, tarkista sen laskutus erikseen.

Pysäytä molemmat terminaalit Ctrl-C:llä ja sulje VM Isolagentin ohjeella. Jos guest.py kaatuu tai jää aktiivinen pyyntö, aloita seuraava istunto puhtaalla uudella vaihtokansiolla. Älä aja aiemman jaetun kansion ohjelmaa isännällä. Pidä eri projektien istunnot erillään.

## Lähteet

- [Isolagent](https://isolagent.dev/)
- [Claude Code CLI](https://code.claude.com/docs/en/cli-reference) ja [tilauskäyttö](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
- [Codexin kirjautuminen](https://developers.openai.com/codex/auth/) ja [ei-interaktiivinen ajo](https://developers.openai.com/codex/noninteractive/)
- [GitHub Actions -asetukset](https://docs.github.com/en/rest/actions/permissions) ja [budjetit](https://docs.github.com/en/billing/concepts/budgets-and-alerts)
