import { AlertTriangle } from 'lucide-react';
import Modal from '../Modal';

export default function HealthDialog({ open, onClose, onTurnOff }) {
  return (
    <Modal open={open} onClose={onClose} className="danger" title={<><AlertTriangle size={24} /> Health Warning</>}>
      <p className="modal-text">You've been listening for a long time. Take a short break for your hearing health.</p>
      <div className="modal-actions">
        <button className="btn-primary" onClick={onClose}>Dismiss</button>
        <button className="btn-secondary" onClick={onTurnOff}>Turn off reminders</button>
      </div>
    </Modal>
  );
}
