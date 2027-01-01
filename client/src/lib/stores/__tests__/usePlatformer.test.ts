import { describe, it, expect, beforeEach, vi } from 'vitest';
import { usePlatformer } from '../usePlatformer';

const initialState = usePlatformer.getState();

describe('Platformer Store (legacy full-game store)', () => {
  beforeEach(() => {
    usePlatformer.setState(initialState, true);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('starts "ready" with no player and no platforms', () => {
    const s = usePlatformer.getState();
    expect(s.gameState).toBe('ready');
    expect(s.playerPosition).toBeNull();
    expect(s.playerVelocity).toBeNull();
    expect(s.platforms).toEqual([]);
  });

  it('initializeGame spawns the player and the 10 fixed platforms', () => {
    usePlatformer.getState().initializeGame();
    const s = usePlatformer.getState();
    expect(s.gameState).toBe('playing');
    expect(s.score).toBe(0);
    expect(s.playerPosition).toEqual({ x: 0, y: -9, z: 0 });
    expect(s.playerVelocity).toEqual({ x: 0, y: 0, z: 0 });
    expect(s.platforms).toHaveLength(10);
    expect(s.platforms[0]).toEqual({
      position: { x: -5, y: -8, z: 0 },
      size: { width: 4, height: 1, depth: 2 },
      color: '#4ECDC4'
    });
  });

  it('generates a fresh platform array each time (no shared mutation)', () => {
    usePlatformer.getState().initializeGame();
    const first = usePlatformer.getState().platforms;
    usePlatformer.getState().resetGame();
    const second = usePlatformer.getState().platforms;
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it('incrementScore adds 10 points', () => {
    usePlatformer.getState().incrementScore();
    usePlatformer.getState().incrementScore();
    expect(usePlatformer.getState().score).toBe(20);
  });

  it('resetGame clears score and respawns the player', () => {
    usePlatformer.getState().initializeGame();
    usePlatformer.getState().incrementScore();
    usePlatformer.getState().updatePlayer({ x: 5, y: 5, z: 0 }, { x: 1, y: 1, z: 0 });
    usePlatformer.getState().setGrounded(true);
    usePlatformer.getState().endGame();
    usePlatformer.getState().resetGame();
    const s = usePlatformer.getState();
    expect(s.gameState).toBe('playing');
    expect(s.score).toBe(0);
    expect(s.playerPosition).toEqual({ x: 0, y: -9, z: 0 });
    expect(s.isGrounded).toBe(false);
  });

  it('updatePlayer and setGrounded store what they are given', () => {
    usePlatformer.getState().updatePlayer({ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 });
    usePlatformer.getState().setGrounded(true);
    const s = usePlatformer.getState();
    expect(s.playerPosition).toEqual({ x: 1, y: 2, z: 3 });
    expect(s.playerVelocity).toEqual({ x: 4, y: 5, z: 6 });
    expect(s.isGrounded).toBe(true);
  });

  it('endGame moves to "ended"', () => {
    usePlatformer.getState().initializeGame();
    usePlatformer.getState().endGame();
    expect(usePlatformer.getState().gameState).toBe('ended');
  });
});
