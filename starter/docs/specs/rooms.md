# ROOM-1 · Liittymispäätös

Luotettu sovelluskerros tarkistaa tunnistautumisen, oikeudet ja syötteet ennen päätöstä.
Huoneen kapasiteetti on kokonaisluku 1–64. Pelaajat ovat yksilöllisiä, kirjainkoon
huomioivia merkkijonotunnuksia. Pelaajamäärä ei ylitä kapasiteettia.

1. Mukana oleva tunnus saa päätöksen `duplicate` myös lukitussa tai täydessä huoneessa.
2. Uudelle pelaajalle lukitus palauttaa `locked` ennen kapasiteetin tarkistusta.
3. Täysi huone palauttaa `full`. Muuten päätös on `join`.

Päätös ei muuta huonetta. Aikavaativuus enintään O(n), lisätila O(1).
Palvelin vastaa atomisesta paikan varaamisesta. Tämä funktio ei varaa paikkaa.
