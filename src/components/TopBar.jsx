import { Search, Settings, X, Music, Disc3, Users, ListMusic, Loader2 } from 'lucide-react';

const CATEGORIES = [['songs', Music], ['albums', Disc3], ['artists', Users], ['playlists', ListMusic]];

export default function TopBar({ query, onQuery, category, onCategory, searching, onOpenSettings }) {
  return (
    <header className="topbar glass-panel">
      <div className="search-bar">
        {searching ? <Loader2 size={18} color="var(--primary)" className="spinner" /> : <Search size={18} color="var(--text-muted)" />}
        <input type="search" aria-label={`Search ${category}`} placeholder={`Search ${category}...`} value={query} onChange={e => onQuery(e.target.value)} />
        {query && <button onClick={() => onQuery('')} aria-label="Clear search" className="icon-btn"><X size={16} /></button>}
      </div>
      <div className="search-filters" role="group" aria-label="Search category">
        {CATEGORIES.map(([c, Icon]) => (
          <button key={c} className={`filter-pill ${category === c ? 'active' : ''}`} aria-pressed={category === c} onClick={() => onCategory(c)}>
            <Icon size={14} />{c}
          </button>
        ))}
      </div>
      <div className="top-actions">
        <button className="action-btn" aria-label="Settings" onClick={onOpenSettings}><Settings size={18} /></button>
      </div>
    </header>
  );
}
