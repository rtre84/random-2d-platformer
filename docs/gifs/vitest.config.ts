import { defineConfig, mergeConfig } from 'vitest/config';
import path from 'path';
import base from '../../vitest.config';

// Runs only the GIF trace recorder, not the test suite:
//   npx vitest run --config docs/gifs/vitest.config.ts
export default mergeConfig(base, defineConfig({
  root: path.resolve(__dirname, '../..'),
  test: { include: ['docs/gifs/record-fixes.tsx'] }
}));
