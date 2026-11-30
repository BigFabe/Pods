# Podsi

Selbst gehosteter Single-User-Podcastclient: Node.js-/SQLite-Server, React-Weboberfläche und native Android-App mit gemeinsamem Hörfortschritt.

> **Keine Authentifizierung.** Podsi ist für ein privates Netz gedacht (z. B. Tailscale/VPN) oder hinter einem Reverse Proxy mit eigenem Zugriffsschutz. Nicht ungeschützt ins Internet stellen.

## Features

- RSS-Abonnements, OPML-Import und Podcast-Charts nach Land und Kategorie
- Bibliothek, „Später hören“, „Weiterhören“ und Volltextsuche (Meilisearch)
- Hörfortschritt synchron zwischen Web und Android, inkl. Offline-Puffer auf Android
- Webplayer und Android-Wiedergabe mit Geschwindigkeitssteuerung und Lockscreen-Controls
- Optionaler KI-Werbeschnitt neuer Folgen
- Hörstatistiken

## Installation

### Docker (empfohlen)

Für jeden Release wird ein Image nach `ghcr.io/bigfabe/podsi` veröffentlicht (`latest`, `X.Y`, `X.Y.Z`).

```yaml
# docker-compose.yml
services:
  app:
    image: ghcr.io/bigfabe/podsi:latest
    depends_on: [meilisearch]
    ports:
      - "3001:3001"
    environment:
      - MEILI_HOST=http://meilisearch:7700
      - MEILI_API_KEY=${MEILI_API_KEY}
    volumes:
      - podcast-data:/app/data
    restart: unless-stopped

  meilisearch:
    image: getmeili/meilisearch:v1.13
    environment:
      - MEILI_MASTER_KEY=${MEILI_API_KEY}
      - MEILI_NO_ANALYTICS=true
    volumes:
      - meili-data:/meili_data
    restart: unless-stopped

volumes:
  podcast-data:
  meili-data:
```

```bash
cp .env.example .env   # MEILI_API_KEY setzen
docker compose up -d
```

Die Weboberfläche ist dann unter `http://<host>:3001` erreichbar. Alternativ baut das mitgelieferte [`docker-compose.yml`](docker-compose.yml) das Image lokal aus dem Quellcode.

### Android

Die signierte APK (`pods-vX.Y.Z.apk`) liegt an jedem [GitHub Release](https://github.com/BigFabe/Pods/releases). Beim ersten Start die Server-URL eintragen.

### Konfiguration

| Variable | Standard | Beschreibung |
|---|---|---|
| `PORT` | `3001` | HTTP-Port des Servers |
| `MEILI_HOST` | `http://127.0.0.1:7700` | URL der Meilisearch-Instanz |
| `MEILI_API_KEY` | – | Gemeinsamer Meilisearch-Key (App und Meilisearch) |
| `MEILI_INDEX_EPISODES` | `episodes` | Indexname für die Episodensuche |
| `PODCAST_DB_PATH` | `/app/data/podcast.db` (Docker) | Pfad der SQLite-Datenbank |

**Backups:** Das gesamte Datenverzeichnis (`/app/data` bzw. Volume `podcast-data`) sichern – nicht nur die SQLite-Datei, dort liegen auch die geschnittenen Audiodateien.

## KI-Werbeschnitt (optional)

Unter **Einstellungen → KI-Werbeschnitt** Transkriptions- und LLM-Endpunkt (OpenAI-kompatibel), Modelle, die **öffentliche Server-URL** (vom Android-Gerät erreichbar, ohne `/api`) und die gewünschten Podcasts eintragen. Für DeepInfra kann in beiden URL-Feldern `https://api.deepinfra.com/v1` stehen.

Ablauf für neue Folgen ausgewählter Podcasts:

1. Neue Folgen werden beim regulären Feed-Refresh erkannt und zunächst zurückgehalten – sie erscheinen noch nicht in Bibliothek, Suche oder Sync.
2. Das Audio wird einmal lokal gespeichert, in Abschnitten transkribiert (`verbose_json` mit Zeitstempeln) und vom LLM auf Werbesegmente geprüft.
3. Nach erfolgreichem Schnitt und Laufzeitprüfung wird die Folge mit gekürzter Dauer und angepassten Kapiteln veröffentlicht. Web und Android sehen von Anfang an dieselbe Zeitachse.

Ungültige LLM-Antworten oder mehr als 50 % markierte Werbung verhindern die Freigabe. Fehlgeschlagene Aufträge lassen sich in den Einstellungen erneut starten; nach einem Neustart werden unterbrochene Aufträge fortgesetzt. Transkription und Erkennung haben getrennt einstellbare Parallelität (1–8, Standard 2). Bereits veröffentlichte Folgen werden nicht nachträglich geschnitten; die Debug-Funktion erzeugt eine Vorschau-MP3, ohne die Folge zu ersetzen.

Voraussetzungen: `ffmpeg`/`ffprobe` (im Docker-Image enthalten). Grenzen: 250 MiB Quelldatei, 12 Stunden Laufzeit.

## Entwicklung

Voraussetzung: Node.js 24.

```bash
# Backend (http://localhost:3001)
cd server && npm ci && npm run dev

# Frontend (http://localhost:3000, proxied /api zum Backend)
cd client && npm ci && npm run dev

# Android
cd android && ./gradlew assembleDebug
```

### Tests

```bash
cd server && npm test                 # benötigt ffmpeg/ffprobe
cd client && npm test && npm run build
cd android && ./gradlew testReleaseUnitTest
```

Die API-Routen liegen in [`server/src/routes/`](server/src/routes/).

## Releases

Ein Tag `vX.Y.Z` (per `git push origin vX.Y.Z` oder „Draft a new release“ auf GitHub) startet [`.github/workflows/release.yml`](.github/workflows/release.yml). Der Workflow veröffentlicht das Docker-Image (amd64) auf GHCR und hängt die signierte APK samt SHA-256 an den Release.

## Lizenz

MIT
