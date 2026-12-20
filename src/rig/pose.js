// Pose specification: defaults, normalisation, lerp, mirror and preset poses.
// See rig.js for the semantics of each field (degrees everywhere, metres in world space).
//
// MODE CONSISTENCY: within one animation a limb must stay in the same mode for the
// whole timeline: `ik` is either always null (FK) or always an array (IK); the same
// applies to `handWorld` and `footWorld`. lerpPose() throws if two poses disagree.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const eulerQ = (d) => new THREE.Quaternion().setFromEuler(new THREE.Euler(d[0] * DEG, d[1] * DEG, d[2] * DEG, 'YXZ'));
const neg = (x) => 0 - x; // avoids -0 so mirror(mirror(p)) deep-equals p

export function defaultArm(s) {
  return { elev: 12, plane: 80, rot: 0, bend: 14, frame: 'parent', ik: null, pole: [s * 0.5, -1, -0.35],
    sup: 0, wflex: 0, wdev: 0, level: 0, handWorld: null, grip: 0.25, spread: 0, shrug: 0, prot: 0 };
}
export function defaultLeg(s) {
  return { elev: 0, plane: 90, rot: 0, bend: 3, frame: 'parent', ik: null, pole: [s * 0.15, 0, 1],
    flat: true, heel: 0, footYaw: 8, footWorld: null, ankle: 0, toe: 0, toeFlat: false };
}
export function defaultPose(dims) {
  return {
    root: { pos: [0, dims ? dims.hipsY : 1, 0], rot: [0, 0, 0] },
    ground: true, floorY: 0, lift: 0,
    spine: [0, 0, 0],
    head: [0, 0, 0],
    armL: defaultArm(1), armR: defaultArm(-1),
    legL: defaultLeg(1), legR: defaultLeg(-1),
  };
}
export const DEFAULT_POSE = defaultPose(null);

function mergeInto(dst, src, path) {
  for (const k of Object.keys(src)) {
    if (!(k in dst)) throw new Error(`Unknown pose key '${path}${k}'`);
    const v = src[k], d = dst[k];
    if (v === undefined) continue;
    if (v === null) { dst[k] = null; continue; }
    if (Array.isArray(d) || (d === null && Array.isArray(v))) {
      if (!Array.isArray(v)) throw new Error(`'${path}${k}' must be an array`);
      dst[k] = structuredClone(v);
    } else if (d && typeof d === 'object') {
      mergeInto(d, v, path + k + '.');
    } else dst[k] = v;
  }
}

/** Deep-merge a partial spec onto the defaults; every numeric field ends up filled. `arms`/`legs` apply to both sides first. */
export function normalizePose(partial, rig) {
  const P = defaultPose(rig ? rig.dims : null);
  const { arms, legs, ...rest } = partial || {};
  if (arms) { mergeInto(P.armL, arms, 'arms.'); mergeInto(P.armR, arms, 'arms.'); }
  if (legs) { mergeInto(P.legL, legs, 'legs.'); mergeInto(P.legR, legs, 'legs.'); }
  mergeInto(P, rest, '');
  return P;
}

export function clonePose(p) { return structuredClone(p); }

const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

function lerpAny(a, b, t, path) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (a === null || b === null) {
    if (a === null && b === null) return null;
    throw new Error(`lerpPose: mode mismatch at '${path}' (one pose has null, the other a value). A limb's mode must be consistent within one animation.`);
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) throw new Error(`lerpPose: shape mismatch at '${path}'`);
    return a.map((x, i) => lerpAny(x, b[i], t, path + '[' + i + ']'));
  }
  if (typeof a === 'object') {
    const o = {};
    for (const k of Object.keys(a)) o[k] = lerpAny(a[k], b[k], t, path ? path + '.' + k : k);
    if (o.handWorld) o.handWorld = o.handWorld.map(norm3);
    return o;
  }
  return t < 0.5 ? a : b; // booleans, strings
}

/** Numeric recursive lerp of two normalized poses. */
export function lerpPose(a, b, t) { return lerpAny(a, b, t, ''); }

/** Mirror left/right. Anatomical FK angles are side-agnostic, so limbs are just swapped. */
export function mirrorPose(p) {
  const mx = (v) => [neg(v[0]), v[1], v[2]];
  const me = (e) => [e[0], neg(e[1]), neg(e[2])];
  const limb = (l) => {
    const o = structuredClone(l);
    if (o.ik) o.ik = mx(o.ik);
    if (o.pole) o.pole = mx(o.pole);
    if (o.handWorld) o.handWorld = o.handWorld.map(mx);
    if (o.footWorld) o.footWorld = me(o.footWorld);
    return o;
  };
  const o = structuredClone(p);
  o.root.pos = mx(p.root.pos);
  o.root.rot = me(p.root.rot);
  o.spine = [p.spine[0], neg(p.spine[1]), neg(p.spine[2])];
  o.head = [p.head[0], neg(p.head[1]), neg(p.head[2])];
  o.armL = limb(p.armR); o.armR = limb(p.armL);
  o.legL = limb(p.legR); o.legR = limb(p.legL);
  return o;
}

