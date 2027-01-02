require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 5000;

// Render sits behind one proxy; trust it so req.ip is the real client address
app.set('trust proxy', 1);
app.use(cors({ origin: '*' })); // public read-only API used by web and Android builds
app.use(express.json({ limit: '100kb' }));

// ==========================================
// ROUTE: Server Health Check
// ==========================================
app.get('/', (req, res) => {
    res.status(200).json({
        service: 'AuraPlay Core API',
        status: 'Online & Secure',
        version: '1.0.0'
    });
});

// ==========================================
// UTILITIES
// ==========================================
const SAAVN_BASE = 'https://saavn.sumit.co/api';
const saavnHttp = axios.create({ baseURL: SAAVN_BASE, timeout: 10000 });

// ---- Upstream cache ----
// The proxy is free and rate-limits, so repeat queries are served from memory.
// shortcut: per-process memory cache, lost on restart; move to Redis if running several instances
const CACHE_FRESH_MS = 10 * 60 * 1000;    // serve without calling upstream
const CACHE_STALE_MS = 6 * 60 * 60 * 1000; // still served if upstream fails
const CACHE_MAX_ENTRIES = 500;
const cache = new Map();    // key -> { data, at }
const inflight = new Map(); // key -> Promise, so concurrent identical requests share one upstream call

const fetchUpstream = async (path, params) => {
    const res = await saavnHttp.get(path, { params });
    if (res.data?.success !== true) throw new Error(`JioSaavn API failed: ${path}`);
    return res.data.data;
};

