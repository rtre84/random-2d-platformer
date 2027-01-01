/**
 * Records frame-by-frame traces of the four bug scenarios from the real game
 * scene, for the before/after GIFs in docs/gifs. Same setup as
 * client/src/components/__tests__/SimpleGame.bugs.component.test.tsx: the real
 * <SimpleGame /> in @react-three/test-renderer, real keyboard events, the real
 * store, one React commit per frame. Only drei's useTexture is mocked.
 *
 *   TRACE_OUT=/path/traces.json npx vitest run --config docs/gifs/vitest.config.ts
 *   python3 docs/gifs/render_gifs.py before.json after.json docs/gifs
 */
import { it, vi } from 'vitest';
import fs from 'fs';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { KeyboardControls } from '@react-three/drei';
import * as THREE from 'three';
import { SimpleGame } from '../../client/src/components/SimpleGame';
import { Controls } from '../../client/src/BoilerplateApp';
import { useGame } from '../../client/src/lib/stores/useGame';
import { getAnimationState } from '../../client/src/lib/spriteAnimation';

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

const controlMap = [
  { name: Controls.left, keys: ['KeyA', 'ArrowLeft'] },
  { name: Controls.right, keys: ['KeyD', 'ArrowRight'] },
  { name: Controls.jump, keys: ['KeyW', 'ArrowUp', 'Space'] },
  { name: Controls.restart, keys: ['KeyR'] },
  { name: Controls.dash, keys: ['ShiftLeft', 'ShiftRight'] }
];

const DT = 1 / 60;
const initialStore = useGame.getState();
type StoreState = ReturnType<typeof useGame.getState>;
let renderer: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>> | null = null;
const game = () => useGame.getState();

type Frame = {
  player: { x: number; y: number; vx: number; vy: number };
  grounded: boolean;
  sprite: string;
  jumps: number;
  score: number;
  health: number;
  dashing: boolean;
  enemies: { x: number; y: number; w: number; h: number }[];
  keys: string[];
  note?: string;
};
type Trace = { platforms: { x: number; y: number; w: number; h: number }[]; frames: Frame[] };

const held = new Set<string>();

async function key(type: 'keydown' | 'keyup', code: string) {
  if (type === 'keydown') held.add(code); else held.delete(code);
  await ReactThreeTestRenderer.act(async () => {
    window.dispatchEvent(new KeyboardEvent(type, { code, key: code }));
  });
}

function snapshot(note?: string): Frame {
  const g = game();
  return {
    player: { x: g.playerPosition.x, y: g.playerPosition.y, vx: g.playerVelocity.x, vy: g.playerVelocity.y },
    grounded: g.isGrounded,
    sprite: getAnimationState(g.isGrounded, g.playerVelocity.x, g.playerVelocity.y, g.isDashing),
    jumps: g.jumpsRemaining,
    score: g.score,
    health: g.playerHealth,
    dashing: g.isDashing,
    enemies: g.enemies.filter(e => e.isAlive).map(e => ({ x: e.position.x, y: e.position.y, w: e.size.width, h: e.size.height })),
    keys: [...held],
    note
  };
}

async function start(arena?: { platforms: StoreState['platforms']; enemies?: StoreState['enemies']; player: { x: number; y: number } }) {
  useGame.setState(initialStore, true);
  renderer = await ReactThreeTestRenderer.create(
    <KeyboardControls map={controlMap}><SimpleGame /></KeyboardControls>
  );
  if (arena) {
    await ReactThreeTestRenderer.act(async () => {
      useGame.setState({
        platforms: arena.platforms,
        enemies: arena.enemies ?? [],
        playerPosition: { x: arena.player.x, y: arena.player.y, z: 0 },
        playerVelocity: { x: 0, y: 0, z: 0 },
        isGrounded: false
      });
    });
  }
}

async function step(trace: Trace | null, note?: string) {
  await ReactThreeTestRenderer.act(async () => {
    await renderer!.advanceFrames(1, DT);
  });
  if (trace) trace.frames.push(snapshot(note));
}

async function finish(): Promise<Trace['platforms']> {
  const platforms = game().platforms.map(p => ({ x: p.position.x, y: p.position.y, w: p.size.width, h: p.size.height }));
  for (const code of [...held]) await key('keyup', code);
  await renderer!.unmount();
  renderer = null;
  return platforms;
}

const LEDGE = { position: { x: 0, y: 0, z: 0 }, size: { width: 10, height: 1, depth: 2 }, color: '#888888' };
const FLOOR = { position: { x: 0, y: 0, z: 0 }, size: { width: 40, height: 1, depth: 2 }, color: '#888888' };

async function coyote(): Promise<Trace> {
  const trace: Trace = { platforms: [], frames: [] };
  await start({ platforms: [LEDGE], player: { x: 1, y: 1.26 } });
  for (let i = 0; i < 30; i++) await step(null);
  await key('keydown', 'ArrowRight');
  let pressed = false;
  for (let i = 0; i < 110; i++) {
    let note: string | undefined;
    if (!pressed && game().playerPosition.x >= 5.5) {
      await key('keyup', 'ArrowRight');
      await key('keydown', 'Space');
      pressed = true;
      note = 'jump';
    }
    await step(trace, note);
    if (pressed && game().playerPosition.y < -3) break;
  }
  trace.platforms = await finish();
  return trace;
}

async function grounded(): Promise<Trace> {
  const trace: Trace = { platforms: [], frames: [] };
  await start({ platforms: [FLOOR], player: { x: 0, y: 1.26 } });
  for (let i = 0; i < 30; i++) await step(null);
  for (let i = 0; i < 39; i++) await step(trace);
  // Press jump while standing still, timed so that before the fix the last
  // frame was one of the "airborne" ones.
  await key('keydown', 'Space');
  await step(trace, 'jump');
  for (let i = 0; i < 40; i++) await step(trace);
  trace.platforms = await finish();
  return trace;
}

async function dash(): Promise<Trace> {
  const trace: Trace = { platforms: [], frames: [] };
  await start({ platforms: [FLOOR], player: { x: -3, y: 1.26 } });
  for (let i = 0; i < 30; i++) await step(null);
  for (let i = 0; i < 10; i++) await step(trace);
  await key('keydown', 'ArrowRight');
  await key('keydown', 'ShiftLeft');
  await step(trace, 'dash');
  for (let i = 0; i < 8; i++) await step(trace);
  await key('keyup', 'ArrowRight');
  await key('keyup', 'ShiftLeft');
  for (let i = 0; i < 30; i++) await step(trace);
  trace.platforms = await finish();
  return trace;
}

async function stomp(): Promise<Trace> {
  const trace: Trace = { platforms: [], frames: [] };
  await start({
    platforms: [FLOOR],
    enemies: [{
      id: 'arena-enemy',
      position: { x: 0, y: 0.91, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      size: { width: 0.8, height: 0.8, depth: 0.8 },
      patrolBounds: { left: 0, right: 0 },
      direction: 1,
      isGrounded: true,
      isAlive: true
    }],
    // One of the drop heights that missed the stomp before the fix.
    player: { x: 0, y: 12.22 }
  });
  for (let i = 0; i < 100; i++) await step(trace);
  trace.platforms = await finish();
  return trace;
}

it('records bug scenario traces', async () => {
  const out = { coyote: await coyote(), grounded: await grounded(), dash: await dash(), stomp: await stomp() };
  fs.writeFileSync(process.env.TRACE_OUT ?? 'traces.json', JSON.stringify(out));
}, 60000);
