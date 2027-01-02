import { Music } from 'lucide-react';
import Card from '../components/Card';
import ResultsGrid from '../components/ResultsGrid';

const LANGUAGES = ['All', 'Telugu', 'Hindi', 'English', 'Tamil', 'Malayalam'];
const FEATURED_ARTISTS = ['A.R. Rahman', 'Anirudh', 'Arijit Singh', 'Shreya Ghoshal', 'Devi Sri Prasad', 'Sid Sriram'];

export default function HomeView({ lang, onLang, query, picks, results, onPlay, onSearchArtist, onOpenLibrary }) {
  return (
    <>
      <div className="lang-filters" role="group" aria-label="Language">
        {LANGUAGES.map(l => (
          <button key={l} className={`category-pill ${lang === l ? 'active' : ''}`} aria-pressed={lang === l} onClick={() => onLang(l)}>{l}</button>
        ))}
      </div>

      <div className="hero-banner">
        <div className="hero-subtitle">Trending Now</div>
        <h1 className="hero-title">Experience The<br />Purest Sound.</h1>
        <button className="hero-btn" onClick={onOpenLibrary}>My Library</button>
      </div>

      {picks.length > 0 && !query && (
        <section>
          <h2 className="section-title">Recommended For You</h2>
          <div className="grid">
            {picks.slice(0, 5).map(s => <Card key={s.id} item={s} subtitle={`${s.artist} • For You`} onPlay={onPlay} />)}
          </div>
        </section>
      )}

      <section>
        <h2 className="section-title">{query ? `Results for "${query}"` : 'Popular Music'}</h2>
        <ResultsGrid {...results} onPlay={onPlay} />
      </section>

      {!query && (
        <section>
          <h2 className="section-title">Popular Artists</h2>
          <div className="grid artist-grid">
            {FEATURED_ARTISTS.map((a, i) => (
              <button type="button" className="card artist" key={a} onClick={() => onSearchArtist(a)}>
                <div className="card-img-wrapper">
                  <div className="artist-placeholder" style={{ background: `linear-gradient(135deg, hsl(${i * 55 + 20},65%,45%), hsl(${i * 55 + 60},75%,35%))` }}>
                    <Music size={36} color="rgba(255,255,255,0.25)" />
                  </div>
                </div>
                <div className="card-title">{a}</div>
                <div className="card-subtitle">Artist</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
