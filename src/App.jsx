import { useState, useEffect, useRef, useCallback } from 'react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import * as api from './api';
import usePlayer from './hooks/usePlayer';
import { loadJSON, saveJSON, blobToBase64, dedupe, filterByLanguage } from './utils';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import PlayerBar from './components/PlayerBar';
import DetailView from './components/DetailView';
import HomeView from './views/HomeView';
import ExploreView from './views/ExploreView';
import LibraryView from './views/LibraryView';
import HealthDialog from './components/dialogs/HealthDialog';
import ImportDialog from './components/dialogs/ImportDialog';
import ProfileDialog from './components/dialogs/ProfileDialog';
import SettingsDialog from './components/dialogs/SettingsDialog';
import './App.css';

const HEALTH_LIMIT_SEC = 2 * 60 * 60;
const COLLECTION_TYPES = ['album', 'artist', 'playlist'];
const PLACEHOLDER_SONG = {
  id: 'placeholder', title: 'AuraPlay', artist: 'Search to begin',
  cover: 'https://images.unsplash.com/photo-1614113489855-66422ad300a4?w=200',
  audioUrl: '', lang: ''
};
const DEFAULT_PROFILES = [{ id: 1, name: 'Listener', avatar: 'L' }];

export default function App() {
  const player = usePlayer(PLACEHOLDER_SONG);

  // Navigation
  const [tab, setTab] = useState('Home');
  const [lang, setLang] = useState('All');
  const [detail, setDetail] = useState(null); // album / artist / playlist page
  const [detailLoading, setDetailLoading] = useState(false);
  const [dialog, setDialog] = useState(null); // 'import' | 'profile' | 'settings' | 'health'
  const closeDialog = useCallback(() => setDialog(null), []);

  // Library data, kept on the device
  const [history, setHistory] = useState(() => loadJSON('aura_hist', []));
  const [downloads, setDownloads] = useState(() => loadJSON('aura_dl', []));
  const [profiles, setProfiles] = useState(() => loadJSON('aura_profiles', DEFAULT_PROFILES));
  const [profile, setProfile] = useState(() => profiles.find(p => p.id === loadJSON('aura_profile', null)) || profiles[0]);
  const [picks, setPicks] = useState([]);

  // Search
  const [songs, setSongs] = useState([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('songs');
  const [searching, setSearching] = useState(false);
  const [booting, setBooting] = useState(true);
  const [slowBoot, setSlowBoot] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [retryTick, setRetryTick] = useState(0);

  // Settings
  const [drivingMode, setDrivingMode] = useState(false);
  const [healthOff, setHealthOff] = useState(false);
  const listenSec = useRef(0);

  // ---------- Recommendations ----------
  const fetchPicks = async (h) => {
    try {
      const data = await api.recommend(h);
      if (data?.length) setPicks(data);
    } catch { /* recommendations are optional */ }
  };

  // ---------- Boot ----------
  const loadHome = async () => {
    // Render's free tier sleeps; tell the user why the first load is slow
    const slow = setTimeout(() => setSlowBoot(true), 4000);
    let error = "Couldn't reach the music server.";
    for (const q of ['trending', 'latest hits']) {
      try {
        const data = await api.search('songs', q);
        error = null;
        if (data?.length) { setSongs(data); player.setQueue(data); player.setCurrent(data[0]); break; }
      } catch (err) { error = api.errorMessage(err, error); /* try next query */ }
    }
    clearTimeout(slow);
    setSlowBoot(false);
    setLoadError(error);
    setBooting(false);
  };

  useEffect(() => {
    loadHome();
    const h = loadJSON('aura_hist', []);
    if (h.length) fetchPicks(h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- runs once on startup

  const retry = () => {
    setLoadError(null);
    if (query.trim()) setRetryTick(t => t + 1);
    else { setBooting(true); loadHome(); }
  };

  // ---------- Search (debounced) ----------
  useEffect(() => {
    if (!query.trim()) return;
    let stale = false; // drop responses from superseded queries
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await api.search(category, query.trim());
        if (!stale && data) { setSongs(data); setLoadError(null); }
      } catch (err) {
        if (!stale) setLoadError(api.errorMessage(err, 'Search failed. The music server may be busy.'));
      }
      if (!stale) setSearching(false);
    }, 400);
    return () => { stale = true; clearTimeout(t); setSearching(false); };
  }, [query, category, retryTick]);

  // ---------- Album / artist / playlist pages ----------
  const openDetail = async (item) => {
    setDetail({ ...item, songs: [] });
    setDetailLoading(true);
    const load = { album: api.getAlbum, artist: api.getArtist, playlist: api.getPlaylist }[item.type];
    try {
      const data = await load(item.id);
      setDetail(prev => prev?.id === item.id ? { ...prev, ...data, songs: data.songs || [] } : prev);
    } catch (err) {
      setDetail(prev => prev?.id === item.id ? { ...prev, note: api.errorMessage(err, "Couldn't load the tracks. Try again later.") } : prev);
    }
    setDetailLoading(false);
  };

  // ---------- Playback ----------
  const addToHistory = (song) => {
    const h = [song, ...history.filter(x => x.id !== song.id)].slice(0, 30);
    setHistory(h);
    saveJSON('aura_hist', h);
    fetchPicks(h);
  };

  // Playing an item from a list makes that list the queue
  const playFrom = (list) => (item) => {
    if (COLLECTION_TYPES.includes(item.type)) return openDetail(item);
    player.playList(list, Math.max(0, list.findIndex(s => s.id === item.id)));
    addToHistory(item);
  };

  // Health reminder: counts listening seconds, warns once at the limit
  useEffect(() => {
    if (!player.playing || healthOff) return;
    const t = setInterval(() => {
      listenSec.current += 1;
      if (listenSec.current === HEALTH_LIMIT_SEC) setDialog('health');
    }, 1000);
    return () => clearInterval(t);
  }, [player.playing, healthOff]);

  // ---------- Downloads ----------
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
        saveJSON('aura_dl', dl);
        return dl;
      });
    } catch { alert('Download failed.'); }
  };

  // ---------- Profiles ----------
  const selectProfile = (p) => { setProfile(p); saveJSON('aura_profile', p.id); setDialog(null); };
  const addProfile = (name) => {
    const p = { id: Date.now(), name, avatar: name[0].toUpperCase() };
    const list = [...profiles, p];
    setProfiles(list);
    saveJSON('aura_profiles', list);
    selectProfile(p);
  };

  // ---------- Navigation helpers ----------
  const navigate = (name) => { setTab(name); setDetail(null); };
  const searchFor = (q) => { setCategory('songs'); setQuery(q); setDetail(null); };
  const changeCategory = (c) => { setCategory(c); setDetail(null); if (query) setSongs([]); };

  const showImported = (data) => {
    setDialog(null);
    setDetailLoading(false);
    setDetail({
      id: `import-${Date.now()}`, type: 'playlist', title: data.name || `${data.platform} playlist`,
      cover: data.tracks[0].cover, songs: data.tracks, songCount: data.tracks.length, note: data.message,
    });
  };

  const filtered = filterByLanguage(songs, lang);
  const results = {
    items: filtered,
    loading: booting || searching,
    slow: slowBoot,
    error: loadError,
    onRetry: retry,
    emptyMessage: lang !== 'All' && songs.length
      ? `No ${lang} results here. Try another language or search.`
      : 'No results. Try searching for a song, album, or artist.',
  };

  return (
    <div className={`app-container ${drivingMode ? 'driving' : ''}`}>
      <audio {...player.audioProps} />

      <Sidebar tab={tab} onNavigate={navigate} onImport={() => setDialog('import')} profile={profile} onOpenProfiles={() => setDialog('profile')} />

      <main className="main-wrapper">
        <TopBar query={query} onQuery={setQuery} category={category} onCategory={changeCategory} searching={searching} onOpenSettings={() => setDialog('settings')} />

        <div className="main-content">
          {detail ? (
            <DetailView
              detail={detail}
              loading={detailLoading}
              currentId={player.current.id}
              playing={player.playing}
              onBack={() => setDetail(null)}
              onPlayAll={() => { player.playList(detail.songs); addToHistory(detail.songs[0]); }}
              onQueueAll={() => player.setQueue(q => dedupe([...q, ...detail.songs]))}
              onPlayTrack={playFrom(detail.songs)}
              onDownload={downloadSong}
            />
          ) : tab === 'Home' ? (
            <HomeView lang={lang} onLang={setLang} query={query} picks={picks} results={results}
              onPlay={playFrom(filtered)} onSearchArtist={searchFor} onOpenLibrary={() => navigate('Library')} />
          ) : tab === 'Explore' ? (
            <ExploreView query={query} results={results} onPlay={playFrom(filtered)} onBrowse={() => searchFor('new releases')} />
          ) : (
            <LibraryView downloads={downloads} history={history} onPlay={(item) => playFrom(downloads.some(d => d.id === item.id) ? downloads : history)(item)} />
          )}
        </div>
      </main>

      <PlayerBar player={player} drivingMode={drivingMode} onDrivingMode={setDrivingMode} onDownload={downloadSong} />

      <HealthDialog open={dialog === 'health'} onClose={closeDialog} onTurnOff={() => { setHealthOff(true); setDialog(null); }} />
      <ImportDialog open={dialog === 'import'} onClose={closeDialog} onImported={showImported} />
      <ProfileDialog open={dialog === 'profile'} onClose={closeDialog} profiles={profiles} activeId={profile.id} onSelect={selectProfile} onAdd={addProfile} />
      <SettingsDialog
        open={dialog === 'settings'}
        onClose={closeDialog}
        settings={[
          { label: 'Listening break reminder', hint: 'Remind me after 2 hours of playback', on: !healthOff, toggle: () => setHealthOff(v => !v) },
          { label: 'Driving mode', hint: 'High-contrast controls', on: drivingMode, toggle: () => setDrivingMode(v => !v) },
        ]}
        historyCount={history.length}
        onClearHistory={() => { setHistory([]); setPicks([]); localStorage.removeItem('aura_hist'); }}
      />
    </div>
  );
}
