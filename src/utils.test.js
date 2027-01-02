import { describe, it, expect } from 'vitest';
import { dedupe, fmtTime, songSubtitle, filterByLanguage, loadJSON } from './utils';

describe('utils', () => {
  it('dedupe ignores case and punctuation', () => {
    const out = dedupe([
      { title: 'Kesariya', artist: 'Arijit Singh' },
      { title: 'kesariya!', artist: 'arijit singh' },
      { title: 'Other', artist: 'Arijit Singh' },
    ]);
    expect(out).toHaveLength(2);
  });

  it('fmtTime formats seconds and handles bad input', () => {
    expect(fmtTime(0)).toBe('0:00');
    expect(fmtTime(65)).toBe('1:05');
    expect(fmtTime(NaN)).toBe('0:00');
  });

  it('songSubtitle depends on the item type', () => {
    expect(songSubtitle({ type: 'artist' })).toBe('Artist');
    expect(songSubtitle({ type: 'album', artist: 'A', year: '2020' })).toBe('A • 2020');
    expect(songSubtitle({ type: 'album', artist: 'A' })).toBe('A');
    expect(songSubtitle({ type: 'playlist', songCount: 12 })).toBe('12 songs');
    expect(songSubtitle({ artist: 'Solo' })).toBe('Solo');
  });

  it('filterByLanguage matches lowercase API languages', () => {
    const items = [{ id: 1, lang: 'telugu' }, { id: 2, language: 'hindi' }, { id: 3 }];
    expect(filterByLanguage(items, 'All')).toHaveLength(3);
    expect(filterByLanguage(items, 'Telugu').map(i => i.id)).toEqual([1]);
    expect(filterByLanguage(items, 'Hindi').map(i => i.id)).toEqual([2]);
  });

  it('loadJSON falls back on missing or corrupt data', () => {
    expect(loadJSON('missing', [])).toEqual([]);
    localStorage.setItem('bad', '{not json');
    expect(loadJSON('bad', 'fallback')).toBe('fallback');
    localStorage.setItem('good', '[1,2]');
    expect(loadJSON('good', [])).toEqual([1, 2]);
  });
});
