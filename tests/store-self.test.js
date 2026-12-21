import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOOK } from '../src/body/preset-catalog.js';

// Minimal in-memory stand-ins for localStorage and IndexedDB (the store only uses open/transaction/put/get/clear).
function installFakes() {
  const ls = new Map();
  globalThis.localStorage = {
    getItem: (k) => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: (k) => ls.delete(k),
  };
  const data = new Map();
  const store = {
    put: (v, k) => { data.set(k, structuredClone(v)); return { result: k }; },
    get: (k) => ({ result: structuredClone(data.get(k)) }),
    delete: (k) => { data.delete(k); return {}; },
    clear: () => { data.clear(); return {}; },
  };
  globalThis.indexedDB = {
    open() {
      const req = { result: { createObjectStore() {}, transaction() {
        const t = { objectStore: () => store, oncomplete: null, onerror: null, onabort: null };
        return new Proxy(t, { get: (o, p) => o[p], set: (o, p, v) => { o[p] = v; if (p === 'oncomplete') queueMicrotask(() => setTimeout(() => o.oncomplete(), 0)); return true; } });
      } } };
      setTimeout(() => { req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess(); }, 0);
      return req;
    },
  };
  return data;
}
const data = installFakes();
const store = await import('../src/store.js');

test('putSelfAvatar / getSelfAvatar round trip under key selfAvatar with v:3 and the default look', async () => {
  assert.equal(await store.getSelfAvatar(), null);
  const key = await store.putSelfAvatar({ params: { height: 0.4 }, skin: '#d9a47a' });
  assert.equal(key, 'selfAvatar');
  assert.deepEqual(data.get('selfAvatar'), { v: 3, params: { height: 0.4 }, skin: '#d9a47a', hair: { ...DEFAULT_LOOK.hair }, outfit: { ...DEFAULT_LOOK.outfit }, acc: { ...DEFAULT_LOOK.acc } });
  assert.deepEqual(await store.getSelfAvatar(), data.get('selfAvatar'));
});

test('getSelfAvatar ignores malformed values', async () => {
  data.set('selfAvatar', 'garbage');
  assert.equal(await store.getSelfAvatar(), null);
  data.set('selfAvatar', { v: 1 });
  assert.equal(await store.getSelfAvatar(), null);
});

test('v1 record (hair/outfit null) migrates to v2 with the default look on read', async () => {
  data.set('selfAvatar', { v: 1, params: { height: 0.2 }, skin: '#8d5a3b', hair: null, outfit: null });
  assert.deepEqual(await store.getSelfAvatar(), { v: 3, params: { height: 0.2 }, skin: '#8d5a3b', hair: { ...DEFAULT_LOOK.hair }, outfit: { ...DEFAULT_LOOK.outfit }, acc: { ...DEFAULT_LOOK.acc } });
});

test('a chosen look round-trips; garbage ids/colours fall back to defaults', async () => {
  const look = { hair: { style: 'bob', color: '#c9a45c' }, outfit: { style: 'tee-leggings', top: '#b23a3a', bottom: '#15161a' } };
  await store.putSelfAvatar({ params: {}, skin: '#fff', ...look });
  assert.deepEqual(data.get('selfAvatar'), { v: 3, params: {}, skin: '#fff', ...look, acc: { ...DEFAULT_LOOK.acc } });
  assert.deepEqual(await store.getSelfAvatar(), data.get('selfAvatar'));
  data.set('selfAvatar', { v: 2, params: {}, skin: '#fff', hair: { style: 'afro', color: 'nope' }, outfit: 7 });
  const g = await store.getSelfAvatar();
  assert.deepEqual(g.hair, DEFAULT_LOOK.hair); assert.deepEqual(g.outfit, DEFAULT_LOOK.outfit);
});

test('resetAll removes the self avatar', async () => {
  await store.putSelfAvatar({ params: {}, skin: '#fff' });
  await store.resetAll();
  assert.equal(await store.getSelfAvatar(), null);
});

