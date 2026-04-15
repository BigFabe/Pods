import { Request, Response, Router } from 'express';
import { getListeningHeatmap } from '../services/listeningStats';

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

export default router;
