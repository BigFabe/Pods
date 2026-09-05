import db, { dbAll, dbGet, dbInsertEpisodesBatch, dbRun, type FeedEpisode } from '../db/database';
import { getAiAdSkippingSettings } from './aiAdSettings';
import { prepareAiEpisode, removeJobWorkspace, removeProcessedAudio, type AiAdSkippingDebugResult, type AudioArtifact } from './aiAdSkipping';
import { upsertEpisodesByPodcastId } from './episodeSearch';
import { publishLiveSyncMutation } from './liveSyncEvents';

export type AiAdJob = {
    id: number; podcast_id: number; guid: string; kind: 'publish' | 'debug'; episode_id: number | null;
    episode_json: string; status: 'queued' | 'running' | 'failed' | 'published' | 'done'; stage: string;
    error: string | null; result_json: string | null; artifact_json: string | null; attempts: number;
    created_at: string; updated_at: string;
};

export function discardAiAdJob(id: number) {
    const job = dbGet('SELECT status, artifact_json FROM ai_ad_jobs WHERE id = ?', [id]);
    if (!job) return;
    dbRun('DELETE FROM ai_ad_jobs WHERE id = ?', [id]);
    // Running jobs notice their deletion before publishing and clean up their own workspace.
    if (job.status !== 'running') void removeJobWorkspace(id).catch(error => console.error('AI cleanup failed:', error));
    if (job.artifact_json) void removeProcessedAudio(JSON.parse(job.artifact_json).audioUrl).catch(error => console.error('AI audio cleanup failed:', error));
}

export function listAiAdJobs() {
    return dbAll(`SELECT j.id, j.podcast_id, j.episode_id, j.kind, j.status, j.stage, j.error, j.attempts,
        j.created_at, j.updated_at, p.title AS podcast_title, json_extract(j.episode_json, '$.title') AS title
        FROM ai_ad_jobs j JOIN podcasts p ON p.id = j.podcast_id
        ORDER BY CASE WHEN j.status IN ('queued', 'running', 'failed') THEN 0 ELSE 1 END, j.id DESC LIMIT 100`);
}

export function getAiAdJob(id: number) {
    const job = dbGet('SELECT * FROM ai_ad_jobs WHERE id = ?', [id]) as AiAdJob | undefined;
    if (!job) return null;
    return {
        id: job.id, status: job.status, stage: job.stage, error: job.error,
        result: job.result_json ? JSON.parse(job.result_json) : null,
        audio: ['done', 'published'].includes(job.status) && job.artifact_json ? JSON.parse(job.artifact_json) : null,
    };
}

export function getAiAdJobForEpisode(episodeId: number) {
    const episode = dbGet('SELECT podcast_id, guid FROM episodes WHERE id = ?', [episodeId]) as { podcast_id: number; guid: string } | undefined;
    if (!episode) return null;
    const job = dbGet(`SELECT * FROM ai_ad_jobs
        WHERE (episode_id = ? OR (podcast_id = ? AND guid = ?))
        ORDER BY
            CASE
                WHEN status IN ('done', 'published') THEN 1
                WHEN status IN ('running', 'queued') THEN 2
                ELSE 3
            END,
            id DESC
        LIMIT 1`, [episodeId, episode.podcast_id, episode.guid]) as AiAdJob | undefined;
    if (!job) return null;
    return {
        id: job.id, status: job.status, stage: job.stage, error: job.error,
        result: job.result_json ? JSON.parse(job.result_json) : null,
        audio: ['done', 'published'].includes(job.status) && job.artifact_json ? JSON.parse(job.artifact_json) : null,
    };
}

export function retryAiAdJob(id: number): boolean {
    return dbRun("UPDATE ai_ad_jobs SET status = 'queued', stage = 'queued', error = NULL, updated_at = ? WHERE id = ? AND status = 'failed'",
        [new Date().toISOString(), id]).changes > 0;
}

