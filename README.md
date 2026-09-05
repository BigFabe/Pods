# Podsi

Single-User-Podcastclient mit React-Weboberfläche, Android-App und gemeinsamem Hörfortschritt auf einem Node.js-/SQLite-Server.

**Zugriff:** Die Anwendung hat keine eigene Authentifizierung. Sie ist für ein privates Netz bzw. einen vorgeschalteten Zugriffsschutz gedacht; die bestehende Instanz wird über Tailscale erreicht. Eine gesetzte `JWT_SECRET`-Variable bietet keinen Schutz.

## Features

- RSS-Abonnements und Podcast-Charts nach Land und Kategorie
- Gemeinsame Bibliothek, „Später hören“ und Hörfortschritt
- Webplayer und Android-Wiedergabe mit Geschwindigkeitssteuerung
- Optionaler KI-Werbeschnitt vor der Veröffentlichung neuer Folgen
- Deployment über Docker Compose

## Tech Stack

### Backend
- Node.js + Express + TypeScript
- SQLite Datenbank
- RSS Feed Parser
- **Single-User Mode**: Keine Authentifizierung erforderlich

### Frontend
- React + TypeScript
- Vite
- React Router

## Installation & Entwicklung

### Voraussetzungen
- Node.js 24 LTS
- npm

### Lokale Entwicklung

#### Backend starten
```bash
cd server
npm ci
npm run dev
```

Der Backend-Server läuft auf `http://localhost:3001`

#### Frontend starten
```bash
cd client
npm ci
npm run dev
```

Das Frontend läuft auf `http://localhost:3000`

### Mit Docker deployen

```bash
# Starten
docker compose up -d

# Logs anzeigen
docker compose logs -f

# Stoppen
docker compose down
```

Die Anwendung ist dann unter `http://localhost` erreichbar.

### Umgebungsvariablen

#### Backend (.env)
```
PORT=3001
NODE_ENV=development
```

## Verwendung

1. **Podcast hinzufügen**: Klicke auf "+ Podcast" und füge die RSS Feed URL ein
   - Beispiel: `https://feeds.feedburner.com/blogspot/GJoh` (Chaosradio)
2. **Episoden hören**: Klicke auf einen Podcast, wähle eine Episode und drücke Play
3. **Fortschritt synchronisiert**: Dein Hörfortschritt wird automatisch alle 5 Sekunden gespeichert

## Automatischer KI-Werbeschnitt

Unter **Einstellungen → KI-Werbeschnitt** Transkriptions- und LLM-Endpunkt, Modelle sowie die **öffentliche Server-URL** eintragen, Podcasts auswählen und speichern. Die öffentliche URL muss auch vom Android-Gerät erreichbar sein (z. B. `https://podcasts.example.com`, ohne `/api`). Nach einem Update von der alten Werbeschnittfunktion diese URL einmal ergänzen und speichern.

Für ausgewählte Podcasts gilt:

1. Die bestehende Feed-Aktualisierung entdeckt neue Folgen: beim Start, bei manueller Aktualisierung und wie bisher stündlich. Der Werbeschnitt nutzt diese Erkennung direkt beim Import; er hat keine eigene Feed-Suche und keinen zusätzlichen Aktualisierungstimer.
2. Neu entdeckte Folgen landen ausschließlich in einer persistenten Warteschlange, noch nicht in Bibliothek, Suche, „Später hören“ oder Sync.
3. Das Audio wird **einmal** lokal gesichert. Aus genau dieser Datei entstehen Transkription und Schnitt. Auch bei „keine Werbung erkannt“ wird eine lokale Version ausgeliefert, nicht die veränderliche Original-URL.
4. Transkription erfolgt in zehnminütigen Abschnitten mit Überlappung. Das Modell muss OpenAI-kompatibles `verbose_json` mit Zeitstempeln unterstützen. Angefordert werden Segment- und Wort-Zeitstempel; vorhandene Wort-Zeitstempel werden zu kurzen Phrasen zusammengefasst, damit Werbung innerhalb eines groben Transkriptsegments separat schneidbar ist. Liefert ein Anbieter nur Segment-Zeitstempel, bleibt die Genauigkeit auf diese Grenzen beschränkt. Das LLM benötigt `/chat/completions` mit JSON-Objektausgabe. API-Keys dürfen bei lokalen Diensten leer bleiben. Für DeepInfra kann in beiden URL-Feldern `https://api.deepinfra.com/v1` stehen: Chat-Anfragen verwenden automatisch `/v1/openai/chat/completions`, Whisper `/v1/audio/transcriptions`. DeepInfra-Reasoning ist für die begrenzte JSON-Klassifikation deaktiviert; ein striktes Antwortschema verhindert das Zurückgeben der Eingabedaten, und die Ausgabe ist auf 4096 Tokens begrenzt.
5. Das LLM markiert ausschließlich vorhandene Segment-IDs. Ungültige Antworten, fehlende Zeitstempel oder mehr als 50 % markierte Werbung verhindern die Freigabe. KI-Erkennung ist trotzdem nicht fehlerfrei; die Analyse kann in den Einstellungen eingesehen werden.
6. Erst nach erfolgreicher Audio- und Laufzeitprüfung werden Folge, gekürzte Dauer, Dateigröße und angepasste Kapitel atomar veröffentlicht. Web und Android erhalten von Anfang an dieselbe Zeitachse. Feed-Updates überschreiben die gespeicherte Audioquelle nicht.

