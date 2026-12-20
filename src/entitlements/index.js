// Client-side entitlement seam: source -> tier -> can(feature) -> catalogue filter. No billing, no network, nothing is sold yet.
import { DEFAULT_TIER, normalizeTier, tierAtLeast, tierCan } from './tiers.js';
import { createDevSource, noneSource } from './sources.js';

export * from './tiers.js';
export * from './sources.js';

export const CACHE_KEY = 'gb:entitlement';

const env = () => (typeof import.meta !== 'undefined' && import.meta.env) || {};
/** Build flag: paywall UI is hidden unless the build sets VITE_ENTITLEMENTS=1. Gating itself still works either way. */
export const paywallEnabled = (e = env()) => e.VITE_ENTITLEMENTS === '1' || e.VITE_ENTITLEMENTS === 1;
/** The dev override is honoured only in dev builds. */
export const devOverrideEnabled = (e = env()) => e.DEV === true;

function readCache(storage) {
  try { const v = JSON.parse(storage.getItem(CACHE_KEY)); return v && typeof v === 'object' ? v : null; } catch { return null; }
}

/**
 * @param {{source?: {id: string, get(): any}, storage?: object, now?: () => number}} [opts]
 * Default source is `dev` in dev builds (falls back to Free without an override) and `none` otherwise.
 */
export function createEntitlements({ source, storage, now = Date.now } = {}) {
  const store = storage ?? globalThis.localStorage;
  const src = source ?? (devOverrideEnabled() ? createDevSource({ enabled: true, storage: store }) : noneSource);
  let tier = normalizeTier(readCache(store)?.tier);

  /** Ask the source and cache the answer. A failing source keeps the cached tier (never upgrades on error). */
  async function refresh() {
    try {
      tier = normalizeTier(await src.get());
      try { store.setItem(CACHE_KEY, JSON.stringify({ tier, source: src.id, at: now() })); } catch { /* cache is best effort */ }
    } catch { /* keep the cached tier */ }
    return tier;
  }
  return {
    refresh,
    tier: () => tier,
    can: (feature) => tierCan(tier, feature),
    /** Keep only items the current tier may see. Items without a `tier` tag are free. */
    filter: (items) => items.filter((it) => tierAtLeast(tier, it?.tier ?? DEFAULT_TIER)),
    clear() { tier = DEFAULT_TIER; try { store.removeItem(CACHE_KEY); } catch { /* ignore */ } },
  };
}
