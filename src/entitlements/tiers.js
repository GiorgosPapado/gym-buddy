// Tier matrix for the entitlement seam. All existing content is free; paid tiers only unlock future, separately shipped packs.
// Gold and cosmetics are never sold, so no feature here relates to them.
export const TIERS = ['free', 'plus', 'pro', 'lifetime'];
export const DEFAULT_TIER = 'free';

/** Features that can be gated. 'core' is everything that exists today and is always allowed. */
export const FEATURES = ['core', 'pack:plus', 'pack:pro', 'programmes:extra'];

/** Rank of each tier for "at least this tier" checks. Lifetime equals Plus forever (same rank), not Pro. */
const RANK = { free: 0, plus: 1, lifetime: 1, pro: 2 };

const MATRIX = {
  free: ['core'],
  plus: ['core', 'pack:plus', 'programmes:extra'],
  lifetime: ['core', 'pack:plus', 'programmes:extra'],
  pro: ['core', 'pack:plus', 'pack:pro', 'programmes:extra'],
};

export const isTier = (t) => TIERS.includes(t);
export const normalizeTier = (t) => (isTier(t) ? t : DEFAULT_TIER);

/** True when `tier` may use `feature`. Unknown tiers count as free; unknown features are denied. */
export const tierCan = (tier, feature) => MATRIX[normalizeTier(tier)].includes(feature);

/** True when `tier` is at least `needed` (content items carry a `tier` tag; missing or unknown means free). */
export const tierAtLeast = (tier, needed) => RANK[normalizeTier(tier)] >= RANK[normalizeTier(needed)];
