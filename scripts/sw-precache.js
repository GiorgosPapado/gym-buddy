// Vite plugin: writes the hashed build output into dist/sw.js so the app works offline after the first load,
// including the lazily loaded chunks.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MARKER = 'const ASSETS = [];';

export function injectAssets(source, files) {
  if (!source.includes(MARKER)) throw new Error(`sw.js: missing "${MARKER}"`);
  return source.replace(MARKER, `const ASSETS = ${JSON.stringify(files)};`);
}

export function swPrecache() {
  let outDir = '';
  let files = [];
  return {
    name: 'gb-sw-precache',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    writeBundle(_, bundle) { files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).sort().map((f) => `./${f}`); },
    closeBundle() {
      const sw = resolve(outDir, 'sw.js');
      writeFileSync(sw, injectAssets(readFileSync(sw, 'utf8'), files));
    },
  };
}
