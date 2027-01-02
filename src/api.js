import axios from 'axios';

// Override with VITE_API_BASE in .env.local to point at a local backend.
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || 'https://auraplay.onrender.com',
  timeout: 20000,
});

const get = async (url, params) => (await http.get(url, { params })).data;

export const search = (category, q) => get(`/api/search/${category}`, { q });
export const getAlbum = (id) => get(`/api/albums/${encodeURIComponent(id)}`);
export const getArtist = (id) => get(`/api/artists/${encodeURIComponent(id)}`);
export const getPlaylist = (id) => get(`/api/playlists/${encodeURIComponent(id)}`);
export const recommend = async (history) => (await http.post('/api/recommend', { history })).data;
// Spotify imports match each track one by one, so allow longer than a normal request
export const importPlaylist = async (url) => (await http.post('/api/playlist/import', { url }, { timeout: 60000 })).data;

// The server's own message (e.g. "busy, try again shortly") beats a generic one.
export const errorMessage = (err, fallback) => err?.response?.data?.error || fallback;