// GET from the JioSaavn proxy and return its `data` payload, using the cache.
const saavn = async (path, params = {}) => {
    const key = `${path}?${new URLSearchParams(params)}`;
    const hit = cache.get(key);
    const age = hit ? Date.now() - hit.at : Infinity;
    if (age < CACHE_FRESH_MS) return hit.data;
    if (inflight.has(key)) return inflight.get(key);

    const request = fetchUpstream(path, params)
        .then(data => {
            cache.delete(key); // re-insert so Map order tracks recency
            cache.set(key, { data, at: Date.now() });
            if (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
            return data;
        })
        .catch(err => {
            if (age < CACHE_STALE_MS) {
                console.warn(`[CACHE] Upstream failed (${err.message}); serving stale ${key}`);
                return hit.data;
            }
            throw err;
        })
        .finally(() => inflight.delete(key));
    inflight.set(key, request);
    return request;
};

// ---- Rate limiting ----
// Fixed window per client IP; keeps one client from burning the shared upstream quota.
const rateLimit = ({ limit, windowMs }) => {
    const hits = new Map(); // ip -> { count, resetAt }
    return (req, res, next) => {
        const now = Date.now();
        if (hits.size > 10000) for (const [ip, h] of hits) if (h.resetAt <= now) hits.delete(ip);
        let h = hits.get(req.ip);
        if (!h || h.resetAt <= now) { h = { count: 0, resetAt: now + windowMs }; hits.set(req.ip, h); }
        h.count += 1;
        res.set('RateLimit-Limit', String(limit));
        res.set('RateLimit-Remaining', String(Math.max(0, limit - h.count)));
        if (h.count > limit) {
            res.set('Retry-After', String(Math.ceil((h.resetAt - now) / 1000)));
            return res.status(429).json({ error: 'Too many requests. Please slow down.' });
        }
        next();
    };
};

app.use('/api', rateLimit({ limit: 120, windowMs: 60 * 1000 }));

// Upstream text arrives HTML-escaped ("Love Aaj Kal &quot;2&quot;"); &amp; must be decoded last
const decode = (str) => typeof str !== 'string' ? str : str
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const pickImage = (images) => images?.find(img => img.quality === '500x500')?.url || images?.[0]?.url;
const joinArtists = (artists) => decode(artists?.map(a => a.name).join(', '));

const formatTrack = (track, fallback = {}) => ({
    id: track.id,
    title: decode(track.name),
    artist: joinArtists(track.artists?.primary) || decode(track.primaryArtists) || fallback.artist || 'Unknown Artist',
    cover: pickImage(track.image) || fallback.cover,
    lang: track.language || fallback.lang || 'Unknown',
    audioUrl: track.downloadUrl?.find(dl => dl.quality === '320kbps')?.url || track.downloadUrl?.[0]?.url || '',
    duration: track.duration,
    platform: fallback.platform || 'JioSaavn'
});

const mergeDuplicates = (playlist) => {
    const seen = new Set();
    // Strip out non-alphanumeric to create an aggressive dedupe key
    const normalize = str => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return playlist.filter(song => {
        const key = `${normalize(song.title)}-${normalize(song.artist)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

// Wraps a route so upstream failures become a logged error with a stable message.
const route = (label, handler) => async (req, res) => {
    try {
        await handler(req, res);
    } catch (err) {
        console.error(`[CRITICAL] ${label} Error:`, err.message);
        // Upstream throttling or outage is temporary: say so, so clients can retry
        const status = err.response?.status;
        if (status === 429 || status >= 500 || err.code === 'ECONNABORTED') {
            res.set('Retry-After', '30');
            return res.status(503).json({ error: 'The music service is busy. Please try again shortly.' });
        }
        res.status(500).json({ error: `${label} failed.` });
    }
};

// ==========================================
// ROUTE: Live JioSaavn Search Proxies
// ==========================================
const SEARCH_FORMATTERS = {
    songs: (t) => formatTrack(t),
    albums: (a) => ({
        id: a.id, title: decode(a.name),
        artist: joinArtists(a.artists?.primary) || 'Unknown Artist',
        cover: pickImage(a.image), year: a.year, language: a.language, type: 'album'
    }),
    // 'title' so the UI can render artists like songs
    artists: (a) => ({ id: a.id, title: decode(a.name), role: a.role, cover: pickImage(a.image), type: 'artist' }),
    playlists: (p) => ({
        id: p.id, title: decode(p.title), language: p.language, songCount: p.songCount,
        cover: pickImage(p.image), type: 'playlist'
    })
};

// '/api/search' kept for backward compatibility (songs)
app.get(['/api/search', '/api/search/:category'], route('Search', async (req, res) => {
    const category = req.params.category || 'songs';
    const format = SEARCH_FORMATTERS[category];
    if (!format) return res.status(404).json({ error: 'Unknown search category.' });
    const query = req.query.q;
    if (!query) return res.status(400).json({ error: 'Search query required.' });

    const data = await saavn(`/search/${category}`, { query });
    const results = (data.results || []).map(format);
    res.status(200).json(category === 'songs' ? mergeDuplicates(results) : results);
}));

// ==========================================
// ROUTE: Album Details (Songs inside an Album)
// ==========================================
app.get('/api/albums/:id', route('Album detail', async (req, res) => {
    const album = await saavn('/albums', { id: req.params.id });
    const fallback = { cover: pickImage(album.image), lang: album.language };
    res.status(200).json({
        id: album.id,
        title: decode(album.name),
        artist: joinArtists(album.artists?.primary) || 'Various Artists',
        cover: fallback.cover,
        year: album.year,
        language: album.language,
        songCount: album.songCount,
        songs: mergeDuplicates((album.songs || []).map(t => formatTrack(t, fallback)))
    });
}));

// ==========================================
// ROUTE: Artist Details (Top Songs + Info)
// ==========================================
app.get('/api/artists/:id', route('Artist detail', async (req, res) => {
    const artist = await saavn(`/artists/${encodeURIComponent(req.params.id)}`);
    res.status(200).json({
        id: artist.id,
        title: decode(artist.name),
        cover: pickImage(artist.image),
        followerCount: artist.followerCount,
        fanCount: artist.fanCount,
        isVerified: artist.isVerified,
        songs: mergeDuplicates((artist.topSongs || []).map(t => formatTrack(t, { artist: artist.name })))
    });
}));

// ==========================================
// ROUTE: Artist Songs (Paginated)
// ==========================================
app.get('/api/artists/:id/songs', route('Artist songs', async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const data = await saavn(`/artists/${encodeURIComponent(req.params.id)}/songs`, { page, sortBy: 'popularity' });
    res.status(200).json(mergeDuplicates((data.songs || []).map(t => formatTrack(t))));
}));

// ==========================================
// ROUTE: ML Recommendation Engine
// ==========================================
app.post('/api/recommend', route('Recommendation', async (req, res) => {
    const { history } = req.body || {}; // Array of recently played songs
    if (!Array.isArray(history) || !history.length) return res.status(200).json([]);

    // Extremely simple Content-Based Filtering: Find most frequent artist
    const artistCounts = {};
    history.slice(0, 50).forEach(song => {
        String(song?.artist || '').split(',').map(a => a.trim()).filter(Boolean).forEach(name => {
            artistCounts[name] = (artistCounts[name] || 0) + 1;
        });
    });
    const artists = Object.keys(artistCounts);
    if (!artists.length) return res.status(200).json([]);
    const topArtist = artists.reduce((a, b) => artistCounts[a] >= artistCounts[b] ? a : b);

    const data = await saavn('/search/songs', { query: topArtist });
    const recommended = (data.results || []).map(t => formatTrack(t, { platform: 'JioSaavn ML' }));

    // Don't recommend what they just played
    const historyIds = new Set(history.map(h => h?.id));
    res.status(200).json(mergeDuplicates(recommended.filter(r => !historyIds.has(r.id))));
}));

// ==========================================
// ROUTE: Playlist Details (Songs inside a Playlist)
// ==========================================
const formatPlaylist = (pl) => ({
    id: pl.id,
    title: decode(pl.name),
    cover: pickImage(pl.image),
    language: pl.language,
    songCount: pl.songCount,
    type: 'playlist',
    songs: mergeDuplicates((pl.songs || []).map(t => formatTrack(t)))
});

app.get('/api/playlists/:id', route('Playlist detail', async (req, res) => {
    res.status(200).json(formatPlaylist(await saavn('/playlists', { id: req.params.id, limit: 100 })));
}));

// ==========================================
// ROUTE: Import Playlists
// ==========================================
const hostIs = (url, domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`);

// Spotify app token (client-credentials), reused until shortly before it expires
let spotifyToken = { value: null, expiresAt: 0 };
const getSpotifyToken = async () => {
    if (spotifyToken.value && Date.now() < spotifyToken.expiresAt) return spotifyToken.value;
    const auth = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
    const { data } = await axios.post('https://accounts.spotify.com/api/token', 'grant_type=client_credentials', {
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 10000
    });
    spotifyToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
    return spotifyToken.value;
};

// Run fn over items with at most `limit` in flight, keeping order
const mapLimit = async (items, limit, fn) => {
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
};

// Spotify only gives metadata, so each track is matched to a playable JioSaavn song
const SPOTIFY_IMPORT_MAX = 50;
const importSpotify = async (playlistId) => {
    const token = await getSpotifyToken();
    const { data } = await axios.get(`https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}`, {
        params: { fields: 'name,tracks.items(track(name,artists(name)))' },
        headers: { Authorization: `Bearer ${token}` },
        timeout: 10000
    });
    const wanted = (data.tracks?.items || []).map(i => i.track).filter(t => t?.name).slice(0, SPOTIFY_IMPORT_MAX);
    const matched = await mapLimit(wanted, 4, async (t) => {
        try {
            const found = await saavn('/search/songs', { query: `${t.name} ${t.artists?.[0]?.name || ''}`.trim(), limit: 1 });
            const hit = found.results?.[0];
            return hit ? formatTrack(hit, { platform: 'Spotify' }) : null;
        } catch {
            return null;
        }
    });
    const tracks = matched.filter(Boolean);
    return { name: data.name, tracks, unmatched: wanted.length - tracks.length };
};

// One Spotify import can fan out to 50 catalogue searches, so imports get a much tighter limit
app.post('/api/playlist/import', rateLimit({ limit: 5, windowMs: 60 * 1000 }), route('Playlist import', async (req, res) => {
    const { url: raw } = req.body || {};
    let url;
    try { url = new URL(String(raw || '')); } catch { url = null; }
    if (!url || !['http:', 'https:'].includes(url.protocol)) {
        return res.status(400).json({ error: 'Paste a full playlist link starting with https://' });
    }

    let platform, name, tracks, unmatched = 0;
    if (hostIs(url, 'jiosaavn.com')) {
        platform = 'JioSaavn';
        const pl = await saavn('/playlists', { link: url.href, limit: 100 });
        name = decode(pl.name);
        tracks = (pl.songs || []).map(t => formatTrack(t)); // not de-duplicated yet, so the response can count duplicates
    } else if (hostIs(url, 'spotify.com')) {
        platform = 'Spotify';
        const playlistId = url.pathname.match(/\/playlist\/([A-Za-z0-9]+)/)?.[1];
        if (!playlistId) return res.status(400).json({ error: 'That Spotify link is not a playlist.' });
        if (!process.env.SPOTIFY_CLIENT_ID || !process.env.SPOTIFY_CLIENT_SECRET) {
            return res.status(501).json({ error: 'Spotify import is not configured on this server.' });
        }
        try {
            ({ name, tracks, unmatched } = await importSpotify(playlistId));
        } catch (err) {
            if (err.response?.status === 404) return res.status(404).json({ error: 'Spotify playlist not found or not public.' });
            // Spotify blocks third-party apps from its own editorial playlists (e.g. "Today's Top Hits")
            if (err.response?.status === 403) return res.status(403).json({ error: 'Spotify doesn\'t let apps read this playlist. Playlists made by Spotify can\'t be imported; try one made by a user.' });
            throw err;
        }
    } else {
        return res.status(400).json({ error: 'Only JioSaavn and Spotify playlist links are supported right now.' });
    }

    const unique = mergeDuplicates(tracks);
    res.status(200).json({
        message: `Imported ${unique.length} tracks from ${platform}` + (unmatched ? ` (${unmatched} could not be matched)` : ''),
        platform,
        name,
        tracks: unique,
        omittedDuplicates: tracks.length - unique.length,
        unmatched
    });
}));

// ==========================================
// SERVER INITIALIZATION
// ==========================================
if (require.main === module) {
    app.listen(PORT, () => console.log(`AuraPlay backend running on port ${PORT}`));
}

module.exports = { app, formatTrack, mergeDuplicates, pickImage, decode, mapLimit, saavn, saavnHttp, cache, rateLimit };
