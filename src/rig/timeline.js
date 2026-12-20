// Keyframe timeline over normalized poses + additive "life" layer.
import { lerpPose, normalizePose, clonePose } from './pose.js';

const EASE = {
  inOut: (s) => 0.5 - 0.5 * Math.cos(Math.PI * s), // sine: zero velocity at both keys
  in: (s) => s * s,
  out: (s) => 1 - (1 - s) * (1 - s),
  linear: (s) => s,
  hold: () => 0,
};

export class Timeline {
  /**
   * @param keys [{t:0..1, pose, ease}] pose may be partial if `rig` is given (it is then normalized).
   *   `ease` describes the segment that STARTS at this key.
   * @param duration_s loop length in seconds
   */
  constructor(keys, duration_s, rig = null) {
    if (!keys.length) throw new Error('Timeline needs at least one key');
    this.duration = duration_s;
    this.keys = keys
      .map((k) => ({ t: k.t, ease: k.ease || 'inOut', pose: rig ? normalizePose(k.pose, rig) : k.pose }))
      .sort((a, b) => a.t - b.t);
  }

  /** Normalized loop phase 0..1 for a time in seconds. */
  phase(timeSeconds) {
    const u = (timeSeconds / this.duration) % 1;
    return u < 0 ? u + 1 : u;
  }

  sample(timeSeconds) {
    const ks = this.keys, n = ks.length;
    if (n === 1) return clonePose(ks[0].pose);
    const u = this.phase(timeSeconds);
    let i = n - 1;
    for (let j = 0; j < n; j++) if (ks[j].t > u) { i = j - 1; break; }
    let a, b, ta, tb;
    if (i < 0) { // before the first key: wrap from the last key
      a = ks[n - 1]; b = ks[0]; ta = a.t - 1; tb = b.t;
    } else {
      a = ks[i]; b = ks[(i + 1) % n]; ta = a.t; tb = i + 1 < n ? b.t : b.t + 1;
    }
    const span = tb - ta;
    const s = span > 1e-9 ? Math.min(Math.max((u - ta) / span, 0), 1) : 0;
    const f = EASE[a.ease] || EASE.inOut;
    return lerpPose(a.pose, b.pose, f(s));
  }
}

export const LIFE_DEFAULTS = {
  enabled: true,
  breath: 0.8,       // spine flexion amplitude (deg)
  breathHz: 0.25,
  shrug: 0.6,        // clavicle shrug amplitude (deg)
  head: 0.7,         // head drift amplitude (deg)
  sway: 0.012,       // standing weight shift: hips lateral amplitude (m)
  swayRoll: 0.8,     // hips roll amplitude (deg)
  swayHz: 0.09,
};

/** Return a copy of `pose` with subtle idle motion added. Never mutates the input. */
export function applyLife(pose, t, opts = {}) {
  const o = { ...LIFE_DEFAULTS, ...opts };
  const p = clonePose(pose);
  if (!o.enabled) return p;
  const TAU = Math.PI * 2;
  const br = Math.sin(TAU * o.breathHz * t);
  p.spine[0] += o.breath * br;
  p.armL.shrug += o.shrug * 0.5 * (br + 1);
  p.armR.shrug += o.shrug * 0.5 * (br + 1);
  p.head[0] += o.head * (0.6 * Math.sin(TAU * 0.11 * t + 1.3) - 0.4 * br * 0.5);
  p.head[1] += o.head * 0.5 * Math.sin(TAU * 0.07 * t + 0.4);
  p.head[2] += o.head * 0.8 * Math.sin(TAU * 0.05 * t + 2.1);
  // weight shift only when upright with both feet planted by IK (so feet do not skate)
  const upright = Math.abs(p.root.rot[0]) < 20 && Math.abs(p.root.rot[2]) < 20;
  if (upright && p.legL.ik && p.legR.ik && (o.sway || o.swayRoll)) {
    const w = Math.sin(TAU * o.swayHz * t);
    p.root.pos[0] += o.sway * w;
    p.root.rot[2] += o.swayRoll * w;
    p.spine[1] -= o.swayRoll * 0.6 * w;
    p.root.pos[1] -= Math.abs(o.sway) * 0.15 * Math.abs(w);
  }
  return p;
}
