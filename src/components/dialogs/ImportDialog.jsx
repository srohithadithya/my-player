import { useState } from 'react';
import { Music } from 'lucide-react';
import Modal from '../Modal';
import * as api from '../../api';

const PLATFORMS = [['JioSaavn', '#2BC5B4'], ['Spotify', '#1DB954']];

export default function ImportDialog({ open, onClose, onImported }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.importPlaylist(url.trim());
      if (!data?.tracks?.length) throw new Error('empty');
      onImported(data);
      setUrl('');
    } catch (err) {
      setError(api.errorMessage(err, err.message === 'empty' ? 'No playable tracks were found in that playlist.' : 'Import failed. Check the link and try again.'));
    }
    setBusy(false);
  };

  return (
    <Modal open={open} onClose={onClose} title="Import a playlist">
      <p className="modal-text muted">Paste a public JioSaavn or Spotify playlist link. Spotify tracks are matched to playable songs, and the first 50 are imported.</p>
      <div className="platform-row">
        {PLATFORMS.map(([name, bg]) => (
          <div key={name} title={name} className="platform-chip" style={{ background: bg }}><Music size={16} color="white" /></div>
        ))}
      </div>
      <form className="search-bar field" onSubmit={submit}>
        <input type="url" aria-label="Playlist link" placeholder="https://www.jiosaavn.com/featured/..." value={url} onChange={e => setUrl(e.target.value)} />
        <button type="submit" className="text-btn" disabled={busy}>{busy ? 'Importing...' : 'Import'}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}
