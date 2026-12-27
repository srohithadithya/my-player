const test = require('node:test');
const assert = require('node:assert');
const { formatTrack, mergeDuplicates } = require('./server');

test('formatTrack picks 500x500 cover, 320kbps audio, joins artists', () => {
    const t = formatTrack({
        id: '1', name: 'Song', language: 'telugu', duration: 200,
        artists: { primary: [{ name: 'A' }, { name: 'B' }] },
        image: [{ quality: '50x50', url: 'small' }, { quality: '500x500', url: 'big' }],
        downloadUrl: [{ quality: '96kbps', url: 'lo' }, { quality: '320kbps', url: 'hi' }]
    });
    assert.deepStrictEqual(t, {
        id: '1', title: 'Song', artist: 'A, B', cover: 'big', lang: 'telugu',
        audioUrl: 'hi', duration: 200, platform: 'JioSaavn'
    });
});

test('formatTrack uses fallbacks when fields are missing', () => {
    const t = formatTrack({ id: '2', name: 'X' }, { artist: 'Fallback', cover: 'c', platform: 'P' });
    assert.strictEqual(t.artist, 'Fallback');
    assert.strictEqual(t.cover, 'c');
    assert.strictEqual(t.audioUrl, '');
    assert.strictEqual(t.lang, 'Unknown');
    assert.strictEqual(t.platform, 'P');
});

test('mergeDuplicates ignores case and punctuation', () => {
    const out = mergeDuplicates([
        { title: 'Kesariya', artist: 'Arijit Singh' },
        { title: 'kesariya!', artist: 'arijit singh' },
        { title: 'Other', artist: 'Arijit Singh' }
    ]);
    assert.strictEqual(out.length, 2);
});

// ---- cache ----
const { saavn, saavnHttp, cache, rateLimit, app } = require('./server');

const stubUpstream = (impl) => {
    let calls = 0;
    saavnHttp.get = async (...args) => { calls += 1; return impl(...args); };
    return () => calls;
};
const ok = (data) => ({ data: { success: true, data } });

test('saavn caches repeat requests', async () => {
    cache.clear();
    const calls = stubUpstream(() => ok({ n: 1 }));
    assert.deepStrictEqual(await saavn('/x', { q: 'a' }), { n: 1 });
    assert.deepStrictEqual(await saavn('/x', { q: 'a' }), { n: 1 });
    assert.strictEqual(calls(), 1);
});

test('saavn shares one upstream call between concurrent requests', async () => {
    cache.clear();
    const calls = stubUpstream(() => new Promise(r => setTimeout(() => r(ok('v')), 20)));
    const [a, b] = await Promise.all([saavn('/y'), saavn('/y')]);
    assert.strictEqual(a, 'v');
    assert.strictEqual(b, 'v');
    assert.strictEqual(calls(), 1);
});

test('saavn serves stale data when upstream fails', async () => {
    cache.clear();
    cache.set('/z?', { data: 'old', at: Date.now() - 60 * 60 * 1000 }); // 1h old: expired but within stale window
    stubUpstream(() => { const e = new Error('429'); e.response = { status: 429 }; throw e; });
    assert.strictEqual(await saavn('/z'), 'old');
});

test('saavn throws when upstream fails and nothing is cached', async () => {
    cache.clear();
    stubUpstream(() => { throw new Error('down'); });
    await assert.rejects(saavn('/none'), /down/);
});

// ---- rate limiting ----
test('rateLimit blocks after the limit and sets Retry-After', () => {
    const mw = rateLimit({ limit: 2, windowMs: 60000 });
    const run = () => {
        const res = { headers: {}, statusCode: 200, set(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json() { return this; } };
        let passed = false;
        mw({ ip: '1.2.3.4' }, res, () => { passed = true; });
        return { passed, res };
    };
    assert.ok(run().passed);
    assert.ok(run().passed);
    const third = run();
    assert.strictEqual(third.passed, false);
    assert.strictEqual(third.res.statusCode, 429);
    assert.ok(Number(third.res.headers['Retry-After']) > 0);
});

// ---- HTTP behaviour ----
test('search returns 503 with Retry-After when upstream throttles', async () => {
    cache.clear();
    stubUpstream(() => { const e = new Error('Request failed with status code 429'); e.response = { status: 429 }; throw e; });
    const server = app.listen(0);
    try {
        const res = await fetch(`http://127.0.0.1:${server.address().port}/api/search/songs?q=test`);
        assert.strictEqual(res.status, 503);
        assert.strictEqual(res.headers.get('retry-after'), '30');
    } finally {
        server.close();
    }
});
