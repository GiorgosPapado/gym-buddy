// Animations for src/data/exercises/knees.js — see src/anim/index.js for the format.
// TEMPLATE: 'bodyweight-squat' is the reference for style and realism.
//
// Authoring notes (all geometry is derived from C.dims / C.lens so both avatars fit):
//  - J = hip-joint midpoint in world metres; rootAt() converts it to the Hips bone position.
//  - foot() builds a planted foot with the BALL of the foot as the pivot (heel raise = pitch).
//  - probe() solves a spec and returns a bone-position getter, used to aim IK hands at the chest etc.
import * as THREE from 'three';
import { normalizePose, lerpPose } from '../rig/pose.js';
import { bakeKeys, flowTrack, pulse, restTrack } from './motion.js';

const DEG = Math.PI / 180;
const sn = (d) => Math.sin(d * DEG);
const cs = (d) => Math.cos(d * DEG);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const eul = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, 'YXZ'));
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Hips bone position that puts the hip-joint midpoint at J for a root rotation (deg). */
function rootAt(C, J, rot) {
  const o = C.dims.rest.hipOffset.clone().applyQuaternion(eul(rot));
  return [J[0] + o.x, J[1] + o.y, J[2] + o.z];
}
/** Solve a (partial) spec on the rig and return a bone-position getter. */
function probe(C, spec) {
  C.rig.solve(normalizePose(spec, C.rig));
  return (n) => C.rig.bonePos(n);
}
/** Vector from the ball of the foot to the ankle's opposite: ball = ankle + toeVec. */
function toeVec(C, pitch, yaw) {
  return C.rig.limbs.Lleg.f0.clone().multiplyScalar(C.dims.footLen).applyEuler(new THREE.Euler(pitch * DEG, yaw * DEG, 0, 'YXZ'));
}
/**
 * Planted foot (IK). (x, z) = ankle position when the foot is flat; y = height of the ball above the support
 * surface (0 = on it); pitch = heel raise in degrees (toes down), pivoting about the ball of the foot.
 * s = +1 left, -1 right. `surf` = height of the support surface (mat top, step top).
 */
function foot(C, s, { x, z, y = 0, surf = 0, pitch = 0, yaw = 8, pole }) {
  const t0 = toeVec(C, 0, s * yaw), t = toeVec(C, pitch, s * yaw);
  // forefoot mesh dips below the toe bone when the heel is raised (more on avatars whose toe bone sits at the sole)
  const ball = [x + t0.x, surf + y + C.dims.toeH + Math.max(0, 0.018 - C.dims.toeH) * sn(pitch), z + t0.z];
  return {
    ik: [ball[0] - t.x, ball[1] - t.y, ball[2] - t.z],
    pole: pole || [s * 0.15, 0, 1],
    flat: false, footWorld: [pitch, s * yaw, 0], toeFlat: true,
  };
}
/** Hip-joint height for a standing pose with straight-ish legs and feet w apart (both on a surface at `surf`). */
function standJ(C, w, surf = 0, k = 0.994) {
  const L = (C.lens.leg) * k;
  return surf + C.dims.ankleH + Math.sqrt(L * L - (w - C.dims.hipHalf) ** 2);
}
/** Hip-joint height for a given knee flexion (deg, interior deviation from straight) with ankles w apart. */
function jointHeight(C, w, flex, surf = 0) {
  const { thigh: th, shin: sh } = C.lens;
  const d2 = th * th + sh * sh + 2 * th * sh * cs(flex);
  return surf + C.dims.ankleH + Math.sqrt(Math.max(d2 - (w - C.dims.hipHalf) ** 2, 0.01));
}
/** Hands on hips (IK), following the hip joint J. */
function hipHands(C, J) {
  const out = {};
  for (const [k, s] of [['armL', 1], ['armR', -1]]) {
    out[k] = {
      ik: [J[0] + s * (C.dims.hipHalf + 0.14), J[1] + 0.12, J[2] + 0.0], pole: [s, 0.1, -0.7],
      handWorld: [[0, -0.5, 1], [-s, 0, 0]], grip: 0.3,
    };
  }
  return out;
}
const lerpSpec = (C, a, b, t) => lerpPose(normalizePose(a, C.rig), normalizePose(b, C.rig), t);

/**
 * Generic squat pose, k = 0 (standing) .. 1 (thighs parallel, knee flexion ~107 deg). Planted feet via IK.
 */
function squat(C, k, { stance = 0.09, yaw = 12, torso = 1 } = {}) {
  const { dims: d, lens: { thigh: th, shin: sh } } = C;
  const w = d.hipHalf + stance;
  const phi = 90 - 82 * k; // thigh elevation above horizontal
  const shinA = 24.6 * k;
  const kz = sh * sn(shinA), ky = d.ankleH + sh * cs(shinA);
  const jz = kz - th * cs(phi), jy = ky + th * sn(phi);
  const pelvis = 28 * k * torso;
  return {
    root: { pos: rootAt(C, [0, jy, jz], [pelvis, 0, 0]), rot: [pelvis, 0, 0] },
    spine: [10 * k * torso, 0, 0],
    head: [-26 * k * torso, 0, 0],
    legL: { ik: [w, d.ankleH, 0], pole: [0.35, 0, 1], flat: true, footYaw: yaw },
    legR: { ik: [-w, d.ankleH, 0], pole: [-0.35, 0, 1], flat: true, footYaw: yaw },
  };
}

/**
 * Lunge pose. Front leg planted flat at z = 0 on side `front` (+1 left); the other leg is behind with the heel
 * raised. jy / jz = hip joint. rear = { z, lift, pitch } for the back foot ball.
 */
