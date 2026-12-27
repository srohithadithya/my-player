import { Play } from 'lucide-react';

export default function Card({ item, subtitle, onPlay }) {
  return (
    <button type="button" className={`card ${item.type === 'artist' ? 'artist' : ''}`} onClick={() => onPlay(item)}>
      <div className="card-img-wrapper">
        <img src={item.cover} alt="" className="card-img" loading="lazy" />
        <div className="card-play-btn"><Play fill="white" size={20} /></div>
      </div>
      <div className="card-title">{item.title}</div>
      <div className="card-subtitle">{subtitle}</div>
    </button>
  );
}
