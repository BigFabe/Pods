import { dbGet, dbRun } from '../db/database';

export type ProgressMutationAck = {
    message: string;
    episodeId: number;
    currentTime: number;
    duration: number;
    completed: boolean;
    deleted: boolean;
    lastUpdated: string;
};

export type ListenLaterMutationAck = {
    message: string;
    episodeId: number;
    present: boolean;
    addedAt: string | null;
    lastUpdated: string;
};

export function recordPodcastDeletion(podcastId: number, deletedAt: string) {
    dbRun(
        `INSERT INTO deleted_podcasts (podcast_id, deleted_at)
         VALUES (?, ?)
         ON CONFLICT(podcast_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
        [podcastId, deletedAt]
    );
}

export function recordEpisodeDeletion(episodeId: number, podcastId: number, deletedAt: string) {
    dbRun(
        `INSERT INTO deleted_episodes (episode_id, podcast_id, deleted_at)
         VALUES (?, ?, ?)
         ON CONFLICT(episode_id) DO UPDATE SET
            podcast_id = excluded.podcast_id,
            deleted_at = excluded.deleted_at`,
        [episodeId, podcastId, deletedAt]
    );
}

export function recordProgressDeletion(episodeId: number, deletedAt: string) {
    dbRun(
        `INSERT INTO deleted_progress (episode_id, deleted_at)
         VALUES (?, ?)
         ON CONFLICT(episode_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
        [episodeId, deletedAt]
    );
}

export function recordListenLaterDeletion(episodeId: number, deletedAt: string) {
    dbRun(
        `INSERT INTO deleted_listen_later (episode_id, deleted_at)
         VALUES (?, ?)
         ON CONFLICT(episode_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
        [episodeId, deletedAt]
    );
}

export function getProcessedSyncMutation<T>(mutationId?: string | null): T | null {
    if (!mutationId) {
        return null;
    }

    const row = dbGet(
        'SELECT payload_json FROM processed_sync_mutations WHERE mutation_id = ?',
        [mutationId]
    ) as { payload_json: string } | undefined;

    if (!row?.payload_json) {
        return null;
    }

    return JSON.parse(row.payload_json) as T;
}

export function storeProcessedSyncMutation(
    mutationId: string,
    entityType: string,
    episodeId: number,
    operation: string,
    serverUpdatedAt: string,
    payload: unknown
) {
    dbRun(
        `INSERT INTO processed_sync_mutations (mutation_id, entity_type, episode_id, operation, server_updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(mutation_id) DO UPDATE SET
            entity_type = excluded.entity_type,
            episode_id = excluded.episode_id,
            operation = excluded.operation,
            server_updated_at = excluded.server_updated_at,
            payload_json = excluded.payload_json`,
        [mutationId, entityType, episodeId, operation, serverUpdatedAt, JSON.stringify(payload)]
    );
}
