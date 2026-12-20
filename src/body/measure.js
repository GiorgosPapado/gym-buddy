// Phase 3: pose landmarks (MediaPipe BlazePose, 33 points) -> body params. Pure maths, no DOM, no MediaPipe import.
// A landmark is { x, y, visibility } with x,y normalised to the image. `size` is { w, h } in pixels.
//
// Method: the entered height fixes the scale (so `height` is exact by construction). Every other measure is a
// ratio to the person's own estimated stature, compared with the average-adult ratio below and mapped softly
// (tanh) to the -1..1 slider range. Stature in pixels is the SUM OF SEGMENT LENGTHS (heel-ankle-knee-hip-shoulder-nose)
// divided by CHAIN_TO_STATURE, so lean, roll and knee bend shorten it much less than the end-to-end nose-heel distance.
// REF values are textbook anthropometric proportions (Drillis & Contini) adapted to joint-centre landmarks; they are
// NOT calibrated on real photos yet, so tune them against the check photos before trusting them.
// A bad shot (turned, odd proportions, low visibility) shrinks the sliders (quality `q`) and returns warning codes.

import { clampParams, defaultParams, paramDef } from './params.js';

export const LM = {
  nose: 0, lShoulder: 11, rShoulder: 12, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24,
  lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28, lHeel: 29, rHeel: 30,
};
/** Landmark-to-landmark distances divided by body height for an average adult. */
export const REF = {
  shoulderWidth: 0.235, armLength: 0.332, legLength: 0.49, torsoLength: 0.288,
  hipWidth: 0.11, // uncalibrated: MediaPipe hip points sit wider than the anatomical joint centres
  ankleHeight: 0.04, thigh: 0.245, shank: 0.245, neckNose: 0.112,
};
/** Sum of the segment chain (heel-ankle-knee-hip-shoulder-nose) as a fraction of standing height; derived from REF. */
export const CHAIN_TO_STATURE = REF.ankleHeight + REF.thigh + REF.shank + REF.torsoLength + REF.neckNose;
/** Nose-to-heel distance as a fraction of standing height (the pose model has no head-top point). */
export const NOSE_TO_HEEL = 0.93;
/** A +/-20 % deviation from REF maps to tanh(1), about 0.76 of a slider. */
export const FULL_SCALE = 0.2;
export const MIN_VISIBILITY = 0.5;
/** Below this visibility the measurement still works but warns. */
export const WARN_VISIBILITY = 0.8;
export const MIN_QUALITY = 0.3;
export const MAX_YAW_CORRECT_DEG = 30;
export const TURNED_YAW_DEG = 20;
export const ASYM_LIMIT = 0.12;
/** Allowed band, as a multiple of the REF value, for legLength/torsoLength and shoulderWidth/hipWidth. */
export const PROPORTION_BAND = [0.75, 1.3];

/** Warning codes returned by paramsFromMeasurements. */
export const WARN = {
  EXTREME: 'extreme', PROPORTIONS: 'proportions', TURNED: 'turned', LOW_VISIBILITY: 'low-visibility',
  CROPPED: 'cropped', MULTIPLE_PEOPLE: 'multiple-people',
};
const Q_TURNED = 0.5;
export const Q_PROPORTIONS = 0.5;
export const Q_CROPPED = 0.5;

export class MeasureError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

const need = [LM.nose, LM.lShoulder, LM.rShoulder, LM.lWrist, LM.rWrist, LM.lHip, LM.rHip, LM.lKnee, LM.rKnee, LM.lAnkle, LM.rAnkle, LM.lHeel, LM.rHeel];

/** Near-side landmark chain per side; in a true side view the far side is occluded, so only one chain is required. */
const SIDE_CHAIN = {
  l: [LM.lShoulder, LM.lWrist, LM.lHip, LM.lKnee, LM.lAnkle, LM.lHeel],
  r: [LM.rShoulder, LM.rWrist, LM.rHip, LM.rKnee, LM.rAnkle, LM.rHeel],
};

/** Visibility of a landmark; a missing (undefined) value counts as fully visible, a non-finite one (NaN) as not visible. */
function visOf(p) {
  if (!p) return 0;
  const v = p.visibility ?? 1;
  return Number.isFinite(v) ? v : 0;
}

