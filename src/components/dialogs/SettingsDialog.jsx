import Modal from '../Modal';

export default function SettingsDialog({ open, onClose, settings, historyCount, onClearHistory }) {
  return (
    <Modal open={open} onClose={onClose} title="Settings" className="narrow">
      {settings.map(({ label, hint, on, toggle }) => (
        <div key={label} className="setting-row">
          <div className="grow"><div className="setting-label">{label}</div><div className="setting-hint">{hint}</div></div>
          <button role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={toggle}><span /></button>
        </div>
      ))}
      <button className="btn-secondary full" onClick={onClearHistory} disabled={!historyCount}>
        {historyCount ? `Clear listening history (${historyCount})` : 'Listening history is empty'}
      </button>
    </Modal>
  );
}
