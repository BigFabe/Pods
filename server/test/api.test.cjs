const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
process.env.PODCAST_DB_PATH = ':memory:';
const { default: db, initDatabase, dbRun, dbGet, dbAll, dbInsertEpisodesBatch } = require('../dist/db/database');
const { resolveProgressMutation } = require('../dist/services/progressMerge');
const feed = require('../dist/services/feedParser');
require('../dist/services/meilisearch').getMeiliClient = async () => { throw new Error('test: no remote index'); };
let server, base, podcast, ids;
const request = (route, body, method = 'POST') => fetch(base + route, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
before(async () => {
    initDatabase();
    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use('/podcasts', require('../dist/routes/podcasts').default);
    app.use('/progress', require('../dist/routes/progress').default);
    app.use('/settings', require('../dist/routes/settings').default);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => {
    for (const table of ['listening_activity_events', 'processed_sync_mutations', 'deleted_progress', 'deleted_listen_later',
        'deleted_episodes', 'deleted_podcasts', 'progress', 'listen_later', 'ai_ad_jobs', 'episodes', 'podcasts', 'settings']) dbRun(`DELETE FROM ${table}`);
    podcast = dbRun("INSERT INTO podcasts (feed_url, title) VALUES ('https://example.com/feed', 'Podcast')").lastID;
    dbInsertEpisodesBatch(podcast, Array.from({ length: 5 }, (_, i) => ({ guid: String(i), title: String(i), audioUrl: `https://example.com/${i}.mp3`, duration: 100 })));
    dbRun("UPDATE episodes SET updated_at = '2020-01-01T00:00:00.000Z'");
    ids = dbAll('SELECT id FROM episodes ORDER BY id').map(row => row.id);
});
after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });

test('list pagination never turns negative/invalid limits into unbounded SQLite reads', async () => {
    for (const limit of ['-1', '1.5']) {
        const response = await fetch(`${base}/podcasts/recent?limit=${limit}`);
        assert.equal(response.status, 200);
        assert.equal((await response.json()).length, 1);
    }
    assert.equal((await fetch(`${base}/podcasts/recent?limit=Infinity`)).status, 200);
    assert.equal((await fetch(`${base}/progress/NaN`)).status, 400);
});

test('invalid progress is rejected; duplicate saves do not double-count listening', async () => {
    for (const body of [{ episodeId: ids[0], currentTime: -1 }, { episodeId: ids[0], currentTime: 'bad' },
        { episodeId: -1, currentTime: 0 }, { episodeId: ids[0], currentTime: 5, deviceId: {} }]) {
        assert.equal((await request('/progress/save', body)).status, 400);
    }
    assert.equal((await request('/progress/save', { episodeId: 9999999, currentTime: 5 })).status, 404);
    const body = { episodeId: ids[0], currentTime: 20, duration: 100, clientMutationId: 'mutation-1' };
    const first = await (await request('/progress/save', body)).json();
    const second = await (await request('/progress/save', body)).json();
    assert.deepEqual(second, first);
    assert.equal(dbGet('SELECT COUNT(*) AS count FROM listening_activity_events').count, 1);
});

test('playback settings are validated and saved atomically', async () => {
    assert.equal((await request('/settings/playback', { completionThresholdPercent: 90, defaultPlaybackRate: 8 }, 'PUT')).status, 400);
    assert.equal(dbGet("SELECT value FROM settings WHERE key = 'completion_threshold_percent'"), undefined);
    for (const percent of [null, true, '', -1, 101]) {
        assert.equal((await request('/settings/playback', { completionThresholdPercent: percent }, 'PUT')).status, 400);
    }
});

test('future client clocks do not prevent later progress from another device', () => {
    const resolution = resolveProgressMutation(null, null, {
        currentTime: 10, duration: 100, completed: false,
        clientUpdatedAt: '2099-01-01T00:00:00Z', receivedAt: '2026-09-05T00:00:00Z',
    });
    assert.equal(resolution.state.lastClientUpdatedAt, '2026-09-05T00:00:00Z');
});

test('keyset sync does not skip episodes when earlier rows disappear between pages', async () => {
    const first = await (await fetch(`${base}/podcasts/sync?episodeLimit=2&episodeAfterId=0`)).json();
    assert.deepEqual(first.episodes.modified.map(row => row.id), ids.slice(0, 2));
    dbRun('DELETE FROM episodes WHERE id = ?', [ids[0]]);
    const second = await (await fetch(`${base}/podcasts/sync?episodeLimit=2&episodeOffset=2&episodeAfterId=${first.episodes.nextAfterId}&until=${first.serverTimestamp}`)).json();
    assert.deepEqual(second.episodes.modified.map(row => row.id), ids.slice(2, 4));
    const third = await (await fetch(`${base}/podcasts/sync?episodeLimit=2&episodeOffset=4&episodeAfterId=${second.episodes.nextAfterId}&until=${first.serverTimestamp}`)).json();
    assert.deepEqual(third.episodes.modified.map(row => row.id), ids.slice(4));
    assert.equal(third.episodes.hasMore, false);
    assert.equal((await fetch(`${base}/podcasts/sync?since=invalid`)).status, 400);
});

test('listened sorting uses current progress rather than stale search-cache timestamps', async () => {
    const search = require('../dist/services/episodeSearch');
    await search.reindexAllEpisodes();
    dbRun("INSERT INTO progress (episode_id, current_time, last_updated) VALUES (?, 5, '2026-01-01')", [ids[0]]);
    assert.equal((await search.searchEpisodes('sort:listened', 5, 0)).results[0].id, ids[0]);
    dbRun("INSERT INTO progress (episode_id, current_time, last_updated) VALUES (?, 5, '2026-02-01')", [ids[1]]);
    assert.equal((await search.searchEpisodes('sort:listened', 5, 0)).results[0].id, ids[1]);
});

test('listening statistics prefer recorded activity over seeks and completion positions', () => {
    dbRun('INSERT INTO progress (episode_id, current_time, duration, completed) VALUES (?, 100, 100, 1)', [ids[0]]);
    dbRun("INSERT INTO listening_activity_events (episode_id, listened_seconds, recorded_at) VALUES (?, 5, '2026-01-01')", [ids[0]]);
    assert.equal(require('../dist/services/podcastListeningStats').getPodcastListeningStats().totalListenedSeconds, 5);
});

test('debug previews do not double-count blocked advertising', () => {
    for (const [kind, status] of [['publish', 'published'], ['debug', 'done']]) {
        dbRun(`INSERT INTO ai_ad_jobs (podcast_id, guid, kind, episode_id, episode_json, status, result_json, created_at, updated_at)
            VALUES (?, '0', ?, ?, '{}', ?, ?, '2026-01-01', '2026-01-01')`,
            [podcast, kind, ids[0], status, JSON.stringify({ removedAdSegments: [{ start: 0, end: 5 }] })]);
    }
    const stats = require('../dist/services/blockedAdsStats').getBlockedAdsStats();
    assert.equal(stats.totalBlockedSeconds, 5);
    assert.equal(stats.totalEpisodesCount, 1);
});

test('simultaneous subscriptions cannot leave duplicate or partially inserted podcasts', async t => {
    t.mock.method(feed, 'parsePodcastFeed', async () => {
        await new Promise(resolve => setTimeout(resolve, 5));
        return { title: 'New', description: '', episodes: [] };
    });
    const results = await Promise.all([1, 2].map(() => request('/podcasts/subscribe', { feedUrl: 'https://example.org/feed' })));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal(dbGet("SELECT COUNT(*) AS count FROM podcasts WHERE feed_url = 'https://example.org/feed'").count, 1);
});
