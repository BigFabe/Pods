const { test, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.PODCAST_DB_PATH = ':memory:';
const db = require('../dist/db/database').default;
db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
const { withTranscriptionWorker, withLlmWorker, settleAiTasks } = require('../dist/services/aiAdConcurrency');
const setLimits = (transcriptionWorkers, llmWorkers) => db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('ai_ad_skipping_settings', JSON.stringify({ transcriptionWorkers, llmWorkers }));
const turn = () => new Promise(resolve => setImmediate(resolve));
after(() => db.close());

test('provider pools are independent, global, bounded and respect reduced limits', async () => {
    setLimits(2, 1);
    const transcribe = [], detect = [];
    const tasks = [
        ...Array.from({ length: 4 }, () => withTranscriptionWorker(() => new Promise(resolve => transcribe.push(resolve)))),
        ...Array.from({ length: 3 }, () => withLlmWorker(() => new Promise(resolve => detect.push(resolve)))),
    ];
    assert.equal(transcribe.length, 2);
    assert.equal(detect.length, 1);
    transcribe[0](); await turn();
    assert.equal(transcribe.length, 3);
    setLimits(1, 1);
    transcribe[1](); await turn();
    assert.equal(transcribe.length, 3, 'do not start another task while the lowered limit is occupied');
    transcribe[2](); await turn();
    assert.equal(transcribe.length, 4);
    transcribe[3]();
    detect[0](); await turn();
    assert.equal(detect.length, 2);
    detect[1](); await turn();
    assert.equal(detect.length, 3);
    detect[2]();
    await settleAiTasks(tasks);
});

test('failure releases its slot, but the job waits for all sibling work before retry', async () => {
    setLimits(1, 1);
    let release, finished = false;
    const tasks = [
        withTranscriptionWorker(async () => { throw new Error('provider failed'); }),
        withTranscriptionWorker(() => new Promise(resolve => { release = resolve; })),
    ];
    const result = settleAiTasks(tasks).catch(error => { finished = true; return error; });
    await turn();
    assert.equal(typeof release, 'function');
    assert.equal(finished, false);
    release();
    assert.match((await result).message, /provider failed/);
    assert.equal(await withTranscriptionWorker(async () => 'retry works'), 'retry works');
});
