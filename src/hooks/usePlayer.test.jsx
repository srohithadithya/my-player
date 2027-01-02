import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import usePlayer from './usePlayer';

const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('usePlayer', () => {
  it('playList sets the queue and starts at the chosen track', () => {
    const { result } = renderHook(() => usePlayer({ id: 'none' }));
    act(() => result.current.playList(list, 1));
    expect(result.current.current.id).toBe('b');
    expect(result.current.playing).toBe(true);
    expect(result.current.queue).toHaveLength(3);
  });

  it('next and prev wrap around the queue', () => {
    const { result } = renderHook(() => usePlayer({ id: 'none' }));
    act(() => result.current.playList(list, 2));
    act(() => result.current.next());
    expect(result.current.current.id).toBe('a');
    act(() => result.current.prev());
    expect(result.current.current.id).toBe('c');
  });

  it('does nothing when the queue is empty', () => {
    const { result } = renderHook(() => usePlayer({ id: 'none' }));
    act(() => result.current.next());
    expect(result.current.current.id).toBe('none');
  });
});
