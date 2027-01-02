import { ArrowDownToLine } from 'lucide-react';
import Card from '../components/Card';

export default function LibraryView({ downloads, history, onPlay }) {
  return (
    <>
      <section>
        <h2 className="section-title">Downloads & Offline</h2>
        {downloads.length === 0 ? (
          <div className="center-msg"><ArrowDownToLine size={48} className="muted-icon" /><p>No downloads yet. Tap the download icon on any song.</p></div>
        ) : (
          <div className="grid">
            {downloads.map(s => <Card key={s.id} item={s} subtitle={`${s.artist} • Offline`} onPlay={onPlay} />)}
          </div>
        )}
      </section>
      {history.length > 0 && (
        <section>
          <h2 className="section-title spaced">Recently Played</h2>
          <div className="grid">
            {history.slice(0, 10).map(s => <Card key={s.id} item={s} subtitle={s.artist} onPlay={onPlay} />)}
          </div>
        </section>
      )}
    </>
  );
}
