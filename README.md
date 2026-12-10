# Live Chart Studio

Serverbasierte Streaming-Regie für BTC/USDT. Node.js rendert dieselbe Szene für die Admin-Vorschau und FFmpeg. YouTube erhält 1280 × 720, TikTok 720 × 1280. Für die Sendung kann das Admin-Fenster geschlossen werden.

## Lokal starten

Voraussetzungen sind Node.js 22+, FFmpeg mit libx264 und die Schrift DejaVu Sans.

```sh
npm ci
MARKET_MODE=demo npm start
```

Die Regie ist unter http://127.0.0.1:3000/admin erreichbar. Im Demomodus sind Kurse und Orderbuch simuliert. Ohne MARKET_MODE nutzt der Bot öffentliche Bybit-Daten, analysiert die letzten abgeschlossenen Ein-Minuten-Kerzen anhand von SMA 5 und SMA 20 und zeigt den relativen Abstand. Die Heatmap zeigt die aktuelle Orderbuchtiefe. Bybit-Liquidationen ab 10.000 USDT Gegenwert lösen einen Effekt mit mindestens acht Sekunden Abstand aus.

## Serverbetrieb

- `YOUTUBE_RTMP_URL` und `TIKTOK_RTMP_URL` sind die vollständigen RTMP(S)-Ingest-URLs einschließlich Stream-Key. Sie werden ausschließlich über die Serverumgebung gesetzt. TikTok benötigt einen LIVE-Zugang mit RTMP. Je nach YouTube-Studio-Konfiguration muss der Empfang einmalig bestätigt oder automatischer Start aktiviert werden.
- `ADMIN_PASSWORD` schützt die Regie per HTTP Basic Auth mit Benutzername `admin`. Für Internetzugriff über einen TLS-Reverse-Proxy betreiben. Der Standard-Host ist `127.0.0.1`, der Standard-Port `3000`.
- `CONTROL_STATE_FILE` kann auf ein dauerhaftes, beschreibbares Volume zeigen. Die App merkt sich die Einstellungen und den Startzustand. Für 24/7-Betrieb den Prozess unter einem Dienstmanager mit automatischem Neustart betreiben. FFmpeg versucht unterbrochene Ziele im Abstand von fünf Sekunden erneut.
- Hintergrundmusik und Effektsounds werden direkt aus Sinustönen erzeugt. Es werden keine fremden Audiodateien verwendet.

## Follow- und Abo-Ereignisse

Ein Event-Provider oder Adapter kann mit `EVENT_TOKEN` Ereignisse einspeisen. Live-Integrationen mit den Plattformkonten sind noch offen. Der Provider muss die jeweiligen Ereignisse tatsächlich liefern.

```sh
curl -X POST http://127.0.0.1:3000/api/events \
  -H "Authorization: Bearer $EVENT_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"id":"provider:123","kind":"follow","name":"Beispiel"}'
```

Zulässige Typen sind `follow` und `abo`. Die Event-ID soll den Provider enthalten und für Wiederholungen identisch sein. Deduplizierung erfolgt zehn Minuten lang im Arbeitsspeicher.

Der Demomodus sperrt ausgehende Streams standardmäßig. Für lokale RTMP-Tests kann die Sperre mit `ALLOW_DEMO_STREAM=1` aufgehoben werden. Die Szene bleibt als Demo gekennzeichnet.
