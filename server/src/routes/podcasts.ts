import { Router, Request, Response } from 'express';
import db, { dbRun, dbGet, dbAll, dbInsertEpisodesBatch } from '../db/database';
import { boundedInteger, positiveIdParam } from '../services/requestValidation';
import { parsePodcastFeed } from '../services/feedParser';
import { discardAiAdJob } from '../services/aiAdJobs';
import { refreshAllPodcasts, refreshPodcastById } from '../services/podcastRefresher';
import {
    getProcessedSyncMutation,
    ListenLaterMutationAck,
    recordEpisodeDeletion,
    recordListenLaterDeletion,
    recordPodcastDeletion,
    storeProcessedSyncMutation,
} from '../services/syncState';
import { openLiveSyncStream, publishLiveSyncMutation } from '../services/liveSyncEvents';
import { deleteEpisodesByIds, upsertEpisodesByPodcastId } from '../services/episodeSearch';
import { getArtwork } from '../services/artworkProxy';
import { getMemoryUsageSnapshot, logError, logInfo } from '../services/serverLogger';
import { AI_AD_SKIPPING_SETTINGS_KEY, getAiAdSkippingSettings, normalizeAiAdSkippingSettings } from '../services/aiAdSettings';

const router = Router();
router.param('episodeId', positiveIdParam);
router.param('podcastId', positiveIdParam);

const IS_AD_FREE_EXPR = `CASE WHEN EXISTS (
    SELECT 1 FROM ai_ad_jobs j 
    WHERE (j.episode_id = e.id OR (j.podcast_id = e.podcast_id AND j.guid = e.guid))
      AND j.kind = 'publish' AND j.status = 'published'
) OR e.audio_url LIKE '%/api/settings/ai-ad-skipping/audio/%' THEN 1 ELSE 0 END AS is_ad_free`;

type ItunesPodcastResult = {
    collectionName?: string;
    artistName?: string;
    feedUrl?: string;
    artworkUrl600?: string;
    artworkUrl100?: string;
};

type ChartOption = {
    value: string;
    label: string;
};

type ItunesChartEntry = {
    'im:name'?: { label?: string };
    'im:artist'?: { label?: string } | string;
    'im:image'?: Array<{ label?: string }>;
    summary?: { label?: string };
    id?: {
        attributes?: {
            'im:id'?: string;
        };
    };
    category?: {
        attributes?: {
            label?: string;
        };
    };
};

type ItunesChartsResponse = {
    feed?: {
        entry?: ItunesChartEntry[] | ItunesChartEntry;
    };
};

type ItunesLookupResult = {
    trackId?: number;
    collectionName?: string;
    artistName?: string;
    description?: string;
    feedUrl?: string;
    artworkUrl600?: string;
    artworkUrl100?: string;
};

const CHART_COUNTRIES: ChartOption[] = [
    { value: 'de', label: 'Deutschland' },
    { value: 'at', label: 'Oesterreich' },
    { value: 'ch', label: 'Schweiz' },
    { value: 'us', label: 'United States' },
    { value: 'gb', label: 'United Kingdom' },
    { value: 'ie', label: 'Ireland' },
    { value: 'fr', label: 'France' },
    { value: 'es', label: 'Spain' },
    { value: 'it', label: 'Italy' },
    { value: 'nl', label: 'Netherlands' },
    { value: 'se', label: 'Sweden' },
    { value: 'no', label: 'Norway' },
    { value: 'dk', label: 'Denmark' },
    { value: 'fi', label: 'Finland' },
    { value: 'pl', label: 'Poland' },
    { value: 'pt', label: 'Portugal' },
    { value: 'ca', label: 'Canada' },
    { value: 'au', label: 'Australia' },
    { value: 'nz', label: 'New Zealand' },
    { value: 'jp', label: 'Japan' },
    { value: 'br', label: 'Brazil' },
    { value: 'mx', label: 'Mexico' }
];

const CHART_CATEGORIES: ChartOption[] = [
    { value: 'all', label: 'Alle Kategorien' },
    { value: '1301', label: 'Kunst' },
    { value: '1321', label: 'Wirtschaft' },
    { value: '1303', label: 'Comedy' },
    { value: '1304', label: 'Bildung' },
    { value: '1305', label: 'Kinder und Familie' },
    { value: '1512', label: 'Health and Fitness' },
    { value: '1309', label: 'TV und Film' },
    { value: '1310', label: 'Musik' },
    { value: '1489', label: 'Nachrichten' },
    { value: '1314', label: 'Religion und Spiritualitaet' },
    { value: '1315', label: 'Wissenschaft' },
    { value: '1324', label: 'Gesellschaft und Kultur' },
    { value: '1545', label: 'Sport' },
    { value: '1487', label: 'Geschichte' },
    { value: '1518', label: 'Freizeit' },
    { value: '1519', label: 'Regierung' },
    { value: '1488', label: 'Wahre Kriminalfaelle' },
    { value: '1318', label: 'Technologie' }
];

const CHARTS_CACHE_TTL_MS = 30 * 60 * 1000;

const chartsCache = new Map<string, { createdAt: number; payload: unknown }>();

const EPOCH_SYNC_START = '1970-01-01T00:00:00.000Z';

function normalizeFeedUrl(value: string): string {
    const trimmedValue = value.trim();

    try {
        const url = new URL(trimmedValue);

        // A trailing slash may select a different feed; only normalize URL syntax.
        url.hash = '';

        return url.toString();
    } catch {
        return trimmedValue;
    }
}

function getChartImage(images: Array<{ label?: string }> | undefined): string | null {
    if (!images || images.length === 0) {
        return null;
    }

    const bestImage = images[images.length - 1];
    return bestImage?.label || images[0]?.label || null;
}

function getChartArtistName(artist: ItunesChartEntry['im:artist']): string {
    if (!artist) {
        return '';
    }

    return typeof artist === 'string' ? artist : artist.label || '';
}

type SubscribedPodcastLookup = {
    exact: Map<string, number>;
    normalized: Map<string, number>;
};

