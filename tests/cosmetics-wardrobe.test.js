import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ITEMS, FREE_IDS, getItem } from '../src/cosmetics/catalogue.js';
import { unlock, balance, spent, itemStatus, equip, groupByKind, normalizeUnlocked } from '../src/cosmetics/wardrobe.js';
import { makeDraft } from '../src/ui/avatar-creator.js';
import { getBundle, loadLocale, setLocale, getLocale } from '../src/i18n/index.js';
import { LOCALE_IDS } from '../src/i18n/locales.js';
import { flatten } from './support/i18n-keys.js';
import * as store from '../src/store.js';

const PAID = ITEMS.find((i) => i.price === 30).id; // a 30-gold hair colour
const MILESTONE = ITEMS.find((i) => i.minLevel).id;

function install(initial = {}) {
  const ls = new Map(Object.entries(initial));
  globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  return ls;
}

test('unlock fails without enough gold and changes nothing', () => {
  const s = { earned: 29, unlocked: [] };
  const r = unlock(s, PAID);
  assert.equal(r.ok, false); assert.equal(r.reason, 'gold');
  assert.deepEqual(r.state.unlocked, []); assert.equal(r.balance, 29);
  assert.deepEqual(s, { earned: 29, unlocked: [] }, 'input is not mutated');
});

test('unlock spends the price once and is idempotent', () => {
  const a = unlock({ earned: 100, unlocked: [] }, PAID);
  assert.equal(a.ok, true); assert.equal(a.balance, 70);
  const b = unlock(a.state, PAID);
  assert.equal(b.ok, false); assert.equal(b.reason, 'owned');
  assert.equal(b.balance, 70); assert.deepEqual(b.state.unlocked, [PAID]);
});

test('unknown ids, free ids and milestone items are refused', () => {
  assert.equal(unlock({ earned: 999 }, 'hairColor:rainbow').reason, 'unknown');
  assert.equal(unlock({ earned: 999 }, FREE_IDS[0]).reason, 'owned');
  assert.equal(unlock({ earned: 999 }, MILESTONE).reason, 'milestone');
  const ok = unlock({ earned: 0, levels: { a: 5, b: 5, c: 6, d: 7, e: 9 } }, MILESTONE);
  assert.equal(ok.ok, true); assert.equal(ok.balance, 0, 'a milestone item costs nothing');
});

test('the balance is never negative, whatever is stored', () => {
  const all = ITEMS.map((i) => i.id);
  assert.equal(balance(0, all), 0);
  assert.equal(balance(-5, []), 0);
  assert.equal(balance(NaN, []), 0);
  assert.equal(balance(10, all), 0);
  assert.equal(spent(['junk', PAID, PAID]), 30, 'unknown ids are ignored, repeats count once');
  let s = { earned: 500, unlocked: [] };
  for (const i of ITEMS) { s = unlock(s, i.id).state; assert.ok(balance(s.earned, s.unlocked) >= 0); }
});

test('itemStatus tells owned, ready, not enough gold and milestone apart', () => {
  assert.equal(itemStatus(FREE_IDS[0], {}).status, 'owned');
  assert.deepEqual(itemStatus(PAID, { earned: 10 }), { status: 'gold', price: 30, missing: 20 });
  assert.equal(itemStatus(PAID, { earned: 30 }).status, 'ready');
  assert.equal(itemStatus(PAID, { earned: 30, unlocked: [PAID] }).status, 'owned');
  const m = itemStatus(MILESTONE, { earned: 999, levels: { a: 5 } });
  assert.equal(m.status, 'milestone'); assert.equal(m.have, 1); assert.equal(m.need, 5);
  assert.ok(groupByKind().every(([, l]) => l.length), 'every group is shown');
});

test('equip only puts owned looks into a draft', () => {
  const draft = makeDraft(null, { clampParams: (p) => p, defaultParams: () => ({}) });
  assert.equal(equip(draft, PAID, []), draft, 'not owned: unchanged');
  const color = getItem(PAID);
  const d = equip(draft, PAID, [PAID]);
  assert.notEqual(d.hair.color, draft.hair.color); assert.equal(color.slot, 'hairColor');
  assert.equal(draft.hair.color, makeDraft(null, { clampParams: (p) => p, defaultParams: () => ({}) }).hair.color, 'the old draft is untouched');
  assert.equal(equip(draft, 'head:none', []).acc.head, 'none', 'free looks need no unlock');
  assert.equal(equip(draft, 'nope', ['nope']), draft);
  assert.deepEqual(normalizeUnlocked({ owned: [PAID, 'x', PAID] }), [PAID]);
});