function lungeBottom(C, shinDeg = 9, depth = 0.47) {
  const { dims: d, lens: { thigh: th, shin: sh, leg: L } } = C;
  const jy = d.ankleH + depth * L;
  const kz = sh * sn(shinDeg), ky = d.ankleH + sh * cs(shinDeg);
  const jz = kz - Math.sqrt(Math.max(th * th - (jy - ky) ** 2, 1e-4));
  return { jy, jz };
}
/** Ball z of the rear foot so the back leg is nearly straight when the hip is at the top of the split stance. */
function rearBallZ(C, jz, jyTop, pitch, w, frac = 0.975) {
  const { dims: d, lens: { leg: L } } = C;
  const t = toeVec(C, pitch, 5);
  const ankleY = d.toeH - t.y;
  const reach = frac * L;
  const dz = Math.sqrt(Math.max(reach * reach - (jyTop - ankleY) ** 2 - (w - d.hipHalf) ** 2, 0.01));
  return jz - dz + t.z - toeVec(C, 0, 5).z; // flat-foot-equivalent ankle z of the rear foot (see foot())
}
/** Build a lunge pose spec from hip joint J, planted front leg and rear foot. */
function lunge(C, front, J, rear, { rot = 3 } = {}) {
  const w = C.dims.hipHalf + 0.045;
  const back = -front;
  const spec = {
    ground: false,
    root: { pos: rootAt(C, J, [rot, 0, 0]), rot: [rot, 0, 0] },
    spine: [rot * 0.5, 0, 0],
    head: [-rot, 0, 0],
    ...hipHands(C, J),
  };
  const fk = front === 1 ? 'legL' : 'legR', bk = front === 1 ? 'legR' : 'legL';
  spec[fk] = foot(C, front, { x: front * w, z: 0, yaw: 6, pole: [front * 0.12, 0, 1] });
  spec[bk] = foot(C, back, { x: back * w, z: rear.z, y: rear.lift || 0, pitch: rear.pitch || 0, yaw: 6, pole: rear.pole || [back * 0.1, -0.3, 1] });
  return spec;
}

