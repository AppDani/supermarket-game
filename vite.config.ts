import { defineConfig } from 'vite';

// Served from https://<user>.github.io/supermarket-game/ later.
export default defineConfig({
  base: '/supermarket-game/',
  build: { chunkSizeWarningLimit: 300 },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
