import { describe, it, expect } from 'vitest';
import { level1 } from '../../data/levels/level-1';
import { level2 } from '../../data/levels/level-2';
import { parseLevelData, validateLevelData, getLevelData } from '../levelParser';
import { useGame } from '../stores/useGame';

// Sanity checks on the shipped level files, so a bad edit to a level fails fast.
describe.each([
  ['level 1', level1],
  ['level 2', level2]
])('%s data', (_name, level) => {
  const parsed = parseLevelData(level);

  it('passes validateLevelData', () => {
    expect(validateLevelData(level)).toBe(true);
  });

  it('has at least one platform', () => {
    expect(parsed.platforms.length).toBeGreaterThan(0);
  });

  it('gives every platform, enemy and trigger a unique id', () => {
    const ids = [...parsed.platforms, ...parsed.enemies, ...parsed.triggers].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses positive sizes for every platform', () => {
    for (const p of parsed.platforms) {
      expect(p.size.width).toBeGreaterThan(0);
      expect(p.size.height).toBeGreaterThan(0);
      expect(p.size.depth).toBeGreaterThan(0);
    }
  });

  it('gives every enemy a patrol range with left below right', () => {
    for (const e of parsed.enemies) {
      expect(e.patrolBounds.left).toBeLessThan(e.patrolBounds.right);
    }
  });

  it('spawns the player where the game store spawns them', () => {
    // The store hardcodes the spawn point instead of reading playerSpawn,
    // so this keeps the two in step.
    expect(useGame.getState().playerPosition).toEqual(level.playerSpawn);
  });
});

describe('getLevelData', () => {
  it('is a placeholder that always returns null for now', () => {
    expect(getLevelData(1)).toBeNull();
    expect(getLevelData(99)).toBeNull();
  });
});
