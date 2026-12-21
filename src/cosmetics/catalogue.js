// Wardrobe catalogue of the self coach: which looks are free, what the others cost and how they unlock. Data and pure
// checks only: no DOM, no storage, and nothing here can add gold (gold is only earned by exercising, src/progress).
// An item points at a preset of src/body/preset-catalog.js (`slot` + `ref`); its label is that preset's label.
import {
  HAIR_STYLES, HAIR_COLORS, OUTFITS, OUTFIT_COLORS, HEAD_ACCESSORIES, WRIST_ACCESSORIES,
} from '../body/preset-catalog.js';

export const SLOTS = Object.freeze({
  hairStyle: HAIR_STYLES,
  hairColor: HAIR_COLORS,
  outfit: OUTFITS,
  outfitColor: OUTFIT_COLORS,
  head: HEAD_ACCESSORIES,
  wrists: WRIST_ACCESSORIES,
});

export const itemId = (slot, ref) => `${slot}:${ref}`;

/** Everything that existed before the wardrobe, plus "no accessory": owned by everyone, forever. */
export const FREE_IDS = Object.freeze([
  ...['none', 'buzz', 'short', 'bob', 'topknot'].map((r) => itemId('hairStyle', r)),
  ...['black', 'dark-brown', 'brown', 'blond', 'auburn', 'grey'].map((r) => itemId('hairColor', r)),
  ...['tank-shorts', 'tee-leggings'].map((r) => itemId('outfit', r)),
  ...['grey-black', 'white-navy', 'blue-grey', 'red-black', 'green-charcoal', 'purple-grey'].map((r) => itemId('outfitColor', r)),
  itemId('head', 'none'),
  itemId('wrists', 'none'),
]);

const item = (slot, ref, kind, price, minLevel) => Object.freeze({
  id: itemId(slot, ref), slot, ref, kind, price, ...(minLevel ? { minLevel: Object.freeze(minLevel) } : {}),
});

/**
 * Items to unlock. `price` is in gold. `minLevel: { total, level }` = milestone item: needs `total` exercises at level
 * `level` or higher.
 */
export const ITEMS = Object.freeze([
  item('hairColor', 'platinum', 'colour', 30),
  item('hairColor', 'copper', 'colour', 30),
  item('hairColor', 'blue', 'colour', 30),
  item('hairColor', 'pink', 'colour', 30),
  item('outfitColor', 'orange-navy', 'colour', 50),
  item('outfitColor', 'teal-black', 'colour', 50),
  item('outfitColor', 'pink-charcoal', 'colour', 50),
  item('outfitColor', 'yellow-slate', 'colour', 50),
  item('outfitColor', 'sky-white', 'colour', 50),
  item('outfitColor', 'gold-black', 'colour', 0, { total: 5, level: 5 }),
  item('wrists', 'sweatbands', 'accessory', 60),
  item('head', 'headband', 'accessory', 80),
  item('head', 'cap', 'accessory', 120),
  item('outfit', 'tank-bike-shorts', 'shape', 150),
  item('outfit', 'tee-joggers', 'shape', 180),
  item('outfit', 'longsleeve-joggers', 'shape', 200),
]);

export const getItem = (id) => ITEMS.find((i) => i.id === id) || null;

/** The ids the user owns: the free ones plus the stored unlocks that exist in the catalogue. */
export function owned(unlocked = []) {
  return new Set([...FREE_IDS, ...(Array.isArray(unlocked) ? unlocked : []).filter((id) => getItem(id))]);
}

/** How many exercises are at `level` or higher; `levels` = { exerciseId: level }. */
export const countAtLevel = (levels, level) => Object.values(levels || {}).filter((l) => l >= level).length;

/**
 * Whether an item can be unlocked now.
 * @param {string} id
 * @param {{ gold?: number, levels?: Record<string, number>, unlocked?: string[] }} state
 * @returns {{ ok: true } | { ok: false, reason: 'unknown'|'owned'|'milestone'|'gold' }}
 */
export function canUnlock(id, { gold = 0, levels = {}, unlocked = [] } = {}) {
  if (owned(unlocked).has(id)) return { ok: false, reason: 'owned' };
  const it = getItem(id);
  if (!it) return { ok: false, reason: 'unknown' };
  if (it.minLevel && countAtLevel(levels, it.minLevel.level) < it.minLevel.total) return { ok: false, reason: 'milestone' };
  if (!(gold >= it.price)) return { ok: false, reason: 'gold' };
  return { ok: true };
}
