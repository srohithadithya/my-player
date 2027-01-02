import { useState, useEffect, useRef } from 'react';

// Owns the <audio> element, the play queue and transport controls.
export default function usePlayer(initialSong) {
  const audioRef = useRef(null);
  const [current, setCurrent] = useState(initialSong);
  const [queue, setQueue] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [vol, setVol] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) audio.play().catch(() => setPlaying(false)); // autoplay blocked or no source
    else audio.pause();
  }, [playing, current]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = vol;
    audioRef.current.muted = muted;
  }, [vol, muted, current]);

  const play = (song) => { setCurrent(song); setPlaying(true); };

  const step = (delta) => {
    if (!queue.length) return;
    const i = queue.findIndex(s => s.id === current.id);
    const n = shuffle && delta > 0
      ? queue[Math.floor(Math.random() * queue.length)]
      : queue[(i + delta + queue.length) % queue.length];
    play(n);
  };

  const onEnded = () => {
    if (repeat) { audioRef.current.currentTime = 0; audioRef.current.play().catch(() => {}); }
    else step(1);
  };

  return {
    current, queue, setQueue, playing, progress, duration, vol, muted, shuffle, repeat,
    setCurrent, setVol, setMuted, setShuffle, setRepeat,
    play,
    playList: (list, index = 0) => { if (list?.length) { setQueue(list); play(list[index]); } },
    togglePlay: () => setPlaying(p => !p),
    next: () => step(1),
    prev: () => step(-1),
    seek: (t) => { if (audioRef.current) audioRef.current.currentTime = t; setProgress(t); },
    audioProps: {
      ref: audioRef,
      src: current?.localUri || current?.audioUrl || undefined,
      onEnded,
      onTimeUpdate: () => setProgress(audioRef.current.currentTime),
      onLoadedMetadata: () => setDuration(audioRef.current.duration),
    },
  };
}
