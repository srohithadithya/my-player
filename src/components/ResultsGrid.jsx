import { Search, WifiOff, RotateCw, Loader2 } from 'lucide-react';
import Card from './Card';
import { songSubtitle } from '../utils';

// One place for the loading / error / empty / results states shared by Home and Explore.
export default function ResultsGrid({ items, loading, slow, error, onRetry, emptyMessage, onPlay }) {
  if (loading) return (
    <div className="center-msg" role="status">
      <Loader2 size={32} className="spinner" />
      <p>{slow ? 'Waking up the server. The first load can take up to a minute.' : 'Loading...'}</p>
    </div>
  );
  if (error) return (
    <div className="center-msg" role="alert">
      <WifiOff size={44} className="muted-icon" />
      <p>{error}</p>
      <button className="btn-secondary center-btn" onClick={onRetry}><RotateCw size={16} /> Try again</button>
    </div>
  );
  if (!items.length) return (
    <div className="center-msg">
      <Search size={48} className="muted-icon" />
      <p>{emptyMessage}</p>
    </div>
  );
  return <div className="grid">{items.map(s => <Card key={s.id} item={s} subtitle={songSubtitle(s)} onPlay={onPlay} />)}</div>;
}