export default {
  // Tempo 3s down, 1s hold, 2s up (6 s cycle, phases at 0 / 0.5 / 0.667).
  'bodyweight-squat': (C) => {
    const { P, merge } = C;
    // Arms in world frame in both keys so they lerp cleanly (frame is not interpolated).
    const top = merge(P.STAND, {
      arms: { elev: 10, plane: 75, bend: 12, frame: 'world', grip: 0.25 },
      head: [2, 0, 0],
    });
    const bottom = merge(P.SQUAT_BOTTOM, { arms: { elev: 88, plane: 8, bend: 8, frame: 'world', grip: 0.15 } });
    // Mid-descent: hips already travelling back before knees bend fully, arms rising.
    const mid = merge(P.SQUAT_BOTTOM, { arms: { elev: 55, plane: 20, bend: 10, frame: 'world', grip: 0.2 } });
    const midUp = merge(P.SQUAT_BOTTOM, { arms: { elev: 55, plane: 20, bend: 10, frame: 'world', grip: 0.2 } });
    return {
      duration: 6,
      view: 'side',
      life: { sway: 0, swayRoll: 0 },
      keys: [
        { t: 0.0, pose: top, ease: 'inOut' },
        { t: 0.25, pose: blend(C, top, bottom, mid, 0.55), ease: 'inOut' },
        { t: 0.5, pose: bottom, ease: 'inOut' },
        { t: 0.667, pose: merge(bottom, { head: [-24, 0, 0] }), ease: 'in' },
        { t: 0.84, pose: blend(C, top, bottom, midUp, 0.4), ease: 'out' },
        { t: 0.97, pose: top, ease: 'hold' },
      ],
    };
  },

  // Up 2 s, stand 1 s, down 3 s (6 s). Feet stay planted; the hips travel forward over the feet and back.
  'chair-sit-to-stand': (C) => {
    const { dims: d, lens: { thigh: th, shin: sh } } = C;
    const seatTop = 0.46, w = d.hipHalf + 0.03;
    const Js = [0, seatTop + 0.095, 0.0];
    // seated geometry: thigh slopes slightly down, shins angled back so the knees sit under the seat height
    let delta = 3, ky = Js[1] - th * sn(delta);
    let sA = Math.acos(clamp((ky - d.ankleH) / sh, -1, 1)) / DEG;
    if (sA < 0.5) { ky = d.ankleH + sh; delta = Math.asin(clamp((Js[1] - ky) / th, -1, 1)) / DEG; sA = 0; }
    const kz = Js[2] + th * cs(delta);
    const zA = kz - sh * sn(sA);
    const Jt = [0, standJ(C, w), zA - 0.01];
    const legs = {
      legL: { ik: [w, d.ankleH, zA], pole: [0.15, 0, 1], flat: true, footYaw: 8 },
      legR: { ik: [-w, d.ankleH, zA], pole: [-0.15, 0, 1], flat: true, footYaw: 8 },
    };
    // f = how far hips have travelled seat -> standing; hips lead forward, then rise.
    const at = (f, lean, head = 0) => {
      const J = [0, mix(Js[1], Jt[1], Math.pow(f, 1.25)), mix(Js[2], Jt[2], Math.pow(f, 0.7))];
      const rot = [lean * 0.72, 0, 0];
      const spec = { ground: false, root: { pos: rootAt(C, J, rot), rot }, spine: [lean * 0.3, 0, 0], head: [-lean * 0.55 + head, 0, 0], ...legs };
      return { ...spec, ...crossedArms(C, spec) };
    };
    return {
      duration: 6,
      view: 'side',
      life: { sway: 0, swayRoll: 0 },
      props: { chair: { pos: [0, 0, Js[2] - 0.09], yaw: 0 } },
      keys: [
        { t: 0.0, pose: at(0, 2), ease: 'inOut' },
        { t: 0.07, pose: at(0, 30), ease: 'in' },
        { t: 0.2, pose: at(0.45, 36), ease: 'out' },
        { t: 0.333, pose: at(1, 0), ease: 'hold' },
        { t: 0.5, pose: at(1, 0), ease: 'inOut' },
        { t: 0.62, pose: at(0.8, 14), ease: 'inOut' },
        { t: 0.8, pose: at(0.3, 30), ease: 'out' },
        { t: 0.95, pose: at(0, 12), ease: 'inOut' },
      ],
    };
  },

  // Alternating, rep = down 2 s, hold 1 s, up 2 s; cycle = left rep + right rep (10 s).
  // The weight moves over the standing leg before the other foot leaves the floor, and every part has its own timing.
  'reverse-lunge': (C) => {
    const { dims: d, lens: { leg: L } } = C;
    const w = d.hipHalf + 0.045, pitch = 62;
    const { jy: jyB, jz: jzB } = lungeBottom(C);
    const jyT = standJ(C, w);
    const rz = rearBallZ(C, jzB * 0.5, jyT - 0.08, pitch, w, 0.96);
    // tracks over one 5 s rep (u = 0..1): down until 0.4, hold until 0.6, up
    const shift = restTrack([[0, 0], [0.085, 0.8], [0.17, 0.8], [0.38, 0.3], [0.6, 0.3], [0.72, 0.8], [0.88, 0.8], [1, 0]]);
    const hipY = flowTrack([[0, jyT], [0.09, jyT - 0.012], [0.2, jyT - 0.1], [0.4, jyB], [0.6, jyB], [0.74, mix(jyB, jyT, 0.55)], [0.9, jyT - 0.008], [1, jyT]]);
    const hipZ = flowTrack([[0, 0], [0.09, -0.008], [0.2, jzB * 0.48], [0.4, jzB], [0.6, jzB], [0.74, jzB * 0.45], [0.92, 0], [1, 0]]);
    const footZ = restTrack([[0.07, 0], [0.2, rz], [0.71, rz], [0.93, 0]]);
    const heelUp = flowTrack([[0, 0], [0.03, 0], [0.09, 30], [0.2, pitch], [0.6, pitch], [0.72, pitch + 6], [0.84, 24], [0.93, 0], [1, 0]]);
    const lean = flowTrack([[0, 0], [0.1, 2], [0.4, 8], [0.6, 8], [0.68, 10], [0.92, 1.5], [1, 0]]);
    const gaze = flowTrack([[0, 0], [0.16, 0.6], [0.42, 1], [0.62, 1], [0.95, 0], [1, 0]]);
    const top = (z, x, lift, p, dx) => { // highest hip joint that a planted leg can reach
      const ankleY = d.toeH - toeVec(C, p, 0).y + lift;
      return ankleY + Math.sqrt(Math.max((0.994 * L) ** 2 - z * z - (x - dx) ** 2, 0.01));
    };
    const rep = (step, u) => {
      const front = -step, x = front * w * shift(u), z = hipZ(u), fz = footZ(u), p = heelUp(u);
      const lift = 0.055 * pulse((u - 0.07) / 0.13) + 0.045 * pulse((u - 0.71) / 0.22);
      const ankleZ = fz + toeVec(C, 0, 0).z - toeVec(C, p, 0).z;
      const y = Math.min(hipY(u), top(z, front * w, 0, 0, x + front * d.hipHalf), top(z - ankleZ, step * w, lift, p, x + step * d.hipHalf));
      const deep = clamp((jyT - y) / (jyT - jyB), 0, 1), single = clamp((shift(u) - 0.3) / 0.5, 0, 1);
      const pose = lunge(C, front, [x, y, z], { z: fz, lift, pitch: p }, { rot: lean(u) });
      const rot = [lean(u), step * 3 * deep, front * 1.6 * single]; // the pelvis turns with the back leg and dips on its side
      return {
        ...pose,
        root: { pos: rootAt(C, [x, y, z], rot), rot },
        spine: [lean(u) * 0.45, front * 1.8 * single, -step * 3.5 * deep],
        head: [-lean(u) * 0.9 + 5 * gaze(u), 0, 0],
      };
    };
    const poseAt = (t) => (t < 0.5 ? rep(1, t * 2) : rep(-1, t * 2 - 1));
    return { duration: 10, view: 'side', life: { sway: 0, swayRoll: 0 }, keys: bakeKeys(10, poseAt, 24) };
  },

  // Chest-held dumbbell. Down 3 s, hold 1 s, up 2 s.
  'goblet-squat': (C) => {
    const mk = (k, lean = 1) => {
      const spec = squat(C, k, { stance: 0.1, yaw: 18, torso: lean });
      return { ...spec, ...gobletArms(C, spec) };
    };
    const top = mk(0.06, 0.4);
    return {
      duration: 6,
      view: 'threeQuarter',
      life: { sway: 0, swayRoll: 0 },
      props: { dumbbells: { L: true, R: false, kg: 10 } },
      keys: [
        { t: 0.0, pose: top, ease: 'inOut' },
        { t: 0.25, pose: mk(0.55, 0.9), ease: 'inOut' },
        { t: 0.5, pose: mk(1.0, 1), ease: 'inOut' },
        { t: 0.667, pose: mk(1.0, 1), ease: 'in' },
        { t: 0.85, pose: mk(0.45, 0.85), ease: 'out' },
        { t: 0.97, pose: top, ease: 'hold' },
      ],
    };
  },

  // Static lunge: feet stay planted, hips travel straight down. Left leg in front. 3 s down, 1 s hold, 2 s up.
  'split-squat': (C) => {
    const { dims: d, lens: { leg: L } } = C;
    const w = d.hipHalf + 0.045, pitch = 62;
    const { jy: jyB, jz } = lungeBottom(C);
    const jyT = d.ankleH + Math.sqrt((0.99 * L) ** 2 - jz * jz);
    const rz = rearBallZ(C, jz, jyT, pitch, w, 0.975);
    const at = (jy, rot) => lunge(C, 1, [0, jy, jz], { z: rz, lift: 0, pitch }, { rot });
    return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, keys: [
      { t: 0.0, pose: at(jyT, 2), ease: 'inOut' },
      { t: 0.5, pose: at(jyB, 5), ease: 'inOut' },
      { t: 0.667, pose: at(jyB, 5), ease: 'inOut' },
    ] };
  },

  // Isometric squat (hold ~30 s in the app); demo loop: lower 1.5 s, hold, rise.
  'static-squat-hold': (C) => {
    const arms = (e) => ({ arms: { elev: e, plane: 8, bend: 8, frame: 'world', grip: 0.15 } });
    const top = { ...squat(C, 0.05, { torso: 0.3 }), arms: { elev: 12, plane: 70, bend: 10, frame: 'world', grip: 0.2 } };
    const hold = { ...squat(C, 0.8), ...arms(88) };
    return {
      duration: 10,
      view: 'side',
      life: { sway: 0, swayRoll: 0 },
      keys: [
        { t: 0.0, pose: top, ease: 'inOut' },
        { t: 0.15, pose: hold, ease: 'hold' },
        { t: 0.85, pose: hold, ease: 'inOut' },
        { t: 0.98, pose: top, ease: 'hold' },
      ],
    };
  },
  // ---------------------------------------------------------------- lying work (mat)
  // Up 2 s, top hold 2 s, down 2 s.
  'glute-bridge': (C) => {
    const mk = (a) => bridge(C, a, false);
    return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: mk(0), ease: 'inOut' },
      { t: 0.333, pose: mk(30), ease: 'hold' },
      { t: 0.667, pose: mk(30), ease: 'inOut' },
    ] };
  },

  'single-leg-bridge': (C) => {
    const mk = (a) => bridge(C, a, true);
    return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: mk(0), ease: 'inOut' },
      { t: 0.333, pose: mk(28), ease: 'hold' },
      { t: 0.667, pose: mk(28), ease: 'inOut' },
    ] };
  },

  // Left leg works: lifts straight to knee height; right knee bent, foot on the mat.
  'straight-leg-raise': (C) => {
    const base = bentBase(C);
    const pose = (elev, plane) => ({ ...base, legL: { ik: null, flat: false, footWorld: null, elev, plane, bend: 0, rot: 8, ankle: elev > 10 ? 22 : -8 } });
    if (C.cuff) {
      // Cuffs: the leg starts a little off the mat (cuff clearance) and the ankle never rises above the other bent knee.
      const planeFor = (e) => (e <= 20 ? mix(90, 40, (e - 3) / 17) : mix(40, 8, (e - 20) / 20));
      const over = (e) => { const q = probe(C, pose(e, planeFor(e))); return q('LeftFoot').y - q('RightLeg').y; };
      const e0 = 3 + 2;
      // Scan upward (over(elev) is not guaranteed monotonic) for the first elevation whose ankle passes the other knee,
      // then refine by bisection between the last good step and it. Never less than MIN_RANGE of travel from e0.
      const MIN_RANGE = 30, MAX_ELEV = 40;
      let top = MAX_ELEV;
      if (over(MAX_ELEV) > 0 || over(e0) > 0) {
        let lo = e0, hi = null;
        for (let e = e0; e <= MAX_ELEV; e += 1) { if (over(e) > 0) { hi = e; break; } lo = e; }
        if (hi != null && hi > lo) { for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (over(m) > 0) hi = m; else lo = m; } }
        top = lo;
      }
      top = Math.min(MAX_ELEV, top);
      const mid = mix(e0, top, 0.46);
      return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
        { t: 0.0, pose: pose(e0, planeFor(e0)), ease: 'inOut' },
        { t: 0.17, pose: pose(mid, planeFor(mid)), ease: 'inOut' },
        { t: 0.333, pose: pose(top, planeFor(top)), ease: 'hold' },
        { t: 0.5, pose: pose(top, planeFor(top)), ease: 'inOut' },
        { t: 0.8, pose: pose(mid, planeFor(mid)), ease: 'inOut' },
      ] };
    }
    return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: pose(3, 90), ease: 'inOut' },
      { t: 0.17, pose: pose(20, 40), ease: 'inOut' },
      { t: 0.333, pose: pose(40, 8), ease: 'hold' },
      { t: 0.5, pose: pose(40, 8), ease: 'inOut' },
      { t: 0.8, pose: pose(20, 40), ease: 'inOut' },
    ] };
  },

  // Lying heel slide: left heel slides toward the buttock and back.
  'heel-slide': (C) => {
    const { P, dims: d, MAT } = C;
    const pq = probe(C, P.SUPINE);
    const hip = pq('LeftUpLeg');
    const near = P.SUPINE_KNEES_BENT.legL.ik;
    const w = d.hipHalf + 0.045;
    const dy = hip.y - (d.ankleH + MAT);
    const farZ = hip.z + Math.sqrt(Math.max((0.985 * C.lens.leg) ** 2 - dy * dy - (w - d.hipHalf) ** 2, 0.01));
    const pose = (u, pitch) => ({
      ...P.SUPINE,
      legL: { ik: [w, d.ankleH + MAT, mix(farZ, near[2] * 0.8, u)], pole: [0.08, 1, 0], flat: false, footWorld: [pitch, 5, 0], toeFlat: false },
    });
    return { duration: 7, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: pose(0, -22), ease: 'inOut' },
      { t: 0.43, pose: pose(1, -12), ease: 'hold' },
      { t: 0.57, pose: pose(1, -12), ease: 'inOut' },
    ] };
  },

  // ---------------------------------------------------------------- standing, step and chair work
  'step-up': (C) => stepUp(C),

  'lateral-step-down': (C) => lateralStepDown(C),

  'standing-calf-raise': (C) => {
    const { dims: d, lens: { leg: L } } = C;
    const w = d.hipHalf + 0.045;
    const at = (pitch) => {
      const l = foot(C, 1, { x: w, z: 0, pitch, yaw: 8 }), r = foot(C, -1, { x: -w, z: 0, pitch, yaw: 8, pole: [-0.15, 0, 1] });
      const J = [0, l.ik[1] + Math.sqrt((0.994 * L) ** 2 - (w - d.hipHalf) ** 2), l.ik[2]];
      return { root: { pos: rootAt(C, J, [0, 0, 0]), rot: [0, 0, 0] }, legL: l, legR: r, ...hipHands(C, J), ground: false, head: [2, 0, 0] };
    };
    return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, keys: [
      { t: 0.0, pose: at(0), ease: 'inOut' },
      { t: 0.333, pose: at(38), ease: 'hold' },
      { t: 0.5, pose: at(38), ease: 'inOut' },
    ] };
  },

  // Left leg curls (free leg); right leg stands. Hands on hips, weight shifted slightly to the right.
  'standing-hamstring-curl': (C) => {
    const { dims: d } = C;
    const J = [-0.025, d.ankleH + C.lens.leg * 0.998, 0];
    const at = (bend, back, ank = 0) => ({
      root: { pos: rootAt(C, J, [0, 0, 0]), rot: [0, 0, 0] }, head: [2, 0, 0],
      legR: { ik: null, elev: 0, bend: 2, flat: true },
      legL: { ik: null, elev: back, plane: 0, bend, flat: false, footWorld: null, ankle: ank },
      ...hipHands(C, J),
    });
    // With cuffs: knee flexion capped at 88 deg and the thigh stays vertical (no hip extension).
    const peak = C.cuff ? 88 : 105, bk = (v) => (C.cuff ? 0 : v), pk = C.cuff ? -10 : -15;
    return { duration: 5, view: 'side', life: { sway: 0, swayRoll: 0 }, keys: [
      { t: 0.0, pose: at(2, 0), ease: 'inOut' },
      { t: 0.1, pose: at(30, bk(-2), 30), ease: 'inOut' }, // toes lifted while the heel rises: the swing foot never digs into the floor
      { t: 0.4, pose: at(peak, bk(-6), pk), ease: 'hold' },
      { t: 0.6, pose: at(peak, bk(-6), pk), ease: 'inOut' },
      { t: 0.9, pose: at(30, bk(-2), 30), ease: 'inOut' },
    ] };
  },

  // Seated, back supported. Left leg extends (IK arc), right foot stays planted.
  'seated-knee-extension': (C) => {
    const { dims: d, lens: { thigh: th, shin: sh } } = C;
    const w = d.hipHalf + 0.03, seatTop = 0.46;
    const Js = [0, seatTop + 0.095, -0.06];
    let delta = 3, ky = Js[1] - th * sn(delta);
    let sA = Math.acos(clamp((ky - d.ankleH) / sh, -1, 1)) / DEG;
    if (sA < 0.5) { ky = d.ankleH + sh; delta = Math.asin(clamp((Js[1] - ky) / th, -1, 1)) / DEG; sA = 0; }
    const kz = Js[2] + th * cs(delta);
    const zA = kz - sh * sn(sA);
    const ang0 = 90 + sA; // shin direction below horizontal (pointing down-back)
    // The foot never dips below the floor while the shin swings through vertical (long legs on the fixed 46 cm seat),
    // and a pitched foot is lifted so its heel/toes clear the floor.
    const ankle = (a, pitch = 0) => [w, Math.max(d.ankleH + 0.04 * Math.min(1, Math.abs(pitch) / 30), ky - sh * sn(a)), kz + sh * cs(a)];
    const at = (a, pitch) => ({
      ground: false, root: { pos: rootAt(C, Js, [0, 0, 0]), rot: [0, 0, 0] }, head: [0, 0, 0],
      legR: { ik: [-w, d.ankleH, zA], pole: [-0.1, 0.4, 1], flat: true, footYaw: 8 },
      legL: { ik: ankle(a, pitch), pole: [0.1, 0.6, 1], flat: false, footWorld: [pitch, 8, 0], toeFlat: false },
      armL: { ik: [w + 0.02, Js[1] + 0.1, Js[2] + 0.2], pole: [1, 0.2, -0.5], handWorld: [[0, -0.1, 1], [-1, 0, 0]], grip: 0.2 },
      armR: { ik: [-w - 0.02, Js[1] + 0.1, Js[2] + 0.2], pole: [-1, 0.2, -0.5], handWorld: [[0, -0.1, 1], [1, 0, 0]], grip: 0.2 },
    });
    return { duration: 7, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { chair: { pos: [0, 0, Js[2]], yaw: 0 } }, keys: [
      { t: 0.0, pose: at(ang0, 0), ease: 'inOut' },
      { t: 0.12, pose: at(mix(ang0, delta, 0.55), -30), ease: 'inOut' },
      { t: 0.286, pose: at(delta, -75), ease: 'hold' },
      { t: 0.571, pose: at(delta, -75), ease: 'inOut' },
      { t: 0.8, pose: at(mix(ang0, delta, 0.5), -30), ease: 'inOut' },
    ] };
  },

  // Standing facing a door anchor; band wraps behind the left knee. flex 26 deg -> straight -> back.
  'banded-terminal-knee-extension': (C) => {
    const { dims: d } = C;
    const w = d.hipHalf + 0.045;
    const at = (flex) => {
      const J = [0, jointHeight(C, w, flex), 0];
      return { root: { pos: rootAt(C, J, [0, 0, 0]), rot: [0, 0, 0] }, ground: true, head: [2, 0, 0],
        legL: { ik: [w, d.ankleH, 0], pole: [0.12, 0, 1], flat: true, footYaw: 8 },
        legR: { ik: [-w, d.ankleH, 0], pole: [-0.12, 0, 1], flat: true, footYaw: 8 },
        arms: { elev: 14, plane: 70, bend: 14, grip: 0.25 } };
    };
    const kn = probe(C, at(10))('LeftLeg');
    const kp = [kn.x, kn.y, kn.z];
    const anchorPos = [0.04, kp[1], 1.4];
    const band = { from: [anchorPos[0], anchorPos[1], anchorPos[2] - 0.03], via: [kp[0] + 0.1, kp[1], kp[2] + 0.02], to: [kp[0], kp[1], kp[2] - 0.06], restLength: 0.9, color: '#e2483d' };
    return { duration: 6, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { anchor: { pos: anchorPos, yaw: Math.PI }, band }, keys: [
      { t: 0.0, pose: at(26), ease: 'inOut' },
      { t: 0.333, pose: at(1.5), ease: 'hold' },
      { t: 0.667, pose: at(1.5), ease: 'inOut' },
    ] };
  },

  // Lying on the right side, left (top) leg lifts. Body lies along X, chest toward +Z (front camera).
  'side-lying-leg-raise': (C) => {
    // With cuffs the body rests 2 cm higher so the cuff on the bottom ankle clears the mat.
    const at = (elev) => ({ ...sideBase(C), ...(C.cuff ? { lift: C.cuff.thick } : {}), legL: { elev, plane: 90, bend: 0, rot: -4, ankle: 0 }, legR: { elev: 38, plane: 0, bend: 80, rot: 0 } });
    return { duration: 5, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: at(2), ease: 'inOut' },
      { t: 0.4, pose: at(36), ease: 'hold' },
      { t: 0.6, pose: at(36), ease: 'inOut' },
    ] };
  },

  // Clamshell: feet stay together, top knee opens. Left (top) leg works.
  clamshell: (C) => {
    const flex = { elev: 45, plane: 0, bend: 90, rot: 0, ankle: 0 };
    const base0 = { ...sideBase(C), legR: { ...flex }, legL: { ...flex } };
    // IK targets are applied before grounding, so fix the root where grounding would put it (mat top included)
    const h = probe(C, base0)('Hips');
    const base = { ...base0, ground: false, root: { pos: [h.x, h.y + C.MAT, h.z], rot: base0.root.rot } };
    const foot0 = probe(C, base)('RightFoot');
    const target = [foot0.x, foot0.y + 0.085, foot0.z];
    const at = (open) => ({ ...base, legL: { ik: target, pole: [cs(open), sn(open) + 0.12, 0], flat: false, footWorld: null, ankle: 0 } });
    return { duration: 5, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: at(2), ease: 'inOut' },
      { t: 0.4, pose: at(45), ease: 'hold' },
      { t: 0.6, pose: at(45), ease: 'inOut' },
    ] };
  },

  // Standing hip abduction with a band between the ankles. Left leg works, right leg stands.
  'standing-band-hip-abduction': (C) => {
    const at = hipAbduction(C);
    return { duration: 6, view: 'front', life: { sway: 0, swayRoll: 0 }, props: { band: { from: 'footR', to: 'footL', restLength: 0.28, color: '#2f7be2' } }, keys: [
      { t: 0.0, pose: at(0), ease: 'inOut' },
      { t: 0.333, pose: at(28), ease: 'hold' },
      { t: 0.5, pose: at(28), ease: 'inOut' },
    ] };
  },

  // Same pose builder as the band version, no band, smaller range (2 s up, 1 s hold, 3 s down). Left leg works.
  'standing-hip-abduction': (C) => {
    const at = hipAbduction(C);
    return { duration: 6, view: 'front', life: { sway: 0, swayRoll: 0 }, keys: [
      { t: 0.0, pose: at(0), ease: 'inOut' },
      { t: 0.333, pose: at(24), ease: 'hold' },
      { t: 0.5, pose: at(24), ease: 'inOut' },
    ] };
  },

  // Quadruped on the mat; the left knee (kept at 90 deg) opens out to the side. Trunk, pelvis and the other limbs stay put.
  // 2 s up, 1 s hold, 2 s down (5 s).
  'fire-hydrant': (C) => {
    const base = quadrupedBase(C);
    const hip = probe(C, base)('LeftUpLeg');
    const a0 = base.legL.ik;
    const v = new THREE.Vector3(a0[0] - hip.x, a0[1] - hip.y, a0[2] - hip.z);
    // Rotating the whole leg about the front-back axis through the hip keeps the 90 deg knee and the shin pointing back.
    const at = (ab) => {
      const r = v.clone().applyAxisAngle(Z, ab * DEG);
      const dir = new THREE.Vector3(0, -1, 0).applyAxisAngle(Z, ab * DEG);
      return { ...base, legL: { ...base.legL, ik: [hip.x + r.x, hip.y + r.y, hip.z + r.z], pole: dir.toArray() } };
    };
    return { duration: 5, view: 'front', life: { sway: 0, swayRoll: 0 }, props: { mat: true }, keys: [
      { t: 0.0, pose: at(0), ease: 'inOut' },
      { t: 0.4, pose: at(40), ease: 'hold' },
      { t: 0.6, pose: at(40), ease: 'inOut' },
    ] };
  },

};

