const { test, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.PODCAST_DB_PATH = ':memory:';
const { default: db, initDatabase, dbGet } = require('../dist/db/database');
after(() => db.close());

test('migrates populated legacy episodes without losing data; reruns safely', () => {
    db.exec(`CREATE TABLE podcasts (id INTEGER PRIMARY KEY, feed_url TEXT UNIQUE, title TEXT, description TEXT, image_url TEXT, author TEXT, last_updated TEXT);
        CREATE TABLE episodes (id INTEGER PRIMARY KEY, podcast_id INTEGER, guid TEXT, title TEXT, description TEXT, audio_url TEXT, duration INTEGER, pub_date TEXT, UNIQUE(podcast_id, guid));
        CREATE TABLE progress (id INTEGER PRIMARY KEY, episode_id INTEGER UNIQUE, current_time REAL, duration REAL, completed INTEGER, last_updated TEXT);
        INSERT INTO podcasts (id, feed_url, title) VALUES (1, 'https://example.com', 'Podcast');
        INSERT INTO episodes (id, podcast_id, guid, title, audio_url) VALUES (1, 1, 'a', 'Episode', 'https://example.com/a.mp3');`);
    initDatabase();
    initDatabase();
    const episode = dbGet('SELECT * FROM episodes WHERE id = 1');
    assert.equal(episode.title, 'Episode');
    assert.ok(Number.isFinite(Date.parse(episode.created_at)));
    assert.ok(Number.isFinite(Date.parse(episode.updated_at)));
    const plan = db.prepare('EXPLAIN QUERY PLAN SELECT * FROM episodes WHERE julianday(updated_at) > julianday(?)').all('2020-01-01');
    assert.match(plan.map(row => row.detail).join(' '), /idx_episodes_sync_time/);
});
