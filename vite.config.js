import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { swPrecache } from './scripts/sw-precache.js';

// posecheck.html is a dev-only tool: it is served by `npm run dev` but not shipped in the production build.
export default defineConfig(({ command }) => ({
  base: './',
  server: { port: 5173 },
  plugins: [swPrecache()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        ...(command === 'serve' ? { posecheck: resolve(import.meta.dirname, 'posecheck.html') } : {}),
      },
    },
  },
}));
