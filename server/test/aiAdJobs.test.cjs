const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const { mkdtempSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
process.env.PODCAST_DB_PATH = ':memory:';
const directory = mkdtempSync(path.join(os.tmpdir(), 'pods-jobs-test-'));
process.env.AI_AUDIO_DATA_DIR = directory;
const { default: db, initDatabase, dbRun, dbGet, dbAll, dbInsertEpisodesBatch } = require('../dist/db/database');
const jobs = require('../dist/services/aiAdJobs');
const search = require('../dist/services/episodeSearch');
const meili = require('../dist/services/meilisearch');
const feed = require('../dist/services/feedParser');
const { refreshPodcastById } = require('../dist/services/podcastRefresher');
const { normalizeAiAdSkippingSettings } = require('../dist/services/aiAdSettings');
let server;
let base;
let podcast;
const source = { guid: 'new', title: 'New episode', audioUrl: 'https://feed.invalid/dynamic.mp3', duration: 100, pubDate: new Date('2020-01-01'), chaptersJson: '[{"startTime":90,"title":"End"}]', fileSizeBytes: 100000 };
const artifact = { audioUrl: 'https://pods.invalid/api/settings/ai-ad-skipping/audio/episode-1-0123456789abcdef.mp3', duration: 80, fileSizeBytes: 90000, chaptersJson: '[{"startTime":70,"title":"End"}]' };
const result = { episodeId: 0, transcript: 'Hello', transcriptSegments: [], removedAdStrings: [], removedAdSegments: [], message: 'Done' };
function select(ids) {
    dbRun('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['ai_ad_skipping_settings', JSON.stringify(normalizeAiAdSkippingSettings({ podcastIds: ids }))]);
}
async function json(route, options) {
    const response = await fetch(`${base}${route}`, options);
    assert.equal(response.status, 200);
    return response.json();
}
before(async () => {
    initDatabase();
    // Keep real in-process search-cache updates; no external Meilisearch service is needed for these tests.
    meili.getMeiliClient = async () => { throw new Error('test: remote index disabled'); };
    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use('/api/podcasts', require('../dist/routes/podcasts').default);
    app.use('/api/settings', require('../dist/routes/settings').default);
    app.use('/api/search', require('../dist/routes/search').default);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
    for (const table of ['ai_ad_jobs', 'listen_later', 'progress', 'episodes', 'podcasts', 'settings', 'deleted_podcasts', 'deleted_episodes', 'deleted_listen_later']) dbRun(`DELETE FROM ${table}`);
    podcast = dbRun('INSERT INTO podcasts (feed_url, title, auto_add_listen_later) VALUES (?, ?, 1)', ['https://feed.invalid/rss', 'Podcast']).lastID;
    select([podcast]);
    await search.reindexAllEpisodes();
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); db.close(); await fs.rm(directory, { recursive: true, force: true }); });

test('worker settings validate bounds, persist, and survive saves from older clients', async () => {
    select([]);
    assert.equal((await json('/api/settings/ai-ad-skipping')).transcriptionWorkers, 2);
    const save = body => fetch(`${base}/api/settings/ai-ad-skipping`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await save({ transcriptionWorkers: 3, llmWorkers: 1 })).status, 200);
    assert.equal((await save({ llmModel: 'updated' })).status, 200);
    const saved = await json('/api/settings/ai-ad-skipping');
    assert.equal(saved.transcriptionWorkers, 3);
    assert.equal(saved.llmWorkers, 1);
    for (const value of [0, -1, 9, 1.5, '2', null]) assert.equal((await save({ llmWorkers: value })).status, 400);
    assert.equal((await json('/api/settings/ai-ad-skipping')).llmWorkers, 1);
});

