// Animations for src/data/exercises/shoulders.js — see src/anim/index.js for the format.
import * as THREE from 'three';
import { normalizePose } from '../rig/pose.js';
import { bakeKeys, clamp01, minJerk, pulse, settle } from './motion.js';

const DEG = Math.PI / 180;
const eulerQ = (d) => new THREE.Quaternion().setFromEuler(new THREE.Euler(d[0] * DEG, d[1] * DEG, d[2] * DEG, 'YXZ'));
const arr = (v) => [v.x, v.y, v.z];
const lerp = (a, b, t) => a + (b - a) * t;

/** World position of a bone after solving `spec` (used to derive IK targets from the body). */
function boneAt(C, spec, name) {
  C.rig.solve(normalizePose(spec, C.rig));
  return C.rig.bonePos(name).clone();
}
/** Upper-arm joints of the standing avatar. */
function shoulders(C) {
  return { L: boneAt(C, C.P.STAND, 'LeftArm'), R: boneAt(C, C.P.STAND, 'RightArm') };
}

/** World-space skinned vertices of the current pose whose dominant bone name matches `re`. */
function eachVertex(rig, re, visit) {
  const v = new THREE.Vector3();
  for (const m of rig.meshes) {
    const { position, skinIndex, skinWeight } = m.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let k = 0;
      for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j;
      if (!re.test(m.skeleton.bones[skinIndex.getComponent(i, k)].name)) continue;
      m.getVertexPosition(i, v);
      visit(v.applyMatrix4(m.matrixWorld));
    }
  }
}
/** Lowest matching vertex after solving `spec` without grounding. */
function lowestOf(C, spec, re) {
  C.rig.solve({ ...normalizePose(spec, C.rig), ground: false });
  let min = Infinity;
  eachVertex(C.rig, re, (v) => { if (v.y < min) min = v.y; });
  return min;
}
/** x in [lo, hi] where the monotonic f(x) crosses 0 (the nearer end if it never does). */
function bisect(f, lo, hi) {
  const rising = f(hi) > f(lo);
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if ((f(m) > 0) === rising) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

// ---- prone / plank helpers (same technique as pose.js presets) -----------------------------
function rootPos(C, joint, rot) {
  return arr(joint.clone().add(C.dims.rest.hipOffset.clone().applyQuaternion(eulerQ(rot))));
}
/** Body pitch (deg above horizontal) that puts the shoulder midpoint at height sy. */
function solveTilt(C, jointOf, sy) {
  const off = C.dims.rest.shoulderMid.clone().sub(C.dims.rest.legMid);
  const f = (al) => jointOf(al).y + off.clone().applyQuaternion(eulerQ([90 - al, 0, 0])).y - sy;
  let lo = -25, hi = 60;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
function shoulderWorld(C, pos, rot, side) {
  const r = C.dims.rest;
  const sh = side === 'L' ? r.shoulderL : r.shoulderR;
  return sh.clone().sub(r.hips).applyQuaternion(eulerQ(rot)).add(new THREE.Vector3(pos[0], pos[1], pos[2]));
}

/**
 * Push-up family pose. `pivot` is the point (toes or knees) the straight body hinges about,
 * `len` the distance pivot→hip joint, `sy` the shoulder height, handZ the fixed palm position.
 */
function pushupPose(C, o) {
  const { pivot, len, sy, handY, handZ, handX, leg, pole, head } = o;
  const jointOf = (al) => pivot.clone().add(new THREE.Vector3(0, Math.sin(al * DEG), Math.cos(al * DEG)).multiplyScalar(len));
  const al = solveTilt(C, jointOf, sy);
  const rot = [90 - al, 0, 0];
  const pos = rootPos(C, jointOf(al), rot);
  // Flat open palm: fingers a touch up and the thumb side rolled clear, so the palm (not the thumb) takes the weight.
  const hand = (s) => ({
    handWorld: [[0, Math.sin(8 * DEG), Math.cos(8 * DEG)], [-s * Math.sin(20 * DEG), -Math.cos(20 * DEG), 0]],
    grip: 0, prot: 8,
  });
  return {
    pose: {
      root: { pos, rot },
      head,
      armL: { ik: [handX, handY, handZ], pole: [pole[0], pole[1], pole[2]], ...hand(1) },
      armR: { ik: [-handX, handY, handZ], pole: [-pole[0], pole[1], pole[2]], ...hand(-1) },
      ...structuredClone(leg), // each pose is shifted on its own below; shared ik arrays would be shifted twice
    },
    al, pos, rot,
  };
}

/** Constants for a plank (toes) or kneeling push-up on the mat. */
function pushupSetup(C, kneel) {
  const { dims: d, lens: ln, MAT } = C;
  const hx = d.hipHalf;
  const armLen = ln.arm;
  const tuck = [80, 0, 0];
  const toeVec = C.rig.limbs.Lleg.f0.clone().multiplyScalar(d.footLen).applyEuler(new THREE.Euler(tuck[0] * DEG, 0, 0, 'YXZ'));
  const ankleY = d.toeH - toeVec.y + MAT, ankleDz = -toeVec.z;
  const shTop = d.wristH + MAT + 0.99 * armLen + 0.012;
  const handX = d.shoulderHalf + 0.07;
  let kneeY = 0.07 * (d.hipsY / 1.03) + MAT;
  const limbs = (w, z) => ({
    legL: { ik: [w, ankleY, z], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
    legR: { ik: [-w, ankleY, z], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
  });
  const stance = () => (kneel
    ? { pivot: new THREE.Vector3(0, kneeY, 0), len: ln.thigh * 0.995, leg: limbs(hx + 0.02, -Math.sqrt(ln.shin ** 2 - (ankleY - kneeY) ** 2)) }
    : { pivot: new THREE.Vector3(0, ankleY, ankleDz), len: ln.leg * 0.995, leg: limbs(hx, ankleDz) });
  // palms go under the top-position shoulders, at the height where the hand rests on the same surface as the toes/knees
  let handY = d.wristH + MAT, sy = shTop, handZ = 0;
  const top = () => pushupPose(C, { ...stance(), sy, handY, handZ, handX, pole: [0.4, 0, -0.5], head: [-14, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const t = top();
    handZ = shoulderWorld(C, t.pos, t.rot, 'L').z;
    const { pose } = top();
    const toes = lowestOf(C, pose, /Foot|Toe/);
    const lift = toes - lowestOf(C, pose, /Hand/); // contact surface minus palm
    handY += lift;
    sy += lift;
    // the knees rest level with the toes; 8 mm spare because the thigh dips a little further as it tilts in the bottom pose
    if (kneel) kneeY -= lowestOf(C, pose, /(Left|Right)(Up)?Leg/) - toes - 0.008;
  }
  return { ...stance(), handX, handY, handZ, shTop: sy };
}

function pushup(C, kneel) {
  const S = pushupSetup(C, kneel);
  const mk = (sy, pole, head) => pushupPose(C, { ...S, sy, pole, head }).pose;
  const low = (pose) => { C.rig.solve({ ...normalizePose(pose, C.rig), ground: false }); return C.rig.lowestPoint(); };
  const top = mk(S.shTop, [0.4, 0, -0.5], [-14, 0, 0]);
  // Bottom: the chest/shorts volume (clothing differs per avatar) must not sink deeper than the contacts of the top
  // pose do, otherwise runtime grounding lifts the whole body by a varying amount and the planted hands/knees drift.
  const lowTop = low(top);
  let shBottom = lowTop + (kneel ? 0.225 : 0.2);
  if (low(mk(shBottom, [0.75, 0.1, -0.65], [-10, 0, 0])) < lowTop) {
    let lo = shBottom, hi = shBottom + 0.2;
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (low(mk(m, [0.75, 0.1, -0.65], [-10, 0, 0])) < lowTop) lo = m; else hi = m; }
    shBottom = hi;
  }
  const bottom = mk(shBottom, [0.75, 0.1, -0.65], [-10, 0, 0]);
  // Seat the whole motion on the mat (contact point = lowest mesh point of the top pose) so no runtime lift is needed.
  const dy = C.MAT - lowTop;
  for (const p of [top, bottom]) {
    p.root.pos[1] += dy;
    for (const k of ['armL', 'armR', 'legL', 'legR']) p[k].ik[1] += dy;
  }
  // Centre the floor contacts (fingertips, toes or knees) along the mat so the hands are not planted off its end.
  C.rig.solve({ ...normalizePose(top, C.rig), ground: false });
  let zMin = Infinity, zMax = -Infinity;
  eachVertex(C.rig, /./, (v) => {
    if (v.y < C.MAT + 0.03) { zMin = Math.min(zMin, v.z); zMax = Math.max(zMax, v.z); }
  });
  const dz = -(zMin + zMax) / 2;
  for (const p of [top, bottom]) {
    p.root.pos[2] += dz;
    for (const k of ['armL', 'armR', 'legL', 'legR']) p[k].ik[2] += dz;
  }
  return {
    duration: 5.0,
    view: 'side',
    life: { sway: 0, swayRoll: 0 },
    props: { mat: { width: 0.76 } }, // wide enough for palms placed just outside the shoulders, on every build
    keys: [
      { t: 0.0, pose: top, ease: 'inOut' },
      { t: 0.4, pose: bottom, ease: 'hold' },
      { t: 0.6, pose: bottom, ease: 'inOut' },
    ],
  };
}

/** Extra elevation (deg) that keeps a wrist cuff clear of the hip/thigh in the low position of a raise. */
const cuffGap = (C) => (C.cuff ? 3 : 0);

/**
 * Shared two-arm raise (lateral / front): both arms use the `low` and `high` arm settings, 2 s up, 1 s hold, 3 s down.
 * Standing, arms symmetric, relaxed head, no body sway.
 */
function raiseAnim(C, { low, high, props, spine, view = 'front' }) {
  const { P, merge } = C;
  const extra = { head: [0, 0, 0], ...(spine ? { spine } : {}) };
  const lo = merge(P.STAND, { arms: low, head: [0, 0, 0] });
  const hi = merge(P.STAND, { arms: high, ...extra });
  return {
    duration: 6, view, life: { sway: 0, swayRoll: 0 },
    ...(props ? { props } : {}),
    keys: [
      { t: 0, pose: lo, ease: 'inOut' },
      { t: 1 / 3, pose: hi, ease: 'hold' },
      { t: 0.5, pose: hi, ease: 'inOut' },
    ],
  };
}

export default {
  // 9 s cycle: three growing forward circles, then three shrinking backward circles.
  'arm-circles': (C) => {
    const { P, merge } = C;
    const base = merge(P.STAND, { head: [0, 0, 0] });
    const N = 16, circles = 6, M = N * circles;
    const radii = [7, 14, 22, 22, 14, 7];
    const keys = [];
    for (let c = 0; c < circles; c++) {
      const dir = c < 3 ? 1 : -1;
      for (let j = 0; j < N; j++) {
        const th = (j / N) * Math.PI * 2;
        const r = radii[c] + (radii[Math.min(c + 1, circles - 1)] - radii[c]) * (j / N) * (c === 2 || c === 5 ? 0 : 1);
        const elev = 90 + r * Math.cos(th);
        const plane = 88 - dir * r * Math.sin(th);
        keys.push({
          t: (c * N + j) / M,
          ease: 'linear',
          pose: merge(base, { arms: { elev, plane, bend: 6, grip: 0.2, shrug: -1.5 } }),
        });
      }
    }
    return { duration: 9, view: 'front', life: { sway: 0, swayRoll: 0 }, keys };
  },

  // 2 s squeeze, 2 s hold, 2 s release.
  'scapular-squeeze': (C) => {
    const { P, merge } = C;
    const rest = merge(P.STAND, { arms: { elev: 6, plane: 82, bend: 90, grip: 0.25, prot: 0 } });
    const squeezed = merge(P.STAND, {
      spine: [-3, 0, 0], head: [0, 0, 0],
      armL: { elev: 22, plane: 150, bend: 90, grip: 0.25, prot: -12, shrug: -3 },
      armR: { elev: 22, plane: 150, bend: 90, grip: 0.25, prot: -12, shrug: -3 },
    });
    return {
      duration: 6, view: 'front', life: { sway: 0, swayRoll: 0 },
      keys: [
        { t: 0, pose: rest, ease: 'inOut' },
        { t: 1 / 3, pose: squeezed, ease: 'hold' },
        { t: 2 / 3, pose: squeezed, ease: 'inOut' },
      ],
    };
  },

  // Band held between both hands at shoulder height: 2 s open, 1 s hold, 2 s return.
  'band-pull-apart': (C) => {
    const { P, merge, dims } = C;
    const start = merge(P.STAND, { arms: { elev: 90, plane: 4, bend: 4, grip: 0.8, prot: 0, shrug: -1 } });
    const end = merge(P.STAND, {
      spine: [-1, 0, 0],
      arms: { elev: 90, plane: 66, bend: 3, grip: 0.8, prot: -10, shrug: -1 },
    });
    return {
      duration: 5, view: 'front', life: { sway: 0, swayRoll: 0 },
      props: { band: { from: 'handL', to: 'handR', restLength: dims.shoulderHalf * 2 * 1.1 } },
      keys: [
        { t: 0, pose: start, ease: 'inOut' },
        { t: 0.4, pose: end, ease: 'hold' },
        { t: 0.6, pose: end, ease: 'inOut' },
      ],
    };
  },

  // Left arm, elbow pinned at the side, forearm rotating out: 2 s out, 1 s hold, 2 s back.
  'band-external-rotation': (C) => {
    const { P, merge } = C;
    const sh = shoulders(C);
    const elbowY = sh.L.y - C.lens.upperArm * 0.98;
    const arm = (rot) => ({ elev: 10, plane: 100, bend: 90, rot, grip: 0.8 });
    const start = merge(P.STAND, { armL: arm(-15), armR: { elev: 8, plane: 90, bend: 20, grip: 0.2 }, head: [0, 0, 0] });
    const end = merge(P.STAND, { armL: arm(45), armR: { elev: 8, plane: 90, bend: 20, grip: 0.2 }, head: [0, 0, 0] });
    return {
      duration: 5, view: 'top', life: { sway: 0, swayRoll: 0 },
      props: { anchor: { pos: [-0.9, elbowY, C.lens.upperArm + C.lens.foreArm * 0.6], yaw: Math.PI / 2 }, band: { from: 'handL', to: [-0.9, elbowY, C.lens.upperArm + C.lens.foreArm * 0.6], restLength: 0.55 } },
      keys: [
        { t: 0, pose: start, ease: 'inOut' },
        { t: 0.4, pose: end, ease: 'hold' },
        { t: 0.6, pose: end, ease: 'inOut' },
      ],
    };
  },

  // Standing press: dumbbells from shoulder rack to overhead.
  // The lift starts fast, slows through the hard middle and locks out; the lowered weights settle into the shoulders.
  'dumbbell-shoulder-press': (C) => {
    const { P, merge, lens } = C;
    const sh = shoulders(C);
    const ua = lens.upperArm, fa = lens.foreArm, duration = 5;
    const path = (side, s) => {
      const S = sh[side];
      // rack: elbow in front of and below the shoulder (slightly out), forearm vertical, wrist over the elbow
      const elbow = S.clone().add(new THREE.Vector3(s * 0.4, -0.88, 0.3).normalize().multiplyScalar(ua));
      const rack = [elbow.x + s * 0.02, elbow.y + fa * 0.97, elbow.z - 0.02];
      // mid-press: wrists stay just outside the shoulder line, clear of the face
      const mid = [S.x + s * 0.075, S.y + (ua + fa) * 0.55, S.z + 0.055];
      const top = [S.x + s * 0.03, S.y + (ua + fa) * 0.965, S.z + 0.01];
      const poles = [[s * 0.35, -1, 0.1], [s * 0.45, -1, -0.05], [s * 0.6, -0.3, -0.3]];
      const curve = (a, b, c, p) => a.map((v, i) => v * 2 * (p - 0.5) * (p - 1) + b[i] * 4 * p * (1 - p) + c[i] * 2 * p * (p - 0.5));
      return (p, dy) => {
        const ik = curve(rack, mid, top, p);
        ik[1] += dy;
        // fingers up, palm forward -> the dumbbell bar stays horizontal (along X) the whole press
        return { ik, pole: curve(poles[0], poles[1], poles[2], p), handWorld: [[0, 1, 0.12], [0, 0, 1]], grip: 0.85 };
      };
    };
    const left = path('L', 1), right = path('R', -1);
    // 0..1 height of the weights at time t (s): up 2 s, hold 1 s, down 1.75 s, settle
    const height = (t) => {
      if (t < 2) { const s = clamp01(t / 2); return minJerk(s) + 0.055 * Math.sin(2 * Math.PI * s) * Math.sin(Math.PI * s) ** 2; }
      return t < 3 ? 1 : 1 - minJerk((t - 3) / 1.75);
    };
    const settled = (t) => settle(t - 4.62, 0.014, 2.4, 9) * (1 - minJerk((t - 4.85) / 0.15));
    const lag = 0.035; // the weaker arm follows a moment later
    const poseAt = (u) => {
      const t = u * duration, p = height(t), q = height(Math.max(0, t - lag * pulse(u < 0.5 ? t / 2.1 : (t - 3) / 1.8)));
      const drive = pulse(t / 1.5), effort = pulse((t - 0.3) / 1.6), dip = settled(t);
      const stand = P.STAND.root.pos;
      return merge(P.STAND, {
        // the hips move back a little as the weights pass in front of the face, and the knees soften for the drive
        root: { pos: [stand[0], stand[1] - 0.006 * drive + dip * 0.35, stand[2] - 0.012 * p - 0.008 * effort] },
        ground: false,
        spine: [-1.5 * p - 2 * effort, 0.5 * (p - q) * 10, 0],
        head: [-2.5 * p - 3.5 * effort, 0, 0],
        armL: { ...left(p, dip), shrug: 3 * p + 1.5 * effort }, armR: { ...right(q, dip), shrug: 3 * q + 1.5 * effort },
      });
    };
    return {
      duration, view: 'front', life: { sway: 0, swayRoll: 0 },
      props: { dumbbells: { L: true, R: true, kg: 5 } },
      keys: bakeKeys(duration, poseAt, 30),
    };
  },

  // Raise 2 s, hold 1 s, lower 3 s.
  'dumbbell-lateral-raise': (C) => raiseAnim(C, {
    low: { elev: 7, plane: 84, bend: 14, grip: 0.85, level: 1, shrug: 0 },
    high: { elev: 88, plane: 78, bend: 14, rot: 10, grip: 0.85, level: 1, shrug: -2 },
    props: { dumbbells: { L: true, R: true, kg: 3 } },
  }),

  // Same movement as the dumbbell version with open, relaxed hands (wrist cuffs are worn, no dumbbells).
  // Raise 2 s, hold 1 s, lower 3 s. The cuff adds a little clearance at the hips in the low position.
  'lateral-raise': (C) => raiseAnim(C, {
    low: { elev: 8 + cuffGap(C), plane: 86, bend: 14, grip: 0.25, shrug: 0 },
    high: { elev: 88, plane: 80, bend: 12, grip: 0.25, shrug: -2 },
  }),

  // Arms rise in front to shoulder height, thumbs up, no lumbar arching: 2 s up, 1 s hold, 3 s down.
  'front-raise': (C) => raiseAnim(C, {
    low: { elev: 12 + cuffGap(C), plane: 22, bend: 10, grip: 0.25, shrug: 0 },
    high: { elev: 88, plane: 8, bend: 8, grip: 0.25, shrug: -2 },
    spine: [-1, 0, 0], view: 'side',
  }),

  // Lying on the right side, left (top) arm: elbow bent 90 deg on a towel beside the ribs, forearm rotating up.
  // 2 s up, 1 s hold, 2 s down. Small arc (about 55 deg of rotation).
  'side-lying-external-rotation': (C) => {
    const at = (rot) => ({
      root: { pos: [0, 0.3, 0], rot: [0, 90, 90] }, ground: true,
      spine: [0, 0, 0], head: [0, 0, -4],
      armR: { elev: 165, plane: 0, bend: 20, frame: 'parent', grip: 0.15 },
      armL: { elev: 24, plane: 90, bend: 90, rot, frame: 'parent', grip: 0.25, shrug: 0, prot: 0 },
    });
    return {
      duration: 5, view: 'side', life: { sway: 0, swayRoll: 0 }, props: { mat: true },
      keys: [
        { t: 0, pose: at(-12), ease: 'inOut' },
        { t: 0.4, pose: at(43), ease: 'hold' },
        { t: 0.6, pose: at(43), ease: 'inOut' },
      ],
    };
  },

  'push-up': (C) => pushup(C, false),
  'knee-push-up': (C) => pushup(C, true),

  // Hold: left arm across the chest, right hand pulling above the elbow.
  'cross-body-shoulder-stretch': (C) => {
    const { P, merge } = C;
    const mk = (plane, pull) => {
      const left = { elev: 82, plane, bend: 4, grip: 0.2, shrug: -1 };
      const probe = merge(P.STAND, { armL: left });
      const elbow = boneAt(C, probe, 'LeftForeArm');
      const shoulder = boneAt(C, probe, 'LeftArm');
      const target = elbow.clone().lerp(shoulder, 0.2).add(new THREE.Vector3(0, -0.01, 0.07));
      return merge(P.STAND, {
        armL: left,
        armR: { ik: arr(target), pole: [-0.3, -1, 0.2], grip: 0.3 },
        head: [0, pull * 8, 0],
      });
    };
    const rest = mk(60, 0);
    const held = mk(-58, 0);
    const deeper = mk(-66, 0);
    return {
      duration: 10, view: 'front', life: { sway: 0, swayRoll: 0 },
      keys: [
        { t: 0, pose: rest, ease: 'inOut' },
        { t: 0.2, pose: held, ease: 'inOut' },
        { t: 0.6, pose: deeper, ease: 'inOut' },
        { t: 0.85, pose: held, ease: 'inOut' },
      ],
    };
  },

  // Prone Y raise: 2 s up, 2 s hold, 2 s down. Forehead, chest, pelvis and thighs rest on the mat; only the arms lift.
  'prone-y-t-raise': (C) => {
    const { P, merge, MAT } = C;
    // `legs` is shins and feet only; UpLeg (buttocks, thighs) belongs to the pelvis contact
    const chest = /Spine[12]/, pelvis = /Hips|UpLeg/, legs = /(?<!Up)Leg|Foot|Toe/, headRe = /Head|Neck/, arms = /ForeArm|Hand/;
    const prone = P.PRONE.root.pos;
    let tilt = 0, flex = 0, head = 0, plane = 90;
    // body pitched `tilt` deg head-up, hips flexed `flex` deg (legs stay 5 deg apart), chest seated on the mat
    const build = () => {
      const leg = { elev: Math.hypot(flex, 5), plane: Math.atan2(5, flex) / DEG };
      const spec = merge(P.PRONE, {
        root: { pos: [...prone], rot: [90 - tilt, 0, 0] },
        head: [head, 0, 0],
        arms: { elev: 148, plane, bend: 4, rot: 60, grip: 0.1, prot: -6, shrug: -3 },
        legs: leg,
      });
      spec.root.pos[1] += MAT - lowestOf(C, spec, chest);
      return spec;
    };
    const gap = (re, target = MAT) => lowestOf(C, build(), re) - target;
    for (let i = 0; i < 2; i++) { // pelvis and legs interact slightly, two passes settle both
      tilt = bisect((x) => { tilt = x; return gap(pelvis); }, -5, 15);
      flex = bisect((x) => { flex = x; return gap(legs); }, -10, 20);
    }
    head = bisect((x) => { head = x; return gap(headRe); }, -30, 20);
    const armsAt = (height) => {
      plane = bisect((x) => { plane = x; return gap(arms, MAT + height); }, 20, 150);
      return build();
    };
    const down = armsAt(0.005);
    const up = armsAt(0.1);
    return {
      duration: 6, view: 'top', life: { sway: 0, swayRoll: 0 },
      props: { mat: true },
      keys: [
        { t: 0, pose: down, ease: 'inOut' },
        { t: 1 / 3, pose: up, ease: 'hold' },
        { t: 2 / 3, pose: up, ease: 'inOut' },
      ],
    };
  },
};
