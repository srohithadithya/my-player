import { useState, useEffect, useRef, useCallback } from 'react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import {
  Home, Compass, Library, Download, ArrowDownToLine,
  Cloud, Search, Bell, Settings, Play, Pause,
  SkipBack, SkipForward, Volume2, VolumeX, Shuffle, Repeat,
  Plus, X, Music, Car, AlertTriangle,
  ChevronLeft, Disc3, Users, ListMusic, Loader2
} from 'lucide-react';
import * as api from './api';
import Card from './components/Card';
import Modal from './components/Modal';
import './App.css';

// ============================================================
// CONFIGURATION
// ============================================================
const HEALTH_LIMIT_SEC = 2 * 60 * 60;
const LANG_FILTERS = ['All', 'Telugu', 'Hindi', 'English', 'Tamil', 'Malayalam'];
const SEARCH_CATS = ['songs', 'albums', 'artists', 'playlists'];
const CAT_ICONS = { songs: Music, albums: Disc3, artists: Users, playlists: ListMusic };

const PLACEHOLDER_SONG = {
  id: 'placeholder', title: 'AuraPlay', artist: 'Search to begin',
  cover: 'https://images.unsplash.com/photo-1614113489855-66422ad300a4?w=200',
  audioUrl: '', lang: ''
};

const DEFAULT_PROFILES = [
  { id: 1, name: 'Rohit', avatar: 'R' },
  { id: 2, name: 'Guest', avatar: 'G' },
];

// localStorage can hold corrupt JSON (manual edits, old versions); never crash on boot.
const loadJSON = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

const songSubtitle = (s) =>
  s.type === 'artist' ? (s.role || 'Artist')
    : s.type === 'album' ? [s.artist, s.year].filter(Boolean).join(' • ')
    : s.type === 'playlist' ? `${s.songCount || 0} songs`
    : s.artist || '';

