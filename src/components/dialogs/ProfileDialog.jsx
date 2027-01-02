import { useState } from 'react';
import { Plus } from 'lucide-react';
import Modal from '../Modal';

export default function ProfileDialog({ open, onClose, profiles, activeId, onSelect, onAdd }) {
  const [name, setName] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name.trim());
    setName('');
  };

  return (
    <Modal open={open} onClose={onClose} title="Profiles" className="narrow">
      {profiles.map(p => (
        <button key={p.id} className={`integration-btn ${p.id === activeId ? 'selected' : ''}`} aria-pressed={p.id === activeId} onClick={() => onSelect(p)}>
          <div className="profile-avatar">{p.avatar}</div>
          <span className="grow">{p.name}</span>
        </button>
      ))}
      <form className="inline-form" onSubmit={submit}>
        <input type="text" className="text-input" aria-label="New profile name" maxLength={30} placeholder="New profile..." value={name} onChange={e => setName(e.target.value)} />
        <button type="submit" className="integration-btn add-btn" aria-label="Add profile"><Plus size={18} /></button>
      </form>
    </Modal>
  );
}
