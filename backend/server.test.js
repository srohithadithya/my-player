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

// ---- text decoding and helpers ----
const { decode, mapLimit } = require('./server');

test('decode unescapes upstream HTML entities', () => {
    assert.strictEqual(decode('Shayad (From &quot;Love Aaj Kal&quot;)'), 'Shayad (From "Love Aaj Kal")');
    assert.strictEqual(decode('Rock &amp; Roll &#039;Live&#039;'), "Rock & Roll 'Live'");
    assert.strictEqual(decode('&amp;quot;'), '&quot;'); // decoded once, not twice
    assert.strictEqual(decode(undefined), undefined);
});

test('mapLimit keeps order and caps concurrency', async () => {
    let active = 0, peak = 0;
    const out = await mapLimit([30, 10, 20, 5, 15], 2, async (ms) => {
        active += 1; peak = Math.max(peak, active);
        await new Promise(r => setTimeout(r, ms));
        active -= 1;
        return ms * 2;
    });
    assert.deepStrictEqual(out, [60, 20, 40, 10, 30]);
    assert.strictEqual(peak, 2);
});

// ---- playlist routes ----
const withServer = async (fn) => {
    const server = app.listen(0);
    try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
};
// Each call comes from its own client IP unless one is given, so the import rate limit doesn't interfere
let ipCounter = 0;
const postImport = (base, url, ip = `10.0.0.${++ipCounter}`) => fetch(`${base}/api/playlist/import`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ url })
});
const samplePlaylist = {
    id: 'p1', name: 'Best &amp; Latest', songCount: 2, image: [],
    songs: [
        { id: 's1', name: 'One', artists: { primary: [{ name: 'A' }] } },
        { id: 's2', name: 'one!', artists: { primary: [{ name: 'a' }] } }
    ]
};

test('import rejects links that are not URLs or not supported', async () => {
    await withServer(async (base) => {
        assert.strictEqual((await postImport(base, 'not a link')).status, 400);
        assert.strictEqual((await postImport(base, 'ftp://jiosaavn.com/x')).status, 400);
        assert.strictEqual((await postImport(base, 'https://music.youtube.com/playlist?list=x')).status, 400);
        // look-alike host must not pass as Spotify or JioSaavn
        assert.strictEqual((await postImport(base, 'https://spotify.com.evil.example/playlist/abc')).status, 400);
    });
});

test('import of a JioSaavn link returns real, de-duplicated tracks', async () => {
    cache.clear();
    let seenParams;
    stubUpstream((path, opts) => { seenParams = opts.params; return ok(samplePlaylist); });
    await withServer(async (base) => {
        const res = await postImport(base, 'https://www.jiosaavn.com/featured/best/abc_');
        const body = await res.json();
        assert.strictEqual(res.status, 200);
        assert.strictEqual(seenParams.link, 'https://www.jiosaavn.com/featured/best/abc_');
        assert.strictEqual(body.name, 'Best & Latest');
        assert.strictEqual(body.tracks.length, 1);
        assert.strictEqual(body.omittedDuplicates, 1);
    });
});

test('Spotify import reports 501 when keys are not configured', async () => {
    const saved = [process.env.SPOTIFY_CLIENT_ID, process.env.SPOTIFY_CLIENT_SECRET];
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
    try {
        await withServer(async (base) => {
            assert.strictEqual((await postImport(base, 'https://open.spotify.com/playlist/37i9dQZF1DX')).status, 501);
            assert.strictEqual((await postImport(base, 'https://open.spotify.com/album/123')).status, 400);
        });
    } finally {
        if (saved[0] !== undefined) process.env.SPOTIFY_CLIENT_ID = saved[0];
        if (saved[1] !== undefined) process.env.SPOTIFY_CLIENT_SECRET = saved[1];
    }
});

test('playlist detail returns songs', async () => {
    cache.clear();
    stubUpstream(() => ok(samplePlaylist));
    await withServer(async (base) => {
        const body = await (await fetch(`${base}/api/playlists/p1`)).json();
        assert.strictEqual(body.type, 'playlist');
        assert.strictEqual(body.songs.length, 1);
    });
});

test('import is limited to 5 requests per minute per client', async () => {
    await withServer(async (base) => {
        const codes = [];
        for (let i = 0; i < 6; i++) codes.push((await postImport(base, 'not a link', '10.9.9.9')).status);
        assert.deepStrictEqual(codes, [400, 400, 400, 400, 400, 429]);
    });
});
