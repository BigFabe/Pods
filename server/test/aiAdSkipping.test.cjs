const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mkdtempSync } = require('node:fs');

process.env.PODCAST_DB_PATH = ':memory:';
const directory = mkdtempSync(path.join(os.tmpdir(), 'pods-ai-test-'));
process.env.AI_AUDIO_DATA_DIR = directory;
const ai = require('../dist/services/aiAdSkipping');
const remote = require('../dist/services/safeRemoteFetch');
const db = require('../dist/db/database').default;
db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
after(async () => { db.close(); await fs.rm(directory, { recursive: true, force: true }); });

const segments = [
    { id: 10, start: 0, end: 2, text: 'Redaktion' },
    { id: 11, start: 2, end: 4, text: 'Werbung' },
    { id: 12, start: 4, end: 10, text: 'Gespräch' },
];

test('requires real finite transcription timestamps; plain text is never used for cuts', () => {
    for (const data of [{ text: 'Hallo' }, { text: 'Hallo', segments: [] }, { segments: [{ start: null, end: 3, text: 'x' }] },
        { segments: [{ start: NaN, end: 2, text: 'x' }] },
        { segments: [{ start: 2, end: 2, text: 'zero length' }] },
        { segments: [{ start: 20, end: 30, text: 'out of bounds' }] }]) {
        assert.throws(() => ai.normalizeTranscript(data, 10));
    }
    assert.equal(ai.normalizeTranscript({ segments }, 10).length, 3);
});

test('LLM may only select supplied segment IDs; malformed output is not no-ads', () => {
    assert.deepEqual(ai.parseDetectedAds('{"removedAds":[]}', segments), []);
    assert.deepEqual(ai.parseDetectedAds('```json\n{"removedAds":[{"firstSegmentId":11,"lastSegmentId":11}]}\n```', segments),
        [{ start: 2, end: 4, text: 'Werbung' }]);
    for (const content of [undefined, 'not JSON', '{}', 'null', '{"removedAds":null}',
        '{"removedAds":[{"start":2,"end":4}]}', '{"removedAds":[{"firstSegmentId":0,"lastSegmentId":12}]}',
        '{"removedAds":[{"firstSegmentId":12,"lastSegmentId":10}]}']) {
        assert.throws(() => ai.parseDetectedAds(content, segments));
    }
});

test('overlapping detection windows cover the whole transcript with bounded size', () => {
    const source = Array.from({ length: 400 }, (_, i) => ({ id: i, start: i, end: i + 1, text: `Text ${i}` }));
    const windows = ai.detectionWindows(source);
    assert.equal(new Set(windows.flat().map(s => s.id)).size, 400);
    assert.ok(windows.every(w => w.length <= 160));
    assert.ok(windows[1][0].id < windows[0].at(-1).id);
    assert.equal(windows.at(-1).at(-1).id, 399);
    assert.throws(() => ai.detectionWindows([{ id: 0, start: 0, end: 1, text: 'x'.repeat(25000) }]));
});

test('cut ranges merge only overlaps, preserve small editorial gaps and reject unsafe totals', () => {
    const ads = [{ start: 1, end: 3, text: 'a' }, { start: 2, end: 4, text: 'b' }, { start: 4.1, end: 5, text: 'c' }];
    const merged = ai.mergeAdSegments(ads);
    assert.equal(merged.length, 2);
    assert.equal(ads[0].end, 3);
    ai.validateCuts(merged, 20);
    for (const bad of [[{ start: -1, end: 2 }], [{ start: 0, end: 11 }], [{ start: 0, end: 6 }],
        [{ start: 1, end: 3 }, { start: 2, end: 4 }], [{ start: 1, end: NaN }]]) {
        assert.throws(() => ai.validateCuts(bad, 10));
    }
});

