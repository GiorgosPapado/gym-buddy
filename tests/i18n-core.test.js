import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocale, setLocale, getBundle, registerBundle, onLocaleChange, t, chain, hasBundle, detectLocale, loadLocale } from '../src/i18n/index.js';
import { EXERCISES, byId, filter } from '../src/data/exercises/index.js';
import { ROUTINES } from '../src/data/routines.js';
import { AREAS } from '../src/data/areas.js';
import * as cuffs from '../src/data/cuffs.js';
import * as safety from '../src/data/safety.js';

const EN_ORIGINAL = getBundle('en');
const emptyBundle = () => ({ ui: {}, content: {}, routines: { routines: {} }, exercises: {} });

const EL_ORIGINAL = getBundle('el');
async function withBundles(stubs, fn) {
  for (const [id, b] of Object.entries(stubs)) registerBundle(id, b);
  try { await fn(); } finally {
    registerBundle('en', EN_ORIGINAL);
    registerBundle('el', EL_ORIGINAL);
    await setLocale('el');
  }
}

test('fallback: a field missing in the locale renders the English text, then the id', async () => {
  const en = { ...emptyBundle(), exercises: { 'goblet-squat': { name: 'Goblet Squat', steps: ['one', 'two', 'three', 'four'], safety: 'Stop if it hurts.' } } };
  const xx = { ...emptyBundle(), exercises: { 'goblet-squat': { name: 'Copa' } } };
  await withBundles({ en, xx, el: emptyBundle() }, async () => { // el is the last fallback until A3: empty here so the end of the chain is visible
    await setLocale('xx');
    const e = byId('goblet-squat');
    assert.equal(e.name, 'Copa'); // locale text
    assert.deepEqual(e.steps, ['one', 'two', 'three', 'four']); // en fallback
    assert.equal(e.safety, 'Stop if it hurts.');
    assert.equal(e.summary, ''); // nowhere: empty, not undefined
    assert.equal(byId('bodyweight-squat').name, 'bodyweight-squat'); // no text anywhere: the id
    assert.deepEqual(chain('xx').map((b) => b === en), [false, true, false]);
  });
});

test('fallback for ui keys: locale, then en, then the key; placeholders and plurals', async () => {
  const en = { ...emptyBundle(), ui: { greet: 'Hi {name}', items: { one: '{count} item', other: '{count} items' }, only: 'English only' } };
  const xx = { ...emptyBundle(), ui: { greet: 'Hola {name}' } };
  await withBundles({ en, xx }, async () => {
    assert.equal(t('greet', { name: 'Ana' }, 'xx'), 'Hola Ana');
    assert.equal(t('only', {}, 'xx'), 'English only');
    assert.equal(t('items', { count: 1 }, 'xx'), '1 item');
    assert.equal(t('items', { count: 2 }, 'xx'), '2 items');
    assert.equal(t('nope.key', {}, 'xx'), 'nope.key');
    assert.equal(t('greet', {}, 'xx'), 'Hola {name}'); // unfilled placeholder stays visible
  });
});

test('setLocale loads es and de lazily, notifies listeners and updates the localised arrays in place', async () => {
  assert.equal(hasBundle('es'), false);
  const seen = [];
  const off = onLocaleChange((id) => seen.push(id));
  const list = EXERCISES;
  const first = list[0];
  try {
    await setLocale('es');
    assert.equal(getLocale(), 'es');
    assert.equal(hasBundle('es'), true);
    assert.equal(EXERCISES, list, 'same array object');
    assert.notEqual(EXERCISES[0], first, 'entries are rebuilt for the new locale');
    assert.equal(EXERCISES[0].id, first.id);
    assert.equal(EXERCISES.length, 72);
    await setLocale('el');
    assert.deepEqual(seen, ['es', 'el']);
    assert.equal(EXERCISES[0].name, first.name);
  } finally { off(); await setLocale('el'); }
  await assert.rejects(setLocale('klingon'));
  assert.equal(getLocale(), 'el');
});

