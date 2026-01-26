import { Router, Request, Response } from 'express';
import { dbRun, dbGet, dbAll, dbInsertEpisodesBatch } from '../db/database';
import { parsePodcastFeed } from '../services/feedParser';
import { refreshAllPodcasts } from '../services/podcastRefresher';

const router = Router();

// Get all podcasts
router.get('/', (req: Request, res: Response) => {
    try {
        const podcasts = dbAll(`
      SELECT * FROM podcasts
      ORDER BY last_updated DESC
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
        const limit = Number(req.query.limit) || 20;
        const safeLimit = Math.min(limit, 100);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed
            FROM episodes e
            JOIN podcasts p ON e.podcast_id = p.id
            LEFT JOIN progress prog ON e.id = prog.episode_id
            ORDER BY e.pub_date DESC
            LIMIT ?
        `, [safeLimit]);
        res.json(episodes);
    } catch (error) {
        console.error('Error fetching recent episodes:', error);
        res.status(500).json({ error: 'Failed to fetch recent episodes' });
    }
});

// Get episodes that are in progress (started but not completed)
router.get('/continue-listening', (req: Request, res: Response) => {
    try {
        const limit = Number(req.query.limit) || 10;
        const safeLimit = Math.min(limit, 50);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed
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
        const limit = Number(req.query.limit) || 20;
        const safeLimit = Math.min(limit, 100);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed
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

// Delta sync endpoint - get only changes since last sync
router.get('/sync', (req: Request, res: Response) => {
    try {
        const since = req.query.since as string;
        // Normalize ISO timestamp (with T) to SQLite format (with space) for correct comparison
        // "2026-01-26T08:00:00.000Z" -> "2026-01-26 08:00:00"
        const sinceDate = since
            ? since.replace('T', ' ').replace(/\.\d{3}Z$/, '').replace('Z', '')
            : new Date(0).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');

        // Modified podcasts
        const modifiedPodcasts = dbAll(
            'SELECT * FROM podcasts WHERE last_updated > ? ORDER BY last_updated',
            [sinceDate]
        );

        // Modified episodes with progress
        const modifiedEpisodes = dbAll(`
            SELECT e.*, p.current_time, p.duration as progress_duration, p.completed
            FROM episodes e
            LEFT JOIN progress p ON e.id = p.episode_id
            WHERE e.updated_at > ?
            ORDER BY e.updated_at
        `, [sinceDate]);

        // Modified progress entries
        const modifiedProgress = dbAll(
            'SELECT * FROM progress WHERE last_updated > ?',
            [sinceDate]
        );

        // Listen Later changes
        const modifiedListenLater = dbAll(`
            SELECT ll.episode_id, ll.added_at, e.podcast_id
            FROM listen_later ll
            JOIN episodes e ON ll.episode_id = e.id
            WHERE ll.added_at > ?
        `, [sinceDate]);

        res.json({
            podcasts: { modified: modifiedPodcasts },
            episodes: { modified: modifiedEpisodes },
            progress: { modified: modifiedProgress },
            listenLater: { modified: modifiedListenLater },
            serverTimestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error in delta sync:', error);
        res.status(500).json({ error: 'Failed to sync' });
    }
});

// Get listen later episodes
router.get('/listen-later', (req: Request, res: Response) => {
    try {
        const limit = Number(req.query.limit) || 20;
        const safeLimit = Math.min(limit, 100);

        const episodes = dbAll(`
            SELECT e.*, p.title as podcast_title, p.image_url as podcast_image,
                   prog.current_time, prog.duration as progress_duration, prog.completed,
                   ll.added_at as listen_later_added
            FROM listen_later ll
            JOIN episodes e ON ll.episode_id = e.id
            JOIN podcasts p ON e.podcast_id = p.id
            LEFT JOIN progress prog ON e.id = prog.episode_id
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
        dbRun('INSERT OR IGNORE INTO listen_later (episode_id) VALUES (?)', [episodeId]);
        res.json({ message: 'Added to listen later', episodeId: Number(episodeId) });
    } catch (error) {
        console.error('Error adding to listen later:', error);
        res.status(500).json({ error: 'Failed to add to listen later' });
    }
});

// Remove episode from listen later
router.delete('/listen-later/:episodeId', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;
        dbRun('DELETE FROM listen_later WHERE episode_id = ?', [episodeId]);
        res.json({ message: 'Removed from listen later', episodeId: Number(episodeId) });
    } catch (error) {
        console.error('Error removing from listen later:', error);
        res.status(500).json({ error: 'Failed to remove from listen later' });
    }
});

// Check if episode is in listen later
router.get('/listen-later/:episodeId/status', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;
        const result = dbGet('SELECT id FROM listen_later WHERE episode_id = ?', [episodeId]);
        res.json({ isInListenLater: !!result });
    } catch (error) {
        console.error('Error checking listen later status:', error);
        res.status(500).json({ error: 'Failed to check listen later status' });
    }
});

// Subscribe to a podcast
router.post('/subscribe', (req: Request, res: Response) => {
    const { feedUrl } = req.body;

    if (!feedUrl) {
        return res.status(400).json({ error: 'Feed URL is required' });
    }

    // Check if podcast already exists
    const existing = dbGet('SELECT id FROM podcasts WHERE feed_url = ?', [feedUrl]);
    if (existing) {
        return res.status(409).json({ error: 'Already subscribed to this podcast' });
    }

    // Parse feed (async) then insert
    parsePodcastFeed(feedUrl)
        .then(feedData => {
            const result = dbRun(
                'INSERT INTO podcasts (feed_url, title, description, image_url, author) VALUES (?, ?, ?, ?, ?)',
                [feedUrl, feedData.title, feedData.description, feedData.image, feedData.author]
            );

            const podcastId = result.lastID;
            const insertedCount = dbInsertEpisodesBatch(podcastId, feedData.episodes);
            console.log(`Inserted ${insertedCount} episodes for podcast ${feedData.title}`);

            const podcast = {
                id: podcastId,
                feed_url: feedUrl,
                title: feedData.title,
                description: feedData.description,
                image_url: feedData.image,
                author: feedData.author
            };

            res.status(201).json({ message: 'Subscribed successfully', podcast });
        })
        .catch(error => {
            console.error('Error subscribing to podcast:', error);
            res.status(500).json({ error: 'Failed to subscribe to podcast' });
        });
});

// Get single podcast by ID
router.get('/:podcastId', (req: Request, res: Response) => {
    try {
        const { podcastId } = req.params;
        const podcast = dbGet('SELECT * FROM podcasts WHERE id = ?', [podcastId]);

        if (!podcast) {
            return res.status(404).json({ error: 'Podcast not found' });
        }
        res.json(podcast);
    } catch (error) {
        console.error('Error fetching podcast:', error);
        res.status(500).json({ error: 'Failed to fetch podcast' });
    }
});

// Unsubscribe from podcast
router.delete('/:podcastId', (req: Request, res: Response) => {
    try {
        const { podcastId } = req.params;

        // Get all episode IDs for this podcast
        const episodes = dbAll('SELECT id FROM episodes WHERE podcast_id = ?', [podcastId]);
        const episodeIds = episodes.map((e: { id: number }) => e.id);

        if (episodeIds.length > 0) {
            const placeholders = episodeIds.map(() => '?').join(',');
            // Delete progress for all episodes
            dbRun(`DELETE FROM progress WHERE episode_id IN (${placeholders})`, episodeIds);
            // Delete listen_later entries for all episodes
            dbRun(`DELETE FROM listen_later WHERE episode_id IN (${placeholders})`, episodeIds);
        }

        // Delete all episodes for this podcast
        dbRun('DELETE FROM episodes WHERE podcast_id = ?', [podcastId]);
        // Delete the podcast itself
        dbRun('DELETE FROM podcasts WHERE id = ?', [podcastId]);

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
      SELECT e.*, p.current_time, p.duration as progress_duration, p.completed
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

    const podcast = dbGet('SELECT feed_url FROM podcasts WHERE id = ?', [id]);
    if (!podcast) {
        return res.status(404).json({ error: 'Podcast not found' });
    }

    parsePodcastFeed(podcast.feed_url)
        .then(feedData => {
            dbRun(
                'UPDATE podcasts SET title = ?, description = ?, image_url = ?, author = ?, last_updated = CURRENT_TIMESTAMP WHERE id = ?',
                [feedData.title, feedData.description, feedData.image, feedData.author, id]
            );
            const insertedCount = dbInsertEpisodesBatch(id, feedData.episodes);
            res.json({ message: 'Podcast refreshed successfully', newEpisodes: insertedCount });
        })
        .catch(error => {
            console.error('Error refreshing podcast:', error);
            res.status(500).json({ error: 'Failed to refresh podcast' });
        });
});

// Refresh all podcasts
router.post('/refresh-all', (req: Request, res: Response) => {
    refreshAllPodcasts()
        .then(() => res.json({ message: 'All podcasts refreshed successfully' }))
        .catch(error => {
            console.error('Error refreshing all podcasts:', error);
            res.status(500).json({ error: 'Failed to refresh all podcasts' });
        });
});

export default router;
