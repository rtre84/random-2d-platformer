import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGame } from '../useGame';
import { level1 } from '../../../data/levels/level-1';
import { parseLevelData } from '../../levelParser';

// Snapshot of the store's initial state so each test starts clean.
const initialState = useGame.getState();

describe('Game Store (additional coverage)', () => {
  beforeEach(() => {
    useGame.setState(initialState, true);
  });

  describe('initial state', () => {
    it('starts in "ready" with full health and two jumps', () => {
      const s = useGame.getState();
      expect(s.gameState).toBe('ready');
      expect(s.score).toBe(0);
      expect(s.level).toBe(1);
      expect(s.playerHealth).toBe(3);
      expect(s.maxHealth).toBe(3);
      expect(s.jumpsRemaining).toBe(2);
      expect(s.invincible).toBe(false);
      expect(s.platforms).toEqual([]);
      expect(s.enemies).toEqual([]);
    });
  });

  describe('setGameState', () => {
    it.each(['ready', 'playing', 'paused', 'ended'] as const)('sets state to "%s"', (state) => {
      useGame.getState().setGameState(state);
      expect(useGame.getState().gameState).toBe(state);
    });
  });

  describe('initializeGame', () => {
    it('clears leftover score, level and movement state from a previous run', () => {
      useGame.setState({
        score: 999,
        level: 2,
        isDashing: true,
        dashDirection: -1,
        dashCooldownTimer: 0.5,
        isWalledLeft: true,
        invincible: true,
        invincibilityTimer: 1
      });
      useGame.getState().initializeGame();
      const s = useGame.getState();
      expect(s.score).toBe(0);
      expect(s.level).toBe(1);
      expect(s.isDashing).toBe(false);
      expect(s.dashDirection).toBe(0);
      expect(s.dashCooldownTimer).toBe(0);
      expect(s.isWalledLeft).toBe(false);
      expect(s.invincible).toBe(false);
      expect(s.invincibilityTimer).toBe(0);
    });

    it('loads exactly the parsed level 1 platforms and enemies', () => {
      useGame.getState().initializeGame();
      const expected = parseLevelData(level1);
      expect(useGame.getState().platforms).toEqual(expected.platforms);
      expect(useGame.getState().enemies).toEqual(expected.enemies);
    });
  });

  describe('resetGame', () => {
    it('keeps the score (only initializeGame clears it)', () => {
      useGame.getState().initializeGame();
      useGame.getState().addScore(50);
      useGame.getState().resetGame();
      expect(useGame.getState().score).toBe(50);
    });

    it('restores enemies that were stomped', () => {
      useGame.getState().initializeGame();
      const count = useGame.getState().enemies.length;
      expect(count).toBeGreaterThan(0);
      useGame.getState().removeEnemy(useGame.getState().enemies[0].id);
      useGame.getState().resetGame();
      expect(useGame.getState().enemies).toHaveLength(count);
    });

    it('moves the game from "ended" back to "playing"', () => {
      useGame.getState().initializeGame();
      useGame.getState().damagePlayer(3);
      expect(useGame.getState().gameState).toBe('ended');
      useGame.getState().resetGame();
      expect(useGame.getState().gameState).toBe('playing');
      expect(useGame.getState().playerHealth).toBe(3);
    });
  });

  describe('nextLevel', () => {
    it('keeps the score across levels', () => {
      useGame.getState().initializeGame();
      useGame.getState().addScore(120);
      useGame.getState().nextLevel();
      expect(useGame.getState().score).toBe(120);
      expect(useGame.getState().level).toBe(2);
    });

    it('falls back to level 1 data (and logs an error) past the last level', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      useGame.getState().initializeGame();
      useGame.getState().nextLevel(); // level 2
      useGame.getState().nextLevel(); // level 3 does not exist
      const s = useGame.getState();
      expect(s.level).toBe(3);
      expect(s.platforms).toEqual(parseLevelData(level1).platforms);
      expect(errorSpy).toHaveBeenCalledWith('Level 3 not found, loading level 1');
      errorSpy.mockRestore();
    });

    it('resets dash and wall state', () => {
      useGame.setState({ isDashing: true, dashCooldownTimer: 0.7, isWalledRight: true });
      useGame.getState().nextLevel();
      const s = useGame.getState();
      expect(s.isDashing).toBe(false);
      expect(s.dashCooldownTimer).toBe(0);
      expect(s.isWalledRight).toBe(false);
    });
  });

  describe('updateEnemy', () => {
    it('updates only the matching enemy', () => {
      useGame.getState().initializeGame();
      const [first, second] = useGame.getState().enemies;
      expect(second).toBeDefined();
      const pos = { x: 42, y: 1, z: 0 };
      const vel = { x: -3, y: 0, z: 0 };
      useGame.getState().updateEnemy(first.id, pos, vel, true);
      const [a, b] = useGame.getState().enemies;
      expect(a.position).toEqual(pos);
      expect(a.velocity).toEqual(vel);
      expect(a.isGrounded).toBe(true);
      expect(a.id).toBe(first.id);
      expect(a.patrolBounds).toEqual(first.patrolBounds);
      expect(b).toEqual(second);
    });

    it('is a no-op for an unknown id', () => {
      useGame.getState().initializeGame();
      const before = useGame.getState().enemies;
      useGame.getState().updateEnemy('nope', { x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0 }, false);
      expect(useGame.getState().enemies).toEqual(before);
    });
  });

  describe('removeEnemy', () => {
    it('is a no-op for an unknown id', () => {
      useGame.getState().initializeGame();
      const count = useGame.getState().enemies.length;
      useGame.getState().removeEnemy('nope');
      expect(useGame.getState().enemies).toHaveLength(count);
    });
  });

  describe('damagePlayer', () => {
    it('kills the player in one hit when damage exceeds health', () => {
      useGame.getState().initializeGame();
      useGame.getState().damagePlayer(10);
      expect(useGame.getState().playerHealth).toBe(0);
      expect(useGame.getState().gameState).toBe('ended');
    });

    it('needs three separate hits (with invincibility expiring between them) to end the game', () => {
      useGame.getState().initializeGame();
      for (let hit = 1; hit <= 3; hit++) {
        useGame.getState().damagePlayer(1);
        expect(useGame.getState().playerHealth).toBe(3 - hit);
        useGame.getState().setInvincible(false);
      }
      expect(useGame.getState().gameState).toBe('ended');
    });

    it('does not end the game while health remains', () => {
      useGame.getState().initializeGame();
      useGame.getState().damagePlayer(2);
      expect(useGame.getState().gameState).toBe('playing');
    });
  });

  describe('invincibility', () => {
    it('setInvincible(true) starts a 1.5s timer', () => {
      useGame.getState().setInvincible(true);
      expect(useGame.getState().invincible).toBe(true);
      expect(useGame.getState().invincibilityTimer).toBe(1.5);
    });

    it('setInvincible(false) clears the timer', () => {
      useGame.getState().setInvincible(true);
      useGame.getState().setInvincible(false);
      expect(useGame.getState().invincible).toBe(false);
      expect(useGame.getState().invincibilityTimer).toBe(0);
    });

    it('decrementInvincibilityTimer counts down in 0.1s steps', () => {
      useGame.getState().setInvincible(true);
      useGame.getState().decrementInvincibilityTimer();
      expect(useGame.getState().invincibilityTimer).toBeCloseTo(1.4);
      expect(useGame.getState().invincible).toBe(true);
    });

    it('ends invincibility once the timer reaches 0 and never goes negative', () => {
      useGame.setState({ invincible: true, invincibilityTimer: 0.05 });
      useGame.getState().decrementInvincibilityTimer();
      expect(useGame.getState().invincibilityTimer).toBe(0);
      expect(useGame.getState().invincible).toBe(false);
    });

    it('ends after 15 ticks from a fresh hit (about 1.5s at the 100ms interval)', () => {
      useGame.getState().initializeGame();
      useGame.getState().damagePlayer(1);
      let ticks = 0;
      while (useGame.getState().invincible && ticks < 100) {
        useGame.getState().decrementInvincibilityTimer();
        ticks++;
      }
      // Floating point drift can make this 15 or 16 ticks.
      expect(ticks).toBeGreaterThanOrEqual(15);
      expect(ticks).toBeLessThanOrEqual(16);
    });
  });

  describe('jumps', () => {
    it('setJumpsRemaining sets an exact count', () => {
      useGame.getState().setJumpsRemaining(0);
      expect(useGame.getState().jumpsRemaining).toBe(0);
      expect(useGame.getState().consumeJump()).toBe(false);
    });

    it('resetJumps restores jumps after all were used', () => {
      useGame.getState().consumeJump();
      useGame.getState().consumeJump();
      useGame.getState().resetJumps();
      expect(useGame.getState().jumpsRemaining).toBe(2);
    });
  });

  describe('dash', () => {
    it('setDashState defaults the direction to 0', () => {
      useGame.getState().setDashState(true, -1);
      expect(useGame.getState().dashDirection).toBe(-1);
      useGame.getState().setDashState(false);
      expect(useGame.getState().isDashing).toBe(false);
      expect(useGame.getState().dashDirection).toBe(0);
    });

    it('a full cooldown clears after 1s of frame deltas', () => {
      useGame.getState().setDashCooldown(1.0);
      for (let i = 0; i < 60; i++) useGame.getState().decrementDashCooldown(1 / 60);
      expect(useGame.getState().dashCooldownTimer).toBeCloseTo(0, 5);
    });
  });
});
