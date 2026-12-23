# Fxtive Agentic Factory 0.12.0

**Ylläpitäjän jatko** · [Aktiivinen tehtävä](NEXT.md) · [Pidempi työjono](ROADMAP.md) · [Arkkitehtuurivalintojen perustelut](DECISIONS.md). Versioitujen vanhojen ohjeiden jatkoehdotukset ovat historiallisia.

**[Aloita tästä](ALOITA-0.12.md)** · [Nykyinen tehtävä](NEXT.md) · [Arkkitehtuuri](ARCHITECTURE.md)

Ylläpitäjä voi käyttää komentoja `./dev doctor`, `./dev init`, `./dev quick` ja `./dev fable` tai `./dev codex`. Koko tarkistus ajetaan komennoilla `./dev setup` ja `./dev full`. Tuotantoprojektin käyttöliittymät käynnistyvät komennoilla `./fxtive chat PROJEKTI` ja `./fxtive serve --open PROJEKTI`.

[Komentorajapinta ja toistettava laadunvarmistus](ALOITA-0.11.md) · [Vaatimusrekisteri](quality/requirements.json) · [Python-esimerkki](examples/command_client.py). Asenna ensin ohjeen testiriippuvuudet. Aja sitten `python3 release/check.py --browser --report /tmp/fxtive-quality`. Tuotantoprojektin testit toimivat itsenäisesti komennolla `./fxtive verify PROJEKTI`.

[Itsenäinen tarkistin ja suunnittelu](YDIN-0.8.md) · Käytä komentoa `./fxtive-check --plan harjoitus` vaatimusten järjestämiseen ja `./fxtive-check --strict harjoitus` toteutuksen tarkistamiseen.

[Studio-vertailu ja ajohistoria](STUDIO-0.7.md) · Kokeile paikallisesti komennolla `./fxtive studio demo rata` ja tee selaimessa avattava sivu komennolla `./fxtive studio board rata vertailu.html`. Vain erikseen valittu `studio google` käyttää Gemini API -avainta ja voi aiheuttaa erillisen maksun.

**[Aloita paikallisesta laadunvarmistuksesta](LAATU-0.6.md).** Node.js 24 riittää. Luo uuteen kansioon esimerkki komennolla `./fxtive quality-demo harjoitus` ja aja `./fxtive audit --strict harjoitus`. Aiemman game-profiilin käyttäjille uusi `./fxtive goal example` näyttää lukittavan tavoitteen.
[Ylläpitäjän jatko-ohje ja kokeilusuunnitelma](JATKO.md)

[Vertaa Fablea ja Codexia sekä kokeile yhtä luonnosta](ALOITA.md#mallin-kokeilu-ja-vaihto-060ssa).

[Suorat commitit, muistiot ja peliversiot](PIKAKEHITYS.md). Linux-paketti syntyy komennolla `python3 release/linux.py /tmp/eng-release`.

**Aloita [Go-ohjaimen Mac-ohjeesta](ALOITA.md).** Käännä lähteestä komennolla `go build -trimpath -o fxtive .` ja kokeile `./fxtive demo`. Kahden suoritinarkkitehtuurin Mac-paketti syntyy komennolla `python3 release/mac.py /tmp/eng-release`. Testaa komennolla `go test ./...`. Valinnainen ENG_FIXTURE_TSC osoittaa TypeScript 5.9.3:n lib/typescript.js-tiedostoon.

Alla on aiemman Python-ohjaimen dokumentaatio. Käytä Go-versiossa ALOITA.md:n komentoja.

## engineering-template 0.2.1

Uutta 0.2.1-versiossa on [vaatimusten vastaavuustarkistus](VAATIMUKSET.md). Ota se käyttöön valinnalla --consistency warn tai --consistency enforce. Oletus on off.

**Aloita [Mac-ohjeesta](MAC-PIKAOPAS.md).** [Projektin käyttöönotto](KAYTTOONOTTO.md) kattaa uuden ja nykyisen repon. Lue myös [turvallisuusrajat](TURVALLISUUS.md) ja [laatuohje](LAATU.md).

Yksityinen GitHub Issue → ihmisen hyväksymä komentorivi kommenttina → Macin paikallinen jono → Isolagentissa kirjautunut Claude Code tai Codex CLI → paikalliset, verkottomat Docker-testit → GitHub Draft PR. GitHub-työnkulku ei asenna GitHub Actionsia eikä käytä mallien API-avaimia. Ei maksullista varareittiä. Tilauksen lisäkulutus on estettävä erikseen palvelun hallinnassa.

| Tiedosto | Tehtävä |
| --- | --- |
| control/dispatch.py | Kommenttijono, hyväksyntä, koneen ja mallin kohdistus |
| control/guest.py | Ainoa VM:ään kopioitava ohjelma, CLI-kirjautumisen tarkistus |
| control/bridge.py | Pieni tiedostoviestikanava, määräaika ja vastausraja |
| control/doctor.py | Lukuoikeuksien, paikallisen testauksen ja VM-yhteyden esitarkistus |
| control/github.py | GitHubin rajapinta gh:n kautta, Actions-tarkistus ennen jokaista kirjoitusta |
| control/pilot.py | Git-objekteista luettu tehtävä, tiedostorajaus ja commitin tarkistus |
| control/sandbox.py | Eristetty suoritus, riippumaton vastausten vertailu Macilla |
| control/rooms.py | Pelihuoneiden vertailusääntö ja 2 512 syöteriviä |
| control/contract.json | Vaihdettava sopimus oman projektin funktiolle |
| starter/ | Uusi projekti ja dokumenttipohjat |
| example-existing/ | Pieni malliprojekti omalle sopimukselle |
| checks/ | Paikalliset testit ja Docker-integraatiotesti |

Versiossa 0.2.0 suorat API-sovittimet ja kokeellinen yksittäinen isolagent run -käynnistin on poistettu. Avaa jokaiseen käyttöjaksoon puhdas VM ja käynnistä siellä yksi vastaanotin. Se ottaa useita tehtäviä samalla kirjautumisella. Malleilla ei ole selainta, GitHub-tokenia eikä pääsyä isännän työkopioon. Isolagentin konfiguraatio jää käyttäjän tarkistettavaksi.

Valmiit profiilit koskevat yksittäisiä puhtaita TypeScript-funktioita. Laaja monimoduulinen muutos tarvitsee projektikohtaisen sopimuksen ja ajurin. Ei automaattista yhdistämistä, taustapalvelun asennusta, sovelluksen julkaisua tai isännän selainohjausta.
