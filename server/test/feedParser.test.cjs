const { test } = require('node:test');
const assert = require('node:assert/strict');
const remote = require('../dist/services/safeRemoteFetch');
const { parsePodcastFeed } = require('../dist/services/feedParser');
const { mapConcurrent } = require('../dist/services/mapConcurrent');

const rss = items => `<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel><title>Feed</title>${items}</channel></rss>`;

test('invalid dates and durations do not break imports; episodes without GUID stay distinct', async t => {
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(rss([1, 2].map(i => `<item><title>${i}</title><enclosure url="https://example.com/${i}.mp3" type="audio/mpeg"/><pubDate>not a date</pubDate><itunes:duration>invalid:00</itunes:duration></item>`).join(''))));
    const feed = await parsePodcastFeed('https://example.com/feed');
    assert.equal(feed.episodes.length, 2);
    assert.notEqual(feed.episodes[0].guid, feed.episodes[1].guid);
    assert.equal(feed.episodes[0].pubDate, undefined);
    assert.equal(feed.episodes[0].duration, undefined);
});

test('chapter requests are bounded and go through the protected fetch path', async t => {
    let running = 0, peak = 0;
    t.mock.method(remote, 'safeRemoteFetch', async url => {
        if (url.endsWith('/feed')) return new Response(rss(Array.from({ length: 20 }, (_, i) => `<item><guid>${i}</guid><enclosure url="https://example.com/${i}.mp3"/><podcast:chapters url="https://example.com/${i}.json"/></item>`).join('')));
        peak = Math.max(peak, ++running);
        await new Promise(resolve => setTimeout(resolve, 5));
        running--;
        return new Response('{"chapters":[{"startTime":0,"title":"Intro"}]}');
    });
    const feed = await parsePodcastFeed('https://example.com/feed');
    assert.equal(feed.episodes.length, 20);
    assert.ok(peak > 1 && peak <= 4);
    assert.equal(JSON.parse(feed.episodes[0].chaptersJson)[0].title, 'Intro');
});

test('bounded mapper preserves order and drains workers after errors', async () => {
    assert.deepEqual(await mapConcurrent([3, 2, 1], 2, async x => x * 2), [6, 4, 2]);
    let finished = false;
    await assert.rejects(mapConcurrent([0, 1], 2, async x => {
        if (!x) throw new Error('failure');
        await new Promise(resolve => setTimeout(resolve, 5));
        finished = true;
    }), /failure/);
    assert.equal(finished, true);
});
