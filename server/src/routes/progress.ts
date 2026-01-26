import { Router, Request, Response } from 'express';
import { dbRun, dbGet } from '../db/database';

const router = Router();

// Save/update playback progress
router.post('/save', (req: Request, res: Response) => {
    try {
        const { episodeId, currentTime, duration, completed } = req.body;

        if (!episodeId || currentTime === undefined) {
            return res.status(400).json({ error: 'Episode ID and current time are required' });
        }

        // If currentTime is 0 (reset), delete the progress entry instead of saving it
        if (currentTime === 0 && !completed) {
            dbRun('DELETE FROM progress WHERE episode_id = ?', [episodeId]);
            return res.json({ message: 'Progress reset' });
        }

        dbRun(`
      INSERT INTO progress (episode_id, current_time, duration, completed, last_updated)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(episode_id)
      DO UPDATE SET
        current_time = ?,
        duration = ?,
        completed = ?,
        last_updated = CURRENT_TIMESTAMP
    `, [episodeId, currentTime, duration, completed ? 1 : 0, currentTime, duration, completed ? 1 : 0]);

        res.json({ message: 'Progress saved' });
    } catch (error) {
        console.error('Error saving progress:', error);
        res.status(500).json({ error: 'Failed to save progress' });
    }
});

// Get progress for an episode
router.get('/:episodeId', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;

        const progress = dbGet(
            'SELECT * FROM progress WHERE episode_id = ?',
            [episodeId]
        );

        res.json(progress || { currentTime: 0, completed: false });
    } catch (error) {
        console.error('Error fetching progress:', error);
        res.status(500).json({ error: 'Failed to fetch progress' });
    }
});

// Reset/delete progress for an episode
router.delete('/:episodeId', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;

        dbRun('DELETE FROM progress WHERE episode_id = ?', [episodeId]);

        res.json({ message: 'Progress reset' });
    } catch (error) {
        console.error('Error resetting progress:', error);
        res.status(500).json({ error: 'Failed to reset progress' });
    }
});

export default router;
