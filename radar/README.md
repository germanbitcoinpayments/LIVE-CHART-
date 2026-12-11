# Positionsradar

Eigenständiges Radar für öffentliche Bybit-Perpetual-Marktdaten. Node.js 24+ genügt.

```sh
node radar.mjs
```

Danach ist die Ansicht lokal unter `http://127.0.0.1:3000/radar` erreichbar. Bei einer Umgebung mit Systemproxy kann Node 24 mit `NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1` gestartet werden. `RADAR_DEMO=1` aktiviert ausdrücklich markierte, simulierte Daten. Die App startet keine Streaming-Prozesse.

Das Radar vergleicht Orderbuch-Snapshots für BTC, ETH und SOL gegen USDT. Es erkennt besonders große Limitorder-Zonen, steigende oder sinkende offene Mengen und Paare, die auf eine mögliche Verschiebung hindeuten. Für BTC werden Preiszonen zu 2 USDT, für ETH zu 0,20 USDT und für SOL zu 0,02 USDT zusammengefasst. Für Änderungen gilt ein Mindestgegenwert von 15.000 USDT und eine Mindeständerung von 20 % relativ zur früheren Menge. Randbereiche des vergleichsweise schmalen Orderbuchausschnitts werden ausgeklammert.

Ringabstand bedeutet absolute Entfernung zum Marktpreis in Prozent. Kauforders erscheinen links, Verkauforders rechts. Der Winkel dient der visuellen Trennung. Open Interest ist marktweit und wird als relative Veränderung für denselben Vergleichszeitraum angezeigt. Während des Aufwärmens zeigt die Oberfläche die tatsächlich verfügbare Vergleichsdauer. Die Historie beginnt mit dem Prozessstart.

## Trade-Flow und Warnungen

Öffentliche Bybit-Trades werden alle fünf Sekunden nach Trade-ID dedupliziert. Seitenzuordnung basiert auf der aggressiven Seite des Trades. Fehlt die Überlappung zwischen zwei Abfragen, beginnt die bestätigte Abdeckung neu. Teilfenster werden sichtbar markiert. CVD (aggressiver Kaufumsatz minus Verkaufsumsatz), Volumen, VWAP (Umsatz geteilt durch gehandelte Menge), Nettoflussanteil (CVD geteilt durch Volumen), Preisänderung und Open Interest werden serverseitig berechnet.

- **Große Liquiditätszone** ab 250.000 USDT sichtbarem Limitordervolumen je Zone.
- **Großer Einzeltrade** ab 250.000 USDT. **Volumensprung** ab 2× vorherigem gleich langen Fenster und 50.000 USDT absolut.
- **Preis–CVD-Divergenz / Gleichlauf** bei mindestens 20 Trades, 0,08 % Preisänderung und 12 % absolutem Nettoflussanteil. Die Vorzeichen bestimmen Divergenz und Gleichlauf.
- **Open Interest** warnt ab einer absoluten relativen Änderung von 0,30 % im vollen Vergleichsfenster.

Die Heatmap zeigt gespeicherte Orderbuch-Snapshots rund um den aktuellen Preis. Helligkeit entspricht der relativen Zonenmenge. Preis und CVD im Flow-Chart haben separate Skalen. Die Warnungen beschreiben beobachtete Kombinationen im Zeitfenster.

Der Seitenalarm bewertet die letzten 15 Sekunden separat. Er setzt mindestens 25 Trades, mindestens 72 % Anteil einer Seite und mindestens das 2,5-Fache des Umsatztempos der vorangehenden Minute voraus. Der aggressive Umsatz der dominanten Seite muss zusätzlich mindestens 750.000 USDT bei BTC, 350.000 USDT bei ETH oder 150.000 USDT bei SOL betragen. Der Alarm benötigt lückenlose Handelsdaten für beide Abschnitte und einen aktuellen Feed.
