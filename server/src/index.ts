import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import path from 'path';
import { initDatabase } from './db/database';
import podcastRoutes from './routes/podcasts';
import progressRoutes from './routes/progress';
import searchRoutes from './routes/search';
import settingsRoutes from './routes/settings';
import statsRoutes from './routes/stats';
import { scheduleEpisodeSearchBootstrap } from './services/episodeSearch';
import { startAutoRefresh } from './services/podcastRefresher';
import { startAiAdWorker } from './services/aiAdJobs';
import { logError, logInfo } from './services/serverLogger';

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

app.disable('etag');
app.disable('x-powered-by');

// Middleware
app.use(cors());
app.use(express.json());
app.use((req, res, next) => {
    if (!req.path.startsWith('/api/')) {
        next();
        return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
        const rawContentLength = res.getHeader('content-length');
        const responseBytes = typeof rawContentLength === 'number'
            ? rawContentLength
            : typeof rawContentLength === 'string'
                ? Number(rawContentLength)
                : null;

        logInfo('http_request', {
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs: Math.round(durationMs * 10) / 10,
            responseBytes: Number.isFinite(responseBytes ?? NaN) ? responseBytes : null,
        });
    });

    next();
});

// Routes
app.use('/api/podcasts', podcastRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/stats', statsRoutes);

// Health check
app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
});

if (process.env.NODE_ENV === 'production') {
    const staticDir = path.resolve(__dirname, '../public');
    const indexFilePath = path.join(staticDir, 'index.html');

    app.get(['/service-worker.js', '/sw.js', '/registerSW.js', '/manifest.webmanifest'], (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.status(410).end();
    });

    app.use(express.static(staticDir, {
        etag: false,
        lastModified: false,
        setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html')) {
                res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
                res.setHeader('Pragma', 'no-cache');
                res.setHeader('Expires', '0');
                return;
            }

            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return;
            }

            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
    }));

    app.get('/{*splat}', (req, res, next) => {
        if (req.path === '/api' || req.path.startsWith('/api/')) {
            next();
            return;
        }

        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexFilePath);
    });
}

// Initialize database and start server
try {
    initDatabase();

    const server = app.listen(PORT, '0.0.0.0', () => {
        logInfo('server_started', {
            port: PORT,
            nodeEnv: process.env.NODE_ENV || 'development',
            listenAddress: '0.0.0.0',
        });

        scheduleEpisodeSearchBootstrap();

        // Recover durable AI jobs before discovering new episodes.
        startAiAdWorker();
        startAutoRefresh();
    });
    server.timeout = 600_000;
    server.keepAliveTimeout = 65_000;
} catch (error) {
    logError('server_init_failed', error);
    process.exit(1);
}