function buildSubscribedPodcastLookup(): SubscribedPodcastLookup {
    const rows = dbAll('SELECT id, feed_url FROM podcasts') as Array<{ id: number; feed_url?: string | null }>;
    const exact = new Map<string, number>();
    const normalized = new Map<string, number>();

    for (const row of rows) {
        if (typeof row.feed_url !== 'string') {
            continue;
        }

        const feedUrl = row.feed_url.trim();
        if (!feedUrl) {
            continue;
        }

        exact.set(feedUrl, row.id);
        normalized.set(normalizeFeedUrl(feedUrl), row.id);
    }

    return { exact, normalized };
}

function getSubscribedPodcastId(feedUrl: string | null | undefined, lookup: SubscribedPodcastLookup): number | null {
    if (!feedUrl) {
        return null;
    }

    const trimmedFeedUrl = feedUrl.trim();
    if (!trimmedFeedUrl) {
        return null;
    }

    return lookup.exact.get(trimmedFeedUrl) ?? lookup.normalized.get(normalizeFeedUrl(trimmedFeedUrl)) ?? null;
}

router.get('/artwork', async (req: Request, res: Response) => {
    const sourceUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const preferredSize = Number(req.query.size) || 320;

    if (!sourceUrl) {
        res.status(400).json({ error: 'Artwork URL is required' });
        return;
    }

    try {
        const artwork = await getArtwork(sourceUrl, preferredSize);
        const etag = `"${artwork.cacheKey}"`;

        if (req.headers['if-none-match'] === etag) {
            res.status(304).end();
            return;
        }

        res.setHeader('Content-Type', artwork.contentType);
        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000, immutable');
        res.setHeader('Content-Length', artwork.buffer.length.toString());
        res.setHeader('X-Pods-Artwork-Cache', artwork.cacheHit ? 'HIT' : 'MISS');
        res.end(artwork.buffer);
    } catch (error) {
        logError('artwork_proxy_failed', error, {
            size: preferredSize,
            urlHost: (() => {
                try {
                    return new URL(sourceUrl).hostname;
                } catch {
                    return null;
                }
            })(),
        });

        res.status(502).json({ error: 'Failed to fetch artwork' });
    }
});

// Get all podcasts
router.get('/', (_req: Request, res: Response) => {
    try {
        const podcasts = dbAll(`
            SELECT p.*,
                   COALESCE(e.episode_count, 0) AS episode_count,
                   e.latest_episode_pub_date
            FROM podcasts p
            LEFT JOIN (
                SELECT podcast_id, COUNT(*) AS episode_count, MAX(pub_date) AS latest_episode_pub_date
                FROM episodes
                GROUP BY podcast_id
            ) e ON e.podcast_id = p.id
            ORDER BY p.last_updated DESC
        `);
        res.json(podcasts);
    } catch (error) {
        console.error('Error fetching podcasts:', error);
        res.status(500).json({ error: 'Failed to fetch podcasts' });
    }
});

// Get recent episodes from all podcasts
router.get('/recent', (req: Request, res: Response) => {
    try {
        const offset = boundedInteger(req.query.offset, 0, Number.MAX_SAFE_INTEGER, 0);
        const safeLimit = boundedInteger(req.query.limit, 50, 500);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed,
                   ll.added_at as listen_later_added,
                   ${IS_AD_FREE_EXPR}
            FROM episodes e
            JOIN podcasts p ON e.podcast_id = p.id
            LEFT JOIN progress prog ON e.id = prog.episode_id
            LEFT JOIN listen_later ll ON e.id = ll.episode_id
            ORDER BY e.pub_date DESC, e.id DESC
            LIMIT ?
            OFFSET ?
        `, [safeLimit, offset]);
        res.json(episodes);
    } catch (error) {
        console.error('Error fetching recent episodes:', error);
        res.status(500).json({ error: 'Failed to fetch recent episodes' });
    }
});

// Get episodes that are in progress (started but not completed)
router.get('/continue-listening', (req: Request, res: Response) => {
    try {
        const safeLimit = boundedInteger(req.query.limit, 10, 50);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed,
                   ${IS_AD_FREE_EXPR}
            FROM episodes e
            JOIN podcasts p ON e.podcast_id = p.id
            JOIN progress prog ON e.id = prog.episode_id
            WHERE prog.current_time > 0 AND (prog.completed = 0 OR prog.completed IS NULL)
            ORDER BY prog.last_updated DESC
            LIMIT ?
        `, [safeLimit]);
        res.json(episodes);
    } catch (error) {
        console.error('Error fetching continue listening episodes:', error);
        res.status(500).json({ error: 'Failed to fetch continue listening episodes' });
    }
});