/** Standing hip abduction pose builder: ab = abduction (deg) of the left leg; right leg stands, hands on hips. */
function hipAbduction(C) {
  const { dims: d } = C;
  const J = [-0.03, d.ankleH + C.lens.leg * 0.998, 0];
  return (ab) => ({
    root: { pos: rootAt(C, J, [0, 0, 0]), rot: [0, 0, 0] }, head: [2, 0, 0],
    legR: { ik: null, elev: 0, bend: 2, flat: true },
    legL: { ik: null, elev: ab, plane: 90, bend: 0, flat: false, footWorld: null, ankle: 0 },
    ...hipHands(C, J),
  });
}

/** QUADRUPED seated exactly on the mat (no grounding lift at runtime); with ankle cuffs only the ankles/shins sit a cuff thickness higher. */
function quadrupedBase(C) {
  const shift = (spec, dy) => {
    const s = structuredClone(spec);
    s.root.pos[1] += dy;
    for (const k of ['armL', 'armR', 'legL', 'legR']) if (s[k] && s[k].ik) s[k].ik[1] += dy;
    return s;
  };
  let s = shift({ ...C.P.QUADRUPED, ground: false }, C.MAT);
  C.rig.solve(normalizePose(s, C.rig));
  s = shift(s, C.MAT - C.rig.lowestPoint());
  // Only the ankle cuffs raise anything (the shin/foot resting on the mat); the planted hands and knees stay on the mat.
  if (C.cuff && C.cuff.on === 'ankles') {
    s = structuredClone(s);
    for (const k of ['legL', 'legR']) if (s[k] && s[k].ik) s[k].ik[1] += C.cuff.thick;
  }
  return s;
}

