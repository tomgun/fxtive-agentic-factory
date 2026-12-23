# Vaatimukset ja hyväksymistestit

Automaattisesti tuotettu. Päivitä lähdemäärittely ja tarkista esimerkit.

[Speksi](../docs/specs/rooms.md) · [Toteutus](../src/domain/join.ts) · [Testit](../tests/requirements.generated.test.mjs)

## ROOM-RETURN.1

1. Mukana oleva tunnus saa päätöksen `duplicate` myös lukitussa tai täydessä huoneessa.

Syöte ja odotettu tulos

```json
{"expected":"duplicate","input":{"capacity":2,"locked":false,"player":"a","players":["a"]}}
```

## ROOM-RETURN.2

1. Mukana oleva tunnus saa päätöksen `duplicate` myös lukitussa tai täydessä huoneessa.

Syöte ja odotettu tulos

```json
{"expected":"duplicate","input":{"capacity":1,"locked":false,"player":"a","players":["a"]}}
```

## ROOM-RETURN.3

1. Mukana oleva tunnus saa päätöksen `duplicate` myös lukitussa tai täydessä huoneessa.

Syöte ja odotettu tulos

```json
{"expected":"duplicate","input":{"capacity":1,"locked":true,"player":"a","players":["a"]}}
```

## ROOM-LOCK.1

2. Uudelle pelaajalle lukitus palauttaa `locked` ennen kapasiteetin tarkistusta.

Syöte ja odotettu tulos

```json
{"expected":"locked","input":{"capacity":1,"locked":true,"player":"b","players":["a"]}}
```

## ROOM-FULL.1

3. Täysi huone palauttaa `full`. Muuten päätös on `join`.

Syöte ja odotettu tulos

```json
{"expected":"full","input":{"capacity":1,"locked":false,"player":"b","players":["a"]}}
```

## ROOM-JOIN.1

3. Täysi huone palauttaa `full`. Muuten päätös on `join`.

Syöte ja odotettu tulos

```json
{"expected":"join","input":{"capacity":2,"locked":false,"player":"b","players":["a"]}}
```