test('failed jingle uploads preserve the previously validated file', async () => {
    const input = path.join(directory, 'jingle-fixture.wav');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', input]);
    try {
        await ai.saveJingleAudio(await fs.readFile(input), 'tone.wav');
        const original = await fs.readFile(ai.getJinglePath());
        await assert.rejects(ai.saveJingleAudio(Buffer.from('not audio'), 'invalid.mp3'));
        assert.deepEqual(await fs.readFile(ai.getJinglePath()), original);
        assert.equal((await fs.readdir(directory)).some(name => name.startsWith('jingle-temp-')), false);
    } finally {
        await ai.removeJingleAudio();
    }
});

test('chapters in ads are removed; later chapters use the cut timeline', () => {
    const json = JSON.stringify([{ startTime: 0, title: 'Intro' }, { startTime: 3, title: 'Ad' }, { startTime: 4, title: 'Talk' }, { startTime: 9, title: 'End' }]);
    assert.deepEqual(JSON.parse(ai.remapChapters(json, [{ start: 2, end: 4, text: '' }], 10)),
        [{ startTime: 0, title: 'Intro' }, { startTime: 2, title: 'Talk' }, { startTime: 7, title: 'End' }]);
    assert.equal(ai.remapChapters('invalid', [], 10), null);
    assert.equal(ai.getProcessedAudioPath('../secrets.mp3'), null);
    assert.equal(ai.endpointUrl('https://example.com/v1/', '/audio/transcriptions'), 'https://example.com/v1/audio/transcriptions');
    assert.equal(ai.endpointUrl('https://example.com/v1/audio/transcriptions', '/audio/transcriptions'), 'https://example.com/v1/audio/transcriptions');
});

const settings = {
    transcriptionBaseUrl: 'https://transcribe.invalid/v1', transcriptionApiKey: '', transcriptionModel: 'whisper',
    llmBaseUrl: 'https://llm.invalid/v1', llmApiKey: '', llmModel: 'llm', publicBaseUrl: 'https://pods.invalid', podcastIds: [1],
};

test('real word timestamps separate advertising from editorial text within a coarse segment', () => {
    const payload = { text: 'CSS works. Try Sentry now. Back to CSS.', segments: [{ start: 0, end: 9, text: 'CSS works. Try Sentry now. Back to CSS.' }],
        words: ['CSS', 'works.', 'Try', 'Sentry', 'now.', 'Back', 'to', 'CSS.'].map((word, i) => ({ word, start: i, end: i + 0.75 })) };
    const phrases = ai.normalizeTranscript(payload, 9);
    assert.deepEqual(phrases, [
        { id: 0, start: 0, end: 1.75, text: 'CSS works.' },
        { id: 1, start: 2, end: 4.75, text: 'Try Sentry now.' },
        { id: 2, start: 5, end: 7.75, text: 'Back to CSS.' },
    ]);
    assert.deepEqual(ai.parseDetectedAds('{"removedAds":[{"firstSegmentId":1,"lastSegmentId":1}]}', phrases), [{ start: 2, end: 4.75, text: 'Try Sentry now.' }]);
    assert.throws(() => ai.normalizeTranscript({ text: '', words: [{ word: 'bad', start: NaN, end: 2 }] }, 9), /Zeitstempel/);
    assert.throws(() => ai.normalizeTranscript({ text: 'bad', words: [], segments: [] }, 9), /Zeitstempel/);
});

