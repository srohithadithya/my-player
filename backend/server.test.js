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