export function queueDebugEpisode(episodeId: number): number | null {
    const episode = dbGet('SELECT * FROM episodes WHERE id = ?', [episodeId]);
    if (!episode) return null;
    const existing = dbGet("SELECT id, status FROM ai_ad_jobs WHERE podcast_id = ? AND guid = ? AND kind = 'debug'", [episode.podcast_id, episode.guid]);
    if (existing) {
        if (existing.status === 'failed' || existing.status === 'done') {
            dbRun("UPDATE ai_ad_jobs SET status = 'queued', stage = 'queued', error = NULL, result_json = NULL, updated_at = ? WHERE id = ?",
                [new Date().toISOString(), existing.id]);
        }
        return existing.id;
    }
    const published = dbGet("SELECT artifact_json FROM ai_ad_jobs WHERE podcast_id = ? AND guid = ? AND kind = 'publish' AND status = 'published'", [episode.podcast_id, episode.guid]);
    const localAudioFile = published?.artifact_json
        ? new URL(JSON.parse(published.artifact_json).audioUrl).pathname.split('/').pop() : undefined;
    const now = new Date().toISOString();
    return dbRun(`INSERT INTO ai_ad_jobs (podcast_id, guid, kind, episode_id, episode_json, created_at, updated_at)
        VALUES (?, ?, 'debug', ?, ?, ?, ?)`, [episode.podcast_id, episode.guid, episode.id, JSON.stringify({
        guid: episode.guid, title: episode.title, audioUrl: episode.audio_url, chaptersJson: episode.chapters_json, localAudioFile,
    }), now, now]).lastID;
}

// Runs synchronously in one transaction: publication and its sync timestamp are inseparable.
export function publishAiAdJob(jobId: number, artifact: AudioArtifact, result: AiAdSkippingDebugResult): number | null {
    return db.transaction(() => {
        const job = dbGet("SELECT * FROM ai_ad_jobs WHERE id = ? AND kind = 'publish' AND status = 'running'", [jobId]) as AiAdJob | undefined;
        if (!job || !dbGet('SELECT id FROM podcasts WHERE id = ?', [job.podcast_id])) return null;
        const source = JSON.parse(job.episode_json) as FeedEpisode;
        if (source.pubDate) source.pubDate = new Date(source.pubDate);
        const now = new Date().toISOString();
        dbRun("UPDATE ai_ad_jobs SET status = 'published', stage = 'published', artifact_json = ?, error = NULL, updated_at = ? WHERE id = ?",
            [JSON.stringify(artifact), now, jobId]);
        dbInsertEpisodesBatch(job.podcast_id, [source]);
        const episode = dbGet('SELECT id FROM episodes WHERE podcast_id = ? AND guid = ?', [job.podcast_id, job.guid]);
        dbRun('UPDATE ai_ad_jobs SET episode_id = ?, result_json = ? WHERE id = ?',
            [episode.id, JSON.stringify({ ...result, episodeId: episode.id }), jobId]);
        const podcast = dbGet('SELECT auto_add_listen_later FROM podcasts WHERE id = ?', [job.podcast_id]);
        if (podcast.auto_add_listen_later) {
            dbRun('DELETE FROM deleted_listen_later WHERE episode_id = ?', [episode.id]);
            dbRun('INSERT OR IGNORE INTO listen_later (episode_id, added_at) VALUES (?, ?)', [episode.id, now]);
        }
        return episode.id as number;
    })();
}

