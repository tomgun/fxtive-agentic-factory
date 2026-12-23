# Mitä rajataan ja kuka tarkistaa

| Osapuoli | Pääsy | Rajoitus |
| --- | --- | --- |
| Suunnittelija | Valitut aineistot, tarvittaessa erillinen tutkimus-VM | Ei henkilökohtaista selainprofiilia, kirjautumisia, synkronointia tai isännän etäohjausta |
| Isolagent | Yksi vaihtohakemisto ja välttämätön malliyhteys | VM:n asetukset ja sallittujen osoitteiden lista ovat käyttäjän vastuulla |
| Mallipalvelu | Nimetyt tekstit ja kysymys | Pilvessä tapahtuva päättely, tilauskirjautuminen |
| Testiajo | Vain ehdotettu lähdetiedosto ja tarkistuksen tarvitsemat resurssit | Paikalliset kertakäyttökontit, vain loopback, ei selainta, ei Git-tunnuksia |
| Ohjain | Luku kohderepoon, omat tulokset, pyydettäessä gh | Luotettu isäntäprosessi ilman agentin komentotulkkia |
| Julkaisija | Ihminen | Tarkistaa diffiin sidotun tuloksen, CI:n ja tuotantoriskin |

## Ennen ensimmäistä oikeaa työtä

- Käytä tavallista erillistä macOS-tiliä. Älä anna Accessibility-, Automation-, Screen Recording- tai Full Disk Access -oikeuksia. Ei selaimen CDP-porttia, selainlaajennusta, MCP-siltaa, SSH-agenttia, Docker-socketia, jaettua leikepöytää tai kotihakemiston jakoa työntekijälle.
- Tarkista Isolagentin ajantasainen käyttöohje ja generoitu konfiguraatio. Vain yksi kyseistä istuntoa varten luotu vaihtokansio saa olla projektijakona. Ota pois GitHub-, pilvi-, rekisteri- ja muut tarpeettomat tunnukset sekä pääsy lähiverkkoon ja isäntään. Älä hyväksy mallin pyytämää verkon laajennusta kesken työn. Sallitun palvelun kautta voi edelleen lähettää tietoa. Isolagent voi säilyttää kirjautumisia ja historiaa istuntojen välillä. Eristä käyttäjät ja projektit.
- Kokeile ensin synteettisellä tiedolla. Luo vaaraton satunnaismerkkinen testitiedosto jaetun kansion viereen ja varmista vieraasta, ettei sen polkua tai sisältöä voi lukea. Tarkista mountit, estetty verkkopyyntö example.orgiin, lokit ja ettei selainta voi ohjata. Älä käytä testiin oikeita salaisuuksia. Jos jokin raja ei pidä, keskeytä.
- Tarkista myös jaettavien Git-tiedostojen ja tiketin sisältö. Ohjain ei automaattisesti tunnista henkilötietoja tai avaimia. Tuloksia säilytetään paikallisesti, kunnes poistat ne. Älä julkaise niitä automaattisesti.
- Käytä luotettua paikallista Docker Desktopia. Tarkista levykuva ja kiinnitä peruskuvan digest sekä TypeScript-paketin eheys ennen pitkäaikaista käyttöä. Mukana on versiotagit. Ohjain valitsee yhden paikallisen image ID:n ajon ajaksi. Älä anna agentille pääsyä levykuvien rakentamiseen. Kontin omat resurssirajat eivät suojaa koko isäntää levytilan loppumiselta. Valvo myös jaetun kansion kokoa ja VM:n sammumista.
- GitHub-kirjoituksiin käytä rajattua erillistä tunnusta yhteen yksityiseen repoon. Administration read tarvitaan Actions-asetuksen lukemiseen. Issues read tai kysymysilmoitusten vuoksi write, Contents ja Pull requests write julkaistaessa. Ei hallinnan kirjoitus-, workflow- tai sääntöjen ohitusoikeuksia. Estä suorat pushit mainiin, tarkista paikalliset tulokset ja poista vanhat hyväksynnät koodin muuttuessa. Yksin työskennellessä erillinen pakollinen ihmisarvio voi vaatia toisen henkilön. Tarkista omat GitHub-oikeutesi ja sääntöjen saatavuus.
- Tarkista kaikki push- ja pull_request-käynnistimet ennen --publish-valintaa. Myös luonnos-PR ja haaran luonti voivat käynnistää ne. Älä anna epäluotetulle koodille salaisuuksia tai käytä pull_request_target-ajossa ehdotuksen koodia. Ei julkisen repon ulkopuolisia töitä Macisi pysyvälle runnerille.

## Mitä tämä ei todista

Eristys rajoittaa toimivaltaa. Syntaksitarkastus ei ole hiekkalaatikko. Testattava ohjelma voi päätellä testisyötteitä, kovakoodata tuloksia tai käyttäytyä eri tavalla tuotannossa. Odotetut vastaukset verrataan isännällä eikä agentin ilmoittamaan tilaan luoteta. Testiaineiston ulkopuolista toimintaa, liiketoimintavaatimuksen oikeellisuutta, suorituskykyä tai virheetöntä eristystä ei voida todistaa tällä paketilla. Luotettu Mac-käyttäjä voi muuttaa ohjainta. Suojaa se erillisellä käyttäjällä ja versionhallinnalla.

## Lähteet

- [Isolagent](https://isolagent.dev/)
- [Dockerin verkkorajoitus](https://docs.docker.com/engine/network/drivers/none/)
- [Kontin oikeudet](https://docs.docker.com/engine/containers/run/)
- [GitHubin haarasuojaus](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