function pt(lm, i, size) {
  const p = lm[i];
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new MeasureError('missing', `landmark ${i} missing`);
  if (!(visOf(p) >= MIN_VISIBILITY)) throw new MeasureError('not-visible', `landmark ${i} not visible`);
  return { x: p.x * size.w, y: p.y * size.h };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const mean = (a, b) => (a + b) / 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Body yaw in degrees from metric world landmarks (depth difference across the shoulders), or null when unavailable. */
function yawFromWorld(world) {
  const a = world && world[LM.lShoulder], b = world && world[LM.rShoulder];
  if (!a || !b || ![a.x, a.z, b.x, b.z].every(Number.isFinite)) return null;
  return Math.atan2(Math.abs(a.z - b.z), Math.abs(a.x - b.x)) * 180 / Math.PI;
}

/**
 * Body ratios (fractions of standing height) from one photo.
 * Lengths use the mean of the two sides (left/right) so a slight turn or a bent arm hurts less.
 * `opts.world` is MediaPipe's worldLandmarks[0] (optional); it only feeds the yaw estimate, never the scale.
 * `opts.view` 'side' needs only the nose plus the better-visible (near-side) chain; the far side is occluded in a true
 * side view. Widths, yaw and left/right asymmetry are then unavailable (null / null / 0).
 * `cropped` is true when a heel, ankle or the nose lies outside the image (BlazePose extrapolates beyond the frame).
 * @returns {{ shoulderWidth:(number|null), armLength:number, legLength:number, torsoLength:number, hipWidth:(number|null),
 *   staturePx:number, minVis:number, yawDeg:(number|null), lrAsym:number, cropped:boolean }}
 */
export function ratiosFromLandmarks(lm, size, { world, view = 'front' } = {}) {
  if (!Array.isArray(lm) || lm.length < 33) throw new MeasureError('no-person', 'no pose found');
  if (!size || !(size.w > 0) || !(size.h > 0)) throw new MeasureError('bad-size');
  const isSide = view === 'side';
  let keys = ['l', 'r'], ids = need;
  if (isSide) {
    const score = (k) => Math.min(...SIDE_CHAIN[k].map((i) => visOf(lm[i])));
    const k = score('l') >= score('r') ? 'l' : 'r';
    keys = [k]; ids = [LM.nose, ...SIDE_CHAIN[k]];
  }
  const p = Object.fromEntries(ids.map((i) => [i, pt(lm, i, size)]));
  const minVis = Math.min(...ids.map((i) => visOf(lm[i])));
  const S = (k) => ({ sh: p[LM[`${k}Shoulder`]], wr: p[LM[`${k}Wrist`]], hip: p[LM[`${k}Hip`]], kn: p[LM[`${k}Knee`]], an: p[LM[`${k}Ankle`]], he: p[LM[`${k}Heel`]] });
  const avg = (f) => keys.reduce((s, k) => s + f(S(k)), 0) / keys.length;
  const mids = (f) => keys.map((k) => f(S(k))).reduce((a, b) => mid(a, b));
  const sh = mids((s) => s.sh), hip = mids((s) => s.hip);
  const legPart = avg((s) => dist(s.he, s.an) + dist(s.an, s.kn) + dist(s.kn, s.hip));
  const torsoPx = dist(sh, hip);
  const chain = legPart + torsoPx + dist(sh, p[LM.nose]);
  const statureEst = chain / CHAIN_TO_STATURE;
  if (!(statureEst > 0)) throw new MeasureError('degenerate');
  const yawDeg = isSide ? null : yawFromWorld(world);
  const yawCorr = yawDeg == null ? 1 : Math.cos(Math.min(yawDeg, MAX_YAW_CORRECT_DEG) * Math.PI / 180);
  const asym = (a, b) => Math.abs(a - b) / mean(a, b);
  let lrAsym = 0;
  if (!isSide) {
    const armL = dist(p[LM.lShoulder], p[LM.lWrist]), armR = dist(p[LM.rShoulder], p[LM.rWrist]);
    const legL = dist(p[LM.lHip], p[LM.lAnkle]), legR = dist(p[LM.rHip], p[LM.rAnkle]);
    lrAsym = Math.max(asym(armL, armR), asym(legL, legR));
  }
  const cropIds = [LM.nose, ...keys.flatMap((k) => [LM[`${k}Ankle`], LM[`${k}Heel`]])];
  return {
    shoulderWidth: isSide ? null : dist(p[LM.lShoulder], p[LM.rShoulder]) / yawCorr / statureEst,
    armLength: avg((s) => dist(s.sh, s.wr)) / statureEst,
    // thigh + shank, so a bent knee does not shorten the leg
    legLength: avg((s) => dist(s.an, s.kn) + dist(s.kn, s.hip)) / statureEst,
    torsoLength: torsoPx / statureEst,
    hipWidth: isSide ? null : dist(p[LM.lHip], p[LM.rHip]) / statureEst,
    staturePx: statureEst,
    minVis,
    yawDeg,
    lrAsym,
    cropped: cropIds.some((i) => lm[i].y < 0 || lm[i].y > 1),
  };
}

/** Unclamped (ratio vs ref) deviation in slider units; |value| > 1 means beyond the full-scale range. */
export function rawSlider(ratio, ref) { return (ratio / ref - 1) / FULL_SCALE; }

/** ratio -> slider value strictly inside (-1, 1) (0 = average), scaled by quality `q` (0..1). */
export function ratioToSlider(ratio, ref, q = 1) {
  return q * Math.tanh(rawSlider(ratio, ref));
}

const inBand = (v, ref, band = PROPORTION_BAND) => v >= band[0] * ref && v <= band[1] * ref;

/**
 * Per-view warning flags and quality. The side view is turned by design, so `turned` is only checked on the front.
 * `turned` comes from the world-landmark yaw (primary) or the 2D left/right limb asymmetry (fallback). A real yaw
 * scales shoulders and hips equally, so the 2D width ratio cannot detect it; without world data a pure yaw with
 * symmetric limbs is NOT caught.
 */
function assessView(r, isFront) {
  const minVis = r.minVis ?? 1;
  const flags = { lowVis: minVis < WARN_VISIBILITY, proportions: false, turned: false, cropped: !!r.cropped };
  if (r.legLength > 0 && r.torsoLength > 0) flags.proportions = !inBand(r.legLength / r.torsoLength, REF.legLength / REF.torsoLength);
  if (isFront) flags.turned = (r.yawDeg ?? 0) > TURNED_YAW_DEG || (r.lrAsym ?? 0) > ASYM_LIMIT;
  const visQ = clamp((minVis - MIN_VISIBILITY) / 0.35, 0, 1);
  const q = Math.max(MIN_QUALITY, visQ * (flags.turned ? Q_TURNED : 1) * (flags.proportions ? Q_PROPORTIONS : 1) * (flags.cropped ? Q_CROPPED : 1));
  return { flags, q };
}

/**
 * Params from the front photo (required) and an optional side photo, plus the entered height in cm.
 * Width needs the front view; lengths are averaged with the side view when present.
 * Returns { params, ratios, warnings, quality }: a full clamped params object built on `base` (the user's current
 * params), the averaged ratios, WARN codes (empty when the photo looks fine) and the quality factor q in [0.3, 1].
 * Warnings never block: params are always returned.
 */
export function paramsFromMeasurements({ front, side = null, heightCm, base = defaultParams() }) {
  const hDef = paramDef('height');
  if (!Number.isFinite(heightCm) || heightCm < hDef.min || heightCm > hDef.max) throw new MeasureError('bad-height', 'height out of range');
  if (!front) throw new MeasureError('no-front');
  const f = front;
  const s = side;
  const avg = (k) => (s ? (f[k] + s[k]) / 2 : f[k]);
  const ratios = { shoulderWidth: f.shoulderWidth, armLength: avg('armLength'), legLength: avg('legLength'), torsoLength: avg('torsoLength') };

  const views = [assessView(f, true), ...(s ? [assessView(s, false)] : [])];
  const q = Math.min(...views.map((v) => v.q));
  const has = (k) => views.some((v) => v.flags[k]);
  const raws = [rawSlider(ratios.shoulderWidth, REF.shoulderWidth), rawSlider(ratios.armLength, REF.armLength),
    rawSlider(ratios.legLength, REF.legLength), rawSlider(ratios.torsoLength, REF.torsoLength)];
  const warnings = [];
  if (raws.some((v) => Math.abs(v) > 1)) warnings.push(WARN.EXTREME);
  if (has('proportions')) warnings.push(WARN.PROPORTIONS);
  if (has('turned')) warnings.push(WARN.TURNED);
  if (has('lowVis')) warnings.push(WARN.LOW_VISIBILITY);
  if (has('cropped')) warnings.push(WARN.CROPPED);
  if ((f.people ?? 1) > 1 || (s && (s.people ?? 1) > 1)) warnings.push(WARN.MULTIPLE_PEOPLE);

  const out = { ...base, height: heightCm };
  out.shoulders = ratioToSlider(ratios.shoulderWidth, REF.shoulderWidth, q);
  out.armLength = ratioToSlider(ratios.armLength, REF.armLength, q);
  out.legLength = ratioToSlider(ratios.legLength, REF.legLength, q);
  out.torsoLength = ratioToSlider(ratios.torsoLength, REF.torsoLength, q);
  return { params: clampParams(out), ratios, warnings, quality: q };
}
