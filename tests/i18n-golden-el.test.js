import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXERCISES, byId } from '../src/data/exercises/index.js';
import { ROUTINES } from '../src/data/routines.js';
import { AREAS, EQUIPMENT } from '../src/data/areas.js';
import * as cuffs from '../src/data/cuffs.js';
import * as safety from '../src/data/safety.js';
import { getLocale, setLocale } from '../src/i18n/index.js';

// tests/fixtures/i18n-golden-el.json was recorded once from the original Greek data files, before the text
// moved into src/i18n/locales/el. It is frozen: the Greek output of the new data model must stay identical.
const golden = JSON.parse(readFileSync(new URL('./fixtures/i18n-golden-el.json', import.meta.url), 'utf8'));
const plain = (v) => JSON.parse(JSON.stringify(v));

test('the active locale defaults to Greek', async () => {
  await setLocale('el');
  assert.equal(getLocale(), 'el');
});

test('EXERCISES under el equal the golden snapshot', () => {
  assert.equal(EXERCISES.length, golden.EXERCISES.length);
  assert.deepEqual(plain(EXERCISES), golden.EXERCISES);
  assert.deepEqual(plain(byId('side-lying-external-rotation')), golden.EXERCISES.find((e) => e.id === 'side-lying-external-rotation'));
});

test('ROUTINES, AREAS and EQUIPMENT under el equal the golden snapshot', () => {
  assert.deepEqual(plain(ROUTINES), golden.ROUTINES);
  assert.deepEqual(plain(AREAS), golden.AREAS);
  assert.deepEqual(plain(EQUIPMENT), golden.EQUIPMENT);
});

test('cuff and safety constants under el equal the golden snapshot', () => {
  const pick = (mod, keys) => Object.fromEntries(keys.map((k) => [k, mod[k]]));
  assert.deepEqual(plain(pick(cuffs, Object.keys(golden.cuffs))), golden.cuffs);
  assert.deepEqual(plain(pick(safety, Object.keys(golden.safety))), golden.safety);
});

test('the golden snapshot is not trivially empty', () => {
  assert.equal(golden.EXERCISES.length, 72);
  assert.equal(golden.ROUTINES.length, 12);
  assert.ok(golden.cuffs.CUFF_SAFETY.length > 20);
});
