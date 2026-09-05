import { Router, Request, Response } from 'express';
import { dbRun, dbGet } from '../db/database';
import { positiveIdParam } from '../services/requestValidation';
import {
    getProcessedSyncMutation,
    ProgressMutationAck,
    recordListenLaterDeletion,
    recordProgressDeletion,
    storeProcessedSyncMutation,
} from '../services/syncState';
import {
    ProgressRow,
    resolveProgressMutation,
    shouldApplyProgressReset,
} from '../services/progressMerge';
import { publishLiveSyncMutation } from '../services/liveSyncEvents';
import { recordListeningActivity } from '../services/listeningStats';
import {
    getCompletionThresholdPercent,
    isCompletionThresholdReached,
} from '../services/playbackSettings';

const router = Router();
router.param('episodeId', positiveIdParam);
const INITIAL_LISTENING_CAP_SECONDS = 30;
const MAX_LISTENED_DELTA_PER_MUTATION_SECONDS = 30;
const MAX_EFFECTIVE_PLAYBACK_RATE = 3;
const LISTENING_GRACE_SECONDS = 3;

// Save/update playback progress
router.post('/save', (req: Request, res: Response) => {
    try {
        const {
            episodeId,
            currentTime,
            duration,
            clientMutationId,
            clientUpdatedAt,
            deviceId,
            sessionId,
        } = req.body || {};
        if (!Number.isSafeInteger(episodeId) || episodeId <= 0
            || typeof currentTime !== 'number' || !Number.isFinite(currentTime) || currentTime < 0
            || (duration !== undefined && (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0))
            || [clientMutationId, deviceId, sessionId].some(value => value != null && (typeof value !== 'string' || value.length > 200))
            || (clientUpdatedAt != null && (typeof clientUpdatedAt !== 'string' || !Number.isFinite(Date.parse(clientUpdatedAt))))) {
            return res.status(400).json({ error: 'Invalid progress mutation' });
        }
        if (!dbGet('SELECT id FROM episodes WHERE id = ?', [episodeId])) {
            return res.status(404).json({ error: 'Episode not found' });
        }
        const updatedAt = new Date().toISOString();
        const duplicateAck = getProcessedSyncMutation<ProgressMutationAck>(clientMutationId);

        if (duplicateAck) {
            return res.json(duplicateAck);
        }

        if (!episodeId || currentTime === undefined) {
            return res.status(400).json({ error: 'Episode ID and current time are required' });
        }

        const numericEpisodeId = Number(episodeId);
        const existing = dbGet(
            'SELECT * FROM progress WHERE episode_id = ?',
            [episodeId]
        ) as ProgressRow | undefined;
        const deletedProgress = dbGet(
            'SELECT deleted_at FROM deleted_progress WHERE episode_id = ?',
            [episodeId]
        ) as { deleted_at: string } | undefined;
        const completionThresholdPercent = getCompletionThresholdPercent();
        const resolution = resolveProgressMutation(existing ?? null, deletedProgress?.deleted_at ?? null, {
            currentTime,
            duration,
            completed: isCompletionThresholdReached(currentTime, duration || existing?.duration, completionThresholdPercent),
            clientUpdatedAt,
            deviceId,
            sessionId,
            receivedAt: updatedAt,
        });

        const payload: ProgressMutationAck = resolution.kind === 'deleted'
            ? {
                message: 'Progress ignored because a newer reset already exists',
                episodeId: numericEpisodeId,
                currentTime: 0,
                duration: 0,
                completed: false,
                deleted: true,
                lastUpdated: resolution.deletedAt,
            }
            : {
                message: resolution.shouldPersistState ? 'Progress saved' : 'Progress unchanged',
                episodeId: numericEpisodeId,
                currentTime: resolution.state.currentTime,
                duration: resolution.state.duration,
                completed: resolution.state.completed,
                deleted: false,
                lastUpdated: resolution.state.lastUpdated,
            };

        if (resolution.kind === 'progress') {
            if (resolution.shouldPersistState) {
                dbRun('DELETE FROM deleted_progress WHERE episode_id = ?', [episodeId]);
                dbRun(`
                  INSERT INTO progress (
                    episode_id,
                    current_time,
                    duration,
                    completed,
                    last_updated,
                    last_client_updated_at,
                    source_device_id,
                    source_session_id
                  )
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(episode_id)
                  DO UPDATE SET
                    current_time = excluded.current_time,
                    duration = excluded.duration,
                    completed = excluded.completed,
                    last_updated = excluded.last_updated,
                    last_client_updated_at = excluded.last_client_updated_at,
                    source_device_id = excluded.source_device_id,
                    source_session_id = excluded.source_session_id
                `, [
                    episodeId,
                    resolution.state.currentTime,
                    resolution.state.duration,
                    resolution.state.completed ? 1 : 0,
                    resolution.state.lastUpdated,
                    resolution.state.lastClientUpdatedAt,
                    resolution.state.sourceDeviceId,
                    resolution.state.sourceSessionId,
                ]);

                const listenedDeltaSeconds = calculateListenedDeltaSeconds(
                    existing ?? null,
                    currentTime,
                    resolution.state.lastClientUpdatedAt
                );

                if (listenedDeltaSeconds > 0) {
                    recordListeningActivity(
                        numericEpisodeId,
                        listenedDeltaSeconds,
                        resolution.state.lastClientUpdatedAt,
                        resolution.state.sourceDeviceId,
                        resolution.state.sourceSessionId,
                    );
                }
            } else if (resolution.shouldPersistMetadata) {
                dbRun(
                    `UPDATE progress
                     SET last_client_updated_at = ?,
                         source_device_id = ?,
                         source_session_id = ?
                     WHERE episode_id = ?`,
                    [
                        resolution.state.lastClientUpdatedAt,
                        resolution.state.sourceDeviceId,
                        resolution.state.sourceSessionId,
                        episodeId,
                    ]
                );
            }

            if (resolution.state.completed) {
                recordListenLaterDeletion(numericEpisodeId, resolution.state.lastUpdated);
                dbRun('DELETE FROM listen_later WHERE episode_id = ?', [episodeId]);
            }
        }

        if (clientMutationId) {
            storeProcessedSyncMutation(
                clientMutationId,
                'progress',
                numericEpisodeId,
                payload.deleted ? 'delete' : 'upsert',
                payload.lastUpdated,
                payload
            );
        }

        if (resolution.kind === 'progress' && resolution.shouldPersistState) {
            publishLiveSyncMutation({
                entityType: 'progress',
                episodeId: numericEpisodeId,
                operation: 'upsert',
                serverUpdatedAt: resolution.state.lastUpdated,
                sourceDeviceId: resolution.state.sourceDeviceId,
                sourceSessionId: resolution.state.sourceSessionId,
            });

            if (resolution.state.completed) {
                publishLiveSyncMutation({
                    entityType: 'listen_later',
                    episodeId: numericEpisodeId,
                    operation: 'remove',
                    serverUpdatedAt: resolution.state.lastUpdated,
                    sourceDeviceId: resolution.state.sourceDeviceId,
                    sourceSessionId: resolution.state.sourceSessionId,
                });
            }
        }

        res.json(payload);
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

        res.json(progress ?? null);
    } catch (error) {
        console.error('Error fetching progress:', error);
        res.status(500).json({ error: 'Failed to fetch progress' });
    }
});