test('distinct jobs execute concurrently up to the limit and cannot be claimed twice', async () => {
    dbInsertEpisodesBatch(podcast, ['a', 'b', 'c'].map(guid => ({ ...source, guid })));
    const finish = [];
    const prepare = () => new Promise(resolve => finish.push(() => resolve({ artifact, result })));
    const first = jobs.runNextAiAdJob(prepare);
    const second = jobs.runNextAiAdJob(prepare);
    assert.equal(finish.length, 2);
    assert.equal(await jobs.runNextAiAdJob(prepare), false);
    assert.equal(dbAll("SELECT id FROM ai_ad_jobs WHERE status = 'running'").length, 2);
    finish.forEach(resolve => resolve());
    await Promise.all([first, second]);
    assert.equal(await jobs.runNextAiAdJob(async () => ({ artifact, result })), true);
    assert.equal(dbAll("SELECT id FROM ai_ad_jobs WHERE status = 'published'").length, 3);
});

test('new selected episodes are staged once and absent from every public read/sync/search surface', async () => {
    assert.equal(dbInsertEpisodesBatch(podcast, [source]), 0);
    dbInsertEpisodesBatch(podcast, [{ ...source, audioUrl: 'https://changed.invalid/audio' }]);
    assert.equal(dbAll('SELECT * FROM ai_ad_jobs').length, 1);
    assert.equal(JSON.parse(dbGet('SELECT episode_json FROM ai_ad_jobs').episode_json).audioUrl, source.audioUrl);
    assert.deepEqual(await json(`/api/podcasts/${podcast}/episodes`), []);
    assert.deepEqual(await json('/api/podcasts/recent'), []);
    assert.deepEqual(await json('/api/podcasts/listen-later'), []);
    assert.deepEqual((await json('/api/podcasts/sync/full')).episodes, []);
    assert.deepEqual((await json('/api/podcasts/sync')).episodes.modified, []);
    assert.deepEqual((await json('/api/search/episodes?q=New')).results, []);
    const visibleJobs = await json('/api/settings/ai-ad-skipping/jobs');
    assert.equal(visibleJobs[0].title, source.title);
    assert.equal(visibleJobs[0].status, 'queued');
    assert.equal(visibleJobs[0].episode_json, undefined, 'queue API must not leak original audio URLs');
});

test('publication is atomic, uses fresh sync timestamps, populates listen later and survives feed updates', async () => {
    dbInsertEpisodesBatch(podcast, [source]);
    const before = await json('/api/podcasts/sync/full');
    await new Promise(resolve => setTimeout(resolve, 5));
    await jobs.runNextAiAdJob(async () => ({ artifact, result }));
    const job = dbGet('SELECT * FROM ai_ad_jobs');
    assert.equal(job.status, 'published');
    const episode = dbGet('SELECT * FROM episodes');
    assert.equal(episode.audio_url, artifact.audioUrl);
    assert.equal(episode.duration, 80);
    assert.equal(episode.file_size_bytes, 90000);
    assert.equal(episode.chapters_json, artifact.chaptersJson);
    assert.ok(episode.updated_at > before.serverTimestamp);
    const delta = await json(`/api/podcasts/sync?since=${encodeURIComponent(before.serverTimestamp)}`);
    assert.equal(delta.episodes.modified.length, 1);
    assert.equal(delta.episodes.modified[0].audio_url, artifact.audioUrl);
    assert.equal(delta.listenLater.modified.length, 1);
    assert.equal((await search.searchEpisodes('New', 10, 0)).results.length, 1);
    assert.equal(jobs.publishAiAdJob(job.id, artifact, result), null, 'a job can only publish once');
    const publishedTime = episode.updated_at;
    dbInsertEpisodesBatch(podcast, [source]);
    assert.equal(dbGet('SELECT updated_at FROM episodes').updated_at, publishedTime, 'unchanged refresh produces no spurious sync change');
    select([]);
    dbInsertEpisodesBatch(podcast, [{ ...source, title: 'Updated title', audioUrl: 'https://new-ads.invalid/episode', duration: 200 }]);
    const refreshed = dbGet('SELECT * FROM episodes');
    assert.equal(refreshed.title, 'Updated title');
    assert.equal(refreshed.audio_url, artifact.audioUrl);
    assert.equal(refreshed.duration, artifact.duration);
    assert.equal(refreshed.chapters_json, artifact.chaptersJson);
    assert.equal(dbAll('SELECT * FROM listen_later').length, 1);
});

