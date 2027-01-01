import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useIsMobile } from '../use-is-mobile';

describe('useIsMobile', () => {
  const listeners = new Set<() => void>();
  const addEventListener = vi.fn((_: string, cb: () => void) => listeners.add(cb));
  const removeEventListener = vi.fn((_: string, cb: () => void) => listeners.delete(cb));
  const originalWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;

  function setWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  }

  beforeEach(() => {
    listeners.clear();
    addEventListener.mockClear();
    removeEventListener.mockClear();
    window.matchMedia = vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener,
      removeEventListener
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    setWidth(originalWidth);
    window.matchMedia = originalMatchMedia;
  });

  it('is true below 768px', () => {
    setWidth(500);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(true);
  });

  it('is false at exactly 768px and above', () => {
    setWidth(768);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
  });

  it('listens to the max-width 767px media query', () => {
    setWidth(1024);
    renderHook(() => useIsMobile());
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 767px)');
    expect(addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('updates when the media query changes', () => {
    setWidth(1024);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
    setWidth(400);
    act(() => listeners.forEach((cb) => cb()));
    expect(result.current).toBe(true);
  });

  it('stops listening on unmount', () => {
    setWidth(1024);
    const { unmount } = renderHook(() => useIsMobile());
    const handler = addEventListener.mock.calls[0][1];
    unmount();
    expect(removeEventListener).toHaveBeenCalledWith('change', handler);
  });
});
