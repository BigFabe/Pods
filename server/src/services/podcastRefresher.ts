import { dbAll, dbRun, dbGet, dbInsertEpisodesBatch } from '../db/database';
import { parsePodcastFeed } from './feedParser';
import {
    recordEpisodeDeletion,
    recordListenLaterDeletion,
    recordProgressDeletion,
} from './syncState';
import { deleteEpisodesByIds, upsertEpisodesByPodcastId } from './episodeSearch';
import { getMemoryUsageSnapshot, logError, logInfo } from './serverLogger';
import { publishLiveSyncMutation } from './liveSyncEvents';
import { discardAiAdJob } from './aiAdJobs';
import { mapConcurrent } from './mapConcurrent';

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

    const results = await mapConcurrent(podcasts, 4, async podcast => {
        try {
            await refreshPodcastById(podcast.id, podcast.feed_url, podcast.title);
            return { status: 'fulfilled' as const };
        } catch (reason) {
            return { status: 'rejected' as const, reason };
        }
    });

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

const activeRefreshes = new Map<number, Promise<{ insertedCount: number; removedCount: number }>>();

export function refreshPodcastById(podcastId: number, feedUrl: string, title: string) {
    const active = activeRefreshes.get(podcastId);
    if (active) return active;
    const task = refreshPodcast(podcastId, feedUrl, title).finally(() => activeRefreshes.delete(podcastId));
    activeRefreshes.set(podcastId, task);
    return task;
}

async function refreshPodcast(podcastId: number, feedUrl: string, title: string): Promise<{ insertedCount: number; removedCount: number }> {
    const startedAt = Date.now();

    try {
        const feedData = await parsePodcastFeed(feedUrl);
        const updatedAt = new Date().toISOString();
        // An unsubscribe while the feed was loading must not recreate episodes/jobs.
        if (!dbGet('SELECT id FROM podcasts WHERE id = ?', [podcastId])) return { insertedCount: 0, removedCount: 0 };

        const existingEpisodes = dbAll(
            'SELECT id, guid FROM episodes WHERE podcast_id = ?',
            [podcastId]
        ) as Array<{ id: number; guid: string }>;
        const currentGuids = new Set(feedData.episodes.map(episode => episode.guid));
        const staleJobs = dbAll('SELECT id, guid, status FROM ai_ad_jobs WHERE podcast_id = ?', [podcastId])
            .filter(job => !currentGuids.has(job.guid));
        for (const job of staleJobs) {
            discardAiAdJob(job.id);
        }
        const episodeIdsToDelete = existingEpisodes
            .filter(episode => !currentGuids.has(episode.guid))
            .map(episode => episode.id);
        const existingGuids = new Set(existingEpisodes.map(episode => episode.guid));
        const newFeedEpisodes = feedData.episodes.filter(episode => !existingGuids.has(episode.guid));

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
            dbRun(`DELETE FROM listening_activity_events WHERE episode_id IN (${placeholders})`, episodeIdsToDelete);
            dbRun(`DELETE FROM episodes WHERE id IN (${placeholders})`, episodeIdsToDelete);
        }

        const insertedCount = dbInsertEpisodesBatch(podcastId, feedData.episodes);

        const podcastRow = dbGet(
            'SELECT auto_add_listen_later FROM podcasts WHERE id = ?',
            [podcastId]
        ) as { auto_add_listen_later?: number } | undefined;
        const autoAddListenLater = Boolean(podcastRow?.auto_add_listen_later);

        if (autoAddListenLater && existingEpisodes.length > 0 && newFeedEpisodes.length > 0) {
            const newGuids = newFeedEpisodes.map(ep => ep.guid);
            for (let i = 0; i < newGuids.length; i += 200) {
                const chunk = newGuids.slice(i, i + 200);
                const placeholders = chunk.map(() => '?').join(',');
                const newInsertedEpisodes = dbAll(
                    `SELECT id FROM episodes WHERE podcast_id = ? AND guid IN (${placeholders})`,
                    [podcastId, ...chunk]
                ) as Array<{ id: number }>;

                for (const ep of newInsertedEpisodes) {
                    const addedAt = new Date().toISOString();
                    dbRun('DELETE FROM deleted_listen_later WHERE episode_id = ?', [ep.id]);
                    dbRun(
                        `INSERT INTO listen_later (episode_id, added_at)
                         VALUES (?, ?)
                         ON CONFLICT(episode_id) DO UPDATE SET added_at = excluded.added_at`,
                        [ep.id, addedAt]
                    );
                    publishLiveSyncMutation({
                        entityType: 'listen_later',
                        episodeId: ep.id,
                        operation: 'add',
                        serverUpdatedAt: addedAt,
                    });
                }
            }

            logInfo('auto_added_to_listen_later', {
                podcastId,
                title,
                newEpisodesCount: newFeedEpisodes.length,
            });
        }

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
    const refresh = () => { void refreshAllPodcasts().catch(error => logError('auto_refresh_failed', error)); };
    refresh();

    // One discovery schedule for all podcasts. New selected episodes are staged during the normal import.
    setInterval(refresh, REFRESH_INTERVAL).unref();
}
