# 🎧 Podsi

Ein moderner, serverseitiger Podcast-Client mit Cloud-Synchronisation. Perfekt für die Nutzung auf mehreren Geräten, inklusive Smartphones.

## Features

- ✅ **Podcast-Verwaltung**: Abonniere Podcasts per RSS Feed
- ✅ **Podcast-Charts**: Entdecke Top-Podcasts nach Land und Kategorie
- ✅ **Cloud-Sync**: Alle Daten (Podcasts, Hörfortschritt) werden serverseitig gespeichert
- ✅ **Einfach**: Keine Benutzerverwaltung oder Passwörter - einfach starten und loslegen
- ✅ **Moderne Benutzeroberfläche**: Dunkles Theme mit vibranten Akzenten und Glassmorphismus
- ✅ **Audio-Player**: Vollwertiger Player mit Geschwindigkeitssteuerung und automatischem Fortschritts-Speichern
- ✅ **Docker-Deployment**: Einfaches Deployment mit Docker Compose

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
- Node.js 20 oder höher
- npm

### Lokale Entwicklung

#### Backend starten
```bash
cd server
npm install
npm run dev
```

Der Backend-Server läuft auf `http://localhost:3001`

#### Frontend starten
```bash
cd client
npm install
npm run dev
```

Das Frontend läuft auf `http://localhost:3000`

### Mit Docker deployen

```bash
# JWT Secret setzen (optional, wird sonst automatisch generiert)
export JWT_SECRET=dein-geheimes-secret

# Starten
docker-compose up -d

# Logs anzeigen
docker-compose logs -f

# Stoppen
docker-compose down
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

## Produktions-Deployment

### Auf eigenem Server

1. Repository klonen
2. `.env` Dateien anpassen (besonders `JWT_SECRET` ändern!)
3. Docker Compose starten:
   ```bash
   docker-compose up -d
   ```

### Tipps

- **HTTPS**: Verwende einen Reverse Proxy wie Traefik oder nginx mit Let's Encrypt
- **Backups**: Die SQLite Datenbank liegt in `server/data/podcast.db` bzw. im Docker Volume `podcast-data`
- **Logs**: Nutze `docker-compose logs` um Fehler zu debuggen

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

## Entwickelt mit

- ❤️ und modernem TypeScript
- 🎨 Inspiriert von zeitgemäßen Podcast-Apps
- 🚀 Optimiert für Performance und User Experience
# Pods