test("settings: default is 'self', unknown values fall back to it, v3 migrates the removed coaches and keeps custom", () => {
  localStorage.removeItem('gb:settings');
  assert.equal(store.getSettings().avatar, 'self');
  localStorage.setItem('gb:settings', JSON.stringify({ avatar: 'bogus', v: 3 }));
  assert.equal(store.getSettings().avatar, 'self');
  for (const old of ['michelle', 'remy', 'xbot']) {
    for (const v of [undefined, 2]) {
      localStorage.setItem('gb:settings', JSON.stringify({ avatar: old, v, speed: 2 }));
      const s = store.getSettings();
      assert.deepEqual([s.avatar, s.v, s.speed], ['self', 4, 2], `${old} from v${v ?? 1}`);
      assert.equal(JSON.parse(localStorage.getItem('gb:settings')).avatar, 'self', `${old}: migration is persisted`);
    }
  }
  localStorage.setItem('gb:settings', JSON.stringify({ avatar: 'custom', v: 2 }));
  assert.equal(store.getSettings().avatar, 'custom');
  store.setSettings({ avatar: 'self' });
  assert.equal(store.getSettings().avatar, 'self');
});

test('a record from a newer version (v > 2) is not relabelled as v2: returned normalised with its own v', async () => {
  data.set('selfAvatar', { v: 3, params: { height: 0.1 }, skin: '#fff', hair: { style: 'bob', color: '#c9a45c' }, outfit: null, future: { x: 1 } });
  const g = await store.getSelfAvatar();
  assert.equal(g.v, 3);
  assert.deepEqual(g.future, { x: 1 });
  assert.deepEqual(g.outfit, DEFAULT_LOOK.outfit); // still normalised
  data.set('selfAvatar', { v: 'x', params: {} });
  assert.equal((await store.getSelfAvatar()).v, store.SELF_AVATAR_VERSION); // non-numeric v is treated as current
});

test('regression: every palette outfit/hair colour survives creator save -> store -> reload -> creator draft -> viewer look unchanged', async () => {
  const { OUTFIT_COLORS, HAIR_COLORS, OUTFITS, normalizeLook } = await import('../src/body/preset-catalog.js');
  const { makeDraft, toSelfObject } = await import('../src/ui/avatar-creator.js');
  const mod = { defaultParams: () => ({ height: 0.5 }), clampParams: (p) => ({ ...p }) };
  for (const style of OUTFITS.map((o) => o.id)) for (const oc of OUTFIT_COLORS) for (const hc of HAIR_COLORS) {
    const draft = makeDraft(null, mod);
    draft.outfit = { style, top: oc.top, bottom: oc.bottom }; draft.hair = { style: 'bob', color: hc.color };
    const saved = toSelfObject(draft, mod);
    await store.putSelfAvatar(saved);
    const reloaded = await store.getSelfAvatar();
    const redraft = makeDraft(reloaded, mod);
    const where = `${style}/${oc.id}/${hc.id}`;
    assert.deepEqual(reloaded.outfit, saved.outfit, `${where}: outfit changed by the store`);
    assert.deepEqual(redraft.outfit, draft.outfit, `${where}: outfit changed by makeDraft`);
    assert.deepEqual(normalizeLook(reloaded).outfit, saved.outfit, `${where}: viewer look differs from the saved one`);
    assert.deepEqual(redraft.hair, draft.hair, `${where}: hair changed`);
  }
  // upper-case hex written by an older build is lower-cased consistently everywhere (the swatch compare is exact)
  data.set('selfAvatar', { v: 2, params: { height: 0.5 }, skin: '#fff', hair: DEFAULT_LOOK.hair, outfit: { style: 'tee-leggings', top: '#B23A3A', bottom: '#15161A' } });
  const g = await store.getSelfAvatar();
  assert.deepEqual([g.outfit.top, g.outfit.bottom], ['#b23a3a', '#15161a']);
});

test('SPEEDS offers faster-than-normal speeds and a saved speed round-trips; unknown speeds fall back to 1', () => {
  assert.ok(store.SPEEDS.includes(1.5) && store.SPEEDS.includes(2));
  localStorage.removeItem('gb:settings');
  store.setSettings({ speed: 2 });
  assert.equal(store.getSettings().speed, 2);
  store.setSettings({ speed: 1.5 });
  assert.equal(store.getSettings().speed, 1.5);
  store.setSettings({ speed: 7 });
  assert.equal(store.getSettings().speed, 1);
});
