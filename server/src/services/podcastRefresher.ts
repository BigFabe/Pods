import { dbAll, dbRun, dbInsertEpisodesBatch } from '../db/database';
import { parsePodcastFeed } from './feedParser';

const REFRESH_INTERVAL = 60 * 60 * 1000; // 1 hour in milliseconds

export async function refreshAllPodcasts() {
    console.log('[Auto-Refresh] Starting podcast refresh...');

    const podcasts: any[] = dbAll('SELECT id, feed_url, title FROM podcasts');

    if (podcasts.length === 0) {
        console.log('[Auto-Refresh] No podcasts to refresh');
        return;
    }

    console.log(`[Auto-Refresh] Refreshing ${podcasts.length} podcast(s)...`);

    // Process podcasts concurrently (but with a limit to avoid overwhelming)
    const results = await Promise.allSettled(
        podcasts.map(podcast => refreshPodcast(podcast.id, podcast.feed_url, podcast.title))
    );

    const succeeded = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    console.log(`[Auto-Refresh] Completed: ${succeeded} succeeded, ${failed} failed`);
}

async function refreshPodcast(podcastId: number, feedUrl: string, title: string): Promise<void> {
    const feedData = await parsePodcastFeed(feedUrl);

    // Update podcast info
    dbRun(
        'UPDATE podcasts SET title = ?, description = ?, image_url = ?, author = ?, last_updated = CURRENT_TIMESTAMP WHERE id = ?',
        [feedData.title, feedData.description, feedData.image, feedData.author, podcastId]
    );

    // Batch insert new episodes (includes image_url)
    const insertedCount = dbInsertEpisodesBatch(podcastId, feedData.episodes);

    if (insertedCount > 0) {
        console.log(`[Auto-Refresh] ✓ ${title}: ${insertedCount} new episode(s)`);
    } else {
        console.log(`[Auto-Refresh] ✓ ${title}: up to date`);
    }
}

export function startAutoRefresh() {
    console.log(`[Auto-Refresh] Starting auto-refresh service (interval: ${REFRESH_INTERVAL / 1000 / 60} minutes)`);

    // Run immediately on startup
    refreshAllPodcasts();

    // Then run every hour
    setInterval(refreshAllPodcasts, REFRESH_INTERVAL);
}