// Get completed episodes (Fertig gehört)
router.get('/completed', (req: Request, res: Response) => {
    try {
        const safeLimit = boundedInteger(req.query.limit, 20, 100);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed,
                   ${IS_AD_FREE_EXPR}
            FROM episodes e
            JOIN podcasts p ON e.podcast_id = p.id
            JOIN progress prog ON e.id = prog.episode_id
            WHERE prog.completed = 1
            ORDER BY prog.last_updated DESC
            LIMIT ?
        `, [safeLimit]);
        res.json(episodes);
    } catch (error) {
        console.error('Error fetching completed episodes:', error);
        res.status(500).json({ error: 'Failed to fetch completed episodes' });
    }
});

// Full sync endpoint - get all data in one request (for initial sync or recovery)
router.get('/sync/full', (req: Request, res: Response) => {
    try {
        const startedAt = Date.now();
        const memoryBefore = getMemoryUsageSnapshot();
        const snapshotTimestamp = new Date(Date.now() - 1).toISOString();
        const podcasts = dbAll('SELECT * FROM podcasts ORDER BY last_updated DESC');

        const episodes = dbAll(`
            SELECT e.*, p.current_time, p.duration as progress_duration, p.completed
            FROM episodes e
            LEFT JOIN progress p ON e.id = p.episode_id
            ORDER BY e.pub_date DESC
        `);

        const progress = dbAll('SELECT * FROM progress');

        const listenLater = dbAll(`
            SELECT ll.episode_id, ll.added_at, e.podcast_id
            FROM listen_later ll
            JOIN episodes e ON ll.episode_id = e.id
            LEFT JOIN progress prog ON ll.episode_id = prog.episode_id
            WHERE COALESCE(prog.completed, 0) = 0
        `);

        logInfo('sync_full_summary', {
            route: req.path,
            since: null,
            snapshotTimestamp,
            podcasts: podcasts.length,
            episodes: episodes.length,
            progress: progress.length,
            listenLater: listenLater.length,
            durationMs: Date.now() - startedAt,
            memoryBefore,
            memoryAfter: getMemoryUsageSnapshot(),
        });

        res.json({
            podcasts,
            episodes,
            progress,
            listenLater,
            serverTimestamp: snapshotTimestamp
        });
    } catch (error) {
        logError('sync_full_failed', error, {
            route: req.path,
        });
        res.status(500).json({ error: 'Failed to sync' });
    }
});

// Delta sync endpoint - get only changes since last sync
router.get('/sync', (req: Request, res: Response) => {
    try {
        const startedAt = Date.now();
        const memoryBefore = getMemoryUsageSnapshot();
        const since = req.query.since as string;
        const until = req.query.until as string | undefined;
        const episodeLimitRaw = Number(req.query.episodeLimit);
        const episodeOffsetRaw = Number(req.query.episodeOffset);
        const usesKeyset = req.query.episodeAfterId !== undefined;
        const episodeAfterId = usesKeyset ? Number(req.query.episodeAfterId) : 0;
        if (!Number.isSafeInteger(episodeAfterId) || episodeAfterId < 0) {
            return res.status(400).json({ error: 'Invalid episode cursor' });
        }

        const episodeLimit = Number.isFinite(episodeLimitRaw)
            ? Math.min(Math.max(Math.trunc(episodeLimitRaw), 1), 2000)
            : 500;
        const episodeOffset = Number.isFinite(episodeOffsetRaw)
            ? Math.max(Math.trunc(episodeOffsetRaw), 0)
            : 0;
        const isFirstEpisodePage = usesKeyset ? episodeAfterId === 0 : episodeOffset === 0;
        if (!isFirstEpisodePage && !until) {
            return res.status(400).json({ error: 'Missing until cursor for paged sync request' });
        }

        const sinceDate = since || EPOCH_SYNC_START;
        // Exclude the current millisecond: a subsequent write must be strictly newer than this cursor.
        const snapshotTimestamp = until || new Date(Date.now() - 1).toISOString();
        if (!Number.isFinite(Date.parse(sinceDate)) || !Number.isFinite(Date.parse(snapshotTimestamp))) {
            return res.status(400).json({ error: 'Invalid sync timestamp' });
        }

        // Hold a fixed upper bound across all pages so later writes are picked up by the next sync.
        const modifiedPodcasts = isFirstEpisodePage
            ? dbAll(
                `SELECT *
                 FROM podcasts
                 WHERE julianday(last_updated) > julianday(?)
                   AND julianday(last_updated) <= julianday(?)
                 ORDER BY julianday(last_updated), id`,
                [sinceDate, snapshotTimestamp]
            )
            : [];

        const deletedPodcasts = isFirstEpisodePage
            ? dbAll(
                `SELECT podcast_id as id, deleted_at
                 FROM deleted_podcasts
                 WHERE julianday(deleted_at) > julianday(?)
                   AND julianday(deleted_at) <= julianday(?)
                 ORDER BY julianday(deleted_at), podcast_id`,
                [sinceDate, snapshotTimestamp]
            )
            : [];

        const episodeCountRow = dbGet(
            `SELECT COUNT(*) as count
             FROM episodes
             WHERE julianday(updated_at) > julianday(?)
               AND julianday(updated_at) <= julianday(?)`,
            [sinceDate, snapshotTimestamp]
        ) as { count: number } | undefined;
        const totalModifiedEpisodes = Number(episodeCountRow?.count ?? 0);

        const episodeRows = dbAll(`
            SELECT e.*, p.current_time, p.duration as progress_duration, p.completed
            FROM episodes e
            LEFT JOIN progress p ON e.id = p.episode_id
            WHERE julianday(e.updated_at) > julianday(?)
              AND julianday(e.updated_at) <= julianday(?)
              AND e.id > ?
            ORDER BY ${usesKeyset ? 'e.id' : 'julianday(e.updated_at), e.id'}
            LIMIT ? OFFSET ?
        `, [sinceDate, snapshotTimestamp, episodeAfterId, usesKeyset ? episodeLimit + 1 : episodeLimit, usesKeyset ? 0 : episodeOffset]);
        const modifiedEpisodes = episodeRows.slice(0, episodeLimit);

        const deletedEpisodes = isFirstEpisodePage
            ? dbAll(
                `SELECT episode_id as id, podcast_id, deleted_at
                 FROM deleted_episodes
                 WHERE julianday(deleted_at) > julianday(?)
                   AND julianday(deleted_at) <= julianday(?)
                 ORDER BY julianday(deleted_at), episode_id`,
                [sinceDate, snapshotTimestamp]
            )
            : [];

        const hasMoreEpisodes = usesKeyset ? episodeRows.length > episodeLimit : episodeOffset + modifiedEpisodes.length < totalModifiedEpisodes;
        const nextOffset = hasMoreEpisodes ? episodeOffset + modifiedEpisodes.length : null;
        const nextAfterId = hasMoreEpisodes ? modifiedEpisodes[modifiedEpisodes.length - 1]?.id ?? null : null;

        const modifiedProgress = isFirstEpisodePage
            ? dbAll(
                `SELECT *
                 FROM progress
                 WHERE julianday(last_updated) > julianday(?)
                   AND julianday(last_updated) <= julianday(?)
                 ORDER BY julianday(last_updated), episode_id`,
                [sinceDate, snapshotTimestamp]
            )
            : [];

        const deletedProgress = isFirstEpisodePage
            ? dbAll(
                `SELECT dp.episode_id, dp.deleted_at
                 FROM deleted_progress dp
                 LEFT JOIN progress p ON p.episode_id = dp.episode_id
                 WHERE julianday(dp.deleted_at) > julianday(?)
                   AND julianday(dp.deleted_at) <= julianday(?)
                   AND (
                       p.episode_id IS NULL
                       OR julianday(p.last_updated) <= julianday(dp.deleted_at)
                   )
                 ORDER BY julianday(dp.deleted_at), dp.episode_id`,
                [sinceDate, snapshotTimestamp]
            )
            : [];

        const modifiedListenLater = isFirstEpisodePage
            ? dbAll(`
                SELECT ll.episode_id, ll.added_at, e.podcast_id
                FROM listen_later ll
                JOIN episodes e ON ll.episode_id = e.id
                LEFT JOIN progress prog ON ll.episode_id = prog.episode_id
                WHERE julianday(ll.added_at) > julianday(?)
                  AND julianday(ll.added_at) <= julianday(?)
                  AND COALESCE(prog.completed, 0) = 0
                ORDER BY julianday(ll.added_at), ll.episode_id
            `, [sinceDate, snapshotTimestamp])
            : [];

        const deletedListenLater = isFirstEpisodePage
            ? dbAll(
                `SELECT dll.episode_id, dll.deleted_at
                 FROM deleted_listen_later dll
                 LEFT JOIN listen_later ll ON ll.episode_id = dll.episode_id
                 WHERE julianday(dll.deleted_at) > julianday(?)
                   AND julianday(dll.deleted_at) <= julianday(?)
                   AND (
                       ll.episode_id IS NULL
                       OR julianday(ll.added_at) <= julianday(dll.deleted_at)
                   )
                 ORDER BY julianday(dll.deleted_at), dll.episode_id`,
                [sinceDate, snapshotTimestamp]
            )
            : [];

        logInfo('sync_delta_summary', {
            route: req.path,
            since: sinceDate,
            snapshotTimestamp,
            episodeLimit,
            episodeOffset,
            isFirstEpisodePage,
            podcastsModified: modifiedPodcasts.length,
            podcastsDeleted: deletedPodcasts.length,
            episodesModified: modifiedEpisodes.length,
            episodesDeleted: deletedEpisodes.length,
            episodesTotalModified: totalModifiedEpisodes,
            progressModified: modifiedProgress.length,
            progressDeleted: deletedProgress.length,
            listenLaterModified: modifiedListenLater.length,
            listenLaterDeleted: deletedListenLater.length,
            hasMoreEpisodes,
            nextOffset,
            durationMs: Date.now() - startedAt,
            memoryBefore,
            memoryAfter: getMemoryUsageSnapshot(),
        });

        res.json({
            podcasts: { modified: modifiedPodcasts, deleted: deletedPodcasts },
            episodes: {
                modified: modifiedEpisodes,
                deleted: deletedEpisodes,
                hasMore: hasMoreEpisodes,
                nextOffset,
                nextAfterId,
                totalModified: totalModifiedEpisodes,
                limit: episodeLimit,
                offset: episodeOffset
            },
            progress: { modified: modifiedProgress, deleted: deletedProgress },
            listenLater: { modified: modifiedListenLater, deleted: deletedListenLater },
            serverTimestamp: snapshotTimestamp
        });
    } catch (error) {
        logError('sync_delta_failed', error, {
            route: req.path,
            since: typeof req.query.since === 'string' ? req.query.since : null,
            until: typeof req.query.until === 'string' ? req.query.until : null,
        });
        res.status(500).json({ error: 'Failed to sync' });
    }
});

router.get('/sync/mutations', (req: Request, res: Response) => {
    try {
        const startedAt = Date.now();
        const memoryBefore = getMemoryUsageSnapshot();
        const since = req.query.since as string;
        const sinceDate = since || EPOCH_SYNC_START;
        const until = req.query.until as string | undefined;
        const limitRaw = Number(req.query.limit);
        const offsetRaw = Number(req.query.offset);

        const limit = Number.isFinite(limitRaw)
            ? Math.min(Math.max(Math.trunc(limitRaw), 1), 1000)
            : 250;
        const offset = Number.isFinite(offsetRaw)
            ? Math.max(Math.trunc(offsetRaw), 0)
            : 0;
        const isFirstPage = offset === 0;
        if (!isFirstPage && !until) {
            return res.status(400).json({ error: 'Missing until cursor for paged mutation sync request' });
        }

        const snapshotTimestamp = until || new Date().toISOString();

        const modifiedProgress = dbAll(
            `SELECT *
             FROM progress
             WHERE julianday(last_updated) > julianday(?)
                AND julianday(last_updated) <= julianday(?)
             ORDER BY julianday(last_updated), episode_id
             LIMIT ? OFFSET ?`,
            [sinceDate, snapshotTimestamp, limit, offset]
        );

        const deletedProgress = dbAll(
            `SELECT dp.episode_id, dp.deleted_at
             FROM deleted_progress dp
             LEFT JOIN progress p ON p.episode_id = dp.episode_id
             WHERE julianday(dp.deleted_at) > julianday(?)
               AND julianday(dp.deleted_at) <= julianday(?)
                AND (
                    p.episode_id IS NULL
                    OR julianday(p.last_updated) <= julianday(dp.deleted_at)
                )
             ORDER BY julianday(dp.deleted_at), dp.episode_id
             LIMIT ? OFFSET ?`,
            [sinceDate, snapshotTimestamp, limit, offset]
        );

        const modifiedListenLater = dbAll(
            `SELECT ll.episode_id, ll.added_at, e.podcast_id
             FROM listen_later ll
             JOIN episodes e ON ll.episode_id = e.id
             LEFT JOIN progress prog ON ll.episode_id = prog.episode_id
             WHERE julianday(ll.added_at) > julianday(?)
               AND julianday(ll.added_at) <= julianday(?)
               AND COALESCE(prog.completed, 0) = 0
             ORDER BY julianday(ll.added_at), ll.episode_id
             LIMIT ? OFFSET ?`,
            [sinceDate, snapshotTimestamp, limit, offset]
        );

        const deletedListenLater = dbAll(
            `SELECT dll.episode_id, dll.deleted_at
             FROM deleted_listen_later dll
             LEFT JOIN listen_later ll ON ll.episode_id = dll.episode_id
             WHERE julianday(dll.deleted_at) > julianday(?)
               AND julianday(dll.deleted_at) <= julianday(?)
                AND (
                    ll.episode_id IS NULL
                    OR julianday(ll.added_at) <= julianday(dll.deleted_at)
                )
             ORDER BY julianday(dll.deleted_at), dll.episode_id
             LIMIT ? OFFSET ?`,
            [sinceDate, snapshotTimestamp, limit, offset]
        );

        const hasMore = (
            modifiedProgress.length === limit ||
            deletedProgress.length === limit ||
            modifiedListenLater.length === limit ||
            deletedListenLater.length === limit
        );
        const nextOffset = hasMore ? offset + limit : null;

        logInfo('sync_mutations_summary', {
            route: req.path,
            since: sinceDate,
            snapshotTimestamp,
            limit,
            offset,
            progressModified: modifiedProgress.length,
            progressDeleted: deletedProgress.length,
            listenLaterModified: modifiedListenLater.length,
            listenLaterDeleted: deletedListenLater.length,
            hasMore,
            nextOffset,
            durationMs: Date.now() - startedAt,
            memoryBefore,
            memoryAfter: getMemoryUsageSnapshot(),
        });

        res.json({
            progress: { modified: modifiedProgress, deleted: deletedProgress },
            listenLater: { modified: modifiedListenLater, deleted: deletedListenLater },
            serverTimestamp: snapshotTimestamp,
            hasMore,
            nextOffset,
            limit,
            offset,
        });
    } catch (error) {
        logError('sync_mutations_failed', error, {
            route: req.path,
            since: typeof req.query.since === 'string' ? req.query.since : null,
            until: typeof req.query.until === 'string' ? req.query.until : null,
            limit: typeof req.query.limit === 'string' ? req.query.limit : null,
            offset: typeof req.query.offset === 'string' ? req.query.offset : null,
        });
        res.status(500).json({ error: 'Failed to sync mutations' });
    }
});

router.get('/sync/events', (req: Request, res: Response) => {
    openLiveSyncStream(req, res);
});

// Get listen later episodes
router.get('/listen-later', (req: Request, res: Response) => {
    try {
        const safeLimit = boundedInteger(req.query.limit, 20, 100);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed,
                   ll.added_at as listen_later_added,
                   ${IS_AD_FREE_EXPR}
            FROM listen_later ll
            JOIN episodes e ON ll.episode_id = e.id
            JOIN podcasts p ON e.podcast_id = p.id
            LEFT JOIN progress prog ON e.id = prog.episode_id
            WHERE COALESCE(prog.completed, 0) = 0
            ORDER BY ll.added_at DESC
            LIMIT ?
        `, [safeLimit]);
        res.json(episodes);
    } catch (error) {
        console.error('Error fetching listen later episodes:', error);
        res.status(500).json({ error: 'Failed to fetch listen later episodes' });
    }
});