test('errors hold episodes back; retry and restart recovery cannot publish an unprocessed original', async () => {
    dbInsertEpisodesBatch(podcast, [source]);
    await jobs.runNextAiAdJob(async () => { throw new Error('Provider unavailable'); });
    const job = dbGet('SELECT * FROM ai_ad_jobs');
    assert.equal(job.status, 'failed');
    assert.equal(job.error, 'Provider unavailable');
    assert.equal(job.attempts, 1);
    assert.equal(dbAll('SELECT * FROM episodes').length, 0);
    select([]);
    dbInsertEpisodesBatch(podcast, [source]);
    assert.equal(dbAll('SELECT * FROM episodes').length, 0, 'deselecting must not bypass a held job');
    assert.equal(jobs.retryAiAdJob(job.id), true);
    assert.equal(jobs.retryAiAdJob(job.id), false);
    dbRun("UPDATE ai_ad_jobs SET status = 'running'");
    jobs.recoverAiAdJobs();
    assert.equal(dbGet('SELECT status FROM ai_ad_jobs').status, 'queued');
    await jobs.runNextAiAdJob(async () => ({ artifact, result }));
    assert.equal(dbAll('SELECT * FROM episodes').length, 1);
    assert.equal(dbGet('SELECT attempts FROM ai_ad_jobs').attempts, 2);
});

test('published episodes and unselected podcasts are not retroactively staged', () => {
    select([]);
    dbInsertEpisodesBatch(podcast, [source]);
    select([podcast]);
    dbInsertEpisodesBatch(podcast, [source]);
    assert.equal(dbAll('SELECT * FROM ai_ad_jobs').length, 0);
    assert.equal(dbGet('SELECT audio_url FROM episodes').audio_url, source.audioUrl);
    const id = dbGet('SELECT id FROM episodes').id;
    const debugId = jobs.queueDebugEpisode(id);
    assert.equal(jobs.queueDebugEpisode(id), debugId);
    assert.equal(dbAll('SELECT * FROM episodes').length, 1);
});

test('serial worker rejects overlapping execution and does not recreate an unsubscribed podcast', async () => {
    dbInsertEpisodesBatch(podcast, [source]);
    let finish;
    const pending = jobs.runNextAiAdJob(() => new Promise(resolve => { finish = resolve; }));
    assert.equal(await jobs.runNextAiAdJob(async () => ({ artifact, result })), false);
    const response = await fetch(`${base}/api/podcasts/${podcast}`, { method: 'DELETE' });
    assert.equal(response.status, 200);
    finish({ artifact, result });
    await pending;
    assert.equal(dbAll('SELECT * FROM episodes').length, 0);
    assert.equal(dbAll('SELECT * FROM ai_ad_jobs').length, 0);
});

test('AI selection adds no parallel discovery timer; the regular refresh stages new episodes', async t => {
    const { startAutoRefresh } = require('../dist/services/podcastRefresher');
    const timers = [];
    t.mock.method(globalThis, 'setInterval', (callback, delay) => { timers.push({ callback, delay }); return { unref() {} }; });
    t.mock.method(feed, 'parsePodcastFeed', async () => ({ title: 'Podcast', description: '', episodes: [source] }));
    startAutoRefresh();
    await refreshPodcastById(podcast, 'https://feed.invalid/rss', 'Podcast');
    assert.equal(timers.length, 1);
    assert.equal(timers[0].delay, 60 * 60 * 1000);
    timers[0].callback();
    await refreshPodcastById(podcast, 'https://feed.invalid/rss', 'Podcast');
    assert.equal(dbAll('SELECT * FROM ai_ad_jobs').length, 1);
    assert.equal(dbAll('SELECT * FROM episodes').length, 0);
});