/** Arms crossed over the chest (IK to the opposite shoulder), following the solved torso. */
function crossedArms(C, spec) {
  const p = probe(C, spec);
  const mid = p('LeftArm').add(p('RightArm')).multiplyScalar(0.5);
  const up = p('Neck').sub(p('Hips')).normalize();
  const fwd = Z.clone().addScaledVector(up, -up.z).normalize();
  const t = (sx, f, u) => mid.clone().addScaledVector(X, sx).addScaledVector(fwd, f).addScaledVector(up, u).toArray();
  return {
    armL: { ik: t(-0.07, 0.11, -0.06), pole: [0.6, -1, 0.4], handWorld: [[-1, 0.2, 0.3], [0, 0, -1]], grip: 0.3 },
    armR: { ik: t(0.07, 0.085, -0.095), pole: [-0.6, -1, 0.4], handWorld: [[1, 0.2, 0.3], [0, 0, -1]], grip: 0.3 },
  };
}
/** Both hands on a vertical dumbbell at the sternum (left hand holds the handle, right hand under it). */
function gobletArms(C, spec) {
  const p = probe(C, spec);
  const mid = p('LeftArm').add(p('RightArm')).multiplyScalar(0.5);
  const up = p('Neck').sub(p('Hips')).normalize();
  const fwd = Z.clone().addScaledVector(up, -up.z).normalize();
  const c = mid.clone().addScaledVector(up, -0.11).addScaledVector(fwd, 0.13);
  const at = (sx, f, u) => c.clone().addScaledVector(X, sx).addScaledVector(fwd, f).addScaledVector(up, u).toArray();
  return {
    armL: { ik: at(0.056, 0.03, 0), pole: [0.6, -1, 0.1], handWorld: [[-1, 0, 0], [0, 0, -1]], grip: 0.8 },
    armR: { ik: at(-0.056, 0.03, -0.1), pole: [-0.6, -1, 0.1], handWorld: [[1, 0, 0], [0, 0, -1]], grip: 0.7 },
  };
}
/** Pose part-way between two specs, with arm settings taken from `armsFrom`. */
function blend(C, a, b, armsFrom, t) {
  const p = lerpPose(normalizePose(a, C.rig), normalizePose(b, C.rig), t);
  const arms = normalizePose(armsFrom, C.rig);
  p.armL = arms.armL; p.armR = arms.armR;
  return p;
}