test('store: unlockItem spends the balance, repeats are free, resetAll clears the wardrobe', async () => {
  const ls = install({ 'gb:progress': JSON.stringify({ v: 1, lastAt: 0, xp: {}, gold: { earned: 100 }, day: null, weeks: {} }) });
  assert.equal(store.getWardrobe().balance, 100);
  const r = store.unlockItem(PAID);
  assert.equal(r.ok, true); assert.equal(r.wardrobe.balance, 70);
  assert.equal(store.unlockItem(PAID).wardrobe.balance, 70, 'a second tap does not charge again');
  assert.deepEqual(JSON.parse(ls.get('gb:wardrobe')), { v: 1, owned: [PAID] });
  assert.equal(store.unlockItem(ITEMS.find((i) => i.price === 200).id).reason, 'gold');
  await store.resetAll();
  assert.equal(ls.has('gb:wardrobe'), false); assert.equal(ls.has('gb:progress'), false);
  assert.deepEqual(store.getWardrobe().unlocked, []);
});

test('no cosmetics export adds gold: nothing here writes "earned", and no item has random or money fields', () => {
  for (const dir of ['src/cosmetics', 'src/entitlements']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
      const code = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
      assert.ok(!/\.earned\s*([-+*]?=[^=>]|\+\+|--)/.test(code), `${dir}/${f} writes earned`);
      assert.ok(!/gold\s*(\+=)/.test(code), `${dir}/${f} adds gold`);
    }
  }
  for (const it of ITEMS) {
    for (const k of Object.keys(it)) assert.ok(!/random|chance|money|usd|eur/i.test(k), `${it.id}.${k}`);
    assert.ok(Number.isInteger(it.price) && it.price >= 0);
  }
  const s = { earned: 50, unlocked: [] };
  for (const i of ITEMS) assert.ok(unlock(s, i.id).state.earned === 50, 'unlock never changes earned');
});

test('wardrobe texts exist in every language, with the same placeholders as en', async () => {
  for (const id of LOCALE_IDS) await loadLocale(id);
  const en = flatten(getBundle('en').ui.wardrobe);
  assert.ok(Object.keys(en).length > 15);
  for (const id of LOCALE_IDS) {
    const w = flatten(getBundle(id).ui.wardrobe);
    assert.deepEqual(Object.keys(w).sort(), Object.keys(en).sort(), `${id} keys`);
    for (const [k, v] of Object.entries(w)) {
      assert.ok(String(v).trim(), `${id}.${k} empty`);
      const ph = (x) => (String(x).match(/\{\w+\}/g) || []).sort().join();
      assert.equal(ph(v), ph(en[k]), `${id}.${k} placeholders`);
      assert.ok(!/\b(lose|lost|miss out|penalt)/i.test(v) || id !== 'en', `${id}.${k} wording`);
    }
  }
  for (const id of ['es', 'de', 'sr']) assert.notEqual(getBundle(id).ui.wardrobe.unlock, en.unlock, `${id} is translated`);
});

test('the wardrobe screen shows owned, buy, confirm, not-enough and milestone states', async () => {
  const prev = getLocale();
  await setLocale('en');
  const { wardrobeHtml } = await import('../src/ui/screens.js');
  const w = { earned: 40, unlocked: [], levels: {}, balance: 40 };
  const html = wardrobeHtml({ w });
  assert.match(html, /Gold: 40/);
  assert.match(html, new RegExp(`data-buy="${PAID}"`));
  assert.match(html, /20 more gold needed|more gold needed/);
  assert.match(html, /Reach 5 exercises at level 5 \(0 of 5\)/);
  assert.ok(!/data-confirm/.test(html), 'nothing is bought before the confirm line');
  const ask = wardrobeHtml({ w, confirming: PAID });
  assert.match(ask, /Unlock .* for 30 gold\? You will have 10 gold left\./);
  assert.match(ask, new RegExp(`data-confirm="${PAID}"`));
  const own = wardrobeHtml({ w: { ...w, unlocked: [PAID], balance: 10 } });
  assert.match(own, new RegExp(`data-equip="${PAID}"`));
  assert.ok(!/\b(lose|lost|miss|streak lost)\b/i.test(html + ask + own));
  await setLocale(prev);
});