test('real ASR artifacts: backwards word jitter and zero-length trailing words are tolerated', () => {
    // DeepInfra Qwen3-ASR chunk failure 1: trailing phrase where the last word has end == start.
    assert.deepEqual(ai.normalizeTranscript({ text: 'Talk. something.', words: [
        { word: 'Talk.', start: 0, end: 5 },
        { word: 'something.', start: 619.94, end: 619.94 },
    ] }, 620), [{ id: 0, start: 0, end: 5, text: 'Talk.' }]);
    // DeepInfra Qwen3-ASR chunk failure 2: the next word starts 0.02s before the phrase start.
    assert.deepEqual(ai.normalizeTranscript({ text: 'A B.', words: [
        { word: 'A', start: 246.32, end: 246.5 },
        { word: 'B.', start: 246.3, end: 246.55 },
    ] }, 360), [{ id: 0, start: 246.3, end: 246.55, text: 'B.' }, { id: 1, start: 246.32, end: 246.5, text: 'A' }]);
    // slightly negative first word start is clamped, genuinely broken word times still fail
    assert.deepEqual(ai.normalizeTranscript({ text: 'A.', words: [{ word: 'A.', start: -0.1, end: 0.5 }] }, 5),
        [{ id: 0, start: 0, end: 0.5, text: 'A.' }]);
    assert.deepEqual(ai.normalizeTranscript({ text: 'x', words: [
        { word: 'A', start: 100, end: 100.5 }, { word: 'B', start: 50, end: 50.5 },
    ] }, 360), [
        { id: 0, start: 50, end: 50.5, text: 'B' },
        { id: 1, start: 100, end: 100.5, text: 'A' },
    ]);
    assert.throws(() => ai.normalizeTranscript({ text: 'x', words: [{ word: 'A', start: -5, end: 0.5 }] }, 5), /Zeitstempel/);
    assert.throws(() => ai.normalizeTranscript({ text: 'x', words: [
        { word: 'A', start: 1, end: 0.5 }, { word: 'B', start: 0.5, end: 0.2 },
    ] }, 5), /Zeitstempel/);
});

test('DeepInfra uses canonical endpoints and bounded non-reasoning JSON; other providers stay compatible', async t => {
    for (const base of ['https://api.deepinfra.com/v1/', 'https://api.deepinfra.com/v1/openai', 'https://api.deepinfra.com/v1/openai/chat/completions']) {
        assert.equal(ai.endpointUrl(base, '/chat/completions'), 'https://api.deepinfra.com/v1/openai/chat/completions');
    }
    assert.equal(ai.endpointUrl('https://api.deepinfra.com/v1', '/audio/transcriptions'), 'https://api.deepinfra.com/v1/audio/transcriptions');
    let isDeepInfra = true;
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (String(url).includes('/audio/transcriptions')) return Response.json({ text: 'test', segments: [{ start: 0, end: 1, text: 'test' }] });
        const body = JSON.parse(init.body);
        assert.equal(body.max_tokens, 4096);
        assert.equal(body.reasoning_effort, isDeepInfra ? 'none' : undefined);
        assert.match(body.messages[1].content, /^Erkenne die Werbung/);
        if (isDeepInfra) {
            assert.equal(url, 'https://api.deepinfra.com/v1/openai/chat/completions');
            assert.equal(body.response_format.type, 'json_schema');
            assert.equal(body.response_format.json_schema.strict, true);
            assert.deepEqual(body.response_format.json_schema.schema.required, ['removedAds']);
        } else assert.deepEqual(body.response_format, { type: 'json_object' });
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"removedAds":[]}' } }] });
    });
    assert.equal((await ai.testAiAdSkippingConnection({ ...settings, llmBaseUrl: 'https://api.deepinfra.com/v1', llmModel: 'zai-org/GLM-5.3' })).success, true);
    isDeepInfra = false;
    assert.equal((await ai.testAiAdSkippingConnection(settings)).success, true);
});