// Add episode to listen later
router.post('/listen-later/:episodeId', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;
        const numericEpisodeId = Number(episodeId);
        const addedAt = new Date().toISOString();
        const clientMutationId = typeof req.query.clientMutationId === 'string'
            ? req.query.clientMutationId
            : undefined;
        const duplicateAck = getProcessedSyncMutation<ListenLaterMutationAck>(clientMutationId);

        if (duplicateAck) {
            return res.json(duplicateAck);
        }

        if (!dbGet('SELECT id FROM episodes WHERE id = ?', [episodeId])) return res.status(404).json({ error: 'Episode not found' });
        if (dbGet('SELECT episode_id FROM progress WHERE episode_id = ? AND completed = 1', [episodeId])) {
            return res.json({ message: 'Episode already completed', episodeId: numericEpisodeId, present: false, addedAt: null, lastUpdated: addedAt });
        }
        dbRun('DELETE FROM deleted_listen_later WHERE episode_id = ?', [episodeId]);
        dbRun(
            `INSERT INTO listen_later (episode_id, added_at)
             VALUES (?, ?)
             ON CONFLICT(episode_id) DO UPDATE SET added_at = excluded.added_at`,
            [episodeId, addedAt]
        );

        const payload: ListenLaterMutationAck = {
            message: 'Added to listen later',
            episodeId: numericEpisodeId,
            present: true,
            addedAt,
            lastUpdated: addedAt,
        };

        if (clientMutationId) {
            storeProcessedSyncMutation(clientMutationId, 'listen_later', numericEpisodeId, 'add', addedAt, payload);
        }

        publishLiveSyncMutation({
            entityType: 'listen_later',
            episodeId: numericEpisodeId,
            operation: 'add',
            serverUpdatedAt: addedAt,
        });

        res.json(payload);
    } catch (error) {
        console.error('Error adding to listen later:', error);
        res.status(500).json({ error: 'Failed to add to listen later' });
    }
});

