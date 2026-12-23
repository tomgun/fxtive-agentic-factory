# 0001 · Puhdas päätösfunktio (hyväksytty)

Palvelimen ja selaimen on annettava sama päätös samasta tilannekuvasta.
Domain ei tunne tietokantaa, kelloa, käyttöliittymää tai verkkoa. Sovelluskerros
kutsuu domainia ja määrittelee portit. Adapterit toteuttavat portit.
Yhdistä adapterit vain käynnistysmoduulissa. Kilpailevat liittymiset tarkistetaan
uudelleen palvelimen transaktiossa. Selain tuottaa vain ennusteen.
