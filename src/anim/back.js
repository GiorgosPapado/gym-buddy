// Animations for src/data/exercises/back.js — see src/anim/index.js for the format.
// Style reference: src/anim/knees.js. Everything is derived from C.dims / C.lens so it fits both avatars.
import * as THREE from 'three';
import { normalizePose } from '../rig/pose.js';
import { bridge } from './knees.js';

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// Local helpers (the shared engine is not touched; these are authoring utilities)
// ---------------------------------------------------------------------------

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const smoother = (x) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerpA = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
/** Raised-cosine wave: 1 at u = 0, 0 at u = 0.5 (period 1). */
const wave = (u) => 0.5 + 0.5 * Math.cos(2 * Math.PI * u);

/** Solve a (partial) spec once on the rig and return the normalized pose. */
function solved(C, spec, over = {}) {
  const P = normalizePose(spec, C.rig);
  Object.assign(P, over);
  C.rig.solve(P);
  return P;
}
const mid = (rig, a, b) => rig.bonePos(a).add(rig.bonePos(b)).multiplyScalar(0.5);
const hipJoint = (rig) => mid(rig, 'LeftUpLeg', 'RightUpLeg');
const shoulderJoint = (rig) => mid(rig, 'LeftArm', 'RightArm');

/** Move spec.root.pos so that pointFn(rig) lands on `target` (axes selected by `mask`). Returns a new spec. */
function place(C, spec, pointFn, target, mask = [1, 1, 1]) {
  const s = structuredClone(spec);
  s.root = { ...(s.root || {}), pos: [...((s.root && s.root.pos) || [0, C.dims.hipsY, 0])] };
  const t = Array.isArray(target) ? target : [target.x, target.y, target.z];
  for (let i = 0; i < 4; i++) {
    solved(C, s, { ground: false });
    const p = pointFn(C.rig);
    const q = [p.x, p.y, p.z];
    for (let k = 0; k < 3; k++) if (mask[k]) s.root.pos[k] += t[k] - q[k];
  }
  return s;
}

/** Upward pitch (deg, in the sagittal plane) of the head-top direction; 0 = pointing forward (+Z), 90 = straight up. */
function headTopPitch(rig) {
  const top = rig.bones.HeadTop_End ? rig.bonePos('HeadTop_End') : rig.bonePos('Head').multiplyScalar(2).sub(rig.bonePos('Neck'));
  const v = top.sub(rig.bonePos('Head'));
  return Math.atan2(v.y, v.z) / DEG;
}
/** Set spec.head[0] so the head-top points `pitch` deg above forward in the world (neck/head flexion absorbs the torso lean). */
const gazeOffset = new WeakMap();
function gaze(C, spec, pitch) {
  // the head-top bone is not exactly vertical on every avatar when standing upright: measure that offset once and remove it
  if (!gazeOffset.has(C.rig)) {
    solved(C, C.merge(C.P.STAND, { head: [0, 0, 0] }), { ground: false });
    gazeOffset.set(C.rig, headTopPitch(C.rig) - 90);
  }
  pitch += gazeOffset.get(C.rig);
  const s = structuredClone(spec);
  s.head = [0, 0, 0];
  solved(C, s, { ground: false });
  s.head = [headTopPitch(C.rig) - pitch, 0, 0];
  return s;
}

const bodyCache = new WeakMap();
const trunkCache = new WeakMap();
const sampleList = (rig, cache, exclude) => {
  let list = cache.get(rig);
  if (!list) {
    list = [];
    for (const [m, i] of rig.samples) {
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      let bi = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
      if (!exclude.test(m.skeleton.bones[bi].name)) list.push([m, i]);
    }
    cache.set(rig, list);
  }
  return list;
};
/** Lowest skinned vertex ignoring head/hair and hands (hair buns would otherwise hold a side-lying body off the mat). */
function lowestBody(rig) {
  return rig._lowestOf(sampleList(rig, bodyCache, /Head|Neck|Hand|Thumb|Index|Middle|Ring|Pinky/i));
}
/** Lowest vertex of the trunk and thighs only (no head, arms, shins, feet): the contact that must not sink into the mat. */
function lowestTrunk(rig) {
  return rig._lowestOf(sampleList(rig, trunkCache, /Head|Neck|Hand|Thumb|Index|Middle|Ring|Pinky|Arm|Foot|Toe|LeftLeg|RightLeg/i));
}

/** Bake the grounding shift into root.pos (so the runtime lift is ~0 and planted IK targets stay put). */
function settleY(C, spec, floor) {
  const s = structuredClone(spec);
  s.floorY = floor;
  const P = solved(C, s, { ground: true, floorY: floor });
  s.root.pos = [...s.root.pos];
  s.root.pos[1] = C.rig.bonePos('Hips').y;
  delete s.floorY;
  return s;
}

/** Shift a pose spec's root and every IK target up by dy (mat). */
function raise(spec, dy) {
  if (!dy) return structuredClone(spec);
  const s = structuredClone(spec);
  if (s.root && s.root.pos) s.root.pos[1] += dy;
  for (const k of ['armL', 'armR', 'legL', 'legR']) if (s[k] && s[k].ik) s[k].ik[1] += dy;
  return s;
}

/** Build looped keys from a continuous pose function f(u) sampled at the given phases (linear segments). */
function sampled(f, times, ease = 'linear') {
  return times.map((t) => ({ t, pose: f(t), ease }));
}
/** n evenly spaced phases in [a, b] (inclusive). */
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

const PALM = [[0, 0, 1], [0, -1, 0]]; // fingers forward, palm to the floor

// ---------------------------------------------------------------------------
// Quadruped family (cat-cow, bird-dog, child's pose)
// ---------------------------------------------------------------------------

