import { dbAll, dbRun, dbInsertEpisodesBatch } from '../db/database';
import { parsePodcastFeed } from './feedParser';
import {
    recordEpisodeDeletion,
    recordListenLaterDeletion,
    recordProgressDeletion,
} from './syncState';
import { deleteEpisodesByIds, upsertEpisodesByPodcastId } from './episodeSearch';
import { getMemoryUsageSnapshot, logError, logInfo } from './serverLogger';

const REFRESH_INTERVAL = 60 * 60 * 1000; // 1 hour in milliseconds

export async function refreshAllPodcasts() {
    const startedAt = Date.now();
    const memoryBefore = getMemoryUsageSnapshot();

    const podcasts: any[] = dbAll('SELECT id, feed_url, title FROM podcasts');

    logInfo('auto_refresh_started', {
        podcastCount: podcasts.length,
        memoryBefore,
    });

    if (podcasts.length === 0) {
        logInfo('auto_refresh_skipped', {
            reason: 'no_podcasts',
            durationMs: Date.now() - startedAt,
        });
        return;
    }

    // Process podcasts concurrently (but with a limit to avoid overwhelming)
    const results = await Promise.allSettled(
        podcasts.map(podcast => refreshPodcastById(podcast.id, podcast.feed_url, podcast.title))
    );

    results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
            return;
        }

        const podcast = podcasts[index];
        logError('auto_refresh_podcast_failed', result.reason, {
            podcastId: podcast?.id ?? null,
            title: podcast?.title ?? null,
            feedUrl: podcast?.feed_url ?? null,
        });
    });

    const succeeded = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    logInfo('auto_refresh_completed', {
        podcastCount: podcasts.length,
        succeeded,
        failed,
        durationMs: Date.now() - startedAt,
        memoryBefore,
        memoryAfter: getMemoryUsageSnapshot(),
    });
}

export async function refreshPodcastById(
    podcastId: number,
    feedUrl: string,
    title: string
): Promise<{ insertedCount: number; removedCount: number }> {
    const startedAt = Date.now();

    try {
        const feedData = await parsePodcastFeed(feedUrl);
        const updatedAt = new Date().toISOString();

        const existingEpisodes = dbAll(
            'SELECT id, guid FROM episodes WHERE podcast_id = ?',
            [podcastId]
        ) as Array<{ id: number; guid: string }>;
        const currentGuids = new Set(feedData.episodes.map(episode => episode.guid));
        const episodeIdsToDelete = existingEpisodes
            .filter(episode => !currentGuids.has(episode.guid))
            .map(episode => episode.id);

        dbRun(
            'UPDATE podcasts SET title = ?, description = ?, image_url = ?, author = ?, last_updated = ? WHERE id = ?',
            [feedData.title, feedData.description, feedData.image, feedData.author, updatedAt, podcastId]
        );

        if (episodeIdsToDelete.length > 0) {
            episodeIdsToDelete.forEach((episodeId) => {
                recordEpisodeDeletion(episodeId, podcastId, updatedAt);
                recordProgressDeletion(episodeId, updatedAt);
                recordListenLaterDeletion(episodeId, updatedAt);
            });

            const placeholders = episodeIdsToDelete.map(() => '?').join(',');
            dbRun(`DELETE FROM progress WHERE episode_id IN (${placeholders})`, episodeIdsToDelete);
            dbRun(`DELETE FROM listen_later WHERE episode_id IN (${placeholders})`, episodeIdsToDelete);
            dbRun(`DELETE FROM episodes WHERE id IN (${placeholders})`, episodeIdsToDelete);
        }

        const insertedCount = dbInsertEpisodesBatch(podcastId, feedData.episodes);

        await upsertEpisodesByPodcastId(podcastId).catch((error) => {
            logError('episode_search_upsert_failed_after_refresh', error, {
                podcastId,
                feedUrl,
            });
        });

        if (episodeIdsToDelete.length > 0) {
            await deleteEpisodesByIds(episodeIdsToDelete).catch((error) => {
                logError('episode_search_delete_failed_after_refresh', error, {
                    podcastId,
                    episodeIdsToDelete,
                });
            });
        }

        logInfo('podcast_refresh_summary', {
            podcastId,
            title,
            feedUrl,
            feedTitle: feedData.title,
            episodesSeen: feedData.episodes.length,
            upserted: insertedCount,
            removed: episodeIdsToDelete.length,
            status: insertedCount > 0 || episodeIdsToDelete.length > 0 ? 'updated' : 'up_to_date',
            durationMs: Date.now() - startedAt,
        });

        return {
            insertedCount,
            removedCount: episodeIdsToDelete.length,
        };
    } catch (error) {
        logError('podcast_refresh_failed', error, {
            podcastId,
            title,
            feedUrl,
            durationMs: Date.now() - startedAt,
        });
        throw error;
    }
}

export function startAutoRefresh() {
    logInfo('auto_refresh_service_started', {
        intervalMinutes: REFRESH_INTERVAL / 1000 / 60,
    });

    // Run immediately on startup
    refreshAllPodcasts();

    // Then run every hour
    setInterval(refreshAllPodcasts, REFRESH_INTERVAL);
}