test('feed discovery queues immediately, deduplicates concurrent refreshes, and removed pending episodes cannot publish', async t => {
    let parses = 0;
    t.mock.method(feed, 'parsePodcastFeed', async () => {
        parses++;
        return { title: 'Podcast', description: '', episodes: [source] };
    });
    await Promise.all([refreshPodcastById(podcast, 'https://feed.invalid/rss', 'Podcast'), refreshPodcastById(podcast, 'https://feed.invalid/rss', 'Podcast')]);
    assert.equal(parses, 1);
    assert.equal(dbAll('SELECT * FROM ai_ad_jobs').length, 1);
    assert.equal(dbAll('SELECT * FROM episodes').length, 0);
    t.mock.method(feed, 'parsePodcastFeed', async () => ({ title: 'Podcast', description: '', episodes: [] }));
    await refreshPodcastById(podcast, 'https://feed.invalid/rss', 'Podcast');
    assert.equal(dbAll('SELECT * FROM ai_ad_jobs').length, 0);
    assert.equal(await jobs.runNextAiAdJob(async () => ({ artifact, result })), false);
});

test('debug starts as a short background request; legacy destructive replacement is rejected', async () => {
    select([]);
    dbInsertEpisodesBatch(podcast, [source]);
    const id = dbGet('SELECT id FROM episodes').id;
    const response = await fetch(`${base}/api/settings/ai-ad-skipping/debug-episode`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ episodeId: id }),
    });
    assert.equal(response.status, 202);
    const { jobId } = await response.json();
    assert.equal((await json(`/api/settings/ai-ad-skipping/jobs/${jobId}`)).status, 'queued');
    await jobs.runNextAiAdJob(async () => ({ artifact, result: { ...result, episodeId: id } }));
    const done = await json(`/api/settings/ai-ad-skipping/jobs/${jobId}`);
    assert.equal(done.status, 'done');
    assert.equal(done.result.episodeId, id);
    assert.deepEqual(done.audio, artifact);
    const legacy = await fetch(`${base}/api/settings/ai-ad-skipping/process-episode`, { method: 'POST' });
    assert.equal(legacy.status, 409);
    assert.equal(dbGet('SELECT audio_url FROM episodes').audio_url, source.audioUrl);
    dbInsertEpisodesBatch(podcast, [source]);
    const refreshed = dbGet('SELECT * FROM episodes');
    assert.equal(refreshed.audio_url, source.audioUrl, 'debug audio must not leak into a later feed refresh');
    assert.equal(refreshed.duration, source.duration);
});

test('feed refresh also preserves media already replaced by older debug implementations', () => {
    select([]);
    dbInsertEpisodesBatch(podcast, [source]);
    dbRun('UPDATE episodes SET audio_url = ?, duration = 70', [artifact.audioUrl]);
    dbInsertEpisodesBatch(podcast, [source]);
    const episode = dbGet('SELECT * FROM episodes');
    assert.equal(episode.audio_url, artifact.audioUrl);
    assert.equal(episode.duration, 70);
});

test('publication rolls back completely if an episode insert fails', () => {
    dbInsertEpisodesBatch(podcast, [source]);
    const id = dbGet('SELECT id FROM ai_ad_jobs').id;
    dbRun("UPDATE ai_ad_jobs SET status = 'running'");
    dbRun("CREATE TRIGGER fail_episode BEFORE INSERT ON episodes BEGIN SELECT RAISE(ABORT, 'test rollback'); END");
    try {
        assert.throws(() => jobs.publishAiAdJob(id, artifact, result), /test rollback/);
        assert.equal(dbGet('SELECT status FROM ai_ad_jobs').status, 'running');
        assert.equal(dbGet('SELECT artifact_json FROM ai_ad_jobs').artifact_json, null);
        assert.equal(dbAll('SELECT * FROM episodes').length, 0);
    } finally { dbRun('DROP TRIGGER fail_episode'); }
});

