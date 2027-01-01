import { describe, it, expect, afterEach, vi } from 'vitest';
import { assetUrl } from '../assetUrl';

describe('assetUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('leaves paths unchanged with the default base "/"', () => {
    vi.stubEnv('BASE_URL', '/');
    expect(assetUrl('/sprites/player-idle.png')).toBe('/sprites/player-idle.png');
    expect(assetUrl('textures/grass.png')).toBe('/textures/grass.png');
  });

  it('prefixes paths with a sub-path base such as GitHub Pages uses', () => {
    vi.stubEnv('BASE_URL', '/random-2d-platformer/');
    expect(assetUrl('/sounds/hit.mp3')).toBe('/random-2d-platformer/sounds/hit.mp3');
    expect(assetUrl('textures/sand.jpg')).toBe('/random-2d-platformer/textures/sand.jpg');
  });

  it('works with a base that has no trailing slash', () => {
    vi.stubEnv('BASE_URL', '/random-2d-platformer');
    expect(assetUrl('/sprites/player-run.png')).toBe('/random-2d-platformer/sprites/player-run.png');
  });

  it('leaves absolute, protocol-relative, data and blob URLs alone', () => {
    vi.stubEnv('BASE_URL', '/random-2d-platformer/');
    expect(assetUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(assetUrl('//cdn.example.com/a.png')).toBe('//cdn.example.com/a.png');
    expect(assetUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(assetUrl('blob:https://example.com/1234')).toBe('blob:https://example.com/1234');
  });
});