/** Supine, right foot planted (bent knee) and left leg free: base for SLR. Feet y include the mat. */
function bentBase(C) {
  const b = structuredClone(C.P.SUPINE_KNEES_BENT);
  b.legL.ik[1] += C.MAT; b.legR.ik[1] += C.MAT;
  return b;
}
/** Bridge at hip lift alpha (deg). Shoulders and feet stay planted; hands planted palm-down on the mat. */
export function bridge(C, alpha, single) {
  const { dims: d, MAT, lens: { leg: L } } = C;
  const base = bentBase(C);
  const p0 = probe(C, C.P.SUPINE_KNEES_BENT);
  const S0 = p0('LeftArm').add(p0('RightArm')).multiplyScalar(0.5);
  const hipsMid = p0('LeftUpLeg').add(p0('RightUpLeg')).multiplyScalar(0.5);
  const T0 = hipsMid.clone().sub(S0);
  const J = [S0.x + T0.x, S0.y + MAT + T0.y * cs(alpha) + T0.z * sn(alpha), S0.z - T0.y * sn(alpha) + T0.z * cs(alpha)];
  const rot = [-90 - alpha, 0, 0];
  const hand = (n, s) => { const h = p0(n); return { ik: [h.x, h.y + MAT, h.z], pole: [s * 0.5, 0, -0.3], handWorld: [[0, 0, 1], [0, -1, 0]], grip: 0.05 }; };
  const spec = {
    ...base, ground: false, root: { pos: rootAt(C, J, rot), rot },
    armL: hand('LeftHand', 1), armR: hand('RightHand', -1),
    spine: [alpha * 0.55, 0, 0], head: [4 + alpha * 0.7, 0, 0],
  };
  // keep the shoulders planted on the mat: shift the pelvis so the shoulder midpoint stays where it was
  const q0 = probe(C, spec);
  const dS = S0.clone().add(new THREE.Vector3(0, MAT, 0)).sub(q0('LeftArm').add(q0('RightArm')).multiplyScalar(0.5));
  spec.root.pos = [spec.root.pos[0] + dS.x, spec.root.pos[1] + dS.y, spec.root.pos[2] + dS.z];
  if (single) {
    const q = probe(C, spec);
    const dir = q('LeftLeg').sub(q('LeftUpLeg')).normalize();
    const hip = q('RightUpLeg');
    const a = hip.clone().add(new THREE.Vector3(-dir.x, dir.y, dir.z).multiplyScalar(0.9985 * L));
    spec.legR = { ik: a.toArray(), pole: [-0.05, 0, 1], flat: false, footWorld: null, ankle: 10 };
  }
  return spec;
}

