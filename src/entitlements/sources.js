// Entitlement sources. A source answers "which tier does this user hold?" and may be async (a store or licence server later).
import { DEFAULT_TIER, normalizeTier } from './tiers.js';

export const DEV_KEY = 'gb:entitlement-dev';

/** Always Free: the default in every release build. */
export const noneSource = { id: 'none', get: () => DEFAULT_TIER };

/**
 * Dev override read from localStorage. Only honoured when `enabled` is true (dev builds); otherwise it behaves like `none`.
 * @param {{enabled?: boolean, storage?: {getItem(k: string): string|null}}} [opts]
 */
export function createDevSource({ enabled = false, storage } = {}) {
  return {
    id: 'dev',
    get() {
      if (!enabled) return DEFAULT_TIER;
      try { return normalizeTier((storage ?? globalThis.localStorage)?.getItem(DEV_KEY)); } catch { return DEFAULT_TIER; }
    },
  };
}

const notImplemented = (name) => () => { throw new Error(`Entitlement source "${name}" is not implemented`); };
/** Stubs for later billing; selecting them fails loudly instead of silently granting or denying. */
export const playSource = { id: 'play', get: notImplemented('play') };
export const licenseKeySource = { id: 'licenseKey', get: notImplemented('licenseKey') };
