// Wardrobe logic: spending gold on looks and equipping owned ones. Pure (no DOM, no storage); src/store.js persists
// the owned ids under `gb:wardrobe`. Nothing here can add gold: the balance is "earned" (src/progress) minus the
// prices of the items bought, and it is never below zero.
import { ITEMS, SLOTS, canUnlock, countAtLevel, getItem, itemId, owned } from './catalogue.js';

export const WARDROBE_VERSION = 1;

/** Ids of the paid items the user unlocked: only known, priced catalogue ids, each once. */
export function normalizeUnlocked(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.owned) ? raw.owned : [];
  return [...new Set(list.filter((id) => typeof id === 'string' && getItem(id)))];
}

/** Gold spent so far: the sum of the prices of the unlocked items. */
export const spent = (unlocked) => normalizeUnlocked(unlocked).reduce((a, id) => a + getItem(id).price, 0);

/** Gold available to spend (never negative). */
export const balance = (earned, unlocked) => Math.max(0, Math.floor(Number.isFinite(earned) ? earned : 0) - spent(unlocked));

/**
 * Unlocks an item. Returns a new state and never changes the input. Unlocking an owned item is a no-op (`ok: false`,
 * reason 'owned'), so repeating a tap cannot charge twice.
 * @param {{ earned?: number, unlocked?: string[], levels?: Record<string, number> }} state
 * @param {string} id
 * @returns {{ ok: boolean, reason?: 'unknown'|'owned'|'milestone'|'gold', state: { earned: number, unlocked: string[], levels: object }, balance: number }}
 */
export function unlock(state, id) {
  const earned = Number.isFinite(state?.earned) ? state.earned : 0;
  const unlocked = normalizeUnlocked(state?.unlocked);
  const levels = state?.levels || {};
  const gold = balance(earned, unlocked);
  const check = canUnlock(id, { gold, levels, unlocked });
  if (!check.ok) return { ...check, state: { earned, unlocked, levels }, balance: gold };
  const next = [...unlocked, id];
  return { ok: true, state: { earned, unlocked: next, levels }, balance: balance(earned, next) };
}

/**
 * The state of an item for the screen: 'owned' | 'milestone' (not reached yet) | 'gold' (not enough) | 'ready' (can buy).
 * `missing` = gold still needed, `have`/`need` = milestone progress.
 */
export function itemStatus(id, { earned = 0, unlocked = [], levels = {} } = {}) {
  const it = getItem(id);
  const gold = balance(earned, unlocked);
  const c = canUnlock(id, { gold, levels, unlocked });
  if (c.ok) return { status: 'ready', price: it.price };
  if (c.reason === 'owned') return { status: 'owned', price: it?.price ?? 0 };
  if (c.reason === 'milestone') return { status: 'milestone', price: it.price, have: countAtLevel(levels, it.minLevel.level), need: it.minLevel.total, level: it.minLevel.level };
  if (c.reason === 'gold') return { status: 'gold', price: it.price, missing: it.price - gold };
  return { status: 'unknown', price: 0 };
}

/** Items grouped by kind, in screen order: [[kind, items[]], ...]. Free items are not listed (they are always owned). */
export function groupByKind(items = ITEMS) {
  return ['colour', 'shape', 'accessory'].map((k) => [k, items.filter((i) => i.kind === k)]).filter(([, l]) => l.length);
}

/**
 * Puts an owned item into a creator draft and returns a new draft; an item that is not owned (or unknown) changes nothing.
 * `unlocked` = stored unlocks.
 */
export function equip(draft, id, unlocked = []) {
  const it = getItem(id) || (owned().has(id) ? parseFree(id) : null);
  if (!it || !owned(unlocked).has(id)) return draft;
  const list = SLOTS[it.slot] || [];
  const preset = list.find((x) => x.id === it.ref);
  if (!preset) return draft;
  const d = { ...draft, hair: { ...draft.hair }, outfit: { ...draft.outfit }, acc: { ...draft.acc } };
  switch (it.slot) {
    case 'hairStyle': d.hair.style = preset.id; break;
    case 'hairColor': d.hair.color = preset.color; break;
    case 'outfit': d.outfit.style = preset.id; break;
    case 'outfitColor': d.outfit.top = preset.top; d.outfit.bottom = preset.bottom; break;
    case 'head': d.acc.head = preset.id; break;
    case 'wrists': d.acc.wrists = preset.id; break;
    default: return draft;
  }
  return d;
}

function parseFree(id) {
  const i = id.indexOf(':');
  return i > 0 ? { slot: id.slice(0, i), ref: id.slice(i + 1) } : null;
}

export { itemId };
