import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAudio } from '../useAudio';

const initialState = useAudio.getState();

function fakeAudio() {
  const clone = { volume: 1, play: vi.fn().mockResolvedValue(undefined) };
  return {
    currentTime: 5,
    play: vi.fn().mockResolvedValue(undefined),
    cloneNode: vi.fn(() => clone),
    clone
  };
}

describe('Audio Store', () => {
  beforeEach(() => {
    useAudio.setState(initialState, true);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('starts muted with no sounds loaded', () => {
    const s = useAudio.getState();
    expect(s.isMuted).toBe(true);
    expect(s.backgroundMusic).toBeNull();
    expect(s.hitSound).toBeNull();
    expect(s.successSound).toBeNull();
  });

  it('toggleMute flips the muted flag each call', () => {
    useAudio.getState().toggleMute();
    expect(useAudio.getState().isMuted).toBe(false);
    useAudio.getState().toggleMute();
    expect(useAudio.getState().isMuted).toBe(true);
  });

  it('setters store the audio elements', () => {
    const a = {} as HTMLAudioElement;
    const b = {} as HTMLAudioElement;
    const c = {} as HTMLAudioElement;
    useAudio.getState().setBackgroundMusic(a);
    useAudio.getState().setHitSound(b);
    useAudio.getState().setSuccessSound(c);
    const s = useAudio.getState();
    expect(s.backgroundMusic).toBe(a);
    expect(s.hitSound).toBe(b);
    expect(s.successSound).toBe(c);
  });

  describe('playHit', () => {
    it('does nothing when no hit sound is loaded', () => {
      useAudio.setState({ isMuted: false });
      expect(() => useAudio.getState().playHit()).not.toThrow();
    });

    it('does not play while muted', () => {
      const audio = fakeAudio();
      useAudio.getState().setHitSound(audio as unknown as HTMLAudioElement);
      useAudio.getState().playHit();
      expect(audio.cloneNode).not.toHaveBeenCalled();
    });

    it('plays a clone at 30% volume when unmuted, so hits can overlap', () => {
      const audio = fakeAudio();
      useAudio.getState().setHitSound(audio as unknown as HTMLAudioElement);
      useAudio.setState({ isMuted: false });
      useAudio.getState().playHit();
      expect(audio.cloneNode).toHaveBeenCalledTimes(1);
      expect(audio.clone.volume).toBe(0.3);
      expect(audio.clone.play).toHaveBeenCalledTimes(1);
      expect(audio.play).not.toHaveBeenCalled();
    });

    it('swallows a rejected play() (autoplay blocked)', async () => {
      const audio = fakeAudio();
      audio.clone.play.mockRejectedValue(new Error('blocked'));
      useAudio.getState().setHitSound(audio as unknown as HTMLAudioElement);
      useAudio.setState({ isMuted: false });
      useAudio.getState().playHit();
      await Promise.resolve();
      await Promise.resolve();
      expect(console.log).toHaveBeenCalledWith('Hit sound play prevented:', expect.any(Error));
    });
  });

  describe('playSuccess', () => {
    it('does not play while muted', () => {
      const audio = fakeAudio();
      useAudio.getState().setSuccessSound(audio as unknown as HTMLAudioElement);
      useAudio.getState().playSuccess();
      expect(audio.play).not.toHaveBeenCalled();
      expect(audio.currentTime).toBe(5);
    });

    it('rewinds to the start and plays when unmuted', () => {
      const audio = fakeAudio();
      useAudio.getState().setSuccessSound(audio as unknown as HTMLAudioElement);
      useAudio.setState({ isMuted: false });
      useAudio.getState().playSuccess();
      expect(audio.currentTime).toBe(0);
      expect(audio.play).toHaveBeenCalledTimes(1);
    });

    it('swallows a rejected play() (autoplay blocked)', async () => {
      const audio = fakeAudio();
      audio.play.mockRejectedValue(new Error('blocked'));
      useAudio.getState().setSuccessSound(audio as unknown as HTMLAudioElement);
      useAudio.setState({ isMuted: false });
      useAudio.getState().playSuccess();
      await Promise.resolve();
      await Promise.resolve();
      expect(console.log).toHaveBeenCalledWith('Success sound play prevented:', expect.any(Error));
    });

    it('does nothing when no success sound is loaded', () => {
      useAudio.setState({ isMuted: false });
      expect(() => useAudio.getState().playSuccess()).not.toThrow();
    });
  });
});