/** Lying on the right side, body along X (head -X), chest toward +Z, knees lightly bent as set by the caller. */
function sideBase(C) {
  const rot = [0, 90, 90]; // head toward +Z (screen-left in the side view), chest toward the +X camera
  return {
    root: { pos: [0, 0.3, 0], rot }, ground: true,
    spine: [0, 0, 0], head: [0, 0, -4],
    armR: { elev: 165, plane: 0, bend: 20, frame: 'parent', grip: 0.15 },
    armL: { elev: 55, plane: 20, bend: 80, frame: 'parent', grip: 0.2 },
  };
}

/** Step-up (left foot on the step), hands on hips. 5 s: up 2 s, top 0.5 s, down 2.5 s. */
function stepUp(C) {
  const { dims: d, lens: { leg: L } } = C;
  const H = 0.2, w = d.hipHalf + 0.045, zl = 0.2;
  const stepZ = 0.22;
  const jyFloor = d.ankleH + 0.99 * L;
  const pose = (J, rz, rLift, rSurf = 0) => {
    const spec = {
      ground: false, root: { pos: rootAt(C, J, [0, 0, 0]), rot: [0, 0, 0] }, head: [0, 0, 0], spine: [2, 0, 0],
      legL: foot(C, 1, { x: w, z: zl, surf: H }),
      legR: foot(C, -1, { x: -w, z: rz, y: rLift, surf: rSurf, pitch: rLift > 0.02 ? 15 : 0, pole: [-0.1, 0, 1] }),
      ...hipHands(C, J),
    };
    return spec;
  };
  const start = pose([0.03, jyFloor, zl * 0.45], 0.0, 0);
  const top = pose([0.0, standJ(C, w, H), zl], zl, 0, H);
  return {
    duration: 5, view: 'side', life: { sway: 0, swayRoll: 0 },
    props: { step: { pos: [0, 0, stepZ], height: H } },
    keys: [
      { t: 0.0, pose: start, ease: 'inOut' },
      { t: 0.12, pose: pose([0.03, jyFloor + 0.03, zl * 0.55], 0.04, 0.22), ease: 'inOut' },
      { t: 0.26, pose: pose([0.02, mix(jyFloor, standJ(C, w, H), 0.6), zl * 0.9], zl * 0.9, 0.3), ease: 'inOut' },
      { t: 0.4, pose: top, ease: 'hold' },
      { t: 0.5, pose: top, ease: 'inOut' },
      { t: 0.62, pose: pose([0.02, mix(jyFloor, standJ(C, w, H), 0.7), zl * 0.9], zl * 0.7, 0.33), ease: 'inOut' },
      { t: 0.8, pose: pose([0.03, jyFloor + 0.05, zl * 0.55], 0.03, 0.14), ease: 'inOut' },
      { t: 0.95, pose: start, ease: 'hold' },
    ],
  };
}

