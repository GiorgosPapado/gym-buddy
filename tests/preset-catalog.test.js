import './support/el.js';
/**
 * Pins the preset catalogue (src/body/preset-catalog.js): unique ids, Greek labels,
 * valid hex colours, defaults, and normalizeLook fallbacks.
 * Needs: nothing (pure, no DOM, no three.js).
 * Run: node --test tests/preset-catalog.test.js
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HAIR_STYLES, HAIR_COLORS, OUTFITS, OUTFIT_COLORS, DEFAULT_LOOK, isHexColor, normalizeLook,
} from '../src/body/preset-catalog.js';

const HEX = /^#[0-9a-f]{6}$/;
const GREEK = /[Ͱ-Ͽἀ-῿]/;

test('catalogue sizes and unique ids', () => {
  assert.equal(HAIR_STYLES.length, 5);
  assert.equal(HAIR_COLORS.length, 10);
  assert.equal(OUTFITS.length, 5);
  assert.equal(OUTFIT_COLORS.length, 12);
  for (const list of [HAIR_STYLES, HAIR_COLORS, OUTFITS, OUTFIT_COLORS]) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  }
  assert.deepEqual(HAIR_STYLES.map((s) => s.id), ['none', 'buzz', 'short', 'bob', 'topknot']);
  assert.deepEqual(OUTFITS.map((s) => s.id), ['tank-shorts', 'tee-leggings', 'longsleeve-joggers', 'tank-bike-shorts', 'tee-joggers']);
});

test('every entry has a Greek label and valid hex colours', () => {
  for (const x of [...HAIR_STYLES, ...HAIR_COLORS, ...OUTFITS, ...OUTFIT_COLORS]) {
    assert.match(x.label, GREEK, x.id);
  }
  for (const c of HAIR_COLORS) assert.match(c.color, HEX, c.id);
  for (const c of OUTFIT_COLORS) {
    assert.match(c.top, HEX, c.id);
    assert.match(c.bottom, HEX, c.id);
  }
});

test('defaults exist in the catalogue', () => {
  assert.ok(HAIR_STYLES.some((s) => s.id === DEFAULT_LOOK.hair.style));
  assert.ok(HAIR_COLORS.some((c) => c.color === DEFAULT_LOOK.hair.color));
  assert.equal(DEFAULT_LOOK.outfit.style, 'tank-shorts');
  assert.ok(OUTFIT_COLORS.some((c) => c.top === DEFAULT_LOOK.outfit.top && c.bottom === DEFAULT_LOOK.outfit.bottom));
  assert.deepEqual(normalizeLook(DEFAULT_LOOK), DEFAULT_LOOK);
});

test('normalizeLook falls back to defaults on garbage', () => {
  for (const bad of [undefined, null, 0, 'x', [], 42, { hair: null, outfit: null }, { hair: 'bob', outfit: [] }]) {
    assert.deepEqual(normalizeLook(bad), DEFAULT_LOOK);
  }
  const l = normalizeLook({
    hair: { style: 'mohawk', color: 'red' },
    outfit: { style: 'suit', top: '#12', bottom: 7 },
  });
  assert.deepEqual(l, DEFAULT_LOOK);
});

test('normalizeLook keeps valid parts and fixes only invalid ones', () => {
  const l = normalizeLook({ hair: { style: 'bob', color: '#ABCDEF' }, outfit: { style: 'tee-leggings', top: 'nope', bottom: '#112233' }, v: 2, skin: '#fff' });
  assert.deepEqual(l, {
    hair: { style: 'bob', color: '#abcdef' },
    outfit: { style: 'tee-leggings', top: DEFAULT_LOOK.outfit.top, bottom: '#112233' },
    acc: { head: 'none', wrists: 'none' },
  });
  assert.deepEqual(Object.keys(l), ['hair', 'outfit', 'acc']);
});

test('normalizeLook returns a fresh, mutable object and is idempotent', () => {
  const a = normalizeLook(null);
  a.hair.style = 'none';
  assert.equal(DEFAULT_LOOK.hair.style, 'short');
  const b = normalizeLook({ hair: { style: 'topknot' } });
  assert.deepEqual(normalizeLook(b), b);
  assert.notEqual(normalizeLook(b).hair, b.hair);
});

test('isHexColor', () => {
  assert.ok(isHexColor('#a1B2c3'));
  for (const v of ['#abc', 'a1b2c3', '#gggggg', '', null, 5]) assert.equal(isHexColor(v), false);
});