test('locale-dependent exports follow the locale: routines, areas, cuff lines, safety notice, search', async () => {
  const stub = {
    ...emptyBundle(),
    content: { areas: { knees: { label: 'Knees', blurb: 'b' } }, cuff: { safety: 'CS', ankle: 'CA', heavy: 'CH', progress: 'CP', disclaimer: 'CD' }, safety: { title: 'T', disclaimer: 'D', notice: 'N' }, muscles: { quadriceps: 'Quads' } },
    routines: { routines: { 'warm-up': { name: 'Warm-up', goal: 'g' } } },
    exercises: { 'straight-leg-raise': { name: 'Straight Leg Raise', safety: 'Easy.', cuffCaution: 'Mind the knee.' } },
  };
  await withBundles({ xx: stub }, async () => {
    await setLocale('xx');
    assert.equal(AREAS.find((a) => a.id === 'knees').label, 'Knees');
    assert.equal(ROUTINES.find((r) => r.id === 'warm-up').name, 'Warm-up');
    assert.deepEqual([cuffs.CUFF_SAFETY, cuffs.CUFF_ACL, cuffs.CUFF_HEAVY, cuffs.CUFF_PROGRESS, cuffs.CUFF_DISCLAIMER], ['CS', 'CA', 'CH', 'CP', 'CD']);
    assert.deepEqual([safety.SAFETY_TITLE, safety.FITNESS_DISCLAIMER, safety.SAFETY_NOTICE], ['T', 'D', 'N']);
    const slr = byId('straight-leg-raise');
    assert.equal(slr.safety, 'Easy. CS CA'); // own line + cuff line + ankle line, composed
    assert.equal(slr.cuffCaution, 'Mind the knee.');
    assert.equal(slr.muscles.primary[0], 'Quads');
    assert.ok(filter({ q: 'straight leg' }).some((e) => e.id === 'straight-leg-raise'));
  });
  assert.ok(/[Α-ω]/.test(cuffs.CUFF_SAFETY), 'back to Greek');
});

test('detectLocale matches the primary subtag and falls back to en', () => {
  assert.equal(detectLocale(['es-MX']), 'es');
  assert.equal(detectLocale(['fr', 'de-CH', 'en']), 'de');
  assert.equal(detectLocale(['el-GR']), 'el');
  assert.equal(detectLocale(['ja']), 'en');
  assert.equal(detectLocale([]), 'en');
  assert.equal(detectLocale(undefined), 'en');
  assert.equal(detectLocale('EN_us'), 'en');
});

test('loadLocale is idempotent and rejects unknown ids', async () => {
  assert.equal(await loadLocale('de'), await loadLocale('de'));
  await assert.rejects(loadLocale('zz'));
});

test('a field missing everywhere but Greek (safety lines included) falls back to the Greek text, never to empty', async () => {
  const el = { ...emptyBundle(), exercises: { 'goblet-squat': { name: 'Σκουατ', safety: 'Σταμάτα αν πονάει.' } } };
  await withBundles({ en: emptyBundle(), xx: emptyBundle(), el }, async () => {
    await setLocale('xx');
    assert.equal(byId('goblet-squat').safety, 'Σταμάτα αν πονάει.');
    assert.equal(byId('goblet-squat').name, 'Σκουατ');
  });
});

test('setLocale: the last call wins and a throwing listener does not stop the others', async () => {
  const seen = [];
  const off1 = onLocaleChange(() => { throw new Error('boom'); });
  const off2 = onLocaleChange((id) => seen.push(id));
  const origError = console.error; console.error = () => {};
  try {
    const slow = setLocale('es');
    const fast = setLocale('el');
    await Promise.all([slow, fast]);
    assert.equal(getLocale(), 'el');
    assert.deepEqual(seen, ['el']);
  } finally { console.error = origError; off1(); off2(); }
});
