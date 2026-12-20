import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIERS, tierCan, tierAtLeast, createEntitlements, createDevSource, noneSource, playSource, licenseKeySource,
  paywallEnabled, devOverrideEnabled, CACHE_KEY, DEV_KEY,
} from '../src/entitlements/index.js';

const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('can() matrix is pinned for every tier', () => {
  const expected = {
    free: { core: true, 'pack:plus': false, 'pack:pro': false, 'programmes:extra': false },
    plus: { core: true, 'pack:plus': true, 'pack:pro': false, 'programmes:extra': true },
    lifetime: { core: true, 'pack:plus': true, 'pack:pro': false, 'programmes:extra': true },
    pro: { core: true, 'pack:plus': true, 'pack:pro': true, 'programmes:extra': true },
  };
  assert.deepEqual(Object.keys(expected).sort(), [...TIERS].sort());
  for (const [tier, feats] of Object.entries(expected)) for (const [f, ok] of Object.entries(feats)) assert.equal(tierCan(tier, f), ok, `${tier} ${f}`);
  assert.equal(tierCan('free', 'unknown'), false);
  assert.equal(tierCan('bogus', 'core'), true);
});

test('lifetime equals plus; tierAtLeast treats missing tags as free', () => {
  assert.equal(tierAtLeast('lifetime', 'plus'), true);
  assert.equal(tierAtLeast('lifetime', 'pro'), false);
  assert.equal(tierAtLeast('free', undefined), true);
  assert.equal(tierAtLeast('free', 'plus'), false);
});

test('default is Free and existing untagged content stays visible', async () => {
  const e = createEntitlements({ source: noneSource, storage: mem() });
  assert.equal(await e.refresh(), 'free');
  assert.equal(e.can('core'), true);
  assert.deepEqual(e.filter([{ id: 'a' }, { id: 'b', tier: 'free' }, { id: 'c', tier: 'plus' }]).map((x) => x.id), ['a', 'b']);
});

test('dev source honours the override only when enabled', async () => {
  const storage = mem({ [DEV_KEY]: 'pro' });
  assert.equal(createDevSource({ enabled: false, storage }).get(), 'free');
  assert.equal(createDevSource({ enabled: true, storage }).get(), 'pro');
  assert.equal(createDevSource({ enabled: true, storage: mem({ [DEV_KEY]: 'x' }) }).get(), 'free');
  const e = createEntitlements({ source: createDevSource({ enabled: true, storage }), storage });
  await e.refresh();
  assert.equal(e.filter([{ tier: 'pro' }]).length, 1);
});

test('tier is cached and a failing or stub source never upgrades', async () => {
  const storage = mem();
  const a = createEntitlements({ source: { id: 't', get: () => 'plus' }, storage, now: () => 5 });
  await a.refresh();
  assert.deepEqual(JSON.parse(storage.getItem(CACHE_KEY)), { tier: 'plus', source: 't', at: 5 });
  const b = createEntitlements({ source: playSource, storage });
  assert.equal(b.tier(), 'plus');
  assert.equal(await b.refresh(), 'plus');
  assert.throws(() => playSource.get(), /not implemented/);
  assert.throws(() => licenseKeySource.get(), /not implemented/);
  b.clear();
  assert.equal(b.tier(), 'free');
  assert.equal(storage.getItem(CACHE_KEY), null);
});

test('corrupt cache falls back to free', () => {
  assert.equal(createEntitlements({ source: noneSource, storage: mem({ [CACHE_KEY]: '{oops' }) }).tier(), 'free');
  assert.equal(createEntitlements({ source: noneSource, storage: mem({ [CACHE_KEY]: '{"tier":"god"}' }) }).tier(), 'free');
});

test('build flags: paywall hidden by default, dev override only in dev', () => {
  assert.equal(paywallEnabled({}), false);
  assert.equal(paywallEnabled({ VITE_ENTITLEMENTS: '0' }), false);
  assert.equal(paywallEnabled({ VITE_ENTITLEMENTS: '1' }), true);
  assert.equal(devOverrideEnabled({}), false);
  assert.equal(devOverrideEnabled({ DEV: true }), true);
});