test('real ffmpeg: failed detection retries the exact cached source and transcript; publishes verified cut', async t => {
    const audioPath = path.join(directory, 'fixture.wav');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10', audioPath]);
    const audio = await fs.readFile(audioPath);
    let downloads = 0;
    let transcriptions = 0;
    let detections = 0;
    t.mock.method(remote, 'safeRemoteFetch', async () => { downloads++; return new Response(audio); });
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (String(url).includes('/audio/transcriptions')) {
            if (init.body.get('file').name === 'test.mp3') return Response.json({ segments });
            transcriptions++;
            assert.equal(init.body.get('response_format'), 'verbose_json');
            assert.deepEqual(init.body.getAll('timestamp_granularities[]'), ['segment', 'word']);
            return Response.json({ text: 'Redaktion Werbung Gespräch', segments });
        }
        detections++;
        return Response.json({ choices: [{ finish_reason: 'stop', message: {
            content: detections === 1 ? 'broken JSON' : '{"removedAds":[{"firstSegmentId":1,"lastSegmentId":1}]}',
        } }] });
    });
    const episode = { title: 'Fixture', audioUrl: 'https://audio.invalid/dynamic.mp3', chaptersJson: JSON.stringify([{ startTime: 4, title: 'Talk' }]) };
    await assert.rejects(ai.prepareAiEpisode(settings, episode, 1, true), /JSON/);
    const stages = [];
    const prepared = await ai.prepareAiEpisode(settings, episode, 1, true, stage => stages.push(stage));
    assert.equal(downloads, 1);
    assert.equal(transcriptions, 1);
    assert.equal(detections, 2);
    assert.equal(prepared.artifact.duration, 8);
    assert.deepEqual(JSON.parse(prepared.artifact.chaptersJson), [{ startTime: 2, title: 'Talk' }]);
    const file = ai.getProcessedAudioPath(new URL(prepared.artifact.audioUrl).pathname.split('/').pop());
    assert.ok(Math.abs(await ai.probeDuration(file) - 8) < 0.1);
    assert.ok(prepared.artifact.fileSizeBytes > 0);
    assert.ok(stages.includes('cut'));
    await ai.prepareAiEpisode({ ...settings, llmModel: 'new-llm' }, episode, 1, false);
    assert.equal(downloads, 1);
    assert.equal(transcriptions, 1, 'changing only the LLM must not transcribe again');
    assert.equal(detections, 3);
});

test('no-ads episodes are still served from the analyzed local audio, never the dynamic original URL', async t => {
    const audio = await fs.readFile(path.join(directory, 'fixture.wav'));
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    t.mock.method(globalThis, 'fetch', async url => String(url).includes('/audio/transcriptions')
        ? Response.json({ text: 'Redaktion', segments: [{ start: 0, end: 10, text: 'Redaktion' }] })
        : Response.json({ choices: [{ message: { content: '{"removedAds":[]}' }, finish_reason: 'stop' }] }));
    const prepared = await ai.prepareAiEpisode(settings, { title: 'No ads', audioUrl: 'https://dynamic.invalid/ad.mp3' }, 2, true);
    assert.equal(prepared.result.removedAdSegments.length, 0);
    assert.equal(prepared.artifact.duration, 10);
    assert.ok(prepared.artifact.audioUrl.startsWith('https://pods.invalid/api/'));
});

test('chunks transcribe in parallel with bounded uploads and correctly ordered source timestamps', async t => {
    const audioPath = path.join(directory, 'long.mp3');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '1210', '-b:a', '16k', audioPath]);
    const audio = await fs.readFile(audioPath);
    let chunks = 0, active = 0, peak = 0, release;
    const overlap = new Promise(resolve => { release = resolve; });
    let timeout;
    t.after(() => clearTimeout(timeout));
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (String(url).includes('/audio/transcriptions')) {
            if (init.body.get('file').name === 'test.mp3') return Response.json({ segments });
            chunks++;
            assert.ok(init.body.get('file').size < 5 * 1024 * 1024);
            active++; peak = Math.max(peak, active);
            // Time the wait between uploads, excluding initial FFmpeg encoding on slow machines.
            if (chunks === 1) timeout = setTimeout(release, 10000);
            if (chunks === 2) { clearTimeout(timeout); release(); }
            await overlap;
            active--;
            return Response.json({ text: 'Talk', segments: [{ start: 11, end: 12, text: 'Chunk' }] });
        }
        return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' } }] });
    });
    const { result } = await ai.prepareAiEpisode(settings, { title: 'Long', audioUrl: 'https://long.invalid/audio' }, 3, false);
    assert.equal(chunks, 3);
    assert.equal(peak, 2);
    assert.deepEqual(result.transcriptSegments.map(s => s.start), [11, 601, 1201]);
});

