import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import App from './App';
import * as api from './api';

vi.mock('./api', () => ({
  search: vi.fn(),
  getAlbum: vi.fn(),
  getArtist: vi.fn(),
  getPlaylist: vi.fn(),
  recommend: vi.fn(async () => []),
  importPlaylist: vi.fn(),
  errorMessage: (err, fallback) => err?.response?.data?.error || fallback,
}));

const songs = [
  { id: 's1', title: 'Kesariya', artist: 'Arijit Singh', lang: 'hindi', cover: '', audioUrl: 'a.mp3' },
  { id: 's2', title: 'Butta Bomma', artist: 'Armaan Malik', lang: 'telugu', cover: '', audioUrl: 'b.mp3' },
];
const busy = () => Object.assign(new Error('503'), { response: { data: { error: 'The music service is busy. Please try again shortly.' } } });

beforeEach(() => vi.clearAllMocks());

// The first song also appears in the player bar, so look inside the page content
const main = () => within(screen.getByRole('main'));

describe('App', () => {
  it('loads trending songs on startup', async () => {
    api.search.mockResolvedValue(songs);
    render(<App />);
    expect(await main().findByText('Kesariya')).toBeTruthy();
    expect(api.search).toHaveBeenCalledWith('songs', 'trending');
  });

  it('shows the server error with Try again, and recovers', async () => {
    api.search.mockRejectedValue(busy());
    render(<App />);
    expect(await screen.findByText('The music service is busy. Please try again shortly.')).toBeTruthy();

    api.search.mockResolvedValue(songs);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await main().findByText('Kesariya')).toBeTruthy();
  });

  it('filters results by language', async () => {
    api.search.mockResolvedValue(songs);
    render(<App />);
    await main().findByText('Kesariya');
    fireEvent.click(screen.getByRole('button', { name: 'Telugu' }));
    expect(main().queryByText('Kesariya')).toBeNull();
    expect(main().getByText('Butta Bomma')).toBeTruthy();
  });

  it('plays a song and adds it to recently played', async () => {
    api.search.mockResolvedValue(songs);
    render(<App />);
    fireEvent.click(await main().findByText('Butta Bomma'));
    const bar = screen.getByRole('region', { name: 'Player' });
    expect(within(bar).getByText('Butta Bomma')).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('aura_hist'))[0].id).toBe('s2');
  });

  it('opens a playlist page with its real tracks', async () => {
    api.search.mockResolvedValue([{ id: 'p1', title: 'Love Hits', type: 'playlist', songCount: 2, cover: '' }]);
    api.getPlaylist.mockResolvedValue({ id: 'p1', title: 'Love Hits', type: 'playlist', songs });
    render(<App />);
    fireEvent.click(await main().findByText('Love Hits'));
    expect(await screen.findByRole('heading', { name: 'Love Hits' })).toBeTruthy();
    expect(main().getByText('Butta Bomma')).toBeTruthy();
    expect(api.getPlaylist).toHaveBeenCalledWith('p1');
  });

  it('imports a playlist and opens it', async () => {
    api.search.mockResolvedValue(songs);
    api.importPlaylist.mockResolvedValue({ platform: 'JioSaavn', name: 'Road Trip', tracks: songs, message: 'Imported 2 tracks from JioSaavn' });
    render(<App />);
    await main().findByText('Kesariya');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Import' }));
    const dialog = screen.getByRole('dialog', { name: 'Import a playlist' });
    fireEvent.change(within(dialog).getByLabelText('Playlist link'), { target: { value: 'https://www.jiosaavn.com/featured/x/abc_' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await screen.findByRole('heading', { name: 'Road Trip' })).toBeTruthy();
    expect(screen.getByText('Imported 2 tracks from JioSaavn')).toBeTruthy();
  });

  it('shows import errors inside the dialog', async () => {
    api.search.mockResolvedValue(songs);
    api.importPlaylist.mockRejectedValue(Object.assign(new Error('400'), { response: { data: { error: 'Only JioSaavn and Spotify playlist links are supported right now.' } } }));
    render(<App />);
    await main().findByText('Kesariya');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Import' }));
    const dialog = screen.getByRole('dialog', { name: 'Import a playlist' });
    fireEvent.change(within(dialog).getByLabelText('Playlist link'), { target: { value: 'https://youtube.com/playlist?list=x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
  });

  it('settings toggles driving mode and closes with Escape', async () => {
    api.search.mockResolvedValue(songs);
    const { container } = render(<App />);
    await main().findByText('Kesariya');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Driving mode' }));
    expect(container.querySelector('.app-container').classList.contains('driving')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('.modal-overlay.active')).toBeNull();
  });
});
