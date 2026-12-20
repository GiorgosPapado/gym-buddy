// Parameter schema of the parametric body. `label` is a getter that reads the active language (creator.params.<id>).
// `gender`..`height` drive MakeHuman's macro targets; the rest are measure targets (-1 = smaller, +1 = larger).
import { t } from '../i18n/index.js';

export const PARAMS = [
  { id: 'gender', min: 0, max: 1, step: 0.01, default: 1, group: 'body' },
  { id: 'age', min: 20, max: 70, step: 1, default: 30, group: 'body' },
  { id: 'height', min: 145, max: 205, step: 1, default: 176, group: 'body' },
  { id: 'weight', min: 0, max: 1, step: 0.01, default: 0.5, group: 'body' },
  { id: 'muscle', min: 0, max: 1, step: 0.01, default: 0.5, group: 'body' },
  { id: 'proportions', min: 0, max: 1, step: 0.01, default: 0.5, group: 'proportions' },
  { id: 'shoulders', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'chest', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'waist', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'hips', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'torsoLength', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'neck', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'upperArm', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'armLength', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'thigh', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'calf', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'legLength', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
].map((p) => Object.defineProperty({ ...p }, 'label', { get: () => t(`creator.params.${p.id}`), enumerable: true }));

const BY_ID = new Map(PARAMS.map((p) => [p.id, p]));

/** `{ id: default }` for every parameter (an average adult male). */
export function defaultParams() {
  return Object.fromEntries(PARAMS.map((p) => [p.id, p.default]));
}

/** A complete, valid parameter object: missing or non-finite values take the default, values are clamped, unknown keys are dropped. */
export function clampParams(p = {}) {
  const out = {};
  for (const d of PARAMS) {
    const v = p && typeof p === 'object' ? Number(p[d.id]) : NaN;
    out[d.id] = Number.isFinite(v) ? Math.min(d.max, Math.max(d.min, v)) : d.default;
  }
  return out;
}

export const paramDef = (id) => BY_ID.get(id);