// Remove episode from listen later
router.delete('/listen-later/:episodeId', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;
        const numericEpisodeId = Number(episodeId);
        const deletedAt = new Date().toISOString();
        const clientMutationId = typeof req.query.clientMutationId === 'string'
            ? req.query.clientMutationId
            : undefined;
        const duplicateAck = getProcessedSyncMutation<ListenLaterMutationAck>(clientMutationId);

        if (duplicateAck) {
            return res.json(duplicateAck);
        }

        recordListenLaterDeletion(numericEpisodeId, deletedAt);
        dbRun('DELETE FROM listen_later WHERE episode_id = ?', [episodeId]);

        const payload: ListenLaterMutationAck = {
            message: 'Removed from listen later',
            episodeId: numericEpisodeId,
            present: false,
            addedAt: null,
            lastUpdated: deletedAt,
        };

        if (clientMutationId) {
            storeProcessedSyncMutation(clientMutationId, 'listen_later', numericEpisodeId, 'remove', deletedAt, payload);
        }

        publishLiveSyncMutation({
            entityType: 'listen_later',
            episodeId: numericEpisodeId,
            operation: 'remove',
            serverUpdatedAt: deletedAt,
        });

        res.json(payload);
    } catch (error) {
        console.error('Error removing from listen later:', error);
        res.status(500).json({ error: 'Failed to remove from listen later' });
    }
});