/** Measured quadruped anchors: spec on the mat, shoulder mid, hand/knee/foot targets. */
function quadruped(C) {
  const fl = C.MAT;
  let base = raise(C.P.QUADRUPED, fl);
  solved(C, base, { ground: false });
  base = raise(base, fl - C.rig.lowestPoint()); // seat the rest pose exactly on the mat (no grounding lift at runtime)
  const P0 = solved(C, base, { ground: false });
  const sh = shoulderJoint(C.rig);
  const hip = hipJoint(C.rig);
  return { fl, base, rot0: base.root.rot[0], sh, hip, P0 };
}

// ---------------------------------------------------------------------------

const anims = {
  // Tempo 3 s inhale (cow) + 3 s exhale (cat); the loop starts in Cow. Segmental: pelvis leads, then spine, then head.
  'cat-cow': (C) => {
    const Q = quadruped(C);
    const pose = (u) => {
      // c = 1 -> cow (extension), c = 0 -> cat (flexion). Lags make the wave travel pelvis -> thorax -> head.
      const cp = wave(u), cs = wave(u - 0.035), ch = wave(u - 0.075);
      const spec = C.merge(Q.base, {
        root: { rot: [Q.rot0 + lerp(-11, 10, cp), 0, 0] },
        spine: [lerp(30, -17, cs), 0, 0],
        armL: { prot: lerp(13, 1, cs) },
        armR: { prot: lerp(13, 1, cs) },
      });
      // Gaze: cat = chin tucked (head-top points down/forward), cow = head lifted, looking forward.
      return gaze(C, place(C, spec, shoulderJoint, [Q.sh.x, Q.sh.y, Q.sh.z]), lerp(-62, 38, ch));
    };
    return {
      duration: 6.4,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.3, head: 0.3 },
      keys: sampled(pose, span(0, 1, 32).slice(0, 32)),
    };
  },
};

// ---------------------------------------------------------------------------
// More helpers
// ---------------------------------------------------------------------------
const arr3 = (v) => [v.x, v.y, v.z];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, k) => a.map((v) => v * k);
const eulerV = (v, rot) => v.clone().applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG, 'YXZ')));

/** Per-rep envelope: rise over the first third, hold, return over the last third (tempo 2-2-2). */
function rep222(r) {
  if (r < 1 / 3) return smooth(r * 3);
  if (r < 2 / 3) return 1;
  return 1 - smooth((r - 2 / 3) * 3);
}

/** Standing hinge pose: feet planted (IK), hips travel back with soft knees, torso held straight at `pitch` deg. */
function hingePose(C, { pitch, back, leg, spine = -4, gazePitch = 12, extra = {} }) {
  const d = C.dims, w = d.hipHalf + 0.045;
  const L = C.lens.leg * leg;
  const jy = d.ankleH + Math.sqrt(L * L - back * back - (w - d.hipHalf) ** 2);
  let spec = C.merge(C.P.STAND, { root: { rot: [pitch, 0, 0] }, spine: [spine, 0, 0], legL: { pole: [0.12, 0, 1] }, legR: { pole: [-0.12, 0, 1] } }, extra);
  spec = place(C, spec, hipJoint, [0, jy, -back]);
  return gaze(C, spec, 90 - pitch + gazePitch);
}
/** Arms hanging in the world frame, slightly abducted so the dumbbells clear the thighs. */
function hang(C, extra = {}) {
  const off = Math.asin(Math.min(0.5, (C.dims.hipHalf + 0.07 + 0.045 - C.dims.shoulderHalf) / C.lens.arm + 0.12));
  return { arms: { frame: 'world', elev: off / DEG, plane: 90, bend: 7, grip: 0.85, level: 1, ...extra } };
}

