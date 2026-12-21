/**
 * Wardrobe catalogue (src/cosmetics/catalogue.js): integrity, free items, unlock rules, v2 -> accessory migration.
 * Run: node --test tests/cosmetics-catalogue.test.js
 */
import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLOTS, FREE_IDS, ITEMS, itemId, getItem, owned, canUnlock,
} from '../src/cosmetics/catalogue.js';
import * as catalogue from '../src/cosmetics/catalogue.js';
import { normalizeLook, DEFAULT_LOOK } from '../src/body/preset-catalog.js';

const allIds = Object.entries(SLOTS).flatMap(([slot, list]) => list.map((x) => itemId(slot, x.id)));

test('every preset is exactly one of free or priced, and every item points at a preset', () => {
  const ids = [...FREE_IDS, ...ITEMS.map((i) => i.id)];
  assert.equal(new Set(ids).size, ids.length, 'duplicate id');
  assert.deepEqual([...ids].sort(), [...allIds].sort());
  for (const i of ITEMS) assert.equal(i.id, itemId(i.slot, i.ref));
});

test('items are deterministic and priced in gold only', () => {
  for (const i of ITEMS) {
    assert.ok(Number.isInteger(i.price) && i.price >= 0, i.id);
    assert.ok(['colour', 'shape', 'accessory'].includes(i.kind), i.id);
    assert.ok(i.price > 0 || i.minLevel, `${i.id}: a free item needs a milestone`);
    for (const banned of ['random', 'chance', 'money']) assert.ok(!(banned in i), `${i.id}.${banned}`);
  }
});

test('the looks that existed before the wardrobe are free and owned on a fresh install', () => {
  const mine = owned();
  const before = {
    hairStyle: ['none', 'buzz', 'short', 'bob', 'topknot'],
    hairColor: ['black', 'dark-brown', 'brown', 'blond', 'auburn', 'grey'],
    outfit: ['tank-shorts', 'tee-leggings'],
    outfitColor: ['grey-black', 'white-navy', 'blue-grey', 'red-black', 'green-charcoal', 'purple-grey'],
  };
  for (const [slot, refs] of Object.entries(before)) for (const r of refs) assert.ok(mine.has(itemId(slot, r)), `${slot}:${r}`);
  assert.deepEqual([...owned(['nonsense', null])].sort(), [...FREE_IDS].sort());
});

test('unlock rules: gold, milestone, owned, unknown', () => {
  const cap = itemId('head', 'cap');
  assert.deepEqual(canUnlock(cap, { gold: getItem(cap).price - 1 }), { ok: false, reason: 'gold' });
  assert.deepEqual(canUnlock(cap, { gold: getItem(cap).price }), { ok: true });
  assert.equal(canUnlock(cap, { gold: 999, unlocked: [cap] }).reason, 'owned');
  assert.equal(canUnlock('head:crown', { gold: 999 }).reason, 'unknown');
  assert.equal(canUnlock(cap).reason, 'gold');
  const gold = itemId('outfitColor', 'gold-black');
  assert.equal(canUnlock(gold, { gold: 999, levels: { a: 5, b: 5, c: 5, d: 5, e: 4 } }).reason, 'milestone');
  assert.deepEqual(canUnlock(gold, { levels: { a: 5, b: 6, c: 5, d: 20, e: 5 } }), { ok: true });
});

test('the catalogue exports nothing that adds gold', () => {
  for (const name of Object.keys(catalogue)) assert.doesNotMatch(name, /earn|grant|add|award/i);
});

test('a version 2 saved coach reads back with no accessories and keeps its look', () => {
  const v2 = { v: 2, params: {}, skin: '#d9a98a', hair: { style: 'bob', color: '#c9a45c' }, outfit: { style: 'tee-leggings', top: '#b23a3a', bottom: '#15161a' } };
  const look = normalizeLook(v2);
  assert.deepEqual(look.acc, { head: 'none', wrists: 'none' });
  assert.deepEqual(look.hair, v2.hair);
  assert.deepEqual(look.outfit, v2.outfit);
  assert.deepEqual(normalizeLook({ acc: { head: 'crown', wrists: 7 } }).acc, DEFAULT_LOOK.acc);
  assert.deepEqual(normalizeLook({ acc: { head: 'cap', wrists: 'sweatbands' } }).acc, { head: 'cap', wrists: 'sweatbands' });
});
