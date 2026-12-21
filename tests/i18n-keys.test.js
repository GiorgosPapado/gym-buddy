import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getBundle, loadLocale, safetyEntries, isBeta, isReviewed } from '../src/i18n/index.js';
import { LOCALE_IDS, LOCALES } from '../src/i18n/locales.js';
import { hashText } from '../src/i18n/review.js';
import { EXERCISE_DEFS } from '../src/data/exercises/index.js';
import { ROUTINE_DEFS } from '../src/data/routine-defs.js';
import { AREA_DEFS, EQUIPMENT_DEFS } from '../src/data/area-defs.js';
import { flatten, compareBundles } from './support/i18n-keys.js';

const EXERCISE_TEXT = ['name', 'summary', 'setup', 'steps', 'cues', 'mistakes', 'safety', 'easier', 'harder', 'phases'];

test('compareBundles finds missing, extra, empty, length and placeholder problems', () => {
  const ref = { a: 'Hi {name}', b: ['x', 'y'], c: { d: 'z' } };
  assert.deepEqual(compareBundles(ref, structuredClone(ref)), []);
  const bad = { a: 'Hi', b: ['x'], c: { d: ' ' }, e: 'extra' };
  const p = compareBundles(ref, bad).join('|');
  for (const part of ['placeholders a', 'length b#length', 'empty c.d', 'extra e']) assert.ok(p.includes(part), part);
  assert.ok(compareBundles(ref, { a: 'Hi {name}', c: { d: 'z' } }).some((x) => x.startsWith('missing b')));
});

test('el has text for every exercise, routine, area, equipment and muscle id', () => {
  const el = getBundle('el');
  const muscles = new Set(EXERCISE_DEFS.flatMap((e) => [...e.muscles.primary, ...e.muscles.secondary]));
  for (const def of EXERCISE_DEFS) {
    const t = el.exercises[def.id];
    assert.ok(t, `exercise ${def.id}`);
    for (const f of EXERCISE_TEXT) assert.ok(t[f] !== undefined, `${def.id}.${f}`);
    assert.equal(t.phases.length, (def.phases || []).length, `${def.id} phases`);
    assert.equal(Boolean(t.cuffCaution), def.cuffNote === 'custom', `${def.id} cuffCaution vs cuffNote`);
    if (def.cuffNote) assert.ok(def.cuffsOn, `${def.id}: cuffNote needs cuffsOn`);
  }
  for (const r of ROUTINE_DEFS) assert.ok(el.routines.routines[r.id]?.name && el.routines.routines[r.id]?.goal, `routine ${r.id}`);
  for (const a of AREA_DEFS) assert.ok(el.content.areas[a.id]?.label, `area ${a.id}`);
  for (const e of EQUIPMENT_DEFS) assert.ok(el.content.equipment[e.id]?.label, `equipment ${e.id}`);
  for (const m of muscles) assert.ok(el.content.muscles[m], `muscle ${m}`);
  assert.deepEqual(Object.keys(el.exercises).sort(), EXERCISE_DEFS.map((e) => e.id).sort(), 'no orphan exercise text');
});

test('el has no empty text', () => {
  const el = getBundle('el');
  const empty = Object.entries(flatten(el)).filter(([, v]) => typeof v === 'string' && v.trim() === '');
  assert.deepEqual(empty, []);
});

test('every locale bundle loads and has the four sections', async () => {
  for (const id of LOCALE_IDS) {
    const b = await loadLocale(id);
    for (const section of ['ui', 'content', 'routines', 'exercises']) assert.ok(b[section] && typeof b[section] === 'object', `${id}.${section}`);
  }
});

// English becomes the complete source in A3: these stay `todo` until then, then become hard assertions.
for (const id of ['el', 'es', 'de']) {
  const complete = ['es', 'de'].includes(id); // translated locales are hard assertions
  test(`${id} has every key of en with matching arrays and placeholders`, { todo: !complete && 'translation pending' }, async () => {
    await loadLocale(id);
    const problems = compareBundles(getBundle('en'), getBundle(id));
    assert.deepEqual(problems.slice(0, 10), []);
    assert.ok(Object.keys(flatten(getBundle('en'))).length > 0, 'en is still empty');
  });
}

test('sr has every key of en with matching arrays and placeholders', async () => {
  await loadLocale('sr');
  assert.ok(Object.keys(flatten(getBundle('en'))).length > 0, 'en is still empty');
  assert.deepEqual(compareBundles(getBundle('en'), getBundle('sr')).slice(0, 10), []);
});

test('es, de and sr show "(beta)" until their safety text is reviewed against the current en hash', () => {
  assert.equal(isBeta('es'), true);
  assert.equal(isBeta('de'), true);
  assert.equal(isBeta('sr'), true);
  assert.equal(isBeta('el'), false);
  assert.equal(isBeta('en'), false);
  assert.deepEqual(LOCALES.filter((l) => isBeta(l.id)).map((l) => l.id), ['es', 'de', 'sr']);
});

test('the review ledger only clears beta when every en safety key has the current hash', () => {
  const source = { content: { safety: { notice: 'Stop if it hurts.' }, cuff: { safety: 'Be careful.' } }, exercises: { squat: { safety: 'Keep your back neutral.' } } };
  const entries = safetyEntries(source);
  assert.deepEqual(Object.keys(entries).sort(), ['content.cuff.safety', 'content.safety.notice', 'exercises.squat.safety']);
  const full = { es: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, hashText(v)])) };
  assert.equal(isBeta('es', full, source), false);
  assert.equal(isReviewed('es', full, source), true);
  // changing the English text invalidates the earlier review
  const changed = structuredClone(source);
  changed.exercises.squat.safety = 'Keep your back neutral and your core tight.';
  assert.equal(isBeta('es', full, changed), true);
  // a partial ledger is not enough
  const partial = { es: { 'content.safety.notice': hashText('Stop if it hurts.') } };
  assert.equal(isBeta('es', partial, source), true);
  // an empty English source can never be "fully reviewed"
  assert.equal(isBeta('es', full, { content: {}, exercises: {} }), true);
});