// Check if episode is in listen later
router.get('/listen-later/:episodeId/status', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;
        const result = dbGet(`
            SELECT ll.id
            FROM listen_later ll
            LEFT JOIN progress prog ON ll.episode_id = prog.episode_id
            WHERE ll.episode_id = ? AND COALESCE(prog.completed, 0) = 0
        `, [episodeId]);
        res.json({ isInListenLater: !!result });
    } catch (error) {
        console.error('Error checking listen later status:', error);
        res.status(500).json({ error: 'Failed to check listen later status' });
    }
});

// Search podcasts by name
router.get('/search', async (req: Request, res: Response) => {
    const query = typeof req.query.query === 'string' ? req.query.query.trim() : '';
    const limit = Number(req.query.limit) || 10;
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 25);

    if (!query) {
        return res.status(400).json({ error: 'Search query is required' });
    }

    try {
        const searchUrl = new URL('https://itunes.apple.com/search');
        searchUrl.searchParams.set('media', 'podcast');
        searchUrl.searchParams.set('entity', 'podcast');
        searchUrl.searchParams.set('term', query);
        searchUrl.searchParams.set('limit', String(safeLimit));

        const response = await fetch(searchUrl.toString(), { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) {
            throw new Error(`iTunes API responded with ${response.status}`);
        }

        const payload = await response.json() as { results?: ItunesPodcastResult[] };
        const seenFeedUrls = new Set<string>();
        const subscribedLookup = buildSubscribedPodcastLookup();

        const results = (payload.results || [])
            .filter((item) => typeof item.feedUrl === 'string' && item.feedUrl.length > 0)
            .filter((item) => {
                const key = item.feedUrl as string;
                if (seenFeedUrls.has(key)) {
                    return false;
                }
                seenFeedUrls.add(key);
                return true;
            })
            .map((item) => {
                const subscribedPodcastId = getSubscribedPodcastId(item.feedUrl, subscribedLookup);

                return {
                    title: item.collectionName || 'Unbekannter Podcast',
                    author: item.artistName || '',
                    feedUrl: item.feedUrl as string,
                    image: item.artworkUrl600 || item.artworkUrl100 || null,
                    isSubscribed: subscribedPodcastId !== null,
                    subscribedPodcastId,
                };
            });

        res.json({ results });
    } catch (error) {
        console.error('Error searching podcasts:', error);
        res.status(500).json({ error: 'Podcast-Suche fehlgeschlagen' });
    }
});

router.get('/charts/options', (_req: Request, res: Response) => {
    res.json({
        countries: CHART_COUNTRIES,
        categories: CHART_CATEGORIES
    });
});

router.get('/charts', async (req: Request, res: Response) => {
    const requestedCountry = typeof req.query.country === 'string' ? req.query.country.toLowerCase() : 'de';
    const requestedCategory = typeof req.query.category === 'string' ? req.query.category : 'all';
    const limit = Number(req.query.limit) || 25;
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 10), 100);

    const safeCountry = CHART_COUNTRIES.some((country) => country.value === requestedCountry)
        ? requestedCountry
        : 'de';

    const safeCategory = CHART_CATEGORIES.some((category) => category.value === requestedCategory)
        ? requestedCategory
        : 'all';

    const cacheKey = `${safeCountry}:${safeCategory}:${safeLimit}`;
    const cached = chartsCache.get(cacheKey);
    if (cached && Date.now() - cached.createdAt < CHARTS_CACHE_TTL_MS) {
        return res.json(cached.payload);
    }

    try {
        const chartsUrl = safeCategory === 'all'
            ? `https://itunes.apple.com/${safeCountry}/rss/toppodcasts/limit=${safeLimit}/json`
            : `https://itunes.apple.com/${safeCountry}/rss/toppodcasts/limit=${safeLimit}/genre=${safeCategory}/json`;

        const chartsResponse = await fetch(chartsUrl, { signal: AbortSignal.timeout(15_000) });
        if (!chartsResponse.ok) {
            throw new Error(`iTunes charts API responded with ${chartsResponse.status}`);
        }

        const chartsPayload = await chartsResponse.json() as ItunesChartsResponse;
        const rawEntries = chartsPayload.feed?.entry;
        const chartEntries = Array.isArray(rawEntries)
            ? rawEntries
            : rawEntries
                ? [rawEntries]
                : [];

        const parsedEntries = chartEntries
            .map((entry, index) => {
                const id = entry.id?.attributes?.['im:id'];
                if (!id) {
                    return null;
                }

                return {
                    rank: index + 1,
                    podcastId: Number(id),
                    title: entry['im:name']?.label || 'Unbekannter Podcast',
                    author: getChartArtistName(entry['im:artist']),
                    description: entry.summary?.label || null,
                    image: getChartImage(entry['im:image']),
                    category: entry.category?.attributes?.label || null
                };
            })
            .filter((entry): entry is {
                rank: number;
                podcastId: number;
                title: string;
                author: string;
                description: string | null;
                image: string | null;
                category: string | null;
            } => entry !== null);

        const lookupById = new Map<number, ItunesLookupResult>();
        if (parsedEntries.length > 0) {
            const lookupIds = parsedEntries.map((entry) => entry.podcastId).join(',');
            const lookupResponse = await fetch(`https://itunes.apple.com/lookup?id=${lookupIds}&entity=podcast`, { signal: AbortSignal.timeout(15_000) });

            if (lookupResponse.ok) {
                const lookupPayload = await lookupResponse.json() as { results?: ItunesLookupResult[] };
                for (const item of lookupPayload.results || []) {
                    if (typeof item.trackId === 'number') {
                        lookupById.set(item.trackId, item);
                    }
                }
            }
        }

        const subscribedLookup = buildSubscribedPodcastLookup();

        const results = parsedEntries.map((entry) => {
            const lookup = lookupById.get(entry.podcastId);
            const feedUrl = lookup?.feedUrl || null;
            const subscribedPodcastId = getSubscribedPodcastId(feedUrl, subscribedLookup);

            return {
                rank: entry.rank,
                podcastId: entry.podcastId,
                title: lookup?.collectionName || entry.title,
                author: lookup?.artistName || entry.author,
                description: lookup?.description || entry.description,
                feedUrl,
                image: lookup?.artworkUrl600 || lookup?.artworkUrl100 || entry.image,
                category: entry.category,
                isSubscribed: subscribedPodcastId !== null,
                subscribedPodcastId,
            };
        });

        const payload = {
            country: safeCountry,
            category: safeCategory,
            limit: safeLimit,
            fetchedAt: new Date().toISOString(),
            results
        };

        chartsCache.set(cacheKey, { createdAt: Date.now(), payload });
        res.json(payload);
    } catch (error) {
        console.error('Error fetching podcast charts:', error);
        res.status(500).json({ error: 'Podcast-Charts konnten nicht geladen werden' });
    }
});

