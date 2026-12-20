// Exercise animation registry.
//
// Each group file (knees.js, back.js, core.js, shoulders.js, other.js) default-exports
//   { '<exercise-id>': (C) => AnimSpec }
// where C is the authoring context (see makeContext) and AnimSpec is:
//   {
//     duration: seconds for ONE cycle at 1x (one rep, or L+R for repsPerCycle 2; match exercise.tempo),
//     keys: [{ t: 0..1, pose: partialPoseSpec, ease?: 'inOut'|'in'|'out'|'linear'|'hold' }],  // looped; ease = segment starting at this key
//     props?: propManager spec ({ dumbbells:{L,R,kg}, band:{from,to,...}, mat:true, chair:{pos,yaw}, step:{pos,height}, anchor:{pos}, cuffs:{on} }),
//     view?: 'front'|'side'|'threeQuarter'|'top'|'back' (default: exercise.view),
//     life?: applyLife overrides, e.g. { sway: 0 } (sway only for standing, set 0 when feet must not move),
//     intro?: partialPoseSpec  // optional neutral pose shown when paused before start (defaults to keys[0])
//   }
// Rule: within one animation each limb keeps the same mode (ik null vs array, handWorld, footWorld).
import * as THREE from 'three';
import { normalizePose, mirrorPose, buildPresets } from '../rig/pose.js';
import { Timeline } from '../rig/timeline.js';
import { MAT_THICKNESS } from '../scene/props.js';
import { CUFF_THICK, CUFF_POSITIONS } from '../data/cuffs.js';
import knees from './knees.js';
import back from './back.js';
import core from './core.js';
import shoulders from './shoulders.js';
import other from './other.js';

export const ANIMS = { ...knees, ...back, ...core, ...shoulders, ...other };
export const hasAnimation = (id) => typeof ANIMS[id] === 'function';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** Deep merge of partial pose specs (arrays replaced, later wins). */
export function merge(...parts) {
  const out = {};
  for (const p of parts) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p)) {
      out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : structuredClone(v);
    }
  }
  return out;
}

const ctxCache = new WeakMap();
export function makeContext(rig) {
  if (ctxCache.has(rig)) return ctxCache.get(rig);
  const P = buildPresets(rig);
  const L = rig.limbs;
  const C = {
    rig, dims: rig.dims, P, merge,
    mirror: (partial) => mirrorPose(normalizePose(partial, rig)),
    lens: { upperArm: L.Larm.a, foreArm: L.Larm.b, arm: L.Larm.a + L.Larm.b, thigh: L.Lleg.a, shin: L.Lleg.b, leg: L.Lleg.a + L.Lleg.b },
    MAT: MAT_THICKNESS,
    cuff: null, // { on: 'ankles'|'wrists', thick } when cuffs are worn (see getAnimation)
    V: (x, y, z) => new THREE.Vector3(x, y, z),
  };
  ctxCache.set(rig, C);
  return C;
}

/**
 * Cuff option -> 'ankles' | 'wrists' | null. `cuffs` is false/undefined (off) or { on: 'ankles'|'wrists' }.
 * Anything else is treated as off.
 */
export function cuffOn(cuffs) {
  return cuffs && CUFF_POSITIONS.includes(cuffs.on) ? cuffs.on : null;
}

const animCache = new WeakMap();
/**
 * Build (and cache per rig) the playable animation for an exercise id. Returns null if none.
 * opts.cuffs: false/undefined = off (the animation is identical to before); { on: 'ankles'|'wrists' } = cuffs worn.
 * With cuffs on, the authoring context gets C.cuff = { on, thick } (thick = CUFF_THICK clearance in m;
 * C.cuff is null without cuffs) and the returned anim.props gets cuffs:{on}.
 */
export function getAnimation(id, rig, opts = {}) {
  if (!hasAnimation(id)) return null;
  const on = cuffOn(opts && opts.cuffs);
  const key = on ? `${id}|${on}` : id;
  let m = animCache.get(rig);
  if (!m) animCache.set(rig, (m = new Map()));
  if (m.has(key)) return m.get(key);
  const base = makeContext(rig);
  const C = on ? { ...base, cuff: { on, thick: CUFF_THICK } } : base;
  const spec = ANIMS[id](C);
  const floorY = spec.props && spec.props.mat ? MAT_THICKNESS : 0;
  const keys = spec.keys.map((k) => ({ ...k, pose: { ...k.pose, floorY } }));
  const anim = { ...spec, floorY, timeline: new Timeline(keys, spec.duration, rig) };
  if (on) anim.props = { ...(spec.props || {}), cuffs: { on } };
  m.set(key, anim);
  return anim;
}
