import './support/el.js';
// Web/PWA release checks: routine of the day, workout safety text, avatar error messages, service worker and CSP.
// Run: node --test tests/web-release.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pickToday } from '../src/ui/workout-engine.js';
import { workoutSafety } from '../src/ui/cuffs-ui.js';
import { ROUTINES } from '../src/data/routines.js';
import { EXERCISES } from '../src/data/exercises/index.js';
import { CUFF_SAFETY, CUFF_ACL } from '../src/data/cuffs.js';
import { t } from '../src/i18n/index.js';
import { avatarErrorMessage, avatarFallback, MSG_AVATAR_ERROR, MSG_AVATAR_NONE, MSG_SELF_ERROR } from '../src/viewer3d.js';
import { injectAssets } from '../scripts/sw-precache.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('without history the routine of the day is always a beginner one', () => {
  for (let day = 0; day < 40; day++) assert.equal(pickToday(ROUTINES, [], day).level, 'beginner');
  assert.ok(ROUTINES.some((_, day) => pickToday(ROUTINES, [{}], day).level !== 'beginner'));
});

test('workout safety text: cuff and ACL lines appear only while ankle cuffs are on', () => {
  const ex = EXERCISES.find((x) => x.cuffsOn === 'ankles');
  assert.deepEqual(workoutSafety(ex, false).cuffs, []);
  const on = workoutSafety(ex, true);
  assert.ok(on.cuffs.includes(CUFF_SAFETY) && on.cuffs.includes(CUFF_ACL));
  assert.ok(!on.text.includes(CUFF_SAFETY));
});

test('a failed coach falls back to the default self once, then to no coach', () => {
  const saved = { self: { params: {} } };
  assert.equal(avatarFallback('custom', {}), 'self');
  assert.equal(avatarFallback('self', saved), 'self');
  assert.equal(avatarFallback('self', { self: null }), null);
  assert.equal(avatarFallback('self'), null);
  assert.equal(avatarErrorMessage('custom', {}), t(MSG_AVATAR_ERROR));
  assert.equal(avatarErrorMessage('self', saved), t(MSG_SELF_ERROR));
  assert.equal(avatarErrorMessage('self', {}), t(MSG_AVATAR_NONE));
  // the default coach failing is usually a failed download, not an incompatible skeleton
  assert.doesNotMatch(avatarErrorMessage('self'), /σκελετός/);
});

// The vendored MediaPipe library queues usage logs for a Google address; this policy is what stops them (see
// public/vendor/mediapipe/PROVENANCE.md). The meta tag also covers the Android app, which has no _headers.
test('CSP and manifest credentials', () => {
  const csp = "connect-src 'self' blob: data:";
  assert.match(read('index.html'), /<meta http-equiv="Content-Security-Policy" content="connect-src 'self' blob: data:" \/>/);
  assert.ok(read('index.html').includes(csp));
  assert.ok(read('public/_headers').includes(csp));
  assert.match(read('index.html'), /rel="manifest"[^>]*crossorigin="use-credentials"/);
});

test('service worker precaches the build assets and never stores HTML for a file request', async () => {
  const handlers = {}, added = [], put = [];
  let type = 'text/html';
  const cache = { addAll: async (l) => added.push(...l), add: async (u) => added.push(u),put: async (r) => put.push(r.url) };
  const ctx = {
    URL, location: { origin: 'https://x.test' },
    caches: { open: async () => cache, match: async () => undefined },
    fetch: async () => ({ ok: true, headers: { get: () => type }, clone() { return this; } }),
    self: { registration: { scope: 'https://x.test/' }, addEventListener: (k, f) => { handlers[k] = f; }, skipWaiting: async () => {} },
  };
  vm.runInNewContext(injectAssets(read('public/sw.js'), ['./assets/lazy-abc.js']), ctx);
  let done;
  handlers.install({ waitUntil: (p) => { done = p; } });
  await done;
  assert.ok(added.includes('./assets/lazy-abc.js'));
  for (const u of ['./models/body/body.json', './models/body/body.bin']) assert.ok(added.includes(u), `${u} is not precached`);
  assert.deepEqual(added.filter((u) => u.endsWith('.glb')), []);
  assert.doesNotMatch(read('public/sw.js'), /models\/[\w-]+\.glb/);
  const get = async (path) => {
    let res;
    handlers.fetch({ request: { method: 'GET', url: `https://x.test/${path}`, mode: 'cors', headers: { has: () => false } }, respondWith: (p) => { res = p; } });
    await res;
    await new Promise((r) => setTimeout(r, 0));
  };
  await get('assets/missing.js');
  assert.deepEqual(put, []);
  type = 'text/javascript';
  await get('assets/ok.js');
  assert.deepEqual(put, ['https://x.test/assets/ok.js']);
});
