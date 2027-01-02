import { ChevronLeft, Play, Pause, Plus, ArrowDownToLine, Loader2 } from 'lucide-react';
import { fmtTime } from '../utils';

export default function DetailView({ detail, loading, currentId, playing, onBack, onPlayAll, onQueueAll, onPlayTrack, onDownload }) {
  const songs = detail.songs || [];
  const meta = [detail.year, detail.language].filter(Boolean).join(' • ');

  return (
    <section className="detail-view" aria-label={detail.title}>
      <button className="back-btn" onClick={onBack}><ChevronLeft size={20} /> Back</button>

      <div className="detail-header">
        <img src={detail.cover} alt="" className={`detail-cover ${detail.type === 'artist' ? 'round' : ''}`} />
        <div className="detail-info">
          <span className="detail-type">{detail.type}</span>
          <h1 className="detail-title">{detail.title}</h1>
          {detail.artist && <p className="detail-artist">{detail.artist}</p>}
          {meta && <p className="detail-meta">{meta}</p>}
          {!!detail.songCount && <p className="detail-meta">{detail.songCount} songs</p>}
          {!!detail.fanCount && <p className="detail-meta">{Number(detail.fanCount).toLocaleString()} fans</p>}
          {detail.note && <p className="detail-meta">{detail.note}</p>}
          <div className="detail-actions">
            <button className="btn-primary" onClick={onPlayAll} disabled={!songs.length}><Play fill="white" size={16} /> Play All</button>
            <button className="btn-secondary" onClick={onQueueAll} disabled={!songs.length}><Plus size={16} /> Queue</button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="center-msg" role="status"><Loader2 size={32} className="spinner" /><p>Loading tracks...</p></div>
      ) : songs.length ? (
        <ol className="track-list">
          {songs.map((s, i) => {
            const active = currentId === s.id;
            return (
              <li key={s.id} className={`track-row ${active ? 'active' : ''}`}>
                <button className="track-main" onClick={() => onPlayTrack(s)} aria-current={active ? 'true' : undefined}>
                  <span className="track-num">{active && playing ? <Pause size={14} /> : i + 1}</span>
                  <img src={s.cover} alt="" className="track-thumb" loading="lazy" />
                  <span className="track-info">
                    <span className="track-name">{s.title}</span>
                    <span className="track-artist">{s.artist}</span>
                  </span>
                  {!!s.duration && <span className="track-dur">{fmtTime(s.duration)}</span>}
                </button>
                <button className="track-dl" aria-label={`Download ${s.title}`} onClick={() => onDownload(s)}><ArrowDownToLine size={16} /></button>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="center-msg"><p>No tracks found.</p></div>
      )}
    </section>
  );
}