router.get('/preview', async (req: Request, res: Response) => {
    const rawFeedUrl = typeof req.query.feedUrl === 'string' ? req.query.feedUrl.trim() : '';

    if (!rawFeedUrl) {
        return res.status(400).json({ error: 'Feed URL is required' });
    }

    const normalizedFeedUrl = normalizeFeedUrl(rawFeedUrl);

    try {
        const existingPodcast = dbGet(
            'SELECT id, feed_url, title, description, image_url, author FROM podcasts WHERE feed_url = ? OR feed_url = ? LIMIT 1',
            [rawFeedUrl, normalizedFeedUrl]
        ) as {
            id: number;
            feed_url: string;
            title: string;
            description: string;
            image_url: string;
            author: string;
        } | undefined;

        if (existingPodcast) {
            const episodes = dbAll(`
                SELECT e.*, prog.current_time, prog.duration as progress_duration, prog.completed
                FROM episodes e
                LEFT JOIN progress prog ON e.id = prog.episode_id
                WHERE e.podcast_id = ?
                ORDER BY e.pub_date DESC
            `, [existingPodcast.id]).map((episode) => ({
                ...episode,
                podcast_id: existingPodcast.id,
                podcast_title: existingPodcast.title,
                podcast_image: existingPodcast.image_url,
            }));

            return res.json({
                podcast: {
                    id: existingPodcast.id,
                    feed_url: existingPodcast.feed_url,
                    title: existingPodcast.title,
                    description: existingPodcast.description,
                    image_url: existingPodcast.image_url,
                    author: existingPodcast.author,
                    isSubscribed: true,
                    subscribedPodcastId: existingPodcast.id,
                },
                episodes,
            });
        }

        const feedData = await parsePodcastFeed(normalizedFeedUrl);
        const episodes = feedData.episodes.map((episode, index) => ({
            id: -(index + 1),
            title: episode.title,
            description: episode.description,
            audio_url: episode.audioUrl,
            image_url: episode.imageUrl || feedData.image || undefined,
            chapters_json: episode.chaptersJson || undefined,
            duration: episode.duration || 0,
            pub_date: episode.pubDate ? episode.pubDate.toISOString() : '',
            podcast_title: feedData.title,
            podcast_image: feedData.image || undefined,
        }));

        res.json({
            podcast: {
                id: null,
                feed_url: normalizedFeedUrl,
                title: feedData.title,
                description: feedData.description,
                image_url: feedData.image || null,
                author: feedData.author || '',
                isSubscribed: false,
                subscribedPodcastId: null,
            },
            episodes,
        });
    } catch (error) {
        console.error('Error previewing podcast:', error);
        res.status(500).json({ error: 'Podcast-Vorschau konnte nicht geladen werden' });
    }
});

// Subscribe to a podcast
router.post('/subscribe', async (req: Request, res: Response) => {
    const rawFeedUrl = req.body?.feedUrl;
    if (typeof rawFeedUrl !== 'string' || !/^https?:\/\//i.test(rawFeedUrl.trim())) {
        return res.status(400).json({ error: 'An HTTP(S) feed URL is required' });
    }
    const feedUrl = normalizeFeedUrl(rawFeedUrl);
    try {
        if (dbGet('SELECT id FROM podcasts WHERE feed_url = ?', [feedUrl])) {
            return res.status(409).json({ error: 'Already subscribed to this podcast' });
        }
        const feedData = await parsePodcastFeed(feedUrl);
        const podcastId = db.transaction(() => {
            // Another request may have subscribed while this feed was loading.
            if (dbGet('SELECT id FROM podcasts WHERE feed_url = ?', [feedUrl])) return null;
            const result = dbRun(
                'INSERT INTO podcasts (feed_url, title, description, image_url, author, last_updated) VALUES (?, ?, ?, ?, ?, ?)',
                [feedUrl, feedData.title, feedData.description, feedData.image, feedData.author, new Date().toISOString()]
            );
            dbInsertEpisodesBatch(result.lastID, feedData.episodes);
            return result.lastID;
        })();
        if (podcastId === null) return res.status(409).json({ error: 'Already subscribed to this podcast' });
        void upsertEpisodesByPodcastId(podcastId).catch(error => logError('episode_search_upsert_failed_after_subscribe', error, { podcastId }));
        res.status(201).json({ message: 'Subscribed successfully', podcast: dbGet('SELECT * FROM podcasts WHERE id = ?', [podcastId]) });
    } catch (error) {
        logError('podcast_subscribe_failed', error);
        res.status(500).json({ error: 'Failed to subscribe to podcast' });
    }
});

// Get single podcast by ID
router.get('/:podcastId', (req: Request, res: Response) => {
    try {
        const { podcastId } = req.params;
        const numericPodcastId = Number(podcastId);
        const podcast = dbGet('SELECT * FROM podcasts WHERE id = ?', [numericPodcastId]);

        if (!podcast) {
            return res.status(404).json({ error: 'Podcast not found' });
        }
        const aiSettings = getAiAdSkippingSettings();
        res.json({
            ...podcast,
            auto_ad_skipping: aiSettings.podcastIds.includes(numericPodcastId)
        });
    } catch (error) {
        console.error('Error fetching podcast:', error);
        res.status(500).json({ error: 'Failed to fetch podcast' });
    }
});