test('end-to-end: discover, download once, cut, publish, sync, stream with Range and debug local output', async t => {
    const { execFileSync } = require('node:child_process');
    const remote = require('../dist/services/safeRemoteFetch');
    const fixture = path.join(directory, 'end-to-end.wav');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=800:duration=10', fixture]);
    const audio = await fs.readFile(fixture);
    let downloads = 0;
    t.mock.method(remote, 'safeRemoteFetch', async () => { downloads++; return new Response(audio); });
    const fetchHttp = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (String(url).startsWith(base)) return fetchHttp(url, init);
        if (String(url).includes('/audio/transcriptions')) return Response.json({ text: 'Talk Ad Talk', segments: [
            { start: 0, end: 2, text: 'Talk' }, { start: 2, end: 4, text: 'Ad' }, { start: 4, end: 8, text: 'Talk' },
        ] });
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"removedAds":[{"firstSegmentId":1,"lastSegmentId":1}]}' } }] });
    });
    const settings = normalizeAiAdSkippingSettings({ podcastIds: [podcast], publicBaseUrl: base,
        transcriptionBaseUrl: 'https://transcribe.invalid/v1', transcriptionModel: 'whisper',
        llmBaseUrl: 'https://llm.invalid/v1', llmModel: 'llm' });
    const saved = await fetch(`${base}/api/settings/ai-ad-skipping`, { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) });
    assert.equal(saved.status, 200);
    dbInsertEpisodesBatch(podcast, [{ ...source, duration: 10 }]);
    assert.deepEqual((await json('/api/podcasts/sync/full')).episodes, []);
    await jobs.runNextAiAdJob();
    assert.equal(dbGet('SELECT status FROM ai_ad_jobs').status, 'published');
    const episode = (await json('/api/podcasts/sync/full')).episodes[0];
    assert.equal(episode.duration, 8);
    assert.equal(downloads, 1);
    const stream = await fetch(episode.audio_url, { headers: { Range: 'bytes=0-99' } });
    assert.equal(stream.status, 206);
    assert.match(stream.headers.get('content-range'), /^bytes 0-99\//);
    assert.equal((await stream.arrayBuffer()).byteLength, 100);
    const debugId = jobs.queueDebugEpisode(episode.id);
    await jobs.runNextAiAdJob();
    assert.equal(jobs.getAiAdJob(debugId).status, 'done');
    assert.equal(downloads, 1, 'debugging processed audio reads the local file without SSRF or downloading another ad variant');
    const preview = jobs.getAiAdJob(debugId).audio;
    assert.equal(preview.duration, 6);
    assert.equal(dbGet('SELECT audio_url FROM episodes WHERE id = ?', [episode.id]).audio_url, episode.audio_url);
    const previewStream = await fetch(preview.audioUrl, { headers: { Range: 'bytes=0-99' } });
    assert.equal(previewStream.status, 206);
    assert.equal((await previewStream.arrayBuffer()).byteLength, 100);
    dbRun("UPDATE ai_ad_jobs SET status = 'failed'");
    dbRun("UPDATE episodes SET audio_url = 'https://feed.invalid/reset.mp3'");
    assert.equal(jobs.getAiAdJob(debugId).audio, null);
    assert.equal((await fetch(preview.audioUrl)).status, 404, 'only completed previews are served');
    dbRun("UPDATE episodes SET audio_url = ?", [preview.audioUrl]);
    assert.equal(jobs.retryAiAdJob(debugId), true);
    await jobs.runNextAiAdJob();
    assert.equal(jobs.getAiAdJob(debugId).status, 'done');
    assert.equal(downloads, 1);
    const url = episode.audio_url;
    await fetch(`${base}/api/podcasts/${podcast}`, { method: 'DELETE' });
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(preview.audioUrl)).status, 404);
});
