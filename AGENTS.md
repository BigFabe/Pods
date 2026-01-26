# AGENTS.md

This file provides guidance for agentic coding assistants working on this repository.

## Build, Lint, and Test Commands

### Frontend (client/)
```bash
npm install                    # Install dependencies
npm run dev                    # Development server on port 3000
npm run build                  # Build for production (runs tsc + vite build)
npm run preview                # Preview production build
```

### Backend (server/)
```bash
npm install                    # Install dependencies
npm run dev                    # Development with hot-reload (tsx watch)
npm run build                  # Compile TypeScript to dist/
npm start                      # Run production build
```

### Docker
```bash
docker-compose up -d           # Start both services
docker-compose down            # Stop services
```

### Notes
- **No test framework** is configured in this project
- **No linting/formatting tools** are present (no ESLint, Prettier)
- TypeScript compilation (`tsc`) serves as the main type check
- When making changes, run `npm run build` in both client/ and server/ to verify type correctness
- native Android App in android/
- after changing the android app, recompile it with gradle

## Code Style Guidelines

### General
- **No comments** unless explicitly requested
- Use TypeScript with strict mode (already enabled in tsconfig.json)
- Follow existing code patterns in the codebase

### Imports
- Library imports first, then relative imports
- Use absolute paths for client/src imports: `import X from '../../services/api'`
- Group imports: React/hooks first, then services/contexts/utils

```typescript
// Correct
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { podcastsApi } from '../../services/api';

// Avoid
import { useState, useEffect, useNavigate } from 'react';
import { podcastsApi } from '../../services/api';
```

### TypeScript
- Define interfaces for component props
- Use explicit types for function parameters and returns
- Leverage TypeScript's strict mode features (noUnusedLocals, noUnusedParameters)

### React Components
- Functional components with hooks only (no class components)
- Use `memo` HOC for components that re-render frequently (e.g., EpisodeRow)
- Destructure props in function signature

```typescript
interface Props {
    episode: Episode;
    onPlay: (episode: Episode) => void;
}

const Component = memo(function Component({ episode, onPlay }: Props) {
    // ...
});
```

### Context Pattern
- Create multiple contexts for granular subscriptions to prevent unnecessary re-renders
- Export individual hooks for each context (e.g., usePlayerState, usePlayerTime, usePlayerControls)
- Keep frequently-changing values separate from stable values

### Backend (Express + SQLite)
- Use Express Router for route definitions
- Type Request and Response from 'express'
- Use `try/catch` for synchronous operations, `.catch()` for promises
- Error response format: `{ error: "message" }` with appropriate status codes

```typescript
router.get('/endpoint', (req: Request, res: Response) => {
    try {
        const data = dbAll('SELECT * FROM table');
        res.json(data);
    } catch (error) {
        console.error('Error message:', error);
        res.status(500).json({ error: 'Failed to fetch data' });
    }
});
```

### Database (SQLite)
- Use better-sqlite3 helpers: `dbRun`, `dbGet`, `dbAll`
- Use parameterized queries with `?` placeholders
- Handle NULL values explicitly (use `|| null` for optional fields)
- Use transactions (`db.transaction`) for batch operations

### Naming Conventions
- **Variables/functions**: camelCase (`currentTime`, `handleClick`)
- **Components**: PascalCase (`EpisodeRow`, `HomePage`)
- **Interfaces/Types**: PascalCase (`EpisodeRowProps`, `Episode`)
- **Constants**: UPPER_SNAKE_CASE (rare, mostly API_BASE_URL)
- **DB tables/columns**: snake_case (`feed_url`, `current_time`)

### Error Handling
- Frontend: Use try/catch with user-friendly error messages
- Backend: Log with `console.error`, return `{ error: "message" }`
- Always validate required request body fields

### File Organization
- `client/src/components/` - Group by feature (Library, Player, Discover, Navbar, Settings)
- `client/src/pages/` - Route-level components
- `client/src/contexts/` - React contexts with custom hooks
- `client/src/services/` - API clients and utilities
- `server/src/routes/` - Express routers
- `server/src/services/` - Business logic (feed parsing, refresh)
- `server/src/db/` - Database operations

### API Response Format
Success: Direct JSON response
Error: `{ error: "Human-readable error message" }`

### CSS/Styling
- Use className prop with BEM-style naming (e.g., `episode-row`, `episode-title`)
- Inline styles sparingly, primarily for dynamic values
- Theme classes for dark/light mode (handled by ThemeContext)

### Async Operations
- Frontend: Use async/await with try/catch, or .catch() on promises
- Backend: Use async/await for RSS parsing promises
- Avoid mixing callbacks with promises

### Performance
- Memoize expensive computations with `useMemo`
- Wrap callback functions with `useCallback` when passed to child components
- Use `memo` HOC for components receiving frequently-changing props
- Batch database operations using transactions

### Media Session API
- Implement Media Session handlers for background playback support
- Update position state regularly (every 1 second in PlayerContext)
- Support play, pause, seek, seekto, seekbackward, seekforward, stop actions
