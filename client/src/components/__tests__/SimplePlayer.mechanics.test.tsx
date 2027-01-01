/**
 * Unit tests for the player's per-frame update (movement, jumping, dash, walls,
 * enemies). The update lives inside SimplePlayer's useFrame callback, so instead
 * of refactoring it we mock React Three Fiber / drei, capture that callback and
 * call it directly with a fixed frame delta. Nothing here asserts on rendering.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import {
  PHYSICS_CONSTANTS,
  ADVANCED_MOVEMENT_CONSTANTS,
  ENEMY_CONSTANTS
} from '../../lib/physics';
import { useGame } from '../../lib/stores/useGame';

const harness = vi.hoisted(() => ({
  frame: null as null | ((state: unknown, delta: number) => void),
  restart: null as null | ((pressed: boolean) => void),
  restartSelector: null as null | ((controls: Record<string, boolean>) => boolean),
  controls: { left: false, right: false, jump: false, restart: false, dash: false }
}));

vi.mock('@react-three/fiber', () => ({
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    harness.frame = cb;
  }
}));

vi.mock('@react-three/drei', () => {
  const textures = new Map<string, unknown>();
  return {
    useTexture: (url: string) => {
      if (!textures.has(url)) {
        textures.set(url, {
          offset: { set: vi.fn() },
          repeat: { set: vi.fn() },
          magFilter: 0,
          minFilter: 0
        });
      }
      return textures.get(url);
    },
    useKeyboardControls: () => [
      (selector: (controls: Record<string, boolean>) => boolean, cb: (pressed: boolean) => void) => {
        harness.restartSelector = selector;
        harness.restart = cb;
        return () => {};
      },
      () => harness.controls
    ]
  };
});

vi.mock('../../BoilerplateApp', () => ({ Controls: {} }));

import { SimplePlayer } from '../SimplePlayer';

const DT = 1 / 60;
const GRAVITY_STEP = PHYSICS_CONSTANTS.GRAVITY * DT; // ≈ -0.4167 per frame
const GROUND = {
  position: { x: 0, y: 0, z: 0 },
  size: { width: 40, height: 1, depth: 2 },
  color: '#ffffff'
};
// Player is 1.5 tall, so standing on GROUND (top at 0.5) puts its centre here.
const STAND_Y = 0.5 + 0.75 + 0.01;

const initialState = useGame.getState();

function state() {
  return useGame.getState();
}

function step(frames = 1, dt = DT) {
  for (let i = 0; i < frames; i++) {
    act(() => {
      harness.frame!({}, dt);
    });
  }
}

// Standing still, the player is only grounded on every other frame (see the
// skipped test below), so tests that need a ground jump first step to a
// grounded frame.
function untilGrounded(maxFrames = 5) {
  for (let i = 0; i < maxFrames && !useGame.getState().isGrounded; i++) step(1);
  expect(useGame.getState().isGrounded).toBe(true);
}

function press(code = 'Space') {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  });
}

function release(code = 'Space') {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  });
}

type StoreState = ReturnType<typeof useGame.getState>;

function setup(overrides: Partial<StoreState> = {}, { settle = true } = {}) {
  useGame.setState({
    ...initialState,
    gameState: 'playing',
    platforms: [GROUND],
    enemies: [],
    playerPosition: { x: 0, y: STAND_Y, z: 0 },
    playerVelocity: { x: 0, y: 0, z: 0 },
    isGrounded: true,
    ...overrides
  }, true);
  render(<SimplePlayer />);
  if (settle) step(1);
}

function enemy(id: string, x: number, y: number, isAlive = true) {
  return {
    id,
    position: { x, y, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    size: { width: 0.8, height: 0.8, depth: 0.8 },
    patrolBounds: { left: x - 1, right: x + 1 },
    direction: 1 as const,
    isGrounded: true,
    isAlive
  };
}

describe('SimplePlayer frame update', () => {
  // react-dom renders <mesh> as a plain element; give it the `position.set`
  // that the component's mesh-sync effect expects from a THREE.Mesh.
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
    harness.restart = null;
    harness.restartSelector = null;
    harness.controls = { left: false, right: false, jump: false, restart: false, dash: false };
    vi.spyOn(console, 'error').mockImplementation(() => {}); // <mesh> etc. are unknown to react-dom
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    release();
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('game state', () => {
    it.each(['ready', 'paused', 'ended'] as const)('does nothing while the game is "%s"', (gameState) => {
      setup({ gameState, platforms: [], playerPosition: { x: 0, y: 5, z: 0 }, isGrounded: false }, { settle: false });
      step(10);
      expect(state().playerPosition).toEqual({ x: 0, y: 5, z: 0 });
      expect(state().playerVelocity).toEqual({ x: 0, y: 0, z: 0 });
    });

    it('resets the game when the restart key is pressed', () => {
      setup({ playerHealth: 1, score: 30, playerPosition: { x: 12, y: STAND_Y, z: 0 } });
      act(() => harness.restart!(true));
      expect(state().playerHealth).toBe(3);
      expect(state().playerPosition).toEqual({ x: 0, y: -3, z: 0 });
    });

    it('subscribes to the restart control only', () => {
      setup();
      expect(harness.restartSelector!({ restart: true, jump: false })).toBe(true);
      expect(harness.restartSelector!({ restart: false, jump: true })).toBe(false);
    });

    it('ignores the restart key being released', () => {
      setup({ playerHealth: 1 });
      act(() => harness.restart!(false));
      expect(state().playerHealth).toBe(1);
    });
  });

  describe('standing and gravity', () => {
    it('rests on a platform without sinking through it', () => {
      setup();
      let groundedFrames = 0;
      for (let i = 0; i < 60; i++) {
        step(1);
        const y = state().playerPosition.y;
        expect(y).toBeGreaterThan(STAND_Y - 0.01);
        expect(y).toBeLessThanOrEqual(STAND_Y + 1e-9);
        if (state().isGrounded) groundedFrames++;
      }
      expect(groundedFrames).toBeGreaterThanOrEqual(30);
      expect(state().jumpsRemaining).toBe(2);
    });

    // Suspected bug: landing pushes the player 0.01 above the platform, and one
    // frame of gravity only moves them ~0.007, so the next frame finds no overlap
    // and reports the player as airborne. Standing still, isGrounded flips every
    // frame. On the "airborne" frames a jump press takes the double-jump branch
    // (force 11 and +5 points instead of 12 and +1), and the sprite can flicker
    // between idle and fall.
    it.skip('stays grounded on every frame while standing still', () => {
      setup();
      for (let i = 0; i < 10; i++) {
        step(1);
        expect(state().isGrounded).toBe(true);
      }
    });

    it('applies gravity each frame while airborne', () => {
      setup({ platforms: [], playerPosition: { x: 0, y: 5, z: 0 }, isGrounded: false }, { settle: false });
      step(1);
      expect(state().playerVelocity.y).toBeCloseTo(GRAVITY_STEP);
      expect(state().playerPosition.y).toBeCloseTo(5 + GRAVITY_STEP * DT);
      expect(state().isGrounded).toBe(false);
    });

    it('caps fall speed at MAX_FALL_SPEED', () => {
      setup({ platforms: [], playerPosition: { x: 0, y: 20, z: 0 }, playerVelocity: { x: 0, y: -19.9, z: 0 }, isGrounded: false }, { settle: false });
      step(1);
      expect(state().playerVelocity.y).toBe(PHYSICS_CONSTANTS.MAX_FALL_SPEED);
    });

    it('catches the player with the safety floor at y = -4.5', () => {
      setup({
        platforms: [],
        playerPosition: { x: 0, y: -4.4, z: 0 },
        playerVelocity: { x: 0, y: -20, z: 0 },
        isGrounded: false,
        jumpsRemaining: 0
      }, { settle: false });
      step(1);
      expect(state().playerPosition.y).toBe(-4.5);
      expect(state().playerVelocity.y).toBe(0);
      expect(state().isGrounded).toBe(true);
      expect(state().jumpsRemaining).toBe(2);
    });
  });

  describe('horizontal movement', () => {
    const accel = PHYSICS_CONSTANTS.MOVE_SPEED * DT * 8;

    it('accelerates right while right is held', () => {
      setup();
      harness.controls.right = true;
      step(1);
      expect(state().playerVelocity.x).toBeCloseTo(accel);
      expect(state().playerPosition.x).toBeCloseTo(accel * DT);
    });

    it('accelerates left while left is held', () => {
      setup();
      harness.controls.left = true;
      step(1);
      expect(state().playerVelocity.x).toBeCloseTo(-accel);
    });

    it('caps run speed at MAX_MOVE_SPEED in both directions', () => {
      setup();
      harness.controls.right = true;
      step(60);
      expect(state().playerVelocity.x).toBe(PHYSICS_CONSTANTS.MAX_MOVE_SPEED);
      harness.controls.right = false;
      harness.controls.left = true;
      step(120);
      expect(state().playerVelocity.x).toBe(-PHYSICS_CONSTANTS.MAX_MOVE_SPEED);
    });

    it('applies friction when no direction is held', () => {
      setup({ playerVelocity: { x: 10, y: 0, z: 0 } }, { settle: false });
      step(1);
      expect(state().playerVelocity.x).toBeCloseTo(10 * PHYSICS_CONSTANTS.FRICTION);
    });

    it('prefers left when both directions are held', () => {
      setup();
      harness.controls.left = true;
      harness.controls.right = true;
      step(1);
      expect(state().playerVelocity.x).toBeLessThan(0);
    });
  });

  describe('jumping', () => {
    it.each(['Space', 'KeyW', 'ArrowUp'])('jumps from the ground with %s', (code) => {
      setup();
      untilGrounded();
      press(code);
      step(1);
      expect(state().playerVelocity.y).toBeCloseTo(PHYSICS_CONSTANTS.JUMP_FORCE + GRAVITY_STEP);
      expect(state().jumpsRemaining).toBe(1);
      expect(state().isGrounded).toBe(false);
      release(code);
    });

    it('ignores keys that are not jump keys', () => {
      setup();
      press('KeyJ');
      step(1);
      expect(state().playerVelocity.y).toBe(0);
      expect(state().jumpsRemaining).toBe(2);
    });

    it('awards 1 point for a ground jump', () => {
      setup();
      untilGrounded();
      press();
      step(1);
      expect(state().score).toBe(1);
    });

    it('allows one double jump in the air with DOUBLE_JUMP_FORCE, worth 5 points', () => {
      setup();
      untilGrounded();
      press();
      step(1);
      release();
      step(10);
      press();
      step(1);
      expect(state().playerVelocity.y).toBeCloseTo(ADVANCED_MOVEMENT_CONSTANTS.DOUBLE_JUMP_FORCE + GRAVITY_STEP);
      expect(state().jumpsRemaining).toBe(0);
      expect(state().score).toBe(6);
    });

    it('does not allow a third jump', () => {
      setup();
      untilGrounded();
      press(); step(1); release(); step(5);
      press(); step(1); release(); step(5);
      const vyBefore = state().playerVelocity.y;
      press();
      step(1);
      expect(state().jumpsRemaining).toBe(0);
      expect(state().playerVelocity.y).toBeLessThan(vyBefore);
      expect(state().score).toBe(6);
    });

    it('gets both jumps back after landing', () => {
      setup();
      untilGrounded();
      press(); step(1); release(); step(5);
      press(); step(1); release();
      expect(state().jumpsRemaining).toBe(0);
      step(180);
      untilGrounded();
      expect(state().playerPosition.y).toBeCloseTo(STAND_Y, 5);
      expect(state().jumpsRemaining).toBe(2);
    });

    it('buffers a jump pressed just before landing', () => {
      setup({
        playerPosition: { x: 0, y: STAND_Y + 0.05, z: 0 },
        playerVelocity: { x: 0, y: -3, z: 0 },
        isGrounded: false,
        jumpsRemaining: 0
      }, { settle: false });
      press();
      step(3); // lands within two frames, then the buffered jump fires
      expect(state().playerVelocity.y).toBeGreaterThan(10);
      expect(state().jumpsRemaining).toBe(1);
    });

    it('drops a buffered jump pressed more than JUMP_BUFFER_TIME before landing', () => {
      setup({
        playerPosition: { x: 0, y: STAND_Y + 2, z: 0 },
        isGrounded: false,
        jumpsRemaining: 0
      }, { settle: false });
      press();
      step(60); // falls ~2 units over ~0.4s, lands, then idles
      expect(state().isGrounded).toBe(true);
      expect(state().playerVelocity.y).toBe(0);
      expect(state().jumpsRemaining).toBe(2);
    });

    it('cuts the jump short when the key is released while rising', () => {
      setup();
      untilGrounded();
      press();
      step(1);
      const vy = state().playerVelocity.y;
      release();
      step(1);
      const cut = Math.max(0, 1 - ADVANCED_MOVEMENT_CONSTANTS.JUMP_FORCE_DECAY_RATE * DT);
      expect(state().playerVelocity.y).toBeCloseTo(vy * cut + GRAVITY_STEP);
    });

    it('reaches a higher apex when the jump is held', () => {
      const apex = (hold: boolean) => {
        setup();
        untilGrounded();
        press();
        step(1);
        if (!hold) release();
        let top = state().playerPosition.y;
        for (let i = 0; i < 90; i++) {
          step(1);
          top = Math.max(top, state().playerPosition.y);
        }
        release();
        cleanup();
        return top;
      };
      const held = apex(true);
      const tapped = apex(false);
      expect(held).toBeGreaterThan(tapped + 1);
    });

    // Suspected bug: coyote time never starts. It is triggered by
    // `!isGrounded && wasGroundedLastFrameRef.current`, but both values are
    // written from the same collision result at the end of the previous frame,
    // so they are always equal. After walking off a ledge the player gets the
    // double-jump branch instead (11 force, +5 points) rather than a normal jump.
    it.skip('gives a full-strength jump just after walking off a ledge (coyote time)', () => {
      setup();
      untilGrounded();
      act(() => useGame.setState({ platforms: [] })); // ground disappears under the player
      step(1); // first airborne frame
      press();
      step(1);
      expect(state().playerVelocity.y).toBeCloseTo(PHYSICS_CONSTANTS.JUMP_FORCE + GRAVITY_STEP);
      expect(state().score).toBe(1);
    });
  });

  describe('dash', () => {
    it('starts a dash in the facing direction with no input, worth 5 points', () => {
      setup();
      harness.controls.dash = true;
      step(1);
      expect(state().isDashing).toBe(true);
      expect(state().dashDirection).toBe(1);
      expect(state().dashCooldownTimer).toBe(ADVANCED_MOVEMENT_CONSTANTS.DASH_COOLDOWN);
      expect(state().playerVelocity.x).toBeGreaterThan(PHYSICS_CONSTANTS.MAX_MOVE_SPEED);
      expect(state().score).toBe(5);
    });

    it('dashes left when left is held', () => {
      setup();
      harness.controls.left = true;
      harness.controls.dash = true;
      step(1);
      expect(state().dashDirection).toBe(-1);
      expect(state().playerVelocity.x).toBeLessThan(0);
    });

    it('dashes right when right is held, even while moving left', () => {
      setup({ playerVelocity: { x: -5, y: 0, z: 0 } }, { settle: false });
      harness.controls.right = true;
      harness.controls.dash = true;
      step(1);
      expect(state().dashDirection).toBe(1);
      expect(state().playerVelocity.x).toBeGreaterThan(0);
    });

    it('dashes toward the current movement direction when no key is held', () => {
      setup({ playerVelocity: { x: -2, y: 0, z: 0 } }, { settle: false });
      harness.controls.dash = true;
      step(1);
      expect(state().dashDirection).toBe(-1);
    });

    it('holds speed and ignores gravity while dashing', () => {
      setup({ platforms: [], playerPosition: { x: 0, y: 5, z: 0 }, isGrounded: false }, { settle: false });
      harness.controls.dash = true;
      step(2);
      const v1 = { ...state().playerVelocity };
      step(1);
      expect(state().isDashing).toBe(true);
      expect(state().playerVelocity.y).toBeCloseTo(v1.y);
      expect(state().playerVelocity.x).toBeCloseTo(v1.x);
    });

    it('ends after DASH_DURATION', () => {
      setup();
      harness.controls.dash = true;
      step(5);
      expect(state().isDashing).toBe(true);
      step(7); // 12 frames = 0.2s > 0.15s
      expect(state().isDashing).toBe(false);
    });

    it('cannot dash again until the cooldown has run out', () => {
      setup();
      harness.controls.dash = true;
      step(50); // ~0.83s with dash held the whole time
      expect(state().score).toBe(5);
      expect(state().dashCooldownTimer).toBeGreaterThan(0);
      step(15); // past 1s
      expect(state().score).toBe(10);
    });

    // Suspected bug: on the frame a dash starts, `isDashing` is still false in
    // the render closure, so normal movement runs after the dash sets its speed.
    // With a direction held the dash is clamped to MAX_MOVE_SPEED (15), and with
    // no direction friction cuts it to 21.25, instead of DASH_SPEED (25).
    // Gravity is also applied on that first frame.
    it.skip('moves at DASH_SPEED on the first dash frame when a direction is held', () => {
      setup();
      harness.controls.right = true;
      harness.controls.dash = true;
      step(1);
      expect(state().playerVelocity.x).toBe(ADVANCED_MOVEMENT_CONSTANTS.DASH_SPEED);
    });
  });

  describe('walls', () => {
    // A tall wall whose left face is at x = 2.5.
    const WALL = {
      position: { x: 3, y: 5, z: 0 },
      size: { width: 1, height: 20, depth: 2 },
      color: '#888888'
    };
    const touchingX = 2.5 - 0.5 - 0.01;

    function againstWall() {
      setup({
        platforms: [WALL],
        playerPosition: { x: touchingX, y: 5, z: 0 },
        playerVelocity: { x: 0, y: -10, z: 0 },
        isGrounded: false
      }, { settle: false });
      harness.controls.right = true;
      step(1); // pushes into the wall and registers contact
    }

    it('registers wall contact when pushing into a wall', () => {
      againstWall();
      expect(state().isWalledRight).toBe(true);
      expect(state().isWalledLeft).toBe(false);
      expect(state().playerVelocity.x).toBe(0);
    });

    it('slides down a wall no faster than WALL_SLIDE_SPEED', () => {
      againstWall();
      step(5);
      expect(state().playerVelocity.y).toBe(ADVANCED_MOVEMENT_CONSTANTS.WALL_SLIDE_SPEED);
    });

    it('wall-jumps away from the wall, leaving one jump and awarding 10 points', () => {
      againstWall();
      press();
      step(1);
      expect(state().playerVelocity.x).toBe(-ADVANCED_MOVEMENT_CONSTANTS.WALL_JUMP_FORCE_X);
      expect(state().playerVelocity.y).toBeCloseTo(ADVANCED_MOVEMENT_CONSTANTS.WALL_JUMP_FORCE_Y + GRAVITY_STEP);
      expect(state().jumpsRemaining).toBe(1);
      expect(state().score).toBe(10);
    });

    it('wall-jumps to the right off a wall on the left', () => {
      const LEFT_WALL = { ...WALL, position: { x: -3, y: 5, z: 0 } };
      setup({
        platforms: [LEFT_WALL],
        playerPosition: { x: -touchingX, y: 5, z: 0 },
        playerVelocity: { x: 0, y: -10, z: 0 },
        isGrounded: false
      }, { settle: false });
      harness.controls.left = true;
      step(1);
      expect(state().isWalledLeft).toBe(true);
      press();
      step(1);
      expect(state().playerVelocity.x).toBe(ADVANCED_MOVEMENT_CONSTANTS.WALL_JUMP_FORCE_X);
    });

    it('loses wall contact after moving away', () => {
      againstWall();
      harness.controls.right = false;
      harness.controls.left = true;
      step(3);
      expect(state().isWalledRight).toBe(false);
    });
  });

  describe('enemies', () => {
    it('stomps an enemy when landing on it: removes it, bounces and scores 100', () => {
      // Enemy top at 2.4; after one frame the player's feet are ~0.12 into it.
      setup({
        platforms: [],
        enemies: [enemy('e1', 0, 2), enemy('e2', 10, 2)],
        playerPosition: { x: 0, y: 3.2, z: 0 },
        playerVelocity: { x: 0, y: -10, z: 0 },
        isGrounded: false
      }, { settle: false });
      step(1);
      expect(state().enemies.map((e) => e.id)).toEqual(['e2']);
      expect(state().playerVelocity.y).toBe(ENEMY_CONSTANTS.STOMP_BOUNCE);
      expect(state().score).toBe(100);
      expect(state().playerHealth).toBe(3);
    });

    it('takes 1 damage and is knocked back left when walking into an enemy on the right', () => {
      setup({ enemies: [enemy('e1', 0.8, 0.91)] });
      expect(state().playerHealth).toBe(2);
      expect(state().invincible).toBe(true);
      expect(state().playerVelocity.x).toBe(-ENEMY_CONSTANTS.KNOCKBACK_FORCE);
      expect(state().playerVelocity.y).toBe(ENEMY_CONSTANTS.KNOCKBACK_UP_FORCE);
      expect(state().enemies).toHaveLength(1);
    });

    it('is knocked back right by an enemy on the left', () => {
      setup({ enemies: [enemy('e1', -0.8, 0.91)] });
      expect(state().playerVelocity.x).toBe(ENEMY_CONSTANTS.KNOCKBACK_FORCE);
    });

    it('takes no damage or knockback while invincible', () => {
      setup({ enemies: [enemy('e1', 0.8, 0.91)], invincible: true, invincibilityTimer: 1.5 });
      expect(state().playerHealth).toBe(3);
      expect(state().playerVelocity.x).toBe(0);
    });

    it('ignores dead enemies', () => {
      setup({ enemies: [enemy('e1', 0.8, 0.91, false)] });
      expect(state().playerHealth).toBe(3);
    });

    it('ends the game on the last point of health', () => {
      setup({ enemies: [enemy('e1', 0.8, 0.91)], playerHealth: 1 });
      expect(state().playerHealth).toBe(0);
      expect(state().gameState).toBe('ended');
    });

    it('stops the update loop once the game has ended', () => {
      setup({ enemies: [enemy('e1', 0.8, 0.91)], playerHealth: 1 });
      const pos = { ...state().playerPosition };
      step(10);
      expect(state().playerPosition).toEqual(pos);
    });

    it('wears off invincibility after about 1.5s', () => {
      vi.useFakeTimers();
      setup({ enemies: [enemy('e1', 0.8, 0.91)] });
      expect(state().invincible).toBe(true);
      act(() => useGame.setState({ enemies: [] }));
      act(() => { vi.advanceTimersByTime(1000); });
      expect(state().invincible).toBe(true);
      act(() => { vi.advanceTimersByTime(700); });
      expect(state().invincible).toBe(false);
    });
  });
});
