/**
 * Component tests for the four suspected gameplay bugs that the unit tests in
 * SimplePlayer.mechanics.test.tsx and physics.extra.test.ts left as skipped.
 *
 * Unlike those unit tests, nothing here calls the frame update directly. Each
 * test mounts the real <SimpleGame /> scene (player, enemies, platforms, camera)
 * inside the real drei <KeyboardControls>, with the real zustand store, in
 * @react-three/test-renderer. Input is real keyboard events on `window`, and the
 * scene is advanced one frame at a time, each frame in its own act() so React
 * commits between frames the way it does between requestAnimationFrame ticks in
 * the browser. Assertions are on what the player experiences: position,
 * velocity, health, score and store state.
 *
 * The only mock is drei's useTexture, because image files can't load in a test
 * environment. It hands back real THREE.Texture objects.
 *
 * Each bug test is written as the behaviour the game should have, and marked
 * `it.fails` because it reproduces the bug today. When a bug is fixed, its test
 * will start "failing" (because it passes); switch it to `it` at that point.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { KeyboardControls } from '@react-three/drei';
import * as THREE from 'three';
import { SimpleGame } from '../SimpleGame';
import { Controls } from '../../BoilerplateApp';
import { useGame } from '../../lib/stores/useGame';
import {
  PHYSICS_CONSTANTS,
  ADVANCED_MOVEMENT_CONSTANTS,
  ENEMY_CONSTANTS
} from '../../lib/physics';

vi.mock('@react-three/drei', async (importActual) => {
  const actual = await importActual<typeof import('@react-three/drei')>();
  const cache = new Map<string, THREE.Texture>();
  return {
    ...actual,
    useTexture: (url: string) => {
      if (!cache.has(url)) cache.set(url, new THREE.Texture());
      return cache.get(url)!;
    }
  };
});

// Same key map as BoilerplateApp (it isn't exported there).
const controlMap = [
  { name: Controls.left, keys: ['KeyA', 'ArrowLeft'] },
  { name: Controls.right, keys: ['KeyD', 'ArrowRight'] },
  { name: Controls.jump, keys: ['KeyW', 'ArrowUp', 'Space'] },
  { name: Controls.restart, keys: ['KeyR'] },
  { name: Controls.dash, keys: ['ShiftLeft', 'ShiftRight'] }
];

const DT = 1 / 60;
const GRAVITY_STEP = PHYSICS_CONSTANTS.GRAVITY * DT;
const PLAYER_HALF = { width: 0.5, height: 0.75 };

// Level 1's main floor: centre (0, -5), 20 wide, 1 tall, so its top is at -4.5.
const LEVEL1_FLOOR_TOP = -4.5;
const LEVEL1_STAND_Y = LEVEL1_FLOOR_TOP + PLAYER_HALF.height + 0.01;

const initialStore = useGame.getState();

type Renderer = Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
let renderer: Renderer | null = null;

async function mountGame() {
  renderer = await ReactThreeTestRenderer.create(
    <KeyboardControls map={controlMap}>
      <SimpleGame />
    </KeyboardControls>
  );
  // SimpleGame's mount effect loads level 1 and starts play.
  expect(useGame.getState().gameState).toBe('playing');
}

/** Advance the real render loop one frame at a time, committing React between frames. */
async function frames(n: number, dt = DT) {
  for (let i = 0; i < n; i++) {
    await ReactThreeTestRenderer.act(async () => {
      await renderer!.advanceFrames(1, dt);
    });
  }
}

async function key(type: 'keydown' | 'keyup', code: string) {
  await ReactThreeTestRenderer.act(async () => {
    window.dispatchEvent(new KeyboardEvent(type, { code, key: code }));
  });
}
const press = (code: string) => key('keydown', code);
const release = (code: string) => key('keyup', code);

const game = () => useGame.getState();
type StoreState = ReturnType<typeof useGame.getState>;

/**
 * Swap the level loaded by SimpleGame for a small test arena, through the real
 * store. SimpleGame re-renders its platforms and enemies from it.
 */
async function loadArena(arena: {
  platforms: StoreState['platforms'];
  enemies?: StoreState['enemies'];
  playerPosition: { x: number; y: number; z: number };
}) {
  await ReactThreeTestRenderer.act(async () => {
    useGame.setState({
      platforms: arena.platforms,
      enemies: arena.enemies ?? [],
      playerPosition: arena.playerPosition,
      playerVelocity: { x: 0, y: 0, z: 0 },
      isGrounded: false
    });
  });
}

/** Let the player drop from the level 1 spawn point onto the floor and settle. */
async function landOnLevel1Floor() {
  await frames(60);
  expect(game().playerPosition.y).toBeCloseTo(LEVEL1_STAND_Y, 1);
  expect(game().playerVelocity.x).toBe(0);
}