test('unsafe cuts keep the analysis available but never produce a published artifact', async t => {
    const audio = await fs.readFile(path.join(directory, 'fixture.wav'));
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    t.mock.method(globalThis, 'fetch', async url => String(url).includes('/audio/transcriptions')
        ? Response.json({ segments: [{ start: 0, end: 10, text: 'Suspicious' }] })
        : Response.json({ choices: [{ message: { content: '{"removedAds":[{"firstSegmentId":0,"lastSegmentId":0}]}' } }] }));
    let analysis;
    await assert.rejects(ai.prepareAiEpisode(settings, { title: 'Safety', audioUrl: 'https://safety.invalid/a' }, 4, true,
        (_stage, result) => { if (result) analysis = result; }), /Sicherheitsstopp/);
    assert.equal(analysis.removedAdSegments.length, 1);
});

test('Text-only provider uses JSON and actual clip boundaries, including a short final tail', async t => {
    const endpoint = 'https://stt.invalid/v1/audio/transcriptions';
    const config = { ...settings, transcriptionBaseUrl: endpoint, transcriptionModel: 'openai/whisper-large-v3-turbo' };
    const audio = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=10.2:sample_rate=16000', '-f', 'wav', 'pipe:1']);
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    let uploads = 0;
    let probe = { text: 'Hello' };
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (url !== endpoint) return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' }, finish_reason: 'stop' }] });
        assert.equal(init.body.get('model'), config.transcriptionModel);
        if (init.body.get('response_format') !== 'json') {
            assert.equal(init.body.get('file').name, 'test.mp3');
            return new Response(null, { status: init.body.get('response_format') === 'verbose_json' ? 501 : 422 });
        }
        assert.equal(init.body.has('timestamp_granularities[]'), false);
        if (init.body.get('file').name === 'test.mp3') return Response.json(probe);
        uploads++;
        return Response.json({ text: ' Test ' });
    });
    assert.equal((await ai.testAiAdSkippingConnection(config)).transcription.ok, true);
    probe = { unexpected: true };
    assert.equal((await ai.testAiAdSkippingConnection(config)).transcription.ok, false);
    probe = { text: 'Hello' };
    const { result } = await ai.prepareAiEpisode(config, { title: 'Test', audioUrl: 'https://audio.invalid/test.wav' }, 1001, false);
    assert.equal(uploads, 2);
    assert.deepEqual(result.transcriptSegments, [
        { id: 0, start: 0, end: 5, text: 'Test' },
        { id: 1, start: 5, end: 10.2, text: 'Test' },
    ]);
});

test('detects segment-only, diarized and JSON timings on the same host without masking failures', async t => {
    const config = { ...settings, transcriptionBaseUrl: 'https://stt.invalid/v1' };
    let calls = [];
    let accept;
    t.mock.method(globalThis, 'fetch', async (url, { body }) => {
        if (!url.endsWith('/audio/transcriptions')) return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' } }] });
        const format = [body.get('response_format'), ...body.getAll('timestamp_granularities[]')].join('/');
        calls.push(format);
        if (typeof accept === 'number') return new Response('private error', { status: accept });
        if (format === accept) return Response.json({ segments: [{ start: 0, end: 1, text: 'Hello', speaker: 'A' }] });
        return new Response(null, { status: 400 });
    });
    for (accept of ['verbose_json/segment/word', 'verbose_json/segment', 'verbose_json', 'diarized_json', 'json']) {
        calls = [];
        const { transcription } = await ai.testAiAdSkippingConnection(config);
        assert.equal(transcription.ok, true);
        assert.match(transcription.message, /Zeitstempel-Format/);
        assert.equal(calls.at(-1), accept);
    }
    for (accept of [401, 403, 429, 500, 503]) {
        calls = [];
        const { transcription } = await ai.testAiAdSkippingConnection(config);
        assert.equal(transcription.ok, false);
        assert.equal(calls.length, 1);
        assert.doesNotMatch(transcription.message, /private error/);
    }
});