let working = 0;
export async function runNextAiAdJob(prepare = prepareAiEpisode): Promise<boolean> {
    const settings = getAiAdSkippingSettings();
    if (working >= Math.max(settings.transcriptionWorkers, settings.llmWorkers)) return false;
    working++;
    let job: AiAdJob | undefined;
    try {
        // Ignore jobs belonging to an unsubscribed podcast. They can never be published.
        job = dbGet(`SELECT j.* FROM ai_ad_jobs j JOIN podcasts p ON p.id = j.podcast_id
            WHERE j.status = 'queued' ORDER BY CASE WHEN j.kind = 'publish' THEN 0 ELSE 1 END, j.id LIMIT 1`) as AiAdJob | undefined;
        if (!job) return false;
        const claimed = dbRun("UPDATE ai_ad_jobs SET status = 'running', stage = 'download', attempts = attempts + 1, error = NULL, updated_at = ? WHERE id = ? AND status = 'queued'",
            [new Date().toISOString(), job.id]);
        if (!claimed.changes) return false;
        const episode = JSON.parse(job.episode_json);
        const prepared = await prepare(settings, { ...episode, id: job.episode_id }, job.id, job.kind === 'publish', (stage, result) => {
            dbRun("UPDATE ai_ad_jobs SET stage = ?, result_json = COALESCE(?, result_json), updated_at = ? WHERE id = ? AND status = 'running'",
                [stage, result ? JSON.stringify(result) : null, new Date().toISOString(), job!.id]);
        });
        if (!prepared.artifact) throw new Error('Keine geprüfte Audiodatei erzeugt.');
        if (job.kind === 'publish') {
            dbRun("UPDATE ai_ad_jobs SET artifact_json = ? WHERE id = ? AND status = 'running'", [JSON.stringify(prepared.artifact), job.id]);
            const id = publishAiAdJob(job.id, prepared.artifact, prepared.result);
            if (id) {
                const listenLater = dbGet('SELECT added_at FROM listen_later WHERE episode_id = ?', [id]);
                if (listenLater) publishLiveSyncMutation({ entityType: 'listen_later', episodeId: id, operation: 'add', serverUpdatedAt: listenLater.added_at });
                // Cache invalidation happens before the optional remote search-index update.
                void upsertEpisodesByPodcastId(job.podcast_id).catch(error => console.error('AI search update failed:', error));
            } else {
                await removeProcessedAudio(prepared.artifact.audioUrl);
            }
            await removeJobWorkspace(job.id).catch(error => console.error('AI workspace cleanup failed:', error));
        } else {
            const now = new Date().toISOString();
            const completed = dbRun("UPDATE ai_ad_jobs SET status = 'done', stage = 'done', result_json = ?, artifact_json = ?, updated_at = ? WHERE id = ? AND status = 'running'",
                [JSON.stringify(prepared.result), JSON.stringify(prepared.artifact), now, job.id]);
            if (!completed.changes) {
                await removeProcessedAudio(prepared.artifact.audioUrl);
            } else {
                // Replace the episode's audio with the ad-blocked version
                const epId = job.episode_id || (dbGet('SELECT id FROM episodes WHERE podcast_id = ? AND guid = ?', [job.podcast_id, job.guid]) as { id: number } | undefined)?.id;
                if (epId) {
                    dbRun(`UPDATE episodes SET audio_url = ?, duration = ?, chapters_json = ?, file_size_bytes = ?, updated_at = ? WHERE id = ?`,
                        [prepared.artifact.audioUrl, prepared.artifact.duration, prepared.artifact.chaptersJson, prepared.artifact.fileSizeBytes, now, epId]);
                    void upsertEpisodesByPodcastId(job.podcast_id).catch(error => console.error('AI search update failed:', error));
                }
            }
            if (job.artifact_json) {
                const previous = JSON.parse(job.artifact_json) as AudioArtifact;
                if (previous.audioUrl !== prepared.artifact.audioUrl) await removeProcessedAudio(previous.audioUrl);
            }
        }
        return true;
    } catch (error) {
        if (job) dbRun("UPDATE ai_ad_jobs SET status = 'failed', stage = 'failed', error = ?, updated_at = ? WHERE id = ? AND status = 'running'",
            [error instanceof Error ? error.message.slice(0, 1000) : 'Verarbeitung fehlgeschlagen', new Date().toISOString(), job.id]);
        return true;
    } finally {
        if (job && !dbGet('SELECT id FROM ai_ad_jobs WHERE id = ?', [job.id])) {
            await removeJobWorkspace(job.id).catch(error => console.error('AI cleanup failed:', error));
        }
        working--;
    }
}

export function recoverAiAdJobs() {
    dbRun("UPDATE ai_ad_jobs SET status = 'queued', stage = 'queued' WHERE status = 'running'");
}

export function startAiAdWorker() {
    recoverAiAdJobs();
    const tick = async () => {
        try {
            const settings = getAiAdSkippingSettings();
            await Promise.all(Array.from({ length: Math.max(settings.transcriptionWorkers, settings.llmWorkers) }, async () => {
                while (await runNextAiAdJob()) { /* drain with bounded episode and provider concurrency */ }
            }));
        }
        catch (error) { console.error('AI worker failed:', error); }
    };
    void tick();
    const timer = setInterval(() => { void tick(); }, 2000);
    timer.unref();
}
