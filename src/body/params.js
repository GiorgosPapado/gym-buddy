// Parameter schema of the parametric body (Greek labels for the creator UI).
// `gender`..`height` drive MakeHuman's macro targets; the rest are measure targets (-1 = smaller, +1 = larger).

export const PARAMS = [
  { id: 'gender', label: 'Φύλο (0 γυναίκα, 1 άνδρας)', min: 0, max: 1, step: 0.01, default: 1, group: 'body' },
  { id: 'age', label: 'Ηλικία (έτη)', min: 20, max: 70, step: 1, default: 30, group: 'body' },
  { id: 'height', label: 'Ύψος (εκ.)', min: 145, max: 205, step: 1, default: 176, group: 'body' },
  { id: 'weight', label: 'Βάρος', min: 0, max: 1, step: 0.01, default: 0.5, group: 'body' },
  { id: 'muscle', label: 'Μυϊκότητα', min: 0, max: 1, step: 0.01, default: 0.5, group: 'body' },
  { id: 'proportions', label: 'Αναλογίες σώματος', min: 0, max: 1, step: 0.01, default: 0.5, group: 'proportions' },
  { id: 'shoulders', label: 'Πλάτος ώμων', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'chest', label: 'Περίμετρος στήθους', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'waist', label: 'Περίμετρος μέσης', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'hips', label: 'Περίμετρος γοφών', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'torsoLength', label: 'Μήκος κορμού', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'neck', label: 'Περίμετρος λαιμού', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'upperArm', label: 'Περίμετρος βραχίονα', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'armLength', label: 'Μήκος χεριών', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'thigh', label: 'Περίμετρος μηρού', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'calf', label: 'Περίμετρος γάμπας', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
  { id: 'legLength', label: 'Μήκος ποδιών', min: -1, max: 1, step: 0.01, default: 0, group: 'proportions' },
];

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
