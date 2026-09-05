const { test } = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const { isPublicIpAddress, publicLookup, safeRemoteFetch, readResponseWithLimit, streamResponseWithLimit } = require('../dist/services/safeRemoteFetch');

test('rejects private, mapped, link-local and special-purpose IPs', async () => {
    for (const address of ['127.0.0.1', '10.0.0.1', '100.64.0.1', '169.254.169.254', '192.168.0.1',
        '0.0.0.0', '224.0.0.1', '::1', '::', '::ffff:7f00:1', '::ffff:192.168.0.1', 'fe90::1', 'fd00::1', 'ff02::1']) {
        assert.equal(isPublicIpAddress(address), false, address);
    }
    for (const address of ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111']) assert.equal(isPublicIpAddress(address), true);
    for (const url of ['http://127.1/', 'http://2130706433/', 'http://[::ffff:7f00:1]/', 'http://localhost./',
        'http://x.localhost/', 'file:///etc/passwd', 'https://user:pass@example.com']) {
        await assert.rejects(safeRemoteFetch(url));
    }
});

test('connector rejects mixed public/private DNS and returns only checked socket addresses', async t => {
    let addresses = [{ address: '1.1.1.1', family: 4 }, { address: '::1', family: 6 }];
    const lookup = t.mock.method(dns, 'lookup', (_host, _options, callback) => callback(null, addresses));
    const resolve = () => new Promise((resolve, reject) => publicLookup('feed.test', { all: true }, (error, result) => error ? reject(error) : resolve(result)));
    await assert.rejects(resolve(), /private/);
    addresses = [{ address: '1.1.1.1', family: 4 }];
    assert.deepEqual(await resolve(), addresses);
    assert.equal(lookup.mock.callCount(), 2, 'one DNS resolution per connection, no second unvalidated lookup');
});

test('redirects recheck literal targets, cancel bodies and strip credentials cross-origin', async t => {
    let target = 'http://127.0.0.1/';
    let cancelled = 0;
    const fetch = t.mock.method(global, 'fetch', async (_url, options) => {
        if (fetch.mock.callCount() === 0) return new Response(new ReadableStream({ cancel() { cancelled++; } }), { status: 302, headers: { location: target } });
        assert.equal(options.headers.has('authorization'), false);
        assert.equal(options.headers.has('cookie'), false);
        assert.ok(options.dispatcher);
        return new Response('ok');
    });
    await assert.rejects(safeRemoteFetch('https://example.com'), /private/);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(cancelled, 1);
    fetch.mock.resetCalls();
    target = 'https://example.org/';
    assert.equal(await (await safeRemoteFetch('https://example.com', { headers: { Authorization: 'secret', Cookie: 'secret' } })).text(), 'ok');
});

test('audio downloads stream to disk with enforced size limits', async () => {
    const fs = require('node:fs/promises');
    const directory = await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(), 'pods-stream-'));
    try {
        const file = directory + '/audio.part';
        await streamResponseWithLimit(new Response('audio'), file, 5);
        assert.equal(await fs.readFile(file, 'utf8'), 'audio');
        await assert.rejects(streamResponseWithLimit(new Response('oversize'), file, 2), /size limit/);
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
});

test('size limits apply before and during streaming and release the body', async () => {
    let cancelled = false;
    const response = new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { 'content-length': '1000' } });
    await assert.rejects(readResponseWithLimit(response, 10), /size limit/);
    assert.equal(cancelled, true);
    await assert.rejects(readResponseWithLimit(new Response('too long'), 3), /size limit/);
    assert.equal(Buffer.from(await readResponseWithLimit(new Response('ok'), 2)).toString(), 'ok');
});