// ---------------------------------------------------------------------------
// Presets (partial specs built from the avatar's measured proportions)
// ---------------------------------------------------------------------------

export const PRESET_NAMES = ['STAND', 'SQUAT_BOTTOM', 'SUPINE', 'SUPINE_KNEES_BENT', 'QUADRUPED', 'PRONE', 'PLANK_HIGH'];

const arr = (v) => [v.x, v.y, v.z];

/** Hips bone position that puts the hip-joint midpoint at `joint` for a root rotation (deg). */
function rootPos(rig, joint, rot) {
  return arr(joint.clone().add(rig.dims.rest.hipOffset.clone().applyQuaternion(eulerQ(rot))));
}
/** Hips height above the floor for a lying spec (root pos y ignored), measured once with the solver's ground contact. */
function lyingHipsY(rig, spec) {
  const P = normalizePose({ ...spec, root: { pos: [0, 0.3, 0], rot: spec.root.rot } }, rig);
  rig.solve(P);
  return rig.bonePos('Hips').y;
}
/** Bisect a body pitch alpha (deg above horizontal) so the shoulder-joint midpoint reaches height sy. */
function solveTilt(rig, jointOf, sy) {
  const off = rig.dims.rest.shoulderMid.clone().sub(rig.dims.rest.legMid);
  const f = (al) => jointOf(al).y + off.clone().applyQuaternion(eulerQ([90 - al, 0, 0])).y - sy;
  let lo = -25, hi = 45;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
function shoulderWorld(rig, pos, rot, side) {
  const r = rig.dims.rest;
  const sh = side === 'L' ? r.shoulderL : r.shoulderR;
  return sh.clone().sub(r.hips).applyQuaternion(eulerQ(rot)).add(V(pos[0], pos[1], pos[2]));
}

export function buildPresets(rig) {
  const d = rig.dims;
  const { Larm, Lleg } = rig.limbs;
  const ua = Larm.a, fa = Larm.b, th = Lleg.a, sh = Lleg.b;
  const armLen = ua + fa, legLen = th + sh;
  const hx = d.hipHalf;
  const out = {};

  // ---- STAND: planted feet via IK so the life layer can shift weight without skating
  {
    const w = hx + 0.045;
    const L = legLen * 0.994;
    const jy = d.ankleH + Math.sqrt(L * L - (w - hx) ** 2);
    out.STAND = {
      root: { pos: rootPos(rig, V(0, jy, 0), [0, 0, 0]), rot: [0, 0, 0] },
      legL: { ik: [w, d.ankleH, 0], pole: [0.12, 0, 1], flat: true, footYaw: 8 },
      legR: { ik: [-w, d.ankleH, 0], pole: [-0.12, 0, 1], flat: true, footYaw: 8 },
    };
  }

  // ---- SQUAT_BOTTOM: thighs ~parallel, shins ~25 deg forward, torso leaning ~38 deg, arms forward for balance
  {
    const w = hx + 0.09;
    const shin = 25 * DEG, phi = 8 * DEG;
    const kz = sh * Math.sin(shin), ky = d.ankleH + sh * Math.cos(shin);
    const jz = kz - th * Math.cos(phi), jy = ky + th * Math.sin(phi);
    const pelvis = 28;
    out.SQUAT_BOTTOM = {
      root: { pos: rootPos(rig, V(0, jy, jz), [pelvis, 0, 0]), rot: [pelvis, 0, 0] },
      spine: [10, 0, 0],
      head: [-26, 0, 0],
      legL: { ik: [w, d.ankleH, 0], pole: [0.35, 0, 1], flat: true, footYaw: 12 },
      legR: { ik: [-w, d.ankleH, 0], pole: [-0.35, 0, 1], flat: true, footYaw: 12 },
      arms: { elev: 85, plane: 6, bend: 6, frame: 'world', grip: 0.2 },
    };
  }

  // ---- SUPINE / PRONE
  let supineY;
  {
    const hs = (d.headTopY - d.hipsY - d.hipsY) / 2; // centre the body about z=0 (supine: head toward -Z)
    const supine = {
      root: { rot: [-90, 0, 0] },
      head: [4, 0, 0],
      arms: { elev: 22, plane: 90, bend: 6, sup: 70, grip: 0.2 },
      legs: { flat: false, elev: 5, plane: 90, bend: 0, rot: 8, ankle: -12 },
    };
    const prone = {
      root: { rot: [90, 0, 0] },
      head: [0, 0, 75],
      arms: { elev: 22, plane: 90, bend: 6, sup: 60, grip: 0.2 },
      legs: { flat: false, elev: 5, plane: 90, bend: 0, rot: 6, ankle: -55 },
    };
    supineY = lyingHipsY(rig, supine);
    out.SUPINE = { ...supine, root: { pos: [0, supineY, hs], rot: [-90, 0, 0] } };
    out.PRONE = { ...prone, root: { pos: [0, lyingHipsY(rig, prone), -hs], rot: [90, 0, 0] } };
  }

  // ---- SUPINE_KNEES_BENT (bridge start): feet flat hip-width, knees up ~100 deg flexion
  {
    const w = hx + 0.045;
    const flex = 100 * DEG;
    const dist = Math.sqrt(th * th + sh * sh - 2 * th * sh * Math.cos(Math.PI - flex));
    const jy = supineY;
    const dy = jy - d.ankleH, dx = w - hx;
    const dz = Math.sqrt(Math.max(dist * dist - dy * dy - dx * dx, 0.01));
    const rot = [-90, 0, 0];
    out.SUPINE_KNEES_BENT = {
      root: { pos: rootPos(rig, V(0, jy, 0), rot), rot },
      head: [4, 0, 0],
      arms: { elev: 22, plane: 90, bend: 6, sup: 70, grip: 0.2 },
      legL: { ik: [w, d.ankleH, dz], pole: [0.08, 1, 0], flat: true, footYaw: 5 },
      legR: { ik: [-w, d.ankleH, dz], pole: [-0.08, 1, 0], flat: true, footYaw: 5 },
    };
  }

  // Foot on the ball of the foot, toes flat on the floor (plank / tucked quadruped).
  const tuck = [80, 0, 0];
  const toeVec = Lleg.f0.clone().multiplyScalar(d.footLen).applyEuler(new THREE.Euler(tuck[0] * DEG, 0, 0, 'YXZ'));
  const ankleY = d.toeH - toeVec.y, ankleDz = -toeVec.z; // ankle relative to toe-base at z=0
  const palm = { handWorld: [[0, 0, 1], [0, -1, 0]], grip: 0.05 };
  const shY = d.wristH + 0.99 * armLen + 0.012; // near-straight arms (+1.2 cm: protraction lowers the shoulder)

  // ---- QUADRUPED
  {
    const kx = hx + 0.02, kneeY = 0.07 * (d.hipsY / 1.03);
    const az = -Math.sqrt(sh * sh - (ankleY - kneeY) ** 2); // ankle behind the knee (knee z = 0)
    const J = V(0, kneeY + th, 0);
    const al = solveTilt(rig, () => J, shY);
    const rot = [90 - al, 0, 0];
    const pos = rootPos(rig, J, rot);
    const hand = (side) => { const s = shoulderWorld(rig, pos, rot, side); return [s.x, d.wristH, s.z]; };
    out.QUADRUPED = {
      root: { pos, rot },
      head: [-12, 0, 0],
      armL: { ik: hand('L'), pole: [0.5, 0, -0.5], prot: 4, ...palm },
      armR: { ik: hand('R'), pole: [-0.5, 0, -0.5], prot: 4, ...palm },
      legL: { ik: [kx, ankleY, az], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
      legR: { ik: [-kx, ankleY, az], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
    };
  }

  // ---- PLANK_HIGH: straight line head-heels, straight arms, hands under shoulders
  {
    const Ldist = legLen * 0.995;
    const A = V(0, ankleY, ankleDz);
    const jointOf = (al) => A.clone().add(V(0, Math.sin(al * DEG), Math.cos(al * DEG)).multiplyScalar(Ldist));
    const al = solveTilt(rig, jointOf, shY);
    const rot = [90 - al, 0, 0];
    const pos = rootPos(rig, jointOf(al), rot);
    const hand = (side) => { const s = shoulderWorld(rig, pos, rot, side); return [s.x, d.wristH, s.z]; };
    out.PLANK_HIGH = {
      root: { pos, rot },
      head: [-14, 0, 0],
      armL: { ik: hand('L'), pole: [0.4, 0, -0.5], prot: 8, ...palm },
      armR: { ik: hand('R'), pole: [-0.4, 0, -0.5], prot: 8, ...palm },
      legL: { ik: [hx, ankleY, ankleDz], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
      legR: { ik: [-hx, ankleY, ankleDz], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
    };
  }
  return out;
}
