import { describe, it, expect } from 'vitest';
import {
  checkCollisions,
  checkEnemyPlayerCollision,
  checkEnemyAtEdge,
  checkGrounded,
  PHYSICS_CONSTANTS,
  ADVANCED_MOVEMENT_CONSTANTS,
  ENEMY_CONSTANTS
} from '../physics';

const PLAYER = { width: 1, height: 1.5, depth: 1 };
const ENEMY = { width: 0.8, height: 0.8, depth: 0.8 };
const ground = { position: { x: 0, y: 0, z: 0 }, size: { width: 20, height: 1, depth: 2 } };

describe('Physics (additional coverage)', () => {
  describe('checkCollisions', () => {
    it('resolves on the Z axis when that overlap is smallest', () => {
      const thin = { position: { x: 0, y: 0, z: 0 }, size: { width: 10, height: 10, depth: 0.2 } };
      const result = checkCollisions({ x: 0, y: 0, z: 0.5 }, PLAYER, [thin], { x: 0, y: 0, z: -1 });
      expect(result.position.z).toBeCloseTo(0.1 + 0.5 + 0.01);
      expect(result.velocity.z).toBe(0);
      expect(result.isGrounded).toBe(false);
    });

    it('pushes to the negative Z side when behind the platform', () => {
      const thin = { position: { x: 0, y: 0, z: 0 }, size: { width: 10, height: 10, depth: 0.2 } };
      const result = checkCollisions({ x: 0, y: 0, z: -0.5 }, PLAYER, [thin], { x: 0, y: 0, z: 1 });
      expect(result.position.z).toBeCloseTo(-(0.1 + 0.5 + 0.01));
    });

    it('does not ground a player moving up through the top surface', () => {
      // Overlapping from above but still moving up: position is corrected, velocity kept.
      const result = checkCollisions({ x: 0, y: 1.2, z: 0 }, PLAYER, [ground], { x: 0, y: 5, z: 0 });
      expect(result.position.y).toBeCloseTo(1.26);
      expect(result.velocity.y).toBe(5);
      expect(result.isGrounded).toBe(false);
    });

    it('keeps downward velocity when bonking from below', () => {
      const ceiling = { position: { x: 0, y: 5, z: 0 }, size: { width: 20, height: 1, depth: 2 } };
      const result = checkCollisions({ x: 0, y: 3.8, z: 0 }, PLAYER, [ceiling], { x: 0, y: -1, z: 0 });
      expect(result.position.y).toBeCloseTo(5 - 0.5 - 0.75 - 0.01);
      expect(result.velocity.y).toBe(-1);
    });

    it('reports floor and wall contact together in a corner', () => {
      const wall = { position: { x: 3, y: 5, z: 0 }, size: { width: 1, height: 10, depth: 2 } };
      const result = checkCollisions({ x: 2.2, y: 1.2, z: 0 }, PLAYER, [ground, wall], { x: 2, y: -0.5, z: 0 });
      expect(result.isGrounded).toBe(true);
      expect(result.isWalledRight).toBe(true);
      expect(result.isWalledLeft).toBe(false);
      expect(result.velocity).toEqual({ x: 0, y: 0, z: 0 });
      expect(result.position.x).toBeCloseTo(3 - 0.5 - 0.5 - 0.01);
    });

    it('treats a falling player just touching the top (no overlap) as standing on it', () => {
      const result = checkCollisions({ x: 0, y: 1.25, z: 0 }, PLAYER, [ground], { x: 0, y: -1, z: 0 });
      expect(result.position.y).toBeCloseTo(1.26);
      expect(result.velocity.y).toBe(0);
      expect(result.isGrounded).toBe(true);
    });

    it('does not ground a rising player just above the top', () => {
      const result = checkCollisions({ x: 0, y: 1.255, z: 0 }, PLAYER, [ground], { x: 0, y: 5, z: 0 });
      expect(result.position.y).toBe(1.255);
      expect(result.isGrounded).toBe(false);
    });

    it('does not ground a player more than 0.02 above the top', () => {
      const result = checkCollisions({ x: 0, y: 1.28, z: 0 }, PLAYER, [ground], { x: 0, y: -1, z: 0 });
      expect(result.position.y).toBe(1.28);
      expect(result.isGrounded).toBe(false);
    });

    it('does not mutate its inputs', () => {
      const pos = { x: 0, y: 1.2, z: 0 };
      const vel = { x: 0, y: -1, z: 0 };
      checkCollisions(pos, PLAYER, [ground], vel);
      expect(pos).toEqual({ x: 0, y: 1.2, z: 0 });
      expect(vel).toEqual({ x: 0, y: -1, z: 0 });
    });
  });

  describe('checkGrounded', () => {
    it('respects a custom tolerance', () => {
      const pos = { x: 0, y: 1.25 + 0.15, z: 0 };
      expect(checkGrounded(pos, PLAYER, [ground])).toBe(false);
      expect(checkGrounded(pos, PLAYER, [ground], 0.2)).toBe(true);
    });

    it('is false past the platform edge', () => {
      expect(checkGrounded({ x: 10.6, y: 1.25, z: 0 }, PLAYER, [ground])).toBe(false);
      expect(checkGrounded({ x: 10.4, y: 1.25, z: 0 }, PLAYER, [ground])).toBe(true);
    });
  });

  describe('checkEnemyPlayerCollision', () => {
    const enemyPos = { x: 0, y: 2, z: 0 }; // top at 2.4

    it('requires falling faster than the stomp threshold', () => {
      const playerPos = { x: 0, y: 2.4 + 0.75 - 0.05, z: 0 };
      const slow = checkEnemyPlayerCollision(playerPos, PLAYER, { x: 0, y: ENEMY_CONSTANTS.STOMP_VELOCITY_THRESHOLD, z: 0 }, enemyPos, ENEMY);
      const fast = checkEnemyPlayerCollision(playerPos, PLAYER, { x: 0, y: ENEMY_CONSTANTS.STOMP_VELOCITY_THRESHOLD - 0.01, z: 0 }, enemyPos, ENEMY);
      expect(slow.type).toBe('hit');
      expect(fast.type).toBe('stomp');
    });

    it('knocks the player right when they stand exactly on the enemy centre line', () => {
      const result = checkEnemyPlayerCollision({ x: 0, y: 2, z: 0 }, PLAYER, { x: 0, y: 0, z: 0 }, enemyPos, ENEMY);
      expect(result).toEqual({ type: 'hit', knockbackDirection: 1 });
    });

    it('treats a player rising into the enemy from below as a hit', () => {
      const result = checkEnemyPlayerCollision({ x: 0, y: 1.2, z: 0 }, PLAYER, { x: 0, y: 8, z: 0 }, enemyPos, ENEMY);
      expect(result.type).toBe('hit');
    });

    it('ignores enemies on another Z layer', () => {
      const result = checkEnemyPlayerCollision({ x: 0, y: 2, z: 5 }, PLAYER, { x: 0, y: -5, z: 0 }, enemyPos, ENEMY);
      expect(result.type).toBe('none');
    });

    // Regression test for a fixed bug: the stomp window only reaches 0.3 below the enemy's top, but a
    // player at max fall speed moves 20/60 ≈ 0.33 per frame at 60fps (0.67 at 30fps).
    // So a clean landing can skip the window and count as a hit on the player instead.
    it('counts a max-speed landing as a stomp even if it lands 0.32 into the enemy', () => {
      const playerPos = { x: 0, y: 2.4 + 0.75 - 0.32, z: 0 };
      const result = checkEnemyPlayerCollision(playerPos, PLAYER, { x: 0, y: PHYSICS_CONSTANTS.MAX_FALL_SPEED, z: 0 }, enemyPos, ENEMY);
      expect(result.type).toBe('stomp');
    });
  });

  describe('checkEnemyAtEdge', () => {
    const enemyOnGround = { x: 0, y: 0.5 + 0.4 + 0.01, z: 0 };

    it('finds ground ahead on a wide platform in both directions', () => {
      expect(checkEnemyAtEdge(enemyOnGround, ENEMY, [ground], 1)).toBe(false);
      expect(checkEnemyAtEdge(enemyOnGround, ENEMY, [ground], -1)).toBe(false);
    });

    it('detects a gap between two platforms', () => {
      const left = { position: { x: -2, y: 0, z: 0 }, size: { width: 4, height: 1, depth: 2 } }; // right edge at 0
      const right = { position: { x: 3, y: 0, z: 0 }, size: { width: 4, height: 1, depth: 2 } }; // left edge at 1
      const pos = { x: -0.5, y: 0.91, z: 0 };
      expect(checkEnemyAtEdge(pos, ENEMY, [left, right], 1)).toBe(true);
      expect(checkEnemyAtEdge(pos, ENEMY, [left, right], -1)).toBe(false);
    });

    it('ignores platforms far below the enemy', () => {
      const low = { position: { x: 0, y: -10, z: 0 }, size: { width: 20, height: 1, depth: 2 } };
      expect(checkEnemyAtEdge(enemyOnGround, ENEMY, [low], 1)).toBe(true);
    });

    it('treats an empty level as an edge', () => {
      expect(checkEnemyAtEdge(enemyOnGround, ENEMY, [], 1)).toBe(true);
    });
  });

  describe('constants', () => {
    it('keeps movement tuning internally consistent', () => {
      expect(PHYSICS_CONSTANTS.GRAVITY).toBeLessThan(0);
      expect(PHYSICS_CONSTANTS.MAX_FALL_SPEED).toBeLessThan(0);
      expect(PHYSICS_CONSTANTS.FRICTION).toBeGreaterThan(0);
      expect(PHYSICS_CONSTANTS.FRICTION).toBeLessThan(1);
      expect(ADVANCED_MOVEMENT_CONSTANTS.WALL_SLIDE_SPEED).toBeGreaterThan(PHYSICS_CONSTANTS.MAX_FALL_SPEED);
      expect(ADVANCED_MOVEMENT_CONSTANTS.DASH_SPEED).toBeGreaterThan(PHYSICS_CONSTANTS.MAX_MOVE_SPEED);
      expect(ADVANCED_MOVEMENT_CONSTANTS.DASH_DURATION).toBeLessThan(ADVANCED_MOVEMENT_CONSTANTS.DASH_COOLDOWN);
      expect(ENEMY_CONSTANTS.STOMP_VELOCITY_THRESHOLD).toBeLessThan(0);
    });
  });
});