// Reset/delete progress for an episode
router.delete('/:episodeId', (req: Request, res: Response) => {
    try {
        const { episodeId } = req.params;
        const numericEpisodeId = Number(episodeId);
        const deletedAt = new Date().toISOString();
        const clientMutationId = typeof req.query.clientMutationId === 'string'
            ? req.query.clientMutationId
            : undefined;
        const clientUpdatedAt = typeof req.query.clientUpdatedAt === 'string'
            ? req.query.clientUpdatedAt
            : undefined;
        const duplicateAck = getProcessedSyncMutation<ProgressMutationAck>(clientMutationId);

        if (duplicateAck) {
            return res.json(duplicateAck);
        }

        const existing = dbGet(
            'SELECT * FROM progress WHERE episode_id = ?',
            [episodeId]
        ) as ProgressRow | undefined;
        const shouldDelete = shouldApplyProgressReset(existing ?? null, clientUpdatedAt, deletedAt);

        const payload: ProgressMutationAck = shouldDelete
            ? {
                message: 'Progress reset',
                episodeId: numericEpisodeId,
                currentTime: 0,
                duration: 0,
                completed: false,
                deleted: true,
                lastUpdated: deletedAt,
            }
            : {
                message: 'Progress reset ignored because newer progress already exists',
                episodeId: numericEpisodeId,
                currentTime: Number(existing?.current_time ?? 0),
                duration: Number(existing?.duration ?? 0),
                completed: Boolean(existing?.completed),
                deleted: false,
                lastUpdated: existing?.last_updated ?? deletedAt,
            };

        if (shouldDelete) {
            recordProgressDeletion(numericEpisodeId, deletedAt);
            dbRun('DELETE FROM progress WHERE episode_id = ?', [episodeId]);
        }

        if (clientMutationId) {
            storeProcessedSyncMutation(
                clientMutationId,
                'progress',
                numericEpisodeId,
                payload.deleted ? 'delete' : 'upsert',
                payload.lastUpdated,
                payload
            );
        }

        if (shouldDelete) {
            publishLiveSyncMutation({
                entityType: 'progress',
                episodeId: numericEpisodeId,
                operation: 'delete',
                serverUpdatedAt: deletedAt,
            });
        }

        res.json(payload);
    } catch (error) {
        console.error('Error resetting progress:', error);
        res.status(500).json({ error: 'Failed to reset progress' });
    }
});

export default router;

function calculateListenedDeltaSeconds(
    existing: ProgressRow | null,
    incomingCurrentTime: unknown,
    incomingTimestamp: string,
): number {
    const nextCurrentTime = normalizeProgressNumber(incomingCurrentTime);
    const previousCurrentTime = normalizeProgressNumber(existing?.current_time);
    const rawForwardDelta = nextCurrentTime - previousCurrentTime;

    if (rawForwardDelta <= 0) {
        return 0;
    }

    const previousTimestamp = normalizeProgressTimestamp(existing?.last_client_updated_at)
        ?? normalizeProgressTimestamp(existing?.last_updated);

    if (!previousTimestamp) {
        return roundProgressSeconds(Math.min(rawForwardDelta, INITIAL_LISTENING_CAP_SECONDS));
    }

    const elapsedMs = Date.parse(incomingTimestamp) - Date.parse(previousTimestamp);
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
        return roundProgressSeconds(Math.min(rawForwardDelta, INITIAL_LISTENING_CAP_SECONDS));
    }

    const maxCredibleDelta = Math.min(
        MAX_LISTENED_DELTA_PER_MUTATION_SECONDS,
        (elapsedMs / 1000) * MAX_EFFECTIVE_PLAYBACK_RATE + LISTENING_GRACE_SECONDS,
    );

    return roundProgressSeconds(Math.min(rawForwardDelta, maxCredibleDelta));
}

function normalizeProgressNumber(value: unknown): number {
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) {
        return 0;
    }

    return Math.max(0, numeric);
}

function normalizeProgressTimestamp(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }

    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) {
        return null;
    }

    return new Date(parsed).toISOString();
}

function roundProgressSeconds(value: number): number {
    return Math.round(value * 10) / 10;
}
