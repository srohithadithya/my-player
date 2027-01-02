// localStorage can hold corrupt JSON (manual edits, old versions); never crash on boot.
export const loadJSON = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};

export const saveJSON = (key, value) => localStorage.setItem(key, JSON.stringify(value));

export const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

export const songSubtitle = (s) =>
  s.type === 'artist' ? (s.role || 'Artist')
    : s.type === 'album' ? [s.artist, s.year].filter(Boolean).join(' • ')
    : s.type === 'playlist' ? `${s.songCount || 0} songs`
    : s.artist || '';

// Same key as the backend: case and punctuation don't make a song unique.
const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const dedupe = (list) => {
  const seen = new Set();
  return (list || []).filter(item => {
    const key = `${norm(item.title)}-${norm(item.artist)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const fmtTime = (t) => {
  if (!t || isNaN(t)) return '0:00';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

// API languages are lowercase ("telugu"); filter labels are capitalised.
export const filterByLanguage = (items, lang) => lang === 'All' ? items
  : items.filter(s => (s.lang || s.language || '').toLowerCase() === lang.toLowerCase());
