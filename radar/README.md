# Positionsradar

Eigenständiges Radar für öffentliche Bybit-Perpetual-Marktdaten. Node.js 24+ genügt.

```sh
node radar.mjs
```

Danach ist die Ansicht lokal unter `http://127.0.0.1:3000/radar` erreichbar. Bei einer Umgebung mit Systemproxy kann Node 24 mit `NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1` gestartet werden. `RADAR_DEMO=1` aktiviert ausdrücklich markierte, simulierte Daten. Die App startet keine Streaming-Prozesse.

Das Radar vergleicht Orderbuch-Snapshots für BTC, ETH und SOL gegen USDT. Es erkennt besonders große Limitorder-Zonen, steigende oder sinkende offene Mengen und Paare, die auf eine mögliche Verschiebung hindeuten. Für BTC werden Preiszonen zu 2 USDT, für ETH zu 0,20 USDT und für SOL zu 0,02 USDT zusammengefasst. Für Änderungen gilt ein Mindestgegenwert von 15.000 USDT und eine Mindeständerung von 20 % relativ zur früheren Menge. Randbereiche des vergleichsweise schmalen Orderbuchausschnitts werden ausgeklammert.

Ringabstand bedeutet absolute Entfernung zum Marktpreis in Prozent. Kauforders erscheinen links, Verkauforders rechts. Der Winkel dient der visuellen Trennung. Open Interest ist marktweit und wird als relative Veränderung für denselben Vergleichszeitraum angezeigt. Während des Aufwärmens zeigt die Oberfläche die tatsächlich verfügbare Vergleichsdauer. Die Historie beginnt mit dem Prozessstart.