const anims2 = {
  // Tempo 2 s reach, 2 s hold, 2 s return per side; L arm + R leg then R arm + L leg (12 s cycle).
  'bird-dog': (C) => {
    const Q = quadruped(C);
    const R = C.lens.arm * 0.99, LL = C.lens.leg * 0.998;
    const rest = (k) => Q.base[k].ik;
    const arm = (side, e) => {
      const s = side === 'L' ? 1 : -1;
      const sh = [Q.sh.x + s * C.dims.shoulderHalf, Q.sh.y, Q.sh.z];
      const phi = e * 90 * DEG;
      const arc = addv(sh, scl([0, -Math.cos(phi), Math.sin(phi)], R));
      const arc0 = addv(sh, scl([0, -1, 0], R));
      const d0 = rest('arm' + side).map((v, i) => v - arc0[i]);
      const ik = addv(arc, scl(d0, 1 - e));
      return { ik, pole: [s * 0.4, 0.2, -0.3], handWorld: [[0, 0, 1], lerpA([0, -1, 0], [-s, 0, 0], e)], grip: lerp(0.05, 0.15, e), prot: lerp(4, 8, e) };
    };
    const leg = (side, e) => {
      const s = side === 'L' ? 1 : -1;
      const r0 = rest('leg' + side);
      const ext = [r0[0], Q.hip.y + 0.01, Q.hip.z - LL];
      return { ik: lerpA(r0, ext, smooth(e)), pole: [0, -1, 0], flat: false, footWorld: [lerp(80, 72, e), 0, 0], toeFlat: true };
    };
    const pose = (u) => {
      const first = u < 0.5, r = (u % 0.5) / 0.5, e = rep222(r);
      const eL = first ? e : 0, eR = first ? 0 : e;
      return C.merge(Q.base, { armL: arm('L', eL), armR: arm('R', eR), legL: leg('L', eR), legR: leg('R', eL) });
    };
    return {
      duration: 12,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.4 },
      keys: sampled(pose, span(0, 1, 72).slice(0, 72)),
    };
  },

  // Sit back on the heels, fold over the thighs, forehead down, arms long; slow breathing from the life layer.
  'childs-pose': (C) => {
    const Q = quadruped(C);
    const d = C.dims, fl = C.MAT;
    const make = (k) => {
      const ax = 0.045;
      const ankleY = fl + 0.075, ankleZ = Q.base.legL.ik[2];
      const kz = Math.min(1, k * 1.5), ky = k * k;
      const hipY = lerp(Q.hip.y, fl + 0.195, ky), hipZ = lerp(Q.hip.z, ankleZ + C.lens.shin - Math.sqrt(C.lens.thigh ** 2 - (0.195 - 0.07) ** 2), kz);
      let spec = C.merge(Q.base, {
        root: { rot: [lerp(Q.rot0, 72, k), 0, 0] }, spine: [lerp(0, 20, k), 0, 0],
        legL: { ik: lerpA(Q.base.legL.ik, [ax + 0.03, ankleY, ankleZ], k), pole: [lerp(0, 0.35, k), lerp(-1, 0, k), lerp(0, 1, k)], footWorld: [lerp(80, 172 - d.footPitch, k), 0, 0] },
        legR: { ik: lerpA(Q.base.legR.ik, [-ax - 0.03, ankleY, ankleZ], k), pole: [lerp(0, -0.35, k), lerp(-1, 0, k), lerp(0, 1, k)], footWorld: [lerp(80, 172 - d.footPitch, k), 0, 0] },
      });
      spec = place(C, spec, hipJoint, [0, hipY, hipZ]);
      solved(C, spec, { ground: false });
      const shs = [C.rig.bonePos('LeftArm'), C.rig.bonePos('RightArm')];
      const reach = C.lens.arm * 0.97;
      const hand = (sh, side) => {
        const dy = sh.y - (fl + d.wristH);
        const dz = Math.sqrt(Math.max(reach * reach - dy * dy, 0.01));
        return [sh.x, fl + d.wristH + 0.015, sh.z + dz];
      };
      spec.armL.ik = lerpA(Q.base.armL.ik, hand(shs[0]), k);
      spec.armR.ik = lerpA(Q.base.armR.ik, hand(shs[1]), k);
      // intermediate targets must stay within reach of the (possibly asymmetric) shoulders
      const clampReach = (ik, sh) => {
        const v = new THREE.Vector3(ik[0] - sh.x, ik[1] - sh.y, ik[2] - sh.z), r = C.lens.arm * 0.985;
        if (v.length() > r) v.setLength(r);
        return [sh.x + v.x, sh.y + v.y, sh.z + v.z];
      };
      spec.armL.ik = clampReach(spec.armL.ik, shs[0]);
      spec.armR.ik = clampReach(spec.armR.ik, shs[1]);
      spec.armL.pole = lerpA(Q.base.armL.pole, [0.3, 1, 0], k);
      spec.armR.pole = lerpA(Q.base.armR.pole, [-0.3, 1, 0], k);
      spec.head = [lerp(-12, 35, k), 0, 0];
      // seat on the mat using the real mesh (thigh/shorts volume differs per avatar), so runtime grounding never shifts the planted limbs
      solved(C, spec, { ground: false });
      return raise(spec, fl - C.rig.lowestPoint());
    };
    const N = 8; // dense keys: the seated height is solved per key from the mesh, so interpolation must stay close to it
    const down = Array.from({ length: N + 1 }, (_, i) => ({ u: i / N, pose: make(i / N) }));
    const keys = down.map(({ u, pose }) => ({ t: 0.2 * u, pose, ease: u === 1 ? 'hold' : 'linear' }));
    for (let i = N - 1; i >= 1; i--) keys.push({ t: 0.82 + 0.12 * (1 - down[i].u), pose: down[i].pose, ease: 'linear' });
    return {
      duration: 12,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 2.4, breathHz: 0.2, head: 0.2, shrug: 0.4 },
      keys: [...keys.slice(0, N + 1), { t: 0.82, pose: down[N].pose, ease: 'linear' }, ...keys.slice(N + 1)],
    };
  },

  // Prone: arms forward, lift arms/chest/legs a few cm, hold, lower (2-2-2).
  'superman': (C) => {
    const d = C.dims, fl = C.MAT;
    const R = C.lens.arm * 0.985;
    const mkRaw = (e, rootPos) => C.merge(C.P.PRONE, {
      head: [lerp(8, 20, e), 0, 0], arms: { grip: 0.1 },
      spine: [lerp(0, -20, e), 0, 0],
      legs: { rot: 0, elev: lerp(3, 11, e), plane: lerp(90, 150, e) },
    }, rootPos ? { root: { pos: rootPos } } : {});
    const rootPos = settleY(C, mkRaw(0), fl).root.pos;
    /** Keep the belly/pelvis exactly on the mat while the chest and legs lift (no runtime grounding shift). */
    const mkPose = (e) => {
      const sp = mkRaw(e, rootPos);
      solved(C, C.merge(sp, { arms: { elev: 180, plane: 0, bend: 0, ik: null } }), { ground: false }); // torso/legs only
      sp.root.pos = [...sp.root.pos];
      sp.root.pos[1] += fl - C.rig.lowestPoint();
      return sp;
    };
    const handsFor = (e) => {
      solved(C, mkPose(e), { ground: false });
      return [C.rig.bonePos('LeftArm'), C.rig.bonePos('RightArm')].map((sh) => {
        if (e === 0) { const dy = sh.y - (fl + d.wristH + 0.02); return [sh.x, fl + d.wristH + 0.02, sh.z + Math.sqrt(Math.max(R * R - dy * dy, 0.01))]; }
        return addv(arr3(sh), scl([0, Math.sin(0.1), Math.cos(0.1)], R));
      });
    };
    const h0 = handsFor(0), h1 = handsFor(1);
    const poseAt = (e) => {
      const sp = C.merge(mkPose(e), {
        armL: { ik: lerpA(h0[0], h1[0], e), pole: [0.5, 0.5, -0.5], handWorld: PALM, grip: 0.1 },
        armR: { ik: lerpA(h0[1], h1[1], e), pole: [-0.5, 0.5, -0.5], handWorld: PALM, grip: 0.1 },
      });
      // hands/fingers/clothing volume differ per avatar: seat the whole pose on the real lowest mesh point so no runtime lift moves the hands
      solved(C, sp, { ground: false });
      return raise(sp, fl - C.rig.lowestPoint());
    };
    const keys = [
      ...span(0, 1 / 3, 8).map((t) => ({ t, pose: poseAt(smooth(t * 3)), ease: 'linear' })),
      { t: 2 / 3, pose: poseAt(1), ease: 'linear' },
      ...span(2 / 3, 1, 8).slice(1, 8).map((t) => ({ t, pose: poseAt(1 - smooth((t - 2 / 3) * 3)), ease: 'linear' })),
    ];
    return { duration: 6, view: 'side', props: { mat: true }, life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.2 }, keys };
  },
};