/** Lateral step-down: left leg on a low step, right leg hangs beside it and taps the floor. */
function lateralStepDown(C) {
  const { dims: d, lens: { leg: L } } = C;
  const H = 0.15, w = d.hipHalf + 0.045;
  const jyTop = H + d.ankleH + 0.994 * L - 0.0;
  const jyBot = H + d.ankleH + (0.994 * L - H) + 0.005; // right sole just touches the floor
  const jx = 0.045;
  const at = (jy, trunk = 0) => {
    const J = [jx, jy, 0];
    const rot = [trunk, 0, 0];
    return {
      ground: false, root: { pos: rootAt(C, J, rot), rot }, head: [-trunk * 0.5, 0, 0], spine: [trunk * 0.5, 0, 0],
      legL: foot(C, 1, { x: w, z: 0, surf: H, pole: [0.05, 0, 1] }),
      legR: { ik: null, elev: 0, plane: 90, bend: 1, flat: true },
      ...hipHands(C, J),
    };
  };
  return {
    duration: 6, view: 'front', life: { sway: 0, swayRoll: 0 },
    // step is 0.68 m wide: centre it under the working (left) foot with margin; the free right foot hangs off its edge
    props: { step: { pos: [0.27, 0, 0], height: H } },
    keys: [
      { t: 0.0, pose: at(jyTop), ease: 'inOut' },
      { t: 0.25, pose: at(mix(jyTop, jyBot, 0.55), 8), ease: 'inOut' },
      { t: 0.5, pose: at(jyBot, 14), ease: 'inOut' },
      { t: 0.667, pose: at(jyBot, 14), ease: 'inOut' },
      { t: 0.83, pose: at(mix(jyTop, jyBot, 0.5), 8), ease: 'inOut' },
    ],
  };
}