test('diarization limits uploads and retries only the interrupted chunk with correct offsets', async t => {
    const file = path.join(directory, 'diarized.mp3');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '260', '-b:a', '16k', file]);
    const audio = await fs.readFile(file);
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    let interrupted;
    let retries = 0;
    let attempts = 0;
    t.mock.method(globalThis, 'fetch', async (url, { body }) => {
        if (!url.endsWith('/audio/transcriptions')) return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' } }] });
        if (body.get('response_format') !== 'diarized_json') return new Response(null, { status: 501 });
        if (body.get('file').name === 'test.mp3') return Response.json({ segments });
        assert.ok(body.get('file').size < 850000);
        if (!attempts++) {
            interrupted = body;
            throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_SOCKET' } });
        }
        if (body === interrupted && retries++ === 0) throw new TypeError('fetch failed');
        return Response.json({ segments: [{ start: 11, end: 12, text: 'Speaker' }] });
    });
    const { result } = await ai.prepareAiEpisode(settings, { title: 'Talk', audioUrl: 'https://audio.invalid/test' }, 1002, false);
    assert.equal(attempts, 5);
    assert.equal(retries, 2);
    assert.deepEqual(result.transcriptSegments.map(s => s.start), [11, 121, 241]);
});

test('connection errors expose only the network code and permanent errors are not retried', async t => {
    let calls = 0;
    const audio = await fs.readFile(path.join(directory, 'fixture.wav'));
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    t.mock.method(globalThis, 'fetch', async (_, { body }) => {
        if (body.get('file').name === 'test.mp3') return Response.json({ segments });
        calls++;
        throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND', message: 'private' } });
    });
    await assert.rejects(ai.prepareAiEpisode(settings, { title: 'Talk', audioUrl: 'https://audio.invalid/test' }, 1003, false), error => {
        assert.match(error.message, /Chunk 1\/1.*ENOTFOUND/);
        assert.doesNotMatch(error.message, /private/);
        return true;
    });
    assert.equal(calls, 1);
});

test('transcription uploads omit large episode metadata from every five-second clip', async t => {
    const metadata = path.join(directory, 'episode.ffmetadata');
    const source = path.join(directory, 'tagged.mp3');
    await fs.writeFile(metadata, ';FFMETADATA1\ncomment=' + 'episode-metadata'.repeat(50000) +
        '\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=10000\ntitle=episode-chapter\n');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=10:sample_rate=16000',
        '-i', metadata, '-map_metadata', '1', '-map_chapters', '1', source]);
    const audio = await fs.readFile(source);
    assert.ok(audio.length > 800000);
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    let uploads = 0;
    t.mock.method(globalThis, 'fetch', async (url, { body }) => {
        if (!url.endsWith('/audio/transcriptions')) return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' } }] });
        const file = body.get('file');
        if (file.name !== 'test.mp3') {
            uploads++;
            const clip = Buffer.from(await file.arrayBuffer());
            assert.ok(clip.length > 25000 && clip.length < 35000, `Unexpected clip size: ${clip.length}`);
            assert.equal(clip.includes('episode-metadata'), false);
            assert.equal(clip.includes('episode-chapter'), false);
        }
        return Response.json({ text: 'Hello' });
    });
    await ai.prepareAiEpisode(settings, { title: 'Tagged', audioUrl: 'https://audio.invalid/tagged.mp3' }, 1004, false);
    assert.equal(uploads, 2);
});

test('only explicit token-limit errors split clips, with bounded retries and complete cached text', async t => {
    const audio = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=5:sample_rate=16000', '-f', 'wav', 'pipe:1']);
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    const episode = { title: 'Limit', audioUrl: 'https://audio.invalid/test.wav' };
    const calls = [];
    let failure = 'Transcription stopped at a token limit and is incomplete. private';
    const responses = [null, 'First', null, '', 'Last'];
    t.mock.method(globalThis, 'fetch', async (url, { body }) => {
        if (!url.endsWith('/audio/transcriptions')) return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' } }] });
        const file = body.get('file');
        if (file.name === 'test.mp3') return Response.json({ text: 'Hello' });
        // 48 kbit/s MP3 plus frame padding, rounded to the closest quarter second.
        calls.push(Math.round((file.size - 700) / 6000 * 4) / 4);
        const text = responses.shift();
        return text == null ? Response.json({ error: { message: failure } }, { status: 422 }) : Response.json({ text });
    });
    const { result } = await ai.prepareAiEpisode(settings, episode, 1005, false);
    assert.deepEqual(result.transcriptSegments, [{ id: 0, start: 0, end: 5, text: 'First Last' }]);
    await ai.prepareAiEpisode({ ...settings, llmModel: 'other' }, episode, 1005, false);
    assert.deepEqual(calls, [5, 2.5, 2.5, 1.25, 1.25]);
    calls.length = 0;
    await assert.rejects(ai.prepareAiEpisode(settings, episode, 1006, false), /HTTP 422: Tokenlimit/);
    assert.deepEqual(calls, [5, 2.5, 1.25]);
    failure = 'Invalid model private';
    calls.length = 0;
    await assert.rejects(ai.prepareAiEpisode(settings, episode, 1006, false), error => {
        assert.match(error.message, /HTTP 422/);
        assert.doesNotMatch(error.message, /private/);
        return true;
    });
    assert.deepEqual(calls, [5]);
});

