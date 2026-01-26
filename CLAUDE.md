# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Cloud-synchronized podcast player with React frontend and Express backend. Single-user mode (no authentication required in practice).

## Development Commands

### Backend (server/)
```bash
npm install              # Install dependencies
npm run dev              # Development with hot-reload (tsx watch)
npm run build            # Compile TypeScript to dist/
npm start                # Run production build
```

### Frontend (client/)
```bash
npm install              # Install dependencies
npm run dev              # Dev server on port 3000
npm run build            # Production build to dist/
npm run preview          # Preview production build
```

### Docker
```bash
docker-compose up -d     # Start both services
docker-compose down      # Stop services
```

### Android
- native Android App in android/
- after changing the android app, recompile it with gradle

## Architecture

### Tech Stack
- **Frontend:** React 18 + TypeScript + Vite + PWA (vite-plugin-pwa)
- **Backend:** Express + TypeScript + better-sqlite3
- **Auth:** JWT tokens with bcrypt (present but not actively used)

### Key Directories
```
client/src/
  components/     # UI components by feature (Auth, Library, Player, Discover, Navbar, Settings)
  contexts/       # PlayerContext, AuthContext, ThemeContext
  pages/          # HomePage, PodcastPage, AddPodcastPage, RecentsPage, ContinueListeningPage, ListenLaterPage
  services/api.ts # Axios client with podcastsApi and progressApi namespaces
  utils/          # opmlParser.ts for OPML import

server/src/
  routes/         # Express routers (podcasts.ts, progress.ts, auth.ts)
  services/       # feedParser.ts (RSS), podcastRefresher.ts (hourly refresh)
  db/database.ts  # SQLite schema and CRUD helpers (dbRun, dbGet, dbAll)
```

### Database Schema (SQLite)
- `podcasts`: id, feed_url (unique), title, description, image_url, author, last_updated
- `episodes`: id, podcast_id (FK), guid (unique per podcast), title, description, audio_url, image_url, duration, pub_date
- `progress`: id, episode_id (FK, unique), current_time, duration, completed, last_updated
- `listen_later`: id, episode_id (FK, unique), added_at

### API Endpoints
**Podcasts:**
- `GET /api/podcasts` - List all podcasts
- `POST /api/podcasts/subscribe` - Subscribe to podcast (body: `{ feedUrl }`)
- `GET /api/podcasts/:id` - Get single podcast
- `DELETE /api/podcasts/:id` - Unsubscribe
- `GET /api/podcasts/:id/episodes` - Get episodes with progress
- `POST /api/podcasts/:id/refresh` - Refresh single feed
- `POST /api/podcasts/refresh-all` - Refresh all feeds
- `GET /api/podcasts/recent?limit=20` - Recent episodes across all podcasts
- `GET /api/podcasts/continue-listening?limit=10` - In-progress episodes

**Listen Later:**
- `GET /api/podcasts/listen-later?limit=20` - Get listen later list
- `POST /api/podcasts/listen-later/:episodeId` - Add to listen later
- `DELETE /api/podcasts/listen-later/:episodeId` - Remove from listen later
- `GET /api/podcasts/listen-later/:episodeId/status` - Check if in list

**Progress:**
- `POST /api/progress/save` - Save progress (body: `{ episodeId, currentTime, duration, completed }`)
- `GET /api/progress/:episodeId` - Get episode progress

### Frontend Patterns
- PlayerContext auto-saves progress every 5 seconds and marks episodes completed at 95%
- Media Session API for lock screen controls and background playback
- ThemeContext handles light/dark mode switching
- Vite proxies `/api/*` to backend in development
- PWA with Workbox caching: NetworkFirst for API, CacheFirst for audio/images

### Backend Patterns
- Sync SQLite operations with better-sqlite3 (dbRun, dbGet, dbAll helpers)
- RSS parsing with rss-parser including iTunes duration fields
- Auto-refresh service runs hourly on startup
- Error responses use `{ error: "message" }` format

## Environment Variables

### Server (.env)
- `PORT` - Server port (default: 3001)
- `JWT_SECRET` - Secret for JWT signing
- `NODE_ENV` - Environment (development/production)

### Data Storage
- SQLite database: `server/data/podcast.db`
- Docker volume: `podcast-data`