// Update podcast settings
router.patch('/:podcastId', (req: Request, res: Response) => {
    try {
        const { podcastId } = req.params;
        const numericPodcastId = Number(podcastId);
        const { auto_add_listen_later, auto_ad_skipping } = req.body ?? {};

        const podcast = dbGet('SELECT * FROM podcasts WHERE id = ?', [numericPodcastId]);
        if (!podcast) {
            return res.status(404).json({ error: 'Podcast not found' });
        }

        const updatedAt = new Date().toISOString();
        if (auto_add_listen_later !== undefined) {
            const val = (auto_add_listen_later === true || auto_add_listen_later === 1 || auto_add_listen_later === '1') ? 1 : 0;
            dbRun(
                'UPDATE podcasts SET auto_add_listen_later = ?, last_updated = ? WHERE id = ?',
                [val, updatedAt, numericPodcastId]
            );
        }

        if (auto_ad_skipping !== undefined) {
            const aiSettings = getAiAdSkippingSettings();
            const shouldEnable = Boolean(auto_ad_skipping);
            const nextIds = shouldEnable
                ? [...new Set([...aiSettings.podcastIds, numericPodcastId])].sort((a, b) => a - b)
                : aiSettings.podcastIds.filter(id => id !== numericPodcastId);
            const updatedSettings = normalizeAiAdSkippingSettings({ ...aiSettings, podcastIds: nextIds });
            dbRun(
                'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
                [AI_AD_SKIPPING_SETTINGS_KEY, JSON.stringify(updatedSettings)]
            );
        }

        const updated = dbGet('SELECT * FROM podcasts WHERE id = ?', [numericPodcastId]);
        const aiSettings = getAiAdSkippingSettings();
        res.json({
            ...updated,
            auto_ad_skipping: aiSettings.podcastIds.includes(numericPodcastId)
        });
    } catch (error) {
        console.error('Error updating podcast:', error);
        res.status(500).json({ error: 'Failed to update podcast' });
    }
});

// Unsubscribe from podcast
router.delete('/:podcastId', async (req: Request, res: Response) => {
    try {
        const { podcastId } = req.params;
        const numericPodcastId = Number(podcastId);
        const deletedAt = new Date().toISOString();

        // Get all episode IDs for this podcast
        const episodes = dbAll('SELECT id FROM episodes WHERE podcast_id = ?', [podcastId]);
        const episodeIds = episodes.map((e: { id: number }) => e.id);

        episodeIds.forEach((episodeId: number) => recordEpisodeDeletion(episodeId, numericPodcastId, deletedAt));
        recordPodcastDeletion(numericPodcastId, deletedAt);

        if (episodeIds.length > 0) {
            const placeholders = episodeIds.map(() => '?').join(',');
            // Delete dependent rows for all episodes before deleting episodes.
            dbRun(`DELETE FROM progress WHERE episode_id IN (${placeholders})`, episodeIds);
            dbRun(`DELETE FROM listen_later WHERE episode_id IN (${placeholders})`, episodeIds);
            dbRun(`DELETE FROM listening_activity_events WHERE episode_id IN (${placeholders})`, episodeIds);
        }

        const jobs = dbAll('SELECT id FROM ai_ad_jobs WHERE podcast_id = ?', [podcastId]);
        for (const job of jobs) discardAiAdJob(job.id);
        // Delete all episodes for this podcast
        dbRun('DELETE FROM episodes WHERE podcast_id = ?', [podcastId]);
        // Delete the podcast itself
        dbRun('DELETE FROM podcasts WHERE id = ?', [podcastId]);

        await deleteEpisodesByIds(episodeIds).catch((error) => {
            logError('episode_search_delete_failed_after_unsubscribe', error, {
                podcastId: numericPodcastId,
                episodeIds,
            });
        });

        res.json({ message: 'Unsubscribed successfully' });
    } catch (error) {
        console.error('Error unsubscribing:', error);
        res.status(500).json({ error: 'Failed to unsubscribe' });
    }
});

// Get episodes for a podcast
router.get('/:podcastId/episodes', (req: Request, res: Response) => {
    try {
        const { podcastId } = req.params;
        const episodes = dbAll(`
      SELECT e.*, p.current_time, p.duration as progress_duration, p.completed,
             ${IS_AD_FREE_EXPR}
      FROM episodes e
      LEFT JOIN progress p ON e.id = p.episode_id
      WHERE e.podcast_id = ?
      ORDER BY e.pub_date DESC
    `, [podcastId]);
        res.json(episodes);
    } catch (error) {
        console.error('Error fetching episodes:', error);
        res.status(500).json({ error: 'Failed to fetch episodes' });
    }
});

// Refresh podcast feed
router.post('/:podcastId/refresh', (req: Request, res: Response) => {
    const { podcastId } = req.params;
    const id = Number(podcastId);

    const podcast = dbGet('SELECT feed_url, title FROM podcasts WHERE id = ?', [id]);
    if (!podcast) {
        return res.status(404).json({ error: 'Podcast not found' });
    }

    refreshPodcastById(id, podcast.feed_url, podcast.title || `podcast-${id}`)
        .then(({ insertedCount, removedCount }) => {
            res.json({
                message: 'Podcast refreshed successfully',
                newEpisodes: insertedCount,
                removedEpisodes: removedCount,
            });
        })
        .catch(error => {
            console.error('Error refreshing podcast:', error);
            res.status(500).json({ error: 'Failed to refresh podcast' });
        });
});

// Refresh all podcasts
router.post('/refresh-all', (_req: Request, res: Response) => {
    refreshAllPodcasts()
        .then(() => res.json({ message: 'All podcasts refreshed successfully' }))
        .catch(error => {
            console.error('Error refreshing all podcasts:', error);
            res.status(500).json({ error: 'Failed to refresh all podcasts' });
        });
});

export default router;
