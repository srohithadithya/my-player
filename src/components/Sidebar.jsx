import { Home, Compass, Library, Download, ArrowDownToLine, Music } from 'lucide-react';

const NAV = [['Home', Home], ['Explore', Compass], ['Library', Library]];

export default function Sidebar({ tab, onNavigate, onImport, profile, onOpenProfiles }) {
  return (
    <aside className="sidebar glass">
      <div className="brand">
        <Music className="brand-icon" size={28} />
        <span className="text-gradient">AuraPlay</span>
      </div>
      <nav className="nav-menu" aria-label="Main">
        <div className="nav-section-title">Menu</div>
        {NAV.map(([name, Icon]) => (
          <button key={name} className={`nav-item ${tab === name ? 'active' : ''}`} aria-current={tab === name ? 'page' : undefined} onClick={() => onNavigate(name)}>
            <Icon size={20} /><span>{name}</span>
          </button>
        ))}
        <div className="nav-section-title">Features</div>
        <button className="nav-item" onClick={onImport}><Download size={20} /><span>Import</span></button>
        <button className="nav-item" onClick={() => onNavigate('Library')}><ArrowDownToLine size={20} /><span>Downloads</span></button>
      </nav>
      <button type="button" className="profile-selector glass" onClick={onOpenProfiles} aria-label={`Profile: ${profile.name}. Switch profile`}>
        <div className="profile-avatar">{profile.avatar}</div>
        <div className="profile-name">{profile.name}</div>
        <div className="online-indicator" />
      </button>
    </aside>
  );
}
