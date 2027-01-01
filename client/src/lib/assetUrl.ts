/**
 * Resolve a path to a file in client/public against the app's base URL.
 *
 * Vite only rewrites asset paths it sees in imports, so string paths such as
 * "/sprites/player-idle.png" are left as is. That breaks when the game is
 * served from a sub-path (GitHub Pages serves it under /random-2d-platformer/).
 * With the default base "/" this returns the path unchanged.
 */
export function assetUrl(path: string): string {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return path; // absolute URL, data:, blob:
  const base = import.meta.env.BASE_URL || "/";
  return base.replace(/\/+$/, "") + "/" + path.replace(/^\/+/, "");
}
