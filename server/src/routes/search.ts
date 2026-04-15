import { Request, Response, Router } from 'express';
import { EpisodeSearchUnavailableError, searchEpisodes } from '../services/episodeSearch';
import { logError } from '../services/serverLogger';

const router = Router();

router.get('/episodes', async (req: Request, res: Response) => {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = Number(req.query.limit) || 20;
    const offset = Number(req.query.offset) || 0;

    if (!query.trim()) {
        return res.status(400).json({ error: 'Search query is required' });
    }

    try {
        const payload = await searchEpisodes(query, limit, offset);
        res.json(payload);
    } catch (error) {
        if (error instanceof EpisodeSearchUnavailableError) {
            return res.status(503).json({ error: 'Episode search is temporarily unavailable' });
        }

        logError('episode_search_failed', error, {
            query,
            limit,
            offset,
        });
        res.status(500).json({ error: 'Episode search failed' });
    }
});

export default router;
