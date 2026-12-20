// Params -> target weights -> vertex positions. Re-implements MakeHuman's macro-target interpolation
// (gender x age x muscle x weight x height x proportions) plus the measure targets; the maths follows the
// weighting scheme documented in MakeHuman's data layout, the code is our own.
import { clampParams } from './params.js';
import { getTarget } from './assets.js';

const GENDERS = ['female', 'male'];
const MUSCLES = ['minmuscle', 'averagemuscle', 'maxmuscle'];
const WEIGHTS = ['minweight', 'averageweight', 'maxweight'];

/** MakeHuman's min/average/max split of a 0..1 slider (0.5 = average). */
function triple(v) {
  const max = Math.max(0, v * 2 - 1), min = Math.max(0, 1 - v * 2);
  return [min, 1 - max - min, max];
}

/** Age in years -> weights of the 'young' (25 y) and 'old' (90 y) macro states. Below 25 stays 'young'. */
export function ageWeights(years) {
  const old = Math.min(1, Math.max(0, (years - 25) / 65));
  return { young: 1 - old, old };
}

/** Param -> measure targets `[name, factor]` (value -1..1 selects the -decr / -incr target). */
const MEASURE_MAP = {
  shoulders: [['shoulder-dist', 1]],
  chest: [['bust-circ', 1]],
  waist: [['waist-circ', 1]],
  hips: [['hips-circ', 1]],
  torsoLength: [['napetowaist-dist', 1]],
  neck: [['neck-circ', 1]],
  upperArm: [['upperarm-circ', 1]],
  armLength: [['upperarm-length', 1], ['lowerarm-length', 1]],
  thigh: [['thigh-circ', 1]],
  calf: [['calf-circ', 1]],
  legLength: [['upperleg-height', 1], ['lowerleg-height', 1]],
};

/** Macro products shared by the universal / height / proportion target families: `[g, a, m, w, weight]`. */
function macroCombos(p) {
  const male = p.gender, ages = ageWeights(p.age), mus = triple(p.muscle), wei = triple(p.weight);
  const out = [];
  [['female', 1 - male], ['male', male]].forEach(([g, gw]) => {
    if (gw <= 0) return;
    [['young', ages.young], ['old', ages.old]].forEach(([a, aw]) => {
      if (aw <= 0) return;
      MUSCLES.forEach((m, mi) => {
        if (mus[mi] <= 0) return;
        WEIGHTS.forEach((w, wi) => {
          if (wei[wi] <= 0) return;
          out.push([g, a, m, w, gw * aw * mus[mi] * wei[wi]]);
        });
      });
    });
  });
  return out;
}

/** Target weights that do not depend on the height solve: `[[name, weight], ...]`. */
export function baseTargetWeights(params) {
  const p = clampParams(params);
  const list = [];
  const ages = ageWeights(p.age);
  for (const [g, gw] of [['female', 1 - p.gender], ['male', p.gender]]) {
    for (const [a, aw] of [['young', ages.young], ['old', ages.old]]) if (gw * aw > 0) list.push([`eth-${g}-${a}`, gw * aw]);
  }
  const pr = triple(p.proportions); // [uncommon, regular, ideal]
  for (const [g, a, m, w, k] of macroCombos(p)) {
    list.push([`uni-${g}-${a}-${m}-${w}`, k]);
    if (pr[0] > 0) list.push([`prp-${g}-${a}-${m}-${w}-uncommonproportions`, k * pr[0]]);
    if (pr[2] > 0) list.push([`prp-${g}-${a}-${m}-${w}-idealproportions`, k * pr[2]]);
  }
  for (const [id, parts] of Object.entries(MEASURE_MAP)) {
    const v = p[id];
    if (!v) continue;
    for (const [name, f] of parts) list.push([`msr-${name}-${v < 0 ? 'decr' : 'incr'}`, Math.abs(v) * f]);
  }
  return list;
}

/** Height-family weights for the shortest (`min`) or tallest (`max`) end of MakeHuman's height macro. */
export function heightTargetWeights(params, side) {
  const p = clampParams(params);
  return macroCombos(p).map(([g, a, m, w, k]) => [`hgt-${g}-${a}-${m}-${w}-${side}height`, k]);
}

function accumulate(out, assets, list, scale = 1) {
  const unit = assets.meta.targetUnit * scale;
  for (const [name, weight] of list) {
    const t = getTarget(assets, name);
    if (!t || !weight) continue;
    const k = weight * unit, { idx, dx, dy, dz } = t;
    for (let j = 0; j < idx.length; j++) {
      const o = idx[j] * 3;
      out[o] += dx[j] * k; out[o + 1] += dy[j] * k; out[o + 2] += dz[j] * k;
    }
  }
}

/**
 * Morphed vertex positions of the compact vertex set (metres, feet on y = 0, facing +Z, character's left = +X).
 * The tallest-minus-lowest body vertex equals `params.height` (cm). MakeHuman's height macro supplies the natural
 * proportion changes; any shortfall at the slider limits is covered by a uniform scale.
 * @returns {{ pos: Float32Array, height: number, heightMacro: number, scale: number }}
 */
export function morphPositions(assets, params) {
  const p = clampParams(params);
  const nBody = assets.meta.counts.body, n = assets.meta.counts.compact;
  const P = Float32Array.from(assets.basePos);
  accumulate(P, assets, baseTargetWeights(p));

  const Dmax = new Float32Array(n * 3), Dmin = new Float32Array(n * 3);
  accumulate(Dmax, assets, heightTargetWeights(p, 'max'));
  accumulate(Dmin, assets, heightTargetWeights(p, 'min'));
  const H = (s) => {
    const D = s >= 0 ? Dmax : Dmin, a = Math.abs(s);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < nBody; i++) {
      const y = P[i * 3 + 1] + a * D[i * 3 + 1];
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    return hi - lo;
  };
  const target = p.height / 100;
  const H0 = H(0);
  const end = target >= H0 ? 1 : -1;
  const Hend = H(end);
  let s = 0;
  if (Math.abs(Hend - H0) > 1e-6) {
    s = Math.min(1, Math.max(0, (target - H0) / (Hend - H0)));
    for (let it = 0; it < 2; it++) { // the extremes move with the macro, so refine the linear estimate
      const err = target - H(s * end);
      s = Math.min(1, Math.max(0, s + err / (Hend - H0)));
    }
  }
  const D = end > 0 ? Dmax : Dmin;
  for (let i = 0; i < P.length; i++) P[i] += s * D[i];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < nBody; i++) { const y = P[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
  const k = target / (hi - lo);
  for (let i = 0; i < P.length; i += 3) { P[i] *= k; P[i + 1] = (P[i + 1] - lo) * k; P[i + 2] *= k; }
  return { pos: P, height: target, heightMacro: 0.5 + (end * s) / 2, scale: k };
}