test('episode downloads follow six tracking redirects but still bound loops and reject private targets', async t => {
    const episode = { title: 'Redirects', audioUrl: 'https://tracker.invalid/0' };
    let calls = 0;
    let destination = 'audio';
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        calls++;
        assert.equal(init.redirect, 'manual');
        assert.equal(init.headers.get('user-agent'), 'Pods/2.0 (Podcast Client)');
        const hop = Number(url.pathname.slice(1));
        if (hop === 6 && destination === 'audio') return new Response('audio');
        const location = hop === 6 && destination === 'private' ? 'http://127.0.0.1/' : 'https://hop' + hop + '.invalid/' + (hop + 1);
        return new Response(null, { status: 302, headers: { location } });
    });
    t.mock.method(remote, 'streamResponseWithLimit', async response => {
        assert.equal(await response.text(), 'audio');
        throw new Error('reached audio stream');
    });
    await assert.rejects(ai.prepareAiEpisode(settings, episode, 1007, false), /reached audio stream/);
    assert.equal(calls, 7);
    calls = 0;
    destination = 'private';
    await assert.rejects(ai.prepareAiEpisode(settings, episode, 1008, false), /private/);
    assert.equal(calls, 7);
    calls = 0;
    destination = 'endless';
    await assert.rejects(ai.prepareAiEpisode(settings, episode, 1009, false), /redirect limit/);
    assert.equal(calls, 11);
});

test('only llama-server startup failures retry the same probe and clip once on CPU', async t => {
    const audio = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=5:sample_rate=16000', '-f', 'wav', 'pipe:1']);
    t.mock.method(remote, 'safeRemoteFetch', async () => new Response(audio));
    const calls = [];
    let cpuFails = false;
    t.mock.method(globalThis, 'fetch', async (url, { body }) => {
        if (!url.endsWith('/audio/transcriptions')) return Response.json({ choices: [{ message: { content: '{"removedAds":[]}' } }] });
        const device = body.get('device');
        if (body.get('response_format') !== 'json') {
            assert.equal(device, null);
            return Response.json({ error: { message: 'Unsupported format' } }, { status: 501 });
        }
        calls.push([body.get('file').name, device]);
        if (cpuFails || device !== 'cpu') {
            return Response.json({ error: { message: "llama-server did not become ready for 'private'." } }, { status: 501 });
        }
        return Response.json({ text: 'Hello' });
    });
    const { result } = await ai.prepareAiEpisode(settings, { title: 'Test', audioUrl: 'https://audio.invalid/test' }, 1010, false);
    assert.equal(result.transcript, 'Hello');
    assert.deepEqual(calls, [['test.mp3', null], ['test.mp3', 'cpu'], ['chunk.mp3', null], ['chunk.mp3', 'cpu']]);
    cpuFails = true;
    calls.length = 0;
    const { transcription } = await ai.testAiAdSkippingConnection(settings);
    assert.equal(transcription.ok, false);
    assert.match(transcription.message, /501.*llama-server/);
    assert.doesNotMatch(transcription.message, /private/);
    assert.deepEqual(calls, [['test.mp3', null], ['test.mp3', 'cpu']]);
});
