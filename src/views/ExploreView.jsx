import ResultsGrid from '../components/ResultsGrid';

export default function ExploreView({ query, results, onPlay, onBrowse }) {
  return (
    <>
      <div className="hero-banner">
        <div className="hero-subtitle">Explore</div>
        <h1 className="hero-title">Discover New<br />Music Today.</h1>
        <button className="hero-btn" onClick={onBrowse}>Browse Hits</button>
      </div>
      <section>
        <h2 className="section-title">{query ? `Results for "${query}"` : 'Search Results'}</h2>
        <ResultsGrid {...results} onPlay={onPlay} />
      </section>
    </>
  );
}