// ============================================================
// UTILITIES
// ============================================================
const dedupe = (list) => {
  const seen = new Set();
  return (list || []).filter(item => {
    const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const key = `${norm(item.title)}-${norm(item.artist)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const fmtTime = (t) => {
  if (!t || isNaN(t)) return '0:00';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

// ============================================================
// APP COMPONENT
// ============================================================
function App() {
  // Navigation
  const [tab, setTab] = useState('Home');
  const [lang, setLang] = useState('All');

  // Data
  const [songs, setSongs] = useState([]);
  const [queue, setQueue] = useState([]);
  const [history, setHistory] = useState(() => loadJSON('aura_hist', []));
  const [downloads, setDownloads] = useState(() => loadJSON('aura_dl', []));
  const [mlPicks, setMlPicks] = useState([]);

  // Search
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('songs');
  const [searching, setSearching] = useState(false);
  const [booting, setBooting] = useState(true);

  // Player
  const [current, setCurrent] = useState(PLACEHOLDER_SONG);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [vol, setVol] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [drivingMode, setDrivingMode] = useState(false);
  const audioRef = useRef(null);

  // Detail view (album / artist / playlist drill-down)
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Modals
  const [importOpen, setImportOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [healthOff, setHealthOff] = useState(false);
  const [profiles, setProfiles] = useState(() => loadJSON('aura_profiles', DEFAULT_PROFILES));
  const [profile, setProfile] = useState(profiles[0]);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [newName, setNewName] = useState('');
  const listenSec = useRef(0);
  const closeHealth = useCallback(() => setHealthOpen(false), []);
  const closeImport = useCallback(() => setImportOpen(false), []);
  const closeCloud = useCallback(() => setCloudOpen(false), []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);

  // ============================
  // ML RECOMMENDATIONS
  // ============================
  const fetchML = async (h) => {
    try {
      const data = await api.recommend(h);
      if (data?.length) setMlPicks(data);
    } catch { /* recommendations are optional */ }
  };

  // ============================
  // BOOT
  // ============================
  useEffect(() => {
    (async () => {
      for (const q of ['trending', 'latest hits']) {
        try {
          const data = await api.search('songs', q);
          if (data?.length) { setSongs(data); setQueue(data); setCurrent(data[0]); break; }
        } catch { /* try next query, else offline mode */ }
      }
      setBooting(false);
    })();
    const h = loadJSON('aura_hist', []);
    if (h.length) fetchML(h);
  }, []);

  // ============================
  // SEARCH (debounced)
  // ============================
  useEffect(() => {
    if (!query.trim()) return;
    let stale = false; // drop responses from superseded queries
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await api.search(category, query.trim());
        if (!stale && data) { setSongs(data); if (category === 'songs') setQueue(data); }
      } catch { /* keep previous results */ }
      if (!stale) setSearching(false);
    }, 400);
    return () => { stale = true; clearTimeout(t); setSearching(false); };
  }, [query, category]);

  // ============================
  // DETAIL FETCHER (album / artist / playlist)
  // ============================
  const openDetail = async (item) => {
    setDetailLoading(true);
    setDetail({ ...item, songs: [] });
    try {
      let data;
      if (item.type === 'album') {
        data = await api.getAlbum(item.id);
      } else if (item.type === 'artist') {
        data = await api.getArtist(item.id);
      } else {
        // shortcut: no playlist-detail endpoint yet, so playlists show a title search
        data = { songs: (await api.search('songs', item.title)) || [], title: item.title, cover: item.cover };
      }
      if (data) {
        setDetail(prev => ({ ...prev, ...data, songs: data.songs || [] }));
        if (data.songs?.length) setQueue(data.songs);
      }
    } catch {
      try {
        const fb = await api.search('songs', item.title);
        if (fb?.length) { setDetail(prev => ({ ...prev, songs: fb })); setQueue(fb); }
      } catch { /* silent */ }
    }
    setDetailLoading(false);
  };

  // ============================
  // PLAYBACK
  // ============================
  const playSong = (song) => {
    if (['album', 'artist', 'playlist'].includes(song.type)) { openDetail(song); return; }
    setCurrent(song); setPlaying(true);
    const h = [song, ...history.filter(x => x.id !== song.id)].slice(0, 30);
    setHistory(h); localStorage.setItem('aura_hist', JSON.stringify(h));
    fetchML(h);
  };

  const next = () => {
    const list = queue.length ? queue : songs;
    if (!list.length) return;
    const i = list.findIndex(s => s.id === current.id);
    const n = shuffle ? list[Math.floor(Math.random() * list.length)] : list[(i + 1) % list.length];
    setCurrent(n); setPlaying(true);
  };

  const prev = () => {
    const list = queue.length ? queue : songs;
    if (!list.length) return;
    const i = list.findIndex(s => s.id === current.id);
    setCurrent(list[(i - 1 + list.length) % list.length]); setPlaying(true);
  };

  useEffect(() => {
    if (!audioRef.current) return;
    if (playing) audioRef.current.play().catch(() => {});
    else audioRef.current.pause();
  }, [playing, current]);

  const onEnded = () => { if (repeat) { audioRef.current.currentTime = 0; audioRef.current.play(); } else next(); };
  const onTime = () => setProgress(audioRef.current.currentTime);
  const onMeta = () => setDuration(audioRef.current.duration);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = vol;
    audioRef.current.muted = muted;
  }, [vol, muted, current]);

  // Health tracker: counts listening seconds, warns once at the limit
  useEffect(() => {
    if (!playing || healthOff) return;
    const t = setInterval(() => {
      listenSec.current += 1;
      if (listenSec.current === HEALTH_LIMIT_SEC) setHealthOpen(true);
    }, 1000);
    return () => clearInterval(t);
  }, [playing, healthOff]);

  // Filter by language (API returns lowercase languages, e.g. "telugu")
  const filtered = lang === 'All' ? songs
    : songs.filter(s => (s.lang || s.language || '').toLowerCase() === lang.toLowerCase());

  // ============================
  // DOWNLOAD
  // ============================
  const downloadSong = async (song) => {
    if (!song.audioUrl) return alert('No audio source available.');
    try {
      const res = await fetch(song.audioUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      let uri = song.audioUrl;
      if (Capacitor.isNativePlatform()) {
        const fn = `auraplay_${song.id}.mp3`;
        await Filesystem.writeFile({ path: fn, data: await blobToBase64(blob), directory: Directory.Data });
        const u = await Filesystem.getUri({ directory: Directory.Data, path: fn });
        uri = Capacitor.convertFileSrc(u.uri);
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${song.title} - ${song.artist}.mp3`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000); // revoking synchronously can cancel the download
      }
      setDownloads(prev => {
        const dl = dedupe([{ ...song, localUri: uri }, ...prev]);
        localStorage.setItem('aura_dl', JSON.stringify(dl));
        return dl;
      });
    } catch { alert('Download failed.'); }
  };

  // Import playlist
  const doImport = async () => {
    if (!importUrl.trim()) return;
    setImporting(true);
    try {
      const data = await api.importPlaylist(importUrl.trim());
      if (data?.tracks) { setSongs(p => dedupe([...data.tracks, ...p])); setImportOpen(false); setImportUrl(''); }
    } catch (err) { alert(err.response?.data?.error || 'Import failed.'); }
    setImporting(false);
  };

  const addProfile = () => {
    const name = newName.trim();
    if (!name) return;
    const p = { id: Date.now(), name, avatar: name[0].toUpperCase() };
    const list = [...profiles, p];
    setProfiles(list); localStorage.setItem('aura_profiles', JSON.stringify(list));
    setProfile(p); setNewName(''); setProfileOpen(false);
  };

  // Play all from detail
  const playAll = () => {
    if (!detail?.songs?.length) return;
    setQueue(detail.songs); setCurrent(detail.songs[0]); setPlaying(true);
  };

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="app-container">
      <audio ref={audioRef} src={current?.localUri || current?.audioUrl || undefined} onEnded={onEnded} onTimeUpdate={onTime} onLoadedMetadata={onMeta} />

      {/* ==================== SIDEBAR ==================== */}
      <aside className="sidebar glass">
        <div className="brand">
          <Music className="brand-icon" size={28} />
          <span className="text-gradient">AuraPlay</span>
        </div>
        <nav className="nav-menu">
          <div className="nav-section-title">Menu</div>
          {[['Home', Home], ['Explore', Compass], ['Library', Library]].map(([name, Icon]) => (
            <button key={name} className={`nav-item ${tab === name ? 'active' : ''}`} onClick={() => { setTab(name); setDetail(null); }}>
              <Icon size={20} /><span>{name}</span>
            </button>
          ))}
          <div className="nav-section-title">Features</div>
          <button className="nav-item" onClick={() => setImportOpen(true)}><Download size={20} /><span>Import</span></button>
          <button className="nav-item" onClick={() => setCloudOpen(true)}><Cloud size={20} /><span>Cloud Sync</span></button>
          <button className="nav-item" onClick={() => { setTab('Library'); setDetail(null); }}><ArrowDownToLine size={20} /><span>Downloads</span></button>
        </nav>
        <button type="button" className="profile-selector glass" onClick={() => setProfileOpen(true)} aria-label="Switch profile">
          <div className="profile-avatar">{profile.avatar}</div>
          <div style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{profile.name}</div>
          <div className="online-indicator" />
        </button>
      </aside>

      {/* ==================== MAIN ==================== */}
      <main className="main-wrapper">

        {/* TOP BAR */}
        <header className="topbar glass-panel">
          <div className="search-bar">
            {searching ? <Loader2 size={18} color="var(--primary)" style={{animation:'spin-slow 1s linear infinite'}} /> : <Search size={18} color="var(--text-muted)" />}
            <input type="search" aria-label={`Search ${category}`} placeholder={`Search ${category}...`} value={query} onChange={e => setQuery(e.target.value)} />
            {query && <button onClick={() => setQuery('')} aria-label="Clear search" style={{color:'var(--text-muted)'}}><X size={16} /></button>}
          </div>
          <div className="search-filters">
            {SEARCH_CATS.map(c => {
              const Icon = CAT_ICONS[c];
              return (
                <button key={c} className={`filter-pill ${category === c ? 'active' : ''}`} onClick={() => { setCategory(c); setDetail(null); if (query) setSongs([]); }}>
                  <Icon size={14} />{c}
                </button>
              );
            })}
          </div>
          <div className="top-actions">
            <button className="action-btn" aria-label="Notifications"><Bell size={18} /></button>
            <button className="action-btn" aria-label="Settings"><Settings size={18} /></button>
          </div>
        </header>

        {/* CONTENT AREA */}
        <div className="main-content">

          {/* ---------- DETAIL VIEW ---------- */}
          {detail ? (
            <section className="detail-view">
              <button className="back-btn" onClick={() => setDetail(null)}><ChevronLeft size={20} /> Back</button>

              <div className="detail-header">
                <img src={detail.cover} alt="" className={`detail-cover ${detail.type === 'artist' ? 'round' : ''}`} />
                <div className="detail-info">
                  <span className="detail-type">{detail.type}</span>
                  <h1 className="detail-title">{detail.title}</h1>
                  {detail.artist && <p className="detail-artist">{detail.artist}</p>}
                  {(detail.year || detail.language) && <p className="detail-meta">{detail.year}{detail.year && detail.language ? ' • ' : ''}{detail.language}</p>}
                  {!!detail.songCount && <p className="detail-meta">{detail.songCount} songs</p>}
                  {!!detail.fanCount && <p className="detail-meta">{detail.fanCount} fans</p>}
                  <div className="detail-actions">
                    <button className="btn-primary" onClick={playAll}><Play fill="white" size={16} /> Play All</button>
                    <button className="btn-secondary" onClick={() => { if (detail.songs?.length) { setQueue(p => dedupe([...p, ...detail.songs])); } }}><Plus size={16} /> Queue</button>
                  </div>
                </div>
              </div>

              {detailLoading ? (
                <div className="center-msg"><Loader2 size={32} className="spinner" /><p>Loading tracks...</p></div>
              ) : detail.songs?.length > 0 ? (
                <div className="track-list">
                  {detail.songs.map((s, i) => (
                    <div key={s.id} className={`track-row ${current.id === s.id ? 'active' : ''}`} onClick={() => { playSong(s); setQueue(detail.songs); }}>
                      <span className="track-num">{current.id === s.id && playing ? <Pause size={14} /> : i + 1}</span>
                      <img src={s.cover} alt="" className="track-thumb" />
                      <div className="track-info">
                        <div className="track-name">{s.title}</div>
                        <div className="track-artist">{s.artist}</div>
                      </div>
                      {!!s.duration && <span className="track-dur">{fmtTime(s.duration)}</span>}
                      <button className="track-dl" aria-label={`Download ${s.title}`} onClick={e => { e.stopPropagation(); downloadSong(s); }}><ArrowDownToLine size={16} /></button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="center-msg"><p>No tracks found.</p></div>
              )}
            </section>

          ) : (
            <>
              {/* ---------- HOME ---------- */}
              {tab === 'Home' && (
                <>
                  <div className="lang-filters">
                    {LANG_FILTERS.map(l => (
                      <button key={l} className={`category-pill ${lang === l ? 'active' : ''}`} onClick={() => setLang(l)}>{l}</button>
                    ))}
                  </div>

                  <div className="hero-banner">
                    <div className="hero-subtitle">Trending Now</div>
                    <div className="hero-title">Experience The<br />Purest Sound.</div>
                    <button className="hero-btn" onClick={() => setTab('Library')}>My Library</button>
                  </div>

                  {mlPicks.length > 0 && !query && (
                    <section>
                      <div className="section-title"><span>Recommended For You</span></div>
                      <div className="grid">
                        {mlPicks.slice(0, 5).map(s => <Card key={s.id} item={s} subtitle={`${s.artist} • For You`} onPlay={playSong} />)}
                      </div>
                    </section>
                  )}

                  <div className="section-title"><span>{query ? `Results for "${query}"` : 'Popular Music'}</span></div>

                  {(booting || searching) ? (
                    <div className="center-msg"><Loader2 size={32} className="spinner" /><p>Loading...</p></div>
                  ) : filtered.length === 0 ? (
                    <div className="center-msg"><Search size={48} style={{opacity:.3}} /><p>No results. Try searching for a song, album, or artist.</p></div>
                  ) : (
                    <div className="grid">
                      {filtered.map(s => <Card key={s.id} item={s} subtitle={songSubtitle(s)} onPlay={playSong} />)}
                    </div>
                  )}

                  {!query && (
                    <section>
                      <div className="section-title"><span>Popular Artists</span></div>
                      <div className="grid artist-grid">
                        {['A.R. Rahman', 'Anirudh', 'Arijit Singh', 'Shreya Ghoshal', 'Devi Sri Prasad', 'Sid Sriram'].map((a, i) => (
                          <button type="button" className="card artist" key={a} onClick={() => { setQuery(a); setCategory('songs'); }}>
                            <div className="card-img-wrapper">
                              <div className="artist-placeholder" style={{background: `linear-gradient(135deg, hsl(${i*55+20},65%,45%), hsl(${i*55+60},75%,35%))`}}>
                                <Music size={36} color="rgba(255,255,255,0.25)" />
                              </div>
                            </div>
                            <div className="card-title">{a}</div>
                            <div className="card-subtitle">Artist</div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}

              {/* ---------- EXPLORE ---------- */}
              {tab === 'Explore' && (
                <>
                  <div className="hero-banner">
                    <div className="hero-subtitle">Explore</div>
                    <div className="hero-title">Discover New<br />Music Today.</div>
                    <button className="hero-btn" onClick={() => { setQuery('new releases'); setCategory('songs'); }}>Browse Hits</button>
                  </div>
                  {searching && <div className="center-msg"><Loader2 size={24} className="spinner" /></div>}
                  <div className="section-title"><span>Search Results</span></div>
                  <div className="grid">
                    {filtered.map(s => <Card key={s.id} item={s} subtitle={songSubtitle(s)} onPlay={playSong} />)}
                  </div>
                </>
              )}

              {/* ---------- LIBRARY ---------- */}
              {tab === 'Library' && (
                <>
                  <div className="section-title"><span>Downloads & Offline</span></div>
                  {downloads.length === 0 ? (
                    <div className="center-msg"><ArrowDownToLine size={48} style={{opacity:.3}} /><p>No downloads yet. Tap the download icon on any song.</p></div>
                  ) : (
                    <div className="grid">
                      {downloads.map(s => <Card key={s.id} item={s} subtitle={`${s.artist} • Offline`} onPlay={playSong} />)}
                    </div>
                  )}
                  {history.length > 0 && (
                    <section>
                      <div className="section-title" style={{marginTop:32}}><span>Recently Played</span></div>
                      <div className="grid">
                        {history.slice(0, 10).map(s => <Card key={s.id} item={s} subtitle={s.artist} onPlay={playSong} />)}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>

      {/* ==================== PLAYER ISLAND ==================== */}
      <div className="player-bar-container">
        <div className="player-island">
          <div className="player-left">
            <img src={current.cover} alt="" className={`now-playing-img ${playing ? 'playing' : ''}`} />
            <div className="now-playing-info">
              <div className="song-title">{current.title}</div>
              <div className="song-artist">{current.artist}</div>
            </div>
            <button className="control-btn" onClick={() => downloadSong(current)} title="Download" aria-label="Download current song"><ArrowDownToLine size={18} color="var(--primary)" /></button>
          </div>
          <div className="player-center">
            <div className="player-controls">
              <button className="control-btn" style={{color: shuffle ? 'var(--primary)' : ''}} onClick={() => setShuffle(!shuffle)} aria-label="Shuffle" aria-pressed={shuffle}><Shuffle size={18} /></button>
              <button className="control-btn" onClick={prev} aria-label="Previous"><SkipBack size={22} /></button>
              <button className="play-pause-btn" style={{background: drivingMode ? 'var(--secondary)' : 'var(--primary)'}} onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? <Pause fill="white" size={18} /> : <Play fill="white" size={18} />}
              </button>
              <button className="control-btn" onClick={next} aria-label="Next"><SkipForward size={22} /></button>
              <button className="control-btn" style={{color: repeat ? 'var(--primary)' : ''}} onClick={() => setRepeat(!repeat)} aria-label="Repeat" aria-pressed={repeat}><Repeat size={18} /></button>
            </div>
            <div className="progress-container">
              <span>{fmtTime(progress)}</span>
              <div className="progress-bar-bg">
                <input type="range" aria-label="Seek" min="0" max={duration || 100} value={progress} onChange={e => { audioRef.current.currentTime = e.target.value; setProgress(+e.target.value); }} className="range-input" />
                <div className="progress-bar-fill" style={{width: `${(progress/(duration||1))*100}%`, background: drivingMode ? 'var(--secondary)' : 'var(--primary)'}} />
              </div>
              <span>{fmtTime(duration)}</span>
            </div>
          </div>
          <div className="player-right">
            <button className="control-btn" onClick={() => setDrivingMode(!drivingMode)} style={{color: drivingMode ? 'var(--secondary)' : ''}} title="Driving Mode" aria-label="Driving mode" aria-pressed={drivingMode}><Car size={20} /></button>
            <button className="control-btn" onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
            <div className="volume-bar">
              <input type="range" aria-label="Volume" min="0" max="1" step="0.01" value={vol} onChange={e => { setVol(+e.target.value); setMuted(false); }} className="range-input" />
              <div className="volume-fill" style={{width: `${muted ? 0 : vol*100}%`, background: drivingMode ? 'var(--secondary)' : 'white'}} />
            </div>
          </div>
        </div>
      </div>

      {/* ==================== MODALS ==================== */}

      {/* Health */}
      <Modal open={healthOpen} onClose={closeHealth} style={{border:'1px solid var(--secondary)'}}
        title={<><AlertTriangle size={24} /> Health Warning</>} titleStyle={{color:'var(--secondary)', display:'flex', alignItems:'center', gap:10}}>
        <p style={{marginBottom:20, lineHeight:1.6}}>You've been listening for a long time. Take a short break for your hearing health.</p>
        <div style={{display:'flex', gap:10}}>
          <button className="btn-primary" style={{flex:1, background:'var(--secondary)'}} onClick={closeHealth}>Dismiss</button>
          <button className="btn-secondary" style={{flex:1}} onClick={() => { setHealthOff(true); setHealthOpen(false); }}>Disable</button>
        </div>
      </Modal>

      {/* Import */}
      <Modal open={importOpen} onClose={closeImport} title="Import Playlists">
        <p style={{marginBottom:20, color:'var(--text-muted)'}}>No login required. Paste a Spotify, YouTube, JioSaavn or Amazon Music playlist link.</p>
        <div style={{display:'flex', gap:8, marginBottom:20}}>
          {[['Spotify','#1DB954'],['YouTube','#FF0000'],['JioSaavn','#2BC5B4']].map(([name, bg]) => (
            <div key={name} title={name} style={{background:bg, width:32, height:32, borderRadius:8, display:'flex', alignItems:'center', justifyContent:'center'}}><Music size={16} color="white" /></div>
          ))}
        </div>
        <form className="search-bar" style={{width:'100%', maxWidth:'none', background:'rgba(0,0,0,0.3)'}} onSubmit={e => { e.preventDefault(); doImport(); }}>
          <input type="url" aria-label="Playlist link" placeholder="https://..." value={importUrl} onChange={e => setImportUrl(e.target.value)} />
          <button type="submit" disabled={importing} style={{color:'var(--primary)', fontWeight:'bold'}}>{importing ? 'Syncing...' : 'Fetch'}</button>
        </form>
      </Modal>

      {/* Cloud */}
      <Modal open={cloudOpen} onClose={closeCloud} title="Cloud Sync">
        <p style={{marginBottom:20, color:'var(--text-muted)'}}>Save offline music to your cloud. Coming soon.</p>
        <button className="integration-btn" disabled><div style={{background:'#4285F4', width:32, height:32, borderRadius:8}} /><div style={{flex:1, textAlign:'left'}}>Google One</div></button>
        <button className="integration-btn" disabled><div style={{background:'#0078D4', width:32, height:32, borderRadius:8}} /><div style={{flex:1, textAlign:'left'}}>OneDrive</div></button>
      </Modal>

      {/* Profile */}
      <Modal open={profileOpen} onClose={closeProfile} title="Profiles" style={{width:320}}>
        {profiles.map(p => (
          <button key={p.id} className="integration-btn" style={{background: p.id === profile.id ? 'rgba(249,168,38,0.15)' : ''}} onClick={() => { setProfile(p); setProfileOpen(false); }}>
            <div className="profile-avatar">{p.avatar}</div>
            <div style={{flex:1, textAlign:'left'}}>{p.name}</div>
          </button>
        ))}
        <form style={{display:'flex', gap:8, marginTop:16}} onSubmit={e => { e.preventDefault(); addProfile(); }}>
          <input type="text" aria-label="New profile name" maxLength={30} placeholder="New profile..." value={newName} onChange={e => setNewName(e.target.value)} style={{flex:1, background:'rgba(0,0,0,0.3)', border:'none', padding:8, color:'white', borderRadius:8}} />
          <button type="submit" className="integration-btn" aria-label="Add profile" style={{justifyContent:'center', color:'var(--primary)'}}><Plus size={18} /></button>
        </form>
      </Modal>

    </div>
  );
}

export default App;
