import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function Modal({ open, onClose, title, children, style, titleStyle }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <div className={`modal-overlay ${open ? 'active' : ''}`} onClick={onClose} aria-hidden={!open}>
      <div className="modal-content glass" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} style={style} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title" style={titleStyle}>{title}</div>
          <button onClick={onClose} aria-label="Close"><X size={24} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
