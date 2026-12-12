import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { offline } from './scripts/offline-plugin.ts';
import { songsOnce } from './scripts/songs-plugin.ts';

export default defineConfig({
  plugins: [react(), songsOnce(), offline()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Several tests render or analyse the synthetic songs, which takes a few seconds on a CI
    // runner: past vitest's 5 s default there.
    testTimeout: 20_000,
  },
});