// ---------------------------------------------------------------------------
// Supine, side-lying and standing hinge animations
// ---------------------------------------------------------------------------

/** Rest supine pose (feet flat, knees bent) seated on the mat, with hip joint / shoulder anchors. */
function supine(C) {
  const fl = C.MAT;
  let base = raise(C.P.SUPINE_KNEES_BENT, fl);
  solved(C, base, { ground: false });
  base = raise(base, fl - C.rig.lowestPoint());
  solved(C, base, { ground: false });
  const rig = C.rig;
  return {
    fl, base, hipL: rig.bonePos('LeftUpLeg'), hipR: rig.bonePos('RightUpLeg'), hip: hipJoint(rig),
    shL: rig.bonePos('LeftArm'), shR: rig.bonePos('RightArm'), sh: shoulderJoint(rig),
  };
}
const tiltEnv = (r, a, b, c) => (r < a ? smooth(r / a) : r < b ? 1 : 1 - smooth((r - b) / c));

const anims3 = {
  // Tempo 2 s tilt (exhale), 2 s hold, 2 s release. Posterior tilt flattens the lumbar curve against the mat.
  'pelvic-tilt': (C) => {
    const S = supine(C), fl = S.fl;
    const pose = (e) => {
      const D = lerp(6, -15, e); // + anterior (small natural arch), - posterior (flat back)
      let spec = C.merge(S.base, { root: { rot: [-90 + D, 0, 0] }, spine: [-D * 0.9, 0, 0] });
      spec = place(C, spec, hipJoint, arr3(S.hip), [1, 0, 1]);
      return settleY(C, spec, fl);
    };
    const times = span(0, 1, 36).slice(0, 36);
    return {
      duration: 6,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.5, head: 0.2 },
      keys: sampled((u) => pose(tiltEnv(u, 1 / 3, 2 / 3, 1 / 3)), times),
    };
  },

  // Alternating: one knee to the chest (hands clasped behind the thigh), hold, lower; other foot stays flat. 3-2-3 s per side.
  'knee-to-chest': (C) => {
    const S = supine(C), fl = S.fl, d = C.dims;
    const th = C.lens.thigh, sh = C.lens.shin;
    // Pull the knee toward the chest only as far as needed for the hands to reach the clasp behind the thigh
    // (long-torso avatars need a deeper pull); never less than the 52 deg default.
    const reachArm = C.lens.arm * 0.93;
    const claspDist = (a, H, shp) => {
      const t1 = Math.cos(a), t2 = -Math.sin(a), n1 = Math.sin(a), n2 = Math.cos(a);
      return Math.hypot(H.x - shp.x, H.y + th * 0.72 * t1 + 0.085 * n1 - shp.y, H.z + th * 0.72 * t2 + 0.085 * n2 - shp.z);
    };
    let aEndDeg = 52;
    const worstClasp = (a) => Math.max(...[S.hipL, S.hipR].flatMap((H) => [S.shL, S.shR].map((shp) => claspDist(a, H, shp))));
    while (aEndDeg < 85 && worstClasp(aEndDeg * DEG) > reachArm) aEndDeg += 1;
    const side = (s) => {
      const H = s > 0 ? S.hipL : S.hipR;
      const restAnkle = S.base[s > 0 ? 'legL' : 'legR'].ik;
      // knee in the sagittal plane through the hip; alpha = thigh angle from vertical toward the head
      const kneeRest = (() => { const P = solved(C, S.base, { ground: false }); return arr3(C.rig.bonePos(s > 0 ? 'LeftLeg' : 'RightLeg')); })();
      const aRest = Math.atan2(-(kneeRest[2] - H.z), kneeRest[1] - H.y);
      const aEnd = aEndDeg * DEG;
      // resting hand beside the hip, but never farther from the shoulder than the arm can reach (long-torso avatars)
      const shp = s > 0 ? S.shL : S.shR, hy = fl + d.wristH + 0.03, ddy = shp.y - hy;
      const restHand = [s * (d.hipHalf + 0.17), hy, Math.min(H.z + 0.04, shp.z + Math.sqrt(Math.max((C.lens.arm * 0.92) ** 2 - ddy * ddy - (s * (d.hipHalf + 0.17) - shp.x) ** 2, 1e-3)))];
      return (e) => {
        const a = lerp(aRest, aEnd, e);
        const t = [0, Math.cos(a), -Math.sin(a)];
        const K = [H.x, H.y + th * t[1] * 0.995, H.z + th * t[2] * 0.995];
        const shinDir = [0, lerp(-0.2, -0.4, e), lerp(0.98, 0.92, e)];
        const n = Math.hypot(...shinDir);
        const ankle = lerpA(restAnkle, [H.x, K[1] + sh * shinDir[1] / n * 0.99, K[2] + sh * shinDir[2] / n * 0.99], smooth(e));
        // pole: knee side of the hip-ankle axis
        const ax = [ankle[0] - H.x, ankle[1] - H.y, ankle[2] - H.z];
        const al = Math.hypot(...ax), au = ax.map((v) => v / al);
        const kv = [K[0] - H.x, K[1] - H.y, K[2] - H.z];
        const pr = kv[0] * au[0] + kv[1] * au[1] + kv[2] * au[2];
        let pole = [kv[0] - au[0] * pr, kv[1] - au[1] * pr, kv[2] - au[2] * pr];
        if (Math.hypot(...pole) < 1e-3) pole = [0, 1, 0];
        const leg = { ik: ankle, pole, flat: false, footWorld: [lerp(0, 35, e), 5 * s, 0], toeFlat: e < 0.5 };
        // hands clasp behind the thigh
        const nb = [0, Math.sin(a), Math.cos(a)];
        const clasp = (dx) => [H.x + dx, H.y + th * 0.72 * t[1] + 0.085 * nb[1], H.z + th * 0.72 * t[2] + 0.085 * nb[2]];
        return { leg, clasp, restHand, a };
      };
    };
    const L = side(1), Rr = side(-1);
    const pose = (u) => {
      const first = u < 0.5, r = (u % 0.5) / 0.5, e = tiltEnv(r, 3 / 8, 5 / 8, 3 / 8);
      const l = L(first ? e : 0), rr = Rr(first ? 0 : e);
      const lift = first ? l : rr, ee = e;
      // both hands go to the lifted thigh (clasp), otherwise rest beside the hips
      const handL = lerpA(l.restHand, lift.clasp(first ? 0.03 : 0.0), ee);
      const handR = lerpA(rr.restHand, lift.clasp(first ? -0.03 : -0.06), ee);
      const palmN = [0, -Math.sin(lift.a), -Math.cos(lift.a)];
      const hl = first ? lift.clasp(0.02) : lift.clasp(0.06), hr = first ? lift.clasp(-0.02) : lift.clasp(-0.02);
      // the straight rest->clasp path can leave the arm's reach on the way: clamp to the shoulder sphere
      const reach = (ik, shp) => {
        const v = new THREE.Vector3(ik[0] - shp.x, ik[1] - shp.y, ik[2] - shp.z), r = C.lens.arm * 0.95;
        if (v.length() > r) v.setLength(r);
        return [shp.x + v.x, shp.y + v.y, shp.z + v.z];
      };
      const sp = C.merge(S.base, {
        legL: l.leg, legR: rr.leg,
        armL: { ik: reach(lerpA(l.restHand, hl, ee), S.shL), pole: [1, lerp(0.2, 0.6, ee), 0], grip: lerp(0.1, 0.6, ee), handWorld: [lerpA([0, 0, 1], [-1, 0, 0], ee), lerpA([0, -1, 0], palmN, ee)] },
        armR: { ik: reach(lerpA(rr.restHand, hr, ee), S.shR), pole: [-1, lerp(0.2, 0.6, ee), 0], grip: lerp(0.1, 0.6, ee), handWorld: [lerpA([0, 0, 1], [1, 0, 0], ee), lerpA([0, -1, 0], palmN, ee)] },
      });
      // seat on the real lowest mesh point (clothing volume differs per avatar) so runtime grounding never shifts the planted limbs
      solved(C, sp, { ground: false });
      return raise(sp, fl - C.rig.lowestPoint());
    };
    return {
      duration: 16,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.5, head: 0.2 },
      keys: sampled(pose, span(0, 1, 64).slice(0, 64)),
    };
  },

  // Alternating: feet planted, knees fall slowly to one side (3 s), 1 s hold, back to centre; shoulders stay down.
  'lumbar-rotation': (C) => {
    const S = supine(C);
    const fall = (sgn, e) => {
      const phi = e * 52 * DEG;
      const pl = [sgn * Math.sin(phi), Math.cos(phi) * 0.9 + 0.1, 0];
      return C.merge(S.base, { legL: { pole: pl }, legR: { pole: pl },
        spine: [0, 0, 0], head: [4, 0, sgn * e * -3] });
    };
    const pose = (u) => {
      const first = u < 0.5, r = (u % 0.5) / 0.5;
      const e = tiltEnv(r, 3 / 7, 4 / 7, 3 / 7);
      return fall(first ? 1 : -1, e);
    };
    return {
      duration: 14,
      view: 'top',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.5, head: 0.2 },
      keys: sampled(pose, span(0, 1, 56).slice(0, 56)),
    };
  },

  // Side-lying, knees stacked at 90 deg: top arm opens like a book with chest rotation, head follows the hand.
  'thoracic-open-book': (C) => {
    const fl = C.MAT, d = C.dims;
    const R = C.lens.arm;
    // choose the orientation with the RIGHT side down (left arm opens), head toward -Z
    let rot = [0, 90, -90];
    {
      const s = solved(C, { root: { pos: [0, 0.3, 0], rot }, ground: true }, {});
      if (C.rig.bonePos('LeftArm').y < C.rig.bonePos('RightArm').y) rot = [0, -90, 90];
    }
    const f = eulerV(new THREE.Vector3(0, 0, 1), rot).toArray();
    const feet = eulerV(new THREE.Vector3(0, -1, 0), rot).toArray();
    const up = [0, 1, 0];
    const lowSide = 'R', upSide = 'L';
    const th = C.lens.thigh, sh = C.lens.shin;
    const bone = (n) => arr3(C.rig.bonePos(n));
    // spine-twist sign that rotates the chest open (top shoulder moves backwards, away from f)
    const trySign = (sg) => {
      const sp = { root: { pos: [0, 0.3, 0], rot }, spine: [0, 0, sg * 40], ground: true };
      solved(C, sp);
      const a = bone('LeftArm'), b = bone('RightArm');
      return (a[0] - b[0]) * f[0] + (a[1] - b[1]) * f[1] + (a[2] - b[2]) * f[2];
    };
    const sg = trySign(1) < trySign(-1) ? 1 : -1;
    const baseSpec = (twist) => ({ root: { pos: [0, 0.3, 0], rot }, spine: [0, 0, sg * twist], head: [6, 0, sg * twist * 0.55], arms: { grip: 0.25 }, legs: { flat: false } });
    const xOff = -f[0] * 0.12; // keep the stacked knees and reaching arms over the mat
    const b0 = C.merge(baseSpec(0), { root: { pos: [xOff, 0.3, 0] } });
    const neutralLimbs = { arms: { elev: 0, plane: 90, bend: 0, ik: null }, legs: { ik: null, elev: 0, bend: 0 } };
    // rest height: the lying trunk sits exactly on the mat; it stays there for the whole cycle (pelvis does not move in an open book)
    const restY = (() => {
      solved(C, C.merge(b0, neutralLimbs), { ground: false });
      return b0.root.pos[1] + fl - lowestBody(C.rig);
    })();
    const frame = (open) => {
      const ang = open * 168 * DEG; // arm arc
      const twist = open * 66;
      let spec = C.merge(baseSpec(twist), { root: { pos: b0.root.pos } });
      spec.root.pos = [b0.root.pos[0], restY, b0.root.pos[2]];
      spec.ground = false; // contact is managed here (the head/hair must not lift the body)
      // only raise the body if the rotating thorax would sink into the mat
      solved(C, C.merge(spec, neutralLimbs), { ground: false });
      spec.root.pos[1] += Math.max(0, fl - lowestTrunk(C.rig));
      solved(C, spec, { ground: false });
      const sU = bone('LeftArm'), sL = bone('RightArm');
      const hL = bone('LeftUpLeg'), hR = bone('RightUpLeg');
      const mk = (v, k, off = [0, 0, 0]) => [v[0] + k * f[0] + off[0], v[1] + k * f[1] + off[1], v[2] + k * f[2] + off[2]];
      const handLow = mk(sL, R * 0.62);
      handLow[1] = fl + 0.05; // lower hand rests flat on the mat
      const start = [handLow[0], handLow[1] + 0.07, handLow[2]];
      const arc = [0, 1, 2].map((i) => sU[i] + R * 0.97 * (Math.cos(ang) * f[i] + Math.sin(ang) * up[i]));
      const arm = lerpA(start, arc, smooth(ang / (30 * DEG)));
      const legIk = (hip) => [hip[0] + th * f[0] + sh * feet[0], hip[1] + th * f[1] + sh * feet[1], hip[2] + th * f[2] + sh * feet[2]];
      const lo = legIk(hR), hi = legIk(hL);
      lo[1] = fl + 0.06; // lower foot rests on the mat, upper foot stacks on it
      hi[1] = lo[1] + (hL[1] - hR[1]) * 0.75;
      spec = C.merge(spec, {
        armL: { ik: arm, pole: [f[0] * 0.2 + 0.2, 0.8, f[2] * 0.2 - 0.6], grip: 0.25 },
        armR: { ik: handLow, pole: [-0.3, 0.2, -0.6], handWorld: [f, [0, -1, 0]], grip: 0.25 },
        legL: { ik: hi, pole: f, flat: false, footYaw: 0 },
        legR: { ik: lo, pole: f, flat: false, footYaw: 0 },
      });
      return spec;
    };
    // IK targets for the legs and lower hand must not move: reuse rest-frame values for them.
    const rest = frame(0);
    const pose = (open) => {
      const p = frame(open);
      p.legL.ik = rest.legL.ik; p.legR.ik = rest.legR.ik; p.armR.ik = rest.armR.ik;
      return p;
    };
    // 3 s open, 2 s hold, 3 s return
    const times = span(0, 1, 48).slice(0, 48);
    return {
      duration: 8,
      view: 'top',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.5, head: 0.1 },
      keys: sampled((u) => pose(tiltEnv(u, 3 / 8, 5 / 8, 3 / 8)), times),
    };
  },

  // Hip hinge with dumbbells: hips travel back, straight spine, soft knees, weights close to the legs. 3-1-2 s.
  'dumbbell-romanian-deadlift': (C) => {
    const legLen = C.lens.leg;
    const pose = (e) => hingePose(C, { pitch: lerp(2, 60, e), back: legLen * 0.0045 * lerp(0, 60, e), leg: lerp(0.985, 0.955, e), extra: hang(C) });
    const env = (u) => (u < 0.5 ? smooth(u / 0.5) : u < 2 / 3 ? 1 : 1 - smooth((u - 2 / 3) / (1 / 3)));
    return {
      duration: 6,
      view: 'side',
      props: { dumbbells: { L: true, R: true, kg: 5 } },
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.2 },
      keys: sampled((u) => pose(env(u)), [...span(0, 0.5, 10), ...span(2 / 3, 1, 8).slice(0, 8)]),
    };
  },

  // Bodyweight hip hinge (arms crossed on the chest): 3-1-2 s.
  'bodyweight-hip-hinge': (C) => {
    const legLen = C.lens.leg;
    const pose = (e) => {
      const pitch = lerp(2, 48, e);
      const spec = hingePose(C, { pitch, back: legLen * 0.0045 * lerp(0, 48, e), leg: lerp(0.985, 0.96, e) });
      // arms crossed on the chest: hands IK'd to the opposite pec, expressed in the torso frame
      solved(C, spec, { ground: false });
      const sp = arr3(C.rig.bonePos('Spine2'));
      const rot = [pitch + spec.spine[0] * 0.3, 0, 0];
      const tgt = (x) => addv(sp, eulerV(new THREE.Vector3(x, 0.06, 0.115), rot).toArray());
      return C.merge(spec, {
        armL: { ik: tgt(-0.03), pole: [0.6, -0.4, -0.2], grip: 0.2 },
        armR: { ik: tgt(0.03), pole: [-0.6, -0.4, -0.2], grip: 0.2 },
      });
    };
    const env = (u) => (u < 0.5 ? smooth(u / 0.5) : u < 2 / 3 ? 1 : 1 - smooth((u - 2 / 3) / (1 / 3)));
    return {
      duration: 6,
      view: 'side',
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.2 },
      keys: sampled((u) => pose(env(u)), [...span(0, 0.5, 10), ...span(2 / 3, 1, 8).slice(0, 8)]),
    };
  },

  // Bent-over row: hinged ~45 deg, spine neutral; elbows drive back past the ribs, squeeze, lower. 2-1-2 s.
  'dumbbell-bent-over-row': (C) => {
    const legLen = C.lens.leg;
    const pose = (e) => hingePose(C, {
      pitch: 46, back: legLen * 0.0045 * 46, leg: 0.96,
      extra: { arms: { frame: 'world', elev: lerp(hang(C).arms.elev, 62, e), plane: lerp(90, 168, e), bend: lerp(7, 88, e), grip: 0.85, level: 1, prot: lerp(0, -9, e) } },
    });
    const env = (u) => (u < 0.4 ? smooth(u / 0.4) : u < 0.6 ? 1 : 1 - smooth((u - 0.6) / 0.4));
    return {
      duration: 5,
      view: 'side',
      props: { dumbbells: { L: true, R: true, kg: 5 } },
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.2 },
      keys: sampled((u) => pose(env(u)), [...span(0, 0.4, 8), ...span(0.6, 1, 8).slice(0, 8)]),
    };
  },

  // Standing band row toward a door anchor at chest height: elbows back, squeeze shoulder blades. 2-1-2 s.
  'band-row': (C) => {
    const legLen = C.lens.leg;
    const pose = (e) => hingePose(C, {
      pitch: 0, back: 0, leg: 0.985, gazePitch: 0,
      extra: { arms: { frame: 'world', elev: lerp(88, 48, e), plane: lerp(4, 168, e), bend: lerp(10, 118, e), grip: 0.8, prot: lerp(2, -9, e) }, spine: [lerp(0, -3, e), 0, 0] },
    });
    solved(C, pose(0), { ground: false });
    const shY = shoulderJoint(C.rig).y;
    const env = (u) => (u < 0.4 ? smooth(u / 0.4) : u < 0.6 ? 1 : 1 - smooth((u - 0.6) / 0.4));
    return {
      duration: 5,
      view: 'side',
      props: { anchor: { pos: [0, shY - 0.1, 1.7], yaw: Math.PI }, band: { from: [0, shY - 0.1, 1.69], to: ['handL', 'handR'], restLength: 1.1 } },
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.2 },
      keys: sampled((u) => pose(env(u)), [...span(0, 0.4, 8), ...span(0.6, 1, 8).slice(0, 8)]),
    };
  },
};

