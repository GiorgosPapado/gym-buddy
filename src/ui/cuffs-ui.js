// Pure helpers for the cuff-weights UI (no DOM, no store import: prefs are injected). Node-testable.
// The toggle is per exercise, OFF by default and never turned on by a routine. No load/kg is tracked in history.
import { t } from '../i18n/index.js';
import { CUFF, CUFF_SAFETY, CUFF_ACL, CUFF_HEAVY, CUFF_PROGRESS, CUFF_DISCLAIMER, CUFF_POSITIONS } from '../data/cuffs.js';

/** Stored in the per-exercise prefs (`gb:prefs`) under its own key, so it never clashes with the demo-source pref. */
export const cuffPrefKey = (exId) => `${exId}:cuffs`;

/** True when the exercise has a cuffed variant (cuffsOn is 'ankles' or 'wrists'). */
export const hasCuffs = (ex) => !!ex && CUFF_POSITIONS.includes(ex.cuffsOn);

/** Saved toggle for an exercise. Always false for exercises without cuffs and unless it was explicitly saved as true. */
export const getCuffsEnabled = (ex, getPref) => hasCuffs(ex) && getPref(cuffPrefKey(ex.id), false) === true;

/** Persist the toggle. Ignored for exercises without cuffs. Returns the stored boolean. */
export function setCuffsEnabled(ex, on, setPref) {
  if (!hasCuffs(ex)) return false;
  setPref(cuffPrefKey(ex.id), !!on);
  return !!on;
}

/** Second argument of viewer.showExercise: cuffs off => { cuffs: false }, on => { cuffs: { on: ex.cuffsOn } }. */
export const cuffsViewerOpts = (ex, on) => ({ cuffs: on && hasCuffs(ex) ? { on: ex.cuffsOn } : false });

/**
 * Initial cuff state of a workout plan: a Map exerciseId -> boolean. Routines never turn cuffs on, so every item is off.
 * A single-exercise workout started from its page (`inherit`) takes the saved toggle of that exercise.
 */
export function initialCuffState(plan, { inherit = false, getPref = () => false } = {}) {
  const m = new Map();
  for (const it of plan) m.set(it.exercise.id, inherit ? getCuffsEnabled(it.exercise, getPref) : false);
  return m;
}

export const cuffLimbs = (ex) => (hasCuffs(ex) ? t(`cuffs.${ex.cuffsOn}`) : '');
/** "On the ankles, 2 kg each" in the active language. */
export const cuffLoadText = (ex) => t('cuffs.load', { limbs: cuffLimbs(ex), kg: CUFF.kg });

/** Tag for the detail section: starter or caution, else null. */
export function cuffTag(ex) {
  if (!hasCuffs(ex)) return null;
  if (ex.cuffStarter) return { kind: 'starter', text: t('cuffs.starter'), title: t('cuffs.starterTitle') };
  if (ex.cuffFlag === 'caution') return { kind: 'caution', text: t('cuffs.caution'), title: t('cuffs.cautionTitle') };
  return null;
}

/** Safety lines for the cuffs section, in display order, without duplicates. */
export function cuffSafetyLines(ex) {
  if (!hasCuffs(ex)) return [];
  const lines = [CUFF_SAFETY];
  if (ex.cuffsOn === 'ankles') lines.push(CUFF_ACL);
  if (ex.cuffCaution) lines.push(ex.cuffCaution);
  if (CUFF_HEAVY && (ex.safety || '').includes(CUFF_HEAVY)) lines.push(CUFF_HEAVY);
  return [...new Set(lines)];
}

/** The general safety text without the cuff lines (they are shown in the cuffs section instead). */
export function plainSafety(ex) {
  let s = (ex && ex.safety) || '';
  if (!hasCuffs(ex)) return s;
  for (const l of [CUFF_SAFETY, CUFF_ACL, CUFF_HEAVY, ex.cuffCaution]) if (l) s = s.split(l).join('');
  return s.replace(/\s{2,}/g, ' ').trim();
}

/** Everything the cuffs detail section shows, or null for exercises without cuffs. */
export function cuffSection(ex) {
  if (!hasCuffs(ex)) return null;
  return { load: cuffLoadText(ex), tag: cuffTag(ex), safety: cuffSafetyLines(ex), progress: CUFF_PROGRESS, disclaimer: CUFF_DISCLAIMER };
}

/** Safety text of the workout player: the exercise's own line, plus the cuff lines while cuffs are switched on. */
export function workoutSafety(ex, on) {
  const s = on ? cuffSection(ex) : null;
  return { text: plainSafety(ex), cuffs: s ? [...s.safety, s.disclaimer] : [] };
}

/** Chip text and full label for an equipment entry (phone width uses the short one). */
export const eqChipText = (e) => e.short || e.label;
