import { Request, Response, Router } from 'express';
import { getListeningHeatmap } from '../services/listeningStats';
import { getBlockedAdsStats } from '../services/blockedAdsStats';
import { getPodcastListeningStats } from '../services/podcastListeningStats';

const router = Router();

router.get('/listening-heatmap', (req: Request, res: Response) => {
    try {
        const days = Number(req.query.days) || 365;
        const timeZone = typeof req.query.timeZone === 'string' ? req.query.timeZone : undefined;

        res.json(getListeningHeatmap(days, timeZone));
    } catch (error) {
        console.error('Error fetching listening heatmap:', error);
        res.status(500).json({ error: 'Failed to fetch listening heatmap' });
    }
});

router.get('/blocked-ads', (_req: Request, res: Response) => {
    try {
        res.json(getBlockedAdsStats());
    } catch (error) {
        console.error('Error fetching blocked ads stats:', error);
        res.status(500).json({ error: 'Failed to fetch blocked ads stats' });
    }
});

router.get('/podcast-listening', (_req: Request, res: Response) => {
    try {
        res.json(getPodcastListeningStats());
    } catch (error) {
        console.error('Error fetching podcast listening stats:', error);
        res.status(500).json({ error: 'Failed to fetch podcast listening stats' });
    }
});

export default router;