**Parallelität:** In den KI-Einstellungen lassen sich für Transkription und Werbeerkennung getrennt jeweils 1–8 parallele Worker einstellen (Standard jeweils 2). Die Limits gelten serverweit über alle Folgen und Abschnitte, nicht pro Folge. Auch Abschnitte einer einzelnen Folge können parallel laufen. Gleichzeitig aktive Folgen sind auf das größere der beiden Limits begrenzt; Downloads und Schnitte bleiben dadurch ebenfalls begrenzt. Gespeicherte Limits werden bei der nächsten Slot-Vergabe berücksichtigt; laufende Anfragen werden nicht abgebrochen.

**Fehler und Neustarts:** Bevor ein Auftrag als fehlgeschlagen wiederholbar wird, werden noch laufende Abschnitte dieses Auftrags abgewartet. Bei einem Serverneustart werden unterbrochene Aufträge fortgesetzt. Fehlgeschlagene Aufträge bleiben zurückgehalten und können unter den Einstellungen erneut gestartet werden. Dabei werden Quelle und passende Analyseschritte wiederverwendet. Entfernen eines Podcasts aus der KI-Auswahl gibt bereits zurückgehaltene Folgen nicht ungeprüft frei.

**Bestehende Folgen:** Bereits veröffentlichte Folgen werden nicht nachträglich geschnitten, damit Hörpositionen und Offline-Downloads gültig bleiben. Die manuelle Debug-Funktion führt den gesamten Ablauf einschließlich Schnitt und Dauerprüfung im Hintergrund durch und bietet die Ergebnis-MP3 zum Anhören und Herunterladen an. Sie ersetzt nicht die veröffentlichte Folge. Fenster schließen beendet keinen Auftrag.

**Speicher und Betrieb:** `ffmpeg` und `ffprobe` müssen installiert sein (im Docker-Image enthalten). Warteschlange und Ergebnisse liegen in SQLite; Arbeitsdateien unter `data/ai-work`, veröffentlichte MP3-Dateien unter `data/processed-audio`. Beim erfolgreichen Veröffentlichen werden die Arbeitsdateien entfernt. Fehlgeschlagene und Debug-Aufträge behalten ihren Cache für Wiederholungen. Wird eine Folge aus dem Feed entfernt oder ein Podcast deabonniert, werden zugehörige Aufträge und Dateien gelöscht. Das gesamte Datenverzeichnis sichern, nicht nur SQLite. Aktuelle Grenzen: 250 MiB Quelldatei, zwölf Stunden Laufzeit.

### Tests

```bash
cd server
npm test  # isolierte SQLite-Datenbank, simulierte KI-Dienste, echtes ffmpeg/ffprobe
cd ../client
npm test
npm run build
cd ../android
./gradlew assembleRelease testReleaseUnitTest
```

Details zu Befunden, Änderungen und verbleibenden Grenzen: [AUDIT.md](AUDIT.md).

Android speichert Hörfortschritt bei Netzwerkfehlern lokal und versucht den Upload erneut. Server-Deltas und verspätete Upload-Antworten dürfen neue lokale Änderungen nicht überschreiben. Deabonnieren, „Später hören“ und Zurücksetzen benötigen dagegen eine erfolgreiche Serverantwort; Fehler werden angezeigt, statt nur lokal einen Erfolg vorzutäuschen. Der Episoden-Sync verwendet mit aktuellen Servern ID-Cursor, mit älteren Servern weiterhin Offset-Seiten.

Die Tests decken u. a. Zurückhalten in Listen/Suche/Sync, atomare Veröffentlichung, Fehler/Wiederholung, Feed-Refresh, einmaligen Download, Schnittprüfung und HTTP-Range-Streaming ab. Sie ersetzen keinen Qualitätstest mit dem tatsächlich konfigurierten KI-Anbieter.

## Produktions-Deployment

### Auf eigenem Server

1. Repository klonen
2. Zugriffsschutz des Netzes/Reverse-Proxys sicherstellen und `.env` anpassen (insbesondere `MEILI_API_KEY`).
3. Docker Compose starten:
   ```bash
   docker compose up -d
   ```

### Tipps

- **HTTPS**: Verwende einen Reverse Proxy wie Traefik oder nginx mit Let's Encrypt
- **Backups**: Die SQLite Datenbank liegt in `server/data/podcast.db` bzw. im Docker Volume `podcast-data`
- **Logs**: Nutze `docker compose logs` zur Diagnose.

## API Dokumentation

### Podcasts
- `GET /api/podcasts` - Alle Podcasts abrufen
- `GET /api/podcasts/charts/options` - Verfuegbare Laender und Kategorien fuer Charts
- `GET /api/podcasts/charts` - Top-Podcast-Charts abrufen
- `POST /api/podcasts/subscribe` - Podcast hinzufügen
- `DELETE /api/podcasts/:id` - Podcast löschen
- `GET /api/podcasts/:id/episodes` - Episodes eines Podcasts
- `POST /api/podcasts/:id/refresh` - Feed aktualisieren

### Fortschritt
- `POST /api/progress/save` - Hörfortschritt speichern
- `GET /api/progress/:episodeId` - Fortschritt abrufen

## Lizenz

MIT