// ---------------------------------------------------------------------------
// Cuff exercises: standing hip extension (chair-supported) and glute-bridge march
// ---------------------------------------------------------------------------
const sn = (d) => Math.sin(d * DEG);
const cs = (d) => Math.cos(d * DEG);
/** Solve a (partial) spec and return a bone-position getter. */
function probe(C, spec) {
  C.rig.solve(normalizePose(spec, C.rig));
  return (n) => C.rig.bonePos(n);
}

/** Bridge at hip lift alpha (deg): the shared helper from knees.js (shoulders, feet and hands stay planted on the mat). */
const bridgeBase = (C, alpha) => bridge(C, alpha, false);

const anims4 = {
  // Left hip extension, standing, both hands on a chair back. Right leg is the stance leg (soft knee), pelvis level,
  // only the leg swings back (max 15 deg of hip extension relative to the trunk). Tempo 2-2-2 s.
  'standing-hip-extension': (C) => {
    const d = C.dims, arm = C.lens.arm;
    const MAX_EXT = 12; // MAX_EXT: hip extension relative to the trunk (physio limit 15)
    const mkBase = (pitch) => hingePose(C, { pitch, back: C.lens.leg * 0.0045 * pitch, leg: 0.985, gazePitch: 6 });
    // hand height and spacing come from the avatar: a bit below the shoulder (arm length) and just inside shoulder width
    solved(C, mkBase(0), { ground: false });
    const sh0 = C.rig.bonePos('LeftArm');
    const HAND_Y = sh0.y - 0.62 * arm, HAND_X = Math.abs(sh0.x) * 0.9;
    // smallest trunk lean at which both hands reach the chair-back rail with a (slightly) bent elbow
    let pitch = 0, handZ = 0.3;
    // (capped at 8 deg so the total hip extension stays within 15 deg; the chair back is low for tall avatars,
    // whose hands then rest slightly above the rail: the target is clamped to the arm's reach)
    for (pitch = 0; pitch <= 8; pitch += 1) {
      const b = mkBase(pitch);
      solved(C, b, { ground: false });
      const r = arm * 0.95;
      let need = 0, ok = true;
      for (const [n, s] of [['LeftArm', 1], ['RightArm', -1]]) {
        const sh = C.rig.bonePos(n);
        const dy = sh.y - HAND_Y, dx = s * HAND_X - sh.x;
        const q = r * r - dy * dy - dx * dx;
        if (q < 0.12 * 0.12) ok = false;
        need = Math.max(need, sh.z + Math.sqrt(Math.max(q, 0.12 * 0.12)));
      }
      handZ = need;
      if (ok) break;
    }
    pitch = Math.min(pitch, 8);
    const base = mkBase(pitch);
    solved(C, base, { ground: false });
    const shoulders = { 1: C.rig.bonePos('LeftArm'), '-1': C.rig.bonePos('RightArm') };
    const hipL = C.rig.bonePos('LeftUpLeg');
    const A0 = base.legL.ik;
    const v0 = [A0[0] - hipL.x, A0[1] - hipL.y, A0[2] - hipL.z];
    // the leg swings back by MAX_EXT relative to the trunk axis
    const ext = MAX_EXT + pitch; // world swing of the leg = relative extension + forward trunk lean
    const leg = (e) => {
      const a = ext * e, c = cs(a), s = sn(a);
      const ik = [hipL.x + v0[0], hipL.y + v0[1] * c - v0[2] * s, hipL.z + v0[1] * s + v0[2] * c];
      return { ik, pole: [0.12, 0, 1], flat: false, footWorld: [0, 8, 0], toeFlat: true };
    };
    const hand = (s) => {
      const sh = shoulders[s], T = new THREE.Vector3(s * HAND_X, HAND_Y, handZ), v = T.clone().sub(sh);
      if (v.length() > arm * 0.985) { v.setLength(arm * 0.985); T.copy(sh).add(v); }
      return { ik: T.toArray(), pole: [s * 0.6, -0.5, -0.2], handWorld: PALM, grip: 0.35 };
    };
    const pose = (e) => C.merge(base, { legL: leg(e), armL: hand(1), armR: hand(-1) });
    const chairScale = Math.min(1.6, Math.max(0.7, (Math.min(hand(1).ik[1], hand(-1).ik[1]) - 0.02) / 0.86)); // both ways: small and tall avatars
    const env = (u) => rep222(u);
    return {
      duration: 6,
      view: 'side',
      // chair back scaled so its rail top (0.86 m at scale 1) meets the hands, which end above HAND_Y on tall avatars
      props: { chair: { pos: [0, 0, handZ + 0.175 * chairScale], yaw: 0, scale: chairScale } },
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.1 },
      keys: sampled((u) => pose(env(u)), span(0, 1, 36).slice(0, 36)),
    };
  },

  // Bridge up (hips and shoulders level), then alternately march one knee to tabletop (hip ~90 deg, knee ~100 deg),
  // hold, lower it, other side; the pelvis does not drop or rotate. 0.8 s up, 2-1-2 s per side, 0.8 s down.
  'glute-bridge-march': (C) => {
    const ALPHA = 30, DUR = 11.6, th = C.lens.thigh, sh = C.lens.shin;
    const top = bridgeBase(C, ALPHA);
    const q = probe(C, top);
    const side = (s) => {
      const H = q(s > 0 ? 'LeftUpLeg' : 'RightUpLeg'), K0 = q(s > 0 ? 'LeftLeg' : 'RightLeg');
      const A0 = top[s > 0 ? 'legL' : 'legR'].ik;
      const aRest = Math.atan2(-(K0.z - H.z), K0.y - H.y) / DEG; // thigh angle from vertical toward the head
      const aEnd = 6;
      const dirRest = new THREE.Vector3(A0[0] - K0.x, A0[1] - K0.y, A0[2] - K0.z).normalize();
      return (e) => {
        const a = lerp(aRest, aEnd, smooth(e));
        const K = [H.x, H.y + th * 0.995 * cs(a), H.z - th * 0.995 * sn(a)];
        const dEnd = new THREE.Vector3(0, sn(aEnd) - 0.2, cs(aEnd)).normalize();
        const dir = dirRest.clone().lerp(dEnd, smooth(e)).normalize();
        const raw = [K[0] + dir.x * sh * 0.99, K[1] + dir.y * sh * 0.99, K[2] + dir.z * sh * 0.99];
        const raw0 = [H.x, H.y + th * 0.995 * cs(aRest), H.z - th * 0.995 * sn(aRest)].map((v, i) => v + [dirRest.x, dirRest.y, dirRest.z][i] * sh * 0.99);
        // blend out the start-offset so the foot leaves exactly from its planted spot
        const ik = raw.map((v, i) => v + (A0[i] - raw0[i]) * (1 - smooth(e)));
        const ax = [ik[0] - H.x, ik[1] - H.y, ik[2] - H.z], al = Math.hypot(...ax), au = ax.map((v) => v / al);
        const kv = [K[0] - H.x, K[1] - H.y, K[2] - H.z], pr = kv[0] * au[0] + kv[1] * au[1] + kv[2] * au[2];
        let pole = [kv[0] - au[0] * pr, kv[1] - au[1] * pr, kv[2] - au[2] * pr];
        if (Math.hypot(...pole) < 1e-3) pole = [0, 1, 0];
        pole[0] = s * 0.08;
        return { ik, pole, flat: false, footWorld: [lerp(0, 20, e), 5 * s, 0], toeFlat: e < 0.5 };
      };
    };
    const legL = side(1), legR = side(-1);
    const sec = (t) => t / DUR;
    const ramp = (t, a, b) => smooth((t - a) / (b - a));
    const lift = (t, t0) => (t < t0 + 2 ? ramp(t, t0, t0 + 2) : t < t0 + 3 ? 1 : 1 - ramp(t, t0 + 3, t0 + 5));
    const pose = (u) => {
      const t = u * DUR;
      const hips = t < 0.8 ? ramp(t, 0, 0.8) : t < 10.8 ? 1 : 1 - ramp(t, 10.8, 11.6);
      const spec = bridgeBase(C, ALPHA * hips);
      const eL = t >= 0.8 && t < 5.8 ? lift(t, 0.8) : 0, eR = t >= 5.8 && t < 10.8 ? lift(t, 5.8) : 0;
      // the planted-state feet keep the same IK mode (footWorld) as the marching feet
      spec.legL = eL > 0 || hips === 1 ? legL(eL) : { ...spec.legL, flat: false, footWorld: [0, 5, 0], toeFlat: true };
      spec.legR = eR > 0 || hips === 1 ? legR(eR) : { ...spec.legR, flat: false, footWorld: [0, -5, 0], toeFlat: true };
      return spec;
    };
    return {
      duration: DUR,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.1 },
      keys: sampled(pose, Array.from({ length: 116 }, (_, i) => i / 116)),
    };
  },
};
export default { ...anims, ...anims2, ...anims3, ...anims4 };
