/**
 * Unit tests for enemy patrol AI and physics. Like the player tests, this
 * captures SimpleEnemy's useFrame callback (React Three Fiber is mocked) and
 * calls it directly, so the logic is tested without a WebGL canvas.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { PHYSICS_CONSTANTS, ENEMY_CONSTANTS } from '../../lib/physics';
import { useGame } from '../../lib/stores/useGame';

const harness = vi.hoisted(() => ({
  frame: null as null | ((state: unknown, delta: number) => void)
}));

vi.mock('@react-three/fiber', () => ({
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    harness.frame = cb;
  }
}));

import { SimpleEnemy } from '../SimpleEnemy';

const DT = 1 / 60;
const SIZE = { width: 0.8, height: 0.8, depth: 0.8 };
const GROUND = {
  position: { x: 0, y: 0, z: 0 },
  size: { width: 40, height: 1, depth: 2 },
  color: '#ffffff'
};
const ON_GROUND_Y = 0.5 + 0.4 + 0.01;
const initialState = useGame.getState();

function step(frames = 1) {
  for (let i = 0; i < frames; i++) {
    act(() => {
      harness.frame!({}, DT);
    });
  }
}

function enemyState() {
  return useGame.getState().enemies.find((e) => e.id === 'e1');
}

function setup({
  x = 0,
  y = ON_GROUND_Y,
  direction = 1,
  bounds = { left: -5, right: 5 },
  platforms = [GROUND],
  isAlive = true,
  gameState = 'playing' as const
}: {
  x?: number;
  y?: number;
  direction?: 1 | -1;
  bounds?: { left: number; right: number };
  platforms?: typeof GROUND[];
  isAlive?: boolean;
  gameState?: 'ready' | 'playing' | 'paused' | 'ended';
} = {}) {
  const enemy = {
    id: 'e1',
    position: { x, y, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    size: SIZE,
    patrolBounds: bounds,
    direction,
    isGrounded: true,
    isAlive
  };
  useGame.setState({ ...initialState, gameState, platforms, enemies: [enemy] }, true);
  return render(
    <SimpleEnemy
      id="e1"
      initialPosition={enemy.position}
      initialDirection={direction}
      patrolBounds={bounds}
      size={SIZE}
    />
  );
}

describe('SimpleEnemy frame update', () => {
  beforeAll(() => {
    Object.defineProperty(window.HTMLElement.prototype, 'position', {
      configurable: true,
      get() {
        return { set: () => {} };
      }
    });
  });

  afterAll(() => {
    delete (window.HTMLElement.prototype as unknown as Record<string, unknown>).position;
  });

  beforeEach(() => {
    harness.frame = null;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('patrols right at PATROL_SPEED while on the ground', () => {
    setup();
    step(1);
    const e = enemyState()!;
    expect(e.velocity.x).toBe(ENEMY_CONSTANTS.PATROL_SPEED);
    expect(e.position.x).toBeCloseTo(ENEMY_CONSTANTS.PATROL_SPEED * DT);
    // Enemies share the player's every-other-frame grounding (see the skipped
    // test in SimplePlayer.mechanics), so allow for the small dip.
    expect(e.position.y).toBeGreaterThan(ON_GROUND_Y - 0.01);
    step(1);
    expect(enemyState()!.position.y).toBeCloseTo(ON_GROUND_Y);
    expect(enemyState()!.isGrounded).toBe(true);
  });

  it('patrols left when it starts facing left', () => {
    setup({ direction: -1 });
    step(1);
    expect(enemyState()!.velocity.x).toBe(-ENEMY_CONSTANTS.PATROL_SPEED);
  });

  it('turns around at the right patrol bound', () => {
    setup({ x: 5, bounds: { left: -5, right: 5 } });
    step(2);
    const e = enemyState()!;
    expect(e.velocity.x).toBe(-ENEMY_CONSTANTS.PATROL_SPEED);
    // It may overshoot the bound by at most one frame of movement.
    expect(e.position.x).toBeLessThanOrEqual(5 + ENEMY_CONSTANTS.PATROL_SPEED * DT + 1e-9);
  });

  it('turns around at the left patrol bound', () => {
    setup({ x: -5, direction: -1, bounds: { left: -5, right: 5 } });
    step(2);
    expect(enemyState()!.velocity.x).toBe(ENEMY_CONSTANTS.PATROL_SPEED);
  });

  it('stays within its patrol bounds over a long run', () => {
    setup({ x: 0, bounds: { left: -2, right: 2 } });
    const margin = ENEMY_CONSTANTS.PATROL_SPEED * DT + 1e-9;
    for (let i = 0; i < 600; i++) {
      step(1);
      const x = enemyState()!.position.x;
      expect(x).toBeGreaterThanOrEqual(-2 - margin);
      expect(x).toBeLessThanOrEqual(2 + margin);
    }
  });

  it('turns around at a platform edge before reaching its patrol bound', () => {
    const narrow = { ...GROUND, size: { width: 2, height: 1, depth: 2 } }; // edges at x = ±1
    setup({ x: 0.5, bounds: { left: -10, right: 10 }, platforms: [narrow] });
    step(2); // edge checks only run on grounded frames
    expect(enemyState()!.velocity.x).toBe(-ENEMY_CONSTANTS.PATROL_SPEED);
  });

  it('never walks off a narrow platform', () => {
    const narrow = { ...GROUND, size: { width: 2, height: 1, depth: 2 } };
    setup({ x: 0, bounds: { left: -10, right: 10 }, platforms: [narrow] });
    for (let i = 0; i < 300; i++) step(1);
    const e = enemyState()!;
    expect(Math.abs(e.position.x)).toBeLessThan(1);
    expect(e.position.y).toBeCloseTo(ON_GROUND_Y);
  });

  it('falls under gravity when there is no ground', () => {
    setup({ y: 5, platforms: [] });
    step(1);
    const e = enemyState()!;
    expect(e.velocity.y).toBeCloseTo(PHYSICS_CONSTANTS.GRAVITY * DT);
    expect(e.isGrounded).toBe(false);
  });

  it('caps its fall speed at MAX_FALL_SPEED', () => {
    setup({ y: 100, platforms: [] });
    step(120);
    expect(enemyState()!.velocity.y).toBe(PHYSICS_CONSTANTS.MAX_FALL_SPEED);
  });

  it('lands on a platform it falls onto', () => {
    setup({ y: 3 });
    step(60);
    const e = enemyState()!;
    expect(e.position.y).toBeGreaterThan(0.5);
    expect(e.position.y).toBeLessThanOrEqual(ON_GROUND_Y + 1e-9);
  });

  it.each(['ready', 'paused', 'ended'] as const)('stays still while the game is "%s"', (gameState) => {
    setup({ gameState });
    step(10);
    expect(enemyState()!.position).toEqual({ x: 0, y: ON_GROUND_Y, z: 0 });
  });

  it('renders nothing and does not move when dead', () => {
    const { container } = setup({ isAlive: false });
    expect(container.innerHTML).toBe('');
    step(10);
    expect(enemyState()!.position.x).toBe(0);
  });

  it('does nothing once removed from the store', () => {
    setup();
    act(() => useGame.setState({ enemies: [] }));
    expect(() => step(5)).not.toThrow();
    expect(useGame.getState().enemies).toEqual([]);
  });
});
