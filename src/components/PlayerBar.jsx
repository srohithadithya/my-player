import { ArrowDownToLine, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Shuffle, Repeat, Car } from 'lucide-react';
import { fmtTime } from '../utils';

export default function PlayerBar({ player, drivingMode, onDrivingMode, onDownload }) {
  const {
    current, playing, progress, duration, vol, muted, shuffle, repeat,
    togglePlay, next, prev, seek, setVol, setMuted, setShuffle, setRepeat,
  } = player;

  return (
    <div className="player-bar-container">
      <div className="player-island" role="region" aria-label="Player">
        <div className="player-left">
          <img src={current.cover} alt="" className={`now-playing-img ${playing ? 'playing' : ''}`} />
          <div className="now-playing-info">
            <div className="song-title">{current.title}</div>
            <div className="song-artist">{current.artist}</div>
          </div>
          <button className="control-btn" onClick={() => onDownload(current)} title="Download" aria-label="Download current song"><ArrowDownToLine size={18} color="var(--primary)" /></button>
        </div>

        <div className="player-center">
          <div className="player-controls">
            <button className={`control-btn optional ${shuffle ? 'on' : ''}`} onClick={() => setShuffle(!shuffle)} aria-label="Shuffle" aria-pressed={shuffle}><Shuffle size={18} /></button>
            <button className="control-btn" onClick={prev} aria-label="Previous"><SkipBack size={22} /></button>
            <button className="play-pause-btn" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause fill="white" size={18} /> : <Play fill="white" size={18} />}
            </button>
            <button className="control-btn" onClick={next} aria-label="Next"><SkipForward size={22} /></button>
            <button className={`control-btn optional ${repeat ? 'on' : ''}`} onClick={() => setRepeat(!repeat)} aria-label="Repeat" aria-pressed={repeat}><Repeat size={18} /></button>
          </div>
          <div className="progress-container">
            <span>{fmtTime(progress)}</span>
            <div className="progress-bar-bg">
              <input type="range" aria-label="Seek" aria-valuetext={`${fmtTime(progress)} of ${fmtTime(duration)}`} min="0" max={duration || 100} value={progress} onChange={e => seek(+e.target.value)} className="range-input" />
              <div className="progress-bar-fill" style={{ width: `${(progress / (duration || 1)) * 100}%` }} />
            </div>
            <span>{fmtTime(duration)}</span>
          </div>
        </div>

        <div className="player-right">
          <button className={`control-btn ${drivingMode ? 'on' : ''}`} onClick={() => onDrivingMode(!drivingMode)} title="Driving Mode" aria-label="Driving mode" aria-pressed={drivingMode}><Car size={20} /></button>
          <button className="control-btn" onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
          <div className="volume-bar">
            <input type="range" aria-label="Volume" min="0" max="1" step="0.01" value={vol} onChange={e => { setVol(+e.target.value); setMuted(false); }} className="range-input" />
            <div className="volume-fill" style={{ width: `${muted ? 0 : vol * 100}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