/** Step until the player's grounded flag is true (at most a few frames). */
async function untilGrounded() {
  for (let i = 0; i < 5 && !game().isGrounded; i++) await frames(1);
  expect(game().isGrounded).toBe(true);
}

beforeEach(() => {
  useGame.setState(initialStore, true);
});

afterEach(async () => {
  for (const code of ['ArrowRight', 'ArrowLeft', 'Space', 'ShiftLeft']) await release(code);
  if (renderer) await renderer.unmount();
  renderer = null;
});

describe('SimpleGame scene: suspected bugs, reproduced in play', () => {
  describe('bug 1: coyote time never starts', () => {
    // Level 1's floor has walls at both ends, so this uses a test arena inside
    // the real scene: one 10-wide ledge (x from -5 to 5, top at 0.5) with open
    // air past its edges. The player walks right and off the edge. On the first
    // frame they are clear of the ledge (well inside the 0.15 s coyote window),
    // they press jump. That should be a normal ground jump (JUMP_FORCE, +1
    // point), keeping the double jump for later.
    const LEDGE = { position: { x: 0, y: 0, z: 0 }, size: { width: 10, height: 1, depth: 2 }, color: '#888888' };
    const LEDGE_RIGHT = 5;

    it.fails('gives a normal, full-strength jump just after running off a ledge', async () => {
      await mountGame();
      await loadArena({ platforms: [LEDGE], playerPosition: { x: 0, y: 0.5 + PLAYER_HALF.height + 0.01, z: 0 } });
      await frames(30);
      expect(game().score).toBe(0);

      await press('ArrowRight');
      let lastOnLedgeFrame = -1;
      let frame = 0;
      // The ledge's AABB stops touching the player once x >= right edge + half width.
      while (game().playerPosition.x < LEDGE_RIGHT + PLAYER_HALF.width) {
        await frames(1);
        frame++;
        if (game().isGrounded) lastOnLedgeFrame = frame;
        expect(frame).toBeLessThan(200);
      }
      await release('ArrowRight');

      // Still inside the coyote window, with both jumps available.
      expect(lastOnLedgeFrame).toBeGreaterThan(0);
      expect((frame - lastOnLedgeFrame) * DT).toBeLessThan(ADVANCED_MOVEMENT_CONSTANTS.COYOTE_TIME);
      expect(game().isGrounded).toBe(false);
      expect(game().jumpsRemaining).toBe(ADVANCED_MOVEMENT_CONSTANTS.MAX_JUMPS);

      await press('Space');
      await frames(1);

      // Today this is the double-jump branch: 11 - 0.42 upward and +5 points.
      expect(game().playerVelocity.y).toBeCloseTo(PHYSICS_CONSTANTS.JUMP_FORCE + GRAVITY_STEP, 5);
      expect(game().score).toBe(1);
    });
  });

  describe('bug 2: standing still, the grounded flag drops every other frame', () => {
    // Landing puts the player 0.01 above the floor, but one frame of gravity only
    // moves them ~0.007, so on the next frame there is no overlap and the player
    // is reported airborne. The frame after, they overlap again and are grounded.
    it.fails('keeps the player grounded on every frame while standing still on level 1', async () => {
      await mountGame();
      await landOnLevel1Floor();

      const grounded: boolean[] = [];
      for (let i = 0; i < 60; i++) {
        await frames(1);
        grounded.push(game().isGrounded);
        // The player visibly stays on the floor the whole time.
        expect(game().playerPosition.y).toBeCloseTo(LEVEL1_STAND_Y, 1);
      }
      // Today this is 30 of 60, alternating.
      expect(grounded.filter(Boolean).length).toBe(60);
    });

    // The consequence in play: a jump pressed on one of the "airborne" frames
    // takes the double-jump branch while the player is standing on the floor.
    it.fails('gives a full-strength ground jump whichever frame jump is pressed on', async () => {
      const results: { vy: number; score: number }[] = [];
      for (const extraFrames of [0, 1]) {
        useGame.setState(initialStore, true);
        await mountGame();
        await landOnLevel1Floor();
        await untilGrounded();
        await frames(extraFrames);
        const scoreBefore = game().score;
        await press('Space');
        await frames(1);
        results.push({ vy: game().playerVelocity.y, score: game().score - scoreBefore });
        await release('Space');
        await renderer!.unmount();
        renderer = null;
      }
      for (const r of results) {
        expect(r.vy).toBeCloseTo(PHYSICS_CONSTANTS.JUMP_FORCE + GRAVITY_STEP, 5);
        expect(r.score).toBe(1);
      }
    });
  });

  describe('bug 3: dash is held to MAX_MOVE_SPEED when a direction is held', () => {
    // On the dash's first frame, `isDashing` in the render closure is still false,
    // so normal movement runs after the dash sets its speed and clamps it to 15.
    // On later frames the dash just keeps the velocity it has, so the whole dash
    // runs at 15.
    it.fails('moves at DASH_SPEED on the first frame of a dash to the right', async () => {
      await mountGame();
      await landOnLevel1Floor();

      await press('ArrowRight');
      await press('ShiftLeft');
      await frames(1);

      expect(game().isDashing).toBe(true);
      // Today this is 15 (PHYSICS_CONSTANTS.MAX_MOVE_SPEED).
      expect(game().playerVelocity.x).toBe(ADVANCED_MOVEMENT_CONSTANTS.DASH_SPEED);
    });

    it.fails('covers DASH_SPEED x DASH_DURATION in one dash with a direction held', async () => {
      await mountGame();
      await landOnLevel1Floor();

      const startX = game().playerPosition.x;
      await press('ArrowRight');
      await press('ShiftLeft');
      const dashFrames = Math.round(ADVANCED_MOVEMENT_CONSTANTS.DASH_DURATION / DT); // 9
      await frames(dashFrames);
      const travelled = game().playerPosition.x - startX;

      // Expected 25 x 0.15 = 3.75. Today the player covers 15 x 0.15 = 2.25.
      expect(travelled).toBeGreaterThanOrEqual(
        ADVANCED_MOVEMENT_CONSTANTS.DASH_SPEED * ADVANCED_MOVEMENT_CONSTANTS.DASH_DURATION - 0.01
      );
    });
  });

  describe('bug 4: a max-speed landing on an enemy can count as a hit', () => {
    // A test arena inside the real scene: one wide floor and one enemy standing on
    // it at x = 0, with patrol bounds of zero width so it stays put. The player is
    // dropped from rest high above it and reaches MAX_FALL_SPEED before contact.
    // At 20 units/s the player moves 0.333 per frame, but the stomp window only
    // reaches 0.3 below the enemy's top, so some drop heights skip it.
    const FLOOR = { position: { x: 0, y: 0, z: 0 }, size: { width: 40, height: 1, depth: 2 }, color: '#888888' };
    const ENEMY_SIZE = { width: 0.8, height: 0.8, depth: 0.8 };
    const ENEMY_Y = 0.5 + ENEMY_SIZE.height / 2 + 0.01;

    async function dropOnEnemy(startY: number) {
      useGame.setState(initialStore, true);
      await mountGame();
      await loadArena({
        platforms: [FLOOR],
        enemies: [{
          id: 'arena-enemy',
          position: { x: 0, y: ENEMY_Y, z: 0 },
          velocity: { x: 0, y: 0, z: 0 },
          size: ENEMY_SIZE,
          patrolBounds: { left: 0, right: 0 },
          direction: 1,
          isGrounded: true,
          isAlive: true
        }],
        playerPosition: { x: 0, y: startY, z: 0 }
      });

      let outcome: 'stomp' | 'hit' | 'none' = 'none';
      let speedAtContact = 0;
      for (let i = 0; i < 150 && outcome === 'none'; i++) {
        const vyBefore = game().playerVelocity.y;
        await frames(1);
        if (!game().enemies.some(e => e.id === 'arena-enemy')) {
          outcome = 'stomp';
          speedAtContact = vyBefore;
        } else if (game().playerHealth < 3) {
          outcome = 'hit';
          speedAtContact = vyBefore;
        }
      }
      await renderer!.unmount();
      renderer = null;
      return { outcome, speedAtContact };
    }

    it.fails('stomps the enemy from every drop height at max fall speed', async () => {
      const outcomes: { startY: number; outcome: string; speedAtContact: number }[] = [];
      // Sweep one frame's worth of fall distance (20/60 = 0.333) in 0.01 steps.
      for (let i = 0; i < 34; i++) {
        const startY = 12 + i * 0.01;
        outcomes.push({ startY, ...(await dropOnEnemy(startY)) });
      }
      for (const o of outcomes) {
        expect(o.speedAtContact).toBe(PHYSICS_CONSTANTS.MAX_FALL_SPEED);
        expect(o.outcome).not.toBe('none');
      }
      const hits = outcomes.filter(o => o.outcome === 'hit');
      // Today a few drop heights land 0.30 to 0.33 into the enemy, count as a hit
      // and cost 1 health instead of killing the enemy.
      expect(hits).toEqual([]);
    });

    it('still stomps the enemy on an ordinary max-speed landing', async () => {
      const { outcome, speedAtContact } = await dropOnEnemy(12);
      expect(speedAtContact).toBe(PHYSICS_CONSTANTS.MAX_FALL_SPEED);
      expect(outcome).toBe('stomp');
      expect(game().score).toBe(100);
      expect(game().playerVelocity.y).toBeLessThanOrEqual(ENEMY_CONSTANTS.STOMP_BOUNCE);
    });
  });
});
