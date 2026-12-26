// Animations for src/data/exercises/other.js — see src/anim/index.js for the format.
import * as THREE from 'three';
import { normalizePose } from '../rig/pose.js';
import { bakeKeys, flight, flowTrack, minJerk, mix, pulse, springContact } from './motion.js';

const DEG = Math.PI / 180;
const eulerQ = (d) => new THREE.Quaternion().setFromEuler(new THREE.Euler(d[0] * DEG, d[1] * DEG, d[2] * DEG, 'YXZ'));
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const arr = (v) => [v.x, v.y, v.z];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Hips bone position that puts the hip-joint midpoint at `joint` ([x,y,z]) for a root rotation (deg). */
function hipsFor(C, joint, rot) {
  return arr(V(joint).add(C.dims.rest.hipOffset.clone().applyQuaternion(eulerQ(rot))));
}

/** Solve a partial pose WITHOUT ground adjustment and return a bone-position getter (for deriving IK targets). */
function probe(C, partial, floorY = 0) {
  const P = normalizePose(partial, C.rig);
  P.ground = false; P.floorY = floorY;
  C.rig.solve(P);
  return (name) => C.rig.bonePos(name);
}

/** Ankle height (above floor) for the sole/toe of a flat foot rotated `heel` degrees, so toes just touch the floor. */
function ankleAt(C, heel) {
  const { rig, dims } = C;
  const y0 = 0.5;
  const P = normalizePose({
    root: { pos: hipsFor(C, [0, y0 + C.lens.leg * 0.99, 0], [0, 0, 0]), rot: [0, 0, 0] }, ground: false,
    legL: { ik: [dims.hipHalf, y0, 0], flat: true, heel },
    legR: { ik: [-dims.hipHalf, y0, 0], flat: true, heel },
  }, rig);
  rig.solve(P);
  return y0 - rig.lowestPoint();
}

const wrap = (t) => t - Math.floor(t);

export default {
  // ---------------------------------------------------------------- neck
  // Hold exercise: tilt over 5 s, hold ~17 s (gentle deepening), return in 2.5 s. Left side.
  'neck-side-stretch': (C) => {
    const { P, merge } = C;
    const base = merge(P.STAND, {
      arms: { elev: 8, plane: 88, bend: 8, grip: 0.2 },
    });
    const at = (tilt, extra = {}) => merge(base, {
      head: [0, tilt, 0],
      spine: [0, tilt * 0.06, 0],
      // opposite (right) shoulder is kept low, arm reaching down and slightly away
      armR: { elev: 6 + tilt * 0.14, plane: 95, bend: 4, shrug: -tilt * 0.07, grip: 0.15 },
      armL: { shrug: tilt * 0.02 },
      ...extra,
    });
    return {
      duration: 25,
      view: 'front',
      life: { sway: 0, swayRoll: 0, breath: 0.5, head: 0.15 },
      keys: [
        { t: 0.0, pose: at(0), ease: 'inOut' },
        { t: 0.2, pose: at(30), ease: 'inOut' },
        { t: 0.6, pose: at(36), ease: 'inOut' },
        { t: 0.9, pose: at(36), ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- chin tuck
  // 2 s tuck, 3 s hold, 2 s release. The rig has no head translation, so the retraction is a small
  // upper-back extension counter-rotated by the head (net head pitch ~0, head travels backwards).
  'chin-tuck': (C) => {
    const { P, merge } = C;
    const base = merge(P.STAND, { arms: { elev: 8, plane: 88, bend: 8, grip: 0.2 } });
    const tuck = merge(base, { head: [10, 0, 0], spine: [-10, 0, 0] });
    return {
      duration: 7,
      view: 'side',
      life: { sway: 0, swayRoll: 0, head: 0.1, breath: 0.4 },
      keys: [
        { t: 0.0, pose: base, ease: 'inOut' },
        { t: 0.286, pose: tuck, ease: 'hold' },
        { t: 0.714, pose: tuck, ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- wrist circles
  // 8 s loop: 4 s circles one way (2 circles), 4 s the other way.
  'wrist-circles': (C) => {
    const { P, merge } = C;
    const base = merge(P.STAND, {
      arms: { elev: 26, plane: 12, bend: 68, rot: 0, sup: 0, grip: 0.6, frame: 'parent' },
      spine: [0, 0, 0],
    });
    const N = 16, circles = 2;
    const keys = [];
    for (let h = 0; h < 2; h++) {
      const dir = h === 0 ? 1 : -1;
      for (let i = 0; i < N * circles; i++) {
        const th = dir * (i / N) * 2 * Math.PI;
        keys.push({
          t: (h * N * circles + i) / (2 * N * circles),
          ease: 'linear',
          pose: merge(base, { arms: { wflex: 34 * Math.cos(th), wdev: 24 * Math.sin(th) } }),
        });
      }
    }
    return { duration: 8, view: 'front', life: { sway: 0, swayRoll: 0, breath: 0.4 }, keys };
  },

  // ---------------------------------------------------------------- wrist flexor stretch (left arm)
  'wrist-flexor-stretch': (C) => {
    const { P, merge, dims } = C;
    const stand = merge(P.STAND, { spine: [0, 0, 0] });
    const leftArm = (wflex) => ({ elev: 86, plane: 6, bend: 2, rot: 0, sup: 88, wflex, wdev: 0, grip: 0.08, frame: 'world', handWorld: null, ik: null });
    const mk = (wflex, fingerPull) => {
      const base = merge(stand, { armL: leftArm(wflex) });
      // right (helping) hand sits on the pad side of the stretched fingers and pulls them down
      const g = probe(C, merge(base, { armR: { ik: [-0.2, 1, 0.2], handWorld: [[1, 0, 0], [0, 0, -1]] } }));
      const f = g('LeftHandMiddle2');
      const fwd = unit([1, -0.2, 0.25]);
      const contact = [f.x, f.y, f.z + 0.032];
      const wrist = [contact[0] - fwd[0] * 0.055, contact[1] - fwd[1] * 0.055, contact[2] - fwd[2] * 0.055];
      return merge(base, {
        armR: { ik: wrist, pole: [-0.4, -1, -0.1], handWorld: [fwd, [0, 0, -1]], grip: 0.12, frame: 'world', elev: 0, plane: 0, bend: 0, rot: 0 },
        head: [4, 0, 0],
      });
    };
    return {
      duration: 25,
      view: 'front',
      life: { sway: 0, swayRoll: 0, breath: 0.4, head: 0.15 },
      keys: [
        { t: 0.0, pose: mk(0), ease: 'inOut' },
        { t: 0.2, pose: mk(-62), ease: 'inOut' },
        { t: 0.6, pose: mk(-72), ease: 'inOut' },
        { t: 0.9, pose: mk(-72), ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- biceps curl
  // 2 s up, 1 s hold, 3 s down; elbows pinned at the sides; full supination at the top.
  'dumbbell-biceps-curl': (C) => {
    const { P, merge } = C;
    const arm = (bend, elev, sup, plane = 90) => ({ elev, plane, bend, sup, rot: 0, grip: 0.85, level: 1, frame: 'parent' });
    const pose = (bend, elev, sup, plane, spineLean = 0) => merge(P.STAND, {
      arms: arm(bend, elev, sup, plane),
      spine: [spineLean, 0, 0],
    });
    const bottom = pose(4, 4, 78, 90, 0);
    const mid = pose(75, 7, 88, 80, 0);
    const top = pose(148, 9, 96, 75, 0);
    return {
      duration: 6,
      view: 'front',
      props: { dumbbells: { L: true, R: true, kg: 6 } },
      life: { sway: 0, swayRoll: 0, breath: 0.5 },
      keys: [
        { t: 0.0, pose: bottom, ease: 'inOut' },
        { t: 0.17, pose: mid, ease: 'inOut' },
        { t: 0.333, pose: top, ease: 'hold' },
        { t: 0.5, pose: top, ease: 'inOut' },
        { t: 0.75, pose: mid, ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- overhead triceps extension
  // 3 s lower, 1 s hold, 2 s press. One dumbbell held horizontally with both hands, elbows up.
  'dumbbell-overhead-triceps-extension': (C) => {
    const { P, merge, dims, lens } = C;
    const stand = merge(P.STAND, { spine: [0, 0, 0] });
    const g = probe(C, stand);
    const sL = g('LeftArm'), sR = g('RightArm');
    const hx = 0.027;
    const mk = (kind) => {
      let L, R, poleL, poleR, head;
      const fwdUp = unit([0, 1, 0.12]);
      if (kind === 'top') {
        const y = sL.y + (lens.arm * 0.985), z = 0.0;
        L = [hx, y, z]; R = [-hx, y, z];
        poleL = [0.5, 0.2, -0.4]; poleR = [-0.5, 0.2, -0.4];
        head = [0, 0, 0];
      } else {
        const y = sL.y + 0.07, z = -0.15;
        L = [hx, y, z]; R = [-hx, y, z];
        poleL = [0.25, 1, 0.1]; poleR = [-0.25, 1, 0.1];
        head = [0, 0, 0];
      }
      const hw = kind === 'top' ? [fwdUp, [0, 0, 1]] : [unit([0, -0.5, -1]), [0, 0.3, 1]];
      return merge(stand, {
        head,
        armL: { ik: L, pole: poleL, handWorld: hw, grip: 0.85, frame: 'world' },
        armR: { ik: R, pole: poleR, handWorld: hw, grip: 0.85, frame: 'world' },
      });
    };
    const top = mk('top'), bottom = mk('bottom');
    return {
      duration: 6,
      view: 'side',
      props: { dumbbells: { L: true, kg: 8 } },
      life: { sway: 0, swayRoll: 0, breath: 0.4 },
      keys: [
        { t: 0.0, pose: top, ease: 'inOut' },
        { t: 0.5, pose: bottom, ease: 'hold' },
        { t: 0.667, pose: bottom, ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- kneeling hip flexor stretch (left knee down)
  'kneeling-hip-flexor-stretch': (C) => {
    const { P, merge, dims, lens, MAT } = C;
    const th = lens.thigh, sh = lens.shin;
    const hx = dims.hipHalf;
    const kneeY = MAT + 0.052;
    const ay = MAT + 0.068;
    const fa = MAT + dims.ankleH;
    // planted anchors from the starting posture (knee under hip, front shin vertical)
    const J0y = kneeY + th - 0.012;
    const kz0 = -th * Math.sin(4 * DEG);
    const az = kz0 - Math.sqrt(sh * sh - (kneeY - ay) ** 2);
    const fz = Math.sqrt(Math.max(th * th - (fa + sh - J0y) ** 2, 0.0004));
    const mk = (shift, ext, tilt) => {
      const Jy = kneeY + th * Math.cos(ext * DEG) - 0.012;
      const rot = [-tilt, 0, 0];
      const rootPos = hipsFor(C, [0, Jy, shift], rot);
      return {
        root: { pos: rootPos, rot },
        spine: [tilt * 0.9, 0, 0],
        head: [2, 0, 0],
        legL: { ik: [hx, ay, az], pole: [0.05, -0.5, 1], flat: false, footWorld: [158, 0, 0], toeFlat: false },
        legR: { ik: [-(hx + 0.015), fa, fz], pole: [-0.1, 0.1, 1], flat: true, footYaw: 6 },
        arms: { elev: 22, plane: 62, bend: 105, sup: 0, grip: 0.3, frame: 'parent' },
      };
    };
    const a = mk(0.0, 4, 0), b = mk(0.075, 14, 9);
    return {
      duration: 30,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.6 },
      keys: [
        { t: 0.0, pose: a, ease: 'inOut' },
        { t: 0.2, pose: b, ease: 'inOut' },
        { t: 0.9, pose: merge(b, { spine: [8.5, 0, 0] }), ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- seated forward fold
  'seated-forward-fold': (C) => {
    const { P, merge, dims, lens, MAT } = C;
    const hx = dims.hipHalf;
    const legs = { frame: 'world', elev: 89, plane: 4, bend: 5, rot: 0, flat: false, ankle: 0, footYaw: 0, heel: 0 };
    const mk = (pitch, spine, reach) => {
      const rot = [pitch, 0, 0];
      const J = [0, MAT + 0.1, -0.22];
      const base = {
        root: { pos: hipsFor(C, J, rot), rot },
        spine: [spine, 0, 0],
        head: [pitch > 30 ? -12 : 0, 0, 0],
        legs,
      };
      const g = probe(C, merge(base, { armL: { ik: [0.2, 1, 0], handWorld: [[0, 0, 1], [0, -1, 0]] }, armR: { ik: [-0.2, 1, 0], handWorld: [[0, 0, 1], [0, -1, 0]] } }), MAT);
      const hand = (S) => {
        const k = g(S + 'Leg'), a = g(S + 'Foot');
        const rest = [(S === 'Left' ? 1 : -1) * (hx + 0.17), MAT + 0.03, J[2] + 0.05];
        const sh = [k.x * 0.55 + a.x * 0.45, k.y + 0.075, k.z * 0.55 + a.z * 0.45];
        return rest.map((r, i) => r + (sh[i] - r) * reach);
      };
      const s = (S) => (S === 'Left' ? 1 : -1);
      return merge(base, {
        armL: { ik: hand('Left'), pole: [0.8, 0.3, -0.5], handWorld: [[0, 0, 1], [0, -1, 0]], grip: 0.05, frame: 'world' },
        armR: { ik: hand('Right'), pole: [-0.8, 0.3, -0.5], handWorld: [[0, 0, 1], [0, -1, 0]], grip: 0.05, frame: 'world' },
      });
    };
    return {
      duration: 30,
      view: 'side',
      props: { mat: true },
      life: { sway: 0, swayRoll: 0, breath: 0.6 },
      keys: [
        { t: 0.0, pose: mk(2, 0, 0), ease: 'inOut' },
        { t: 0.2, pose: mk(50, 8, 1), ease: 'inOut' },
        { t: 0.9, pose: mk(56, 10, 1), ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- jumping jacks
  // Two hops per 1.1 s cycle: landing with the feet together at 0, landing wide at 0.5. The hips follow real physics:
  // free fall in the air, a spring on the ground. The arms swing like pendulums and trail the legs slightly.
  'jumping-jacks': (C) => {
    const { dims, lens } = C;
    const hx = dims.hipHalf, L = lens.leg;
    const duration = 1.1, half = duration / 2, AIR = 0.215, GROUND = half - AIR;
    const HEELS = [0, 6, 12, 18, 24, 30, 36, 42, 48];
    const ankles = HEELS.map((h) => ankleAt(C, h));
    const ank = (h) => { const i = Math.min(HEELS.length - 2, Math.floor(h / 6)); return mix(ankles[i], ankles[i + 1], h / 6 - i); };
    const heelFor = (y) => { let lo = 0, hi = 48; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (ank(m) < y) lo = m; else hi = m; } return hi; };
    const width = [hx + 0.02, hx + 0.22]; // ankle x: together, wide
    const drop = (w, len) => Math.sqrt(len * len - (w - hx) ** 2); // hip joint above the ankle
    const LAND = { heel: 20, len: 0.982 * L }, PUSH = { heel: 36, len: 0.994 * L };
    const land = width.map((w) => ank(LAND.heel) + drop(w, LAND.len));
    const push = width.map((w) => ank(PUSH.heel) + drop(w, PUSH.len));
    const air = [flight(push[0], land[1], AIR), flight(push[1], land[0], AIR)]; // opening, closing
    const ground = [
      springContact(land[0], push[0], GROUND, air[1].vLanding, air[0].vTakeoff),
      springContact(land[1], push[1], GROUND, air[0].vLanding, air[1].vTakeoff),
    ];
    const heelTrack = flowTrack([[0, LAND.heel], [0.32, 3], [0.58, 3], [1, PUSH.heel]]);
    const poseAt = (u) => {
      const h = u < 0.5 ? 0 : 1, t = (u - h * 0.5) * duration, onGround = t < GROUND;
      const s = onGround ? t / GROUND : (t - GROUND) / AIR;
      let jy, w, ay, heel, soft = 0;
      if (onGround) {
        w = width[h];
        jy = ground[h](t);
        ay = Math.max(ank(heelTrack(s)), jy - drop(w, PUSH.len)); // heels rise when the legs run out of length
        heel = heelFor(ay);
        soft = Math.sin(Math.PI * s) ** 2;
      } else {
        w = mix(width[h], width[1 - h], minJerk(s));
        jy = air[h].at(t - GROUND);
        ay = jy - drop(w, mix(PUSH.len, LAND.len, s) - 0.012 * L * pulse(s));
        heel = mix(PUSH.heel, LAND.heel, minJerk(s)) + 8 * pulse(s);
      }
      const open = (w - width[0]) / (width[1] - width[0]);
      // arms: one smooth swing up and down per cycle, bottoming out just after the landing
      const ph = 2 * Math.PI * (u - 0.045), up = 0.5 - 0.5 * Math.cos(ph), speed = Math.sin(ph);
      const rot = [1 + soft * 5, 1.2 * Math.sin(2 * Math.PI * u), 0];
      return {
        root: { pos: hipsFor(C, [0, jy, -0.012 * soft], rot), rot },
        ground: false,
        spine: [1 + soft * 6, 0, -1.5 * Math.sin(2 * Math.PI * u)],
        head: [-1 - soft * 7, 0, 0],
        legL: { ik: [w, ay, 0], pole: [0.15 + open * 0.3, 0, 1], flat: true, heel, footYaw: 8 + open * 14 },
        legR: { ik: [-w, ay, 0], pole: [-0.15 - open * 0.3, 0, 1], flat: true, heel, footYaw: 8 + open * 14 },
        // the elbows lead and the hands trail while the arms are fast
        arms: { elev: 9 + 152 * up, plane: 86 - 6 * up, bend: 9 + 15 * speed * speed, wflex: -13 * speed, rot: 0, grip: 0.18, frame: 'parent', shrug: -2.5 * soft },
      };
    };
    return {
      duration, view: 'front', life: { sway: 0, swayRoll: 0, breath: 0.3, head: 0.2, shrug: 0.2 },
      keys: bakeKeys(duration, poseAt, 60),
    };
  },

  // ---------------------------------------------------------------- jump rope
  'jump-rope': (C) => {
    const { P, merge, dims, lens } = C;
    const hx = dims.hipHalf;
    const L = lens.leg * 0.994;
    const ankleCache = {};
    const ank = (h) => (ankleCache[h] ??= ankleAt(C, h));
    // th: rope phase (rad) for the wrist circles
    const mk = ({ flex, hop, heel, th }) => {
      const w = hx + 0.012;
      const ay = ank(heel) + hop;
      const dist = L * (1 - 0.07 * flex);
      const jy = ay + Math.sqrt(dist * dist - (w - hx) ** 2);
      const rot = [flex * 2, 0, 0];
      return {
        root: { pos: hipsFor(C, [0, jy, 0], rot), rot },
        ground: false,
        spine: [flex * 2, 0, 0],
        head: [-2, 0, 0],
        legL: { ik: [w, ay, 0], pole: [0.12, 0, 1], flat: true, heel, footYaw: 6 },
        legR: { ik: [-w, ay, 0], pole: [-0.12, 0, 1], flat: true, heel, footYaw: 6 },
        arms: { elev: 14, plane: 74, bend: 84, rot: 0, sup: 20, grip: 0.9, frame: 'parent', wflex: 12 * Math.cos(th), wdev: 12 * Math.sin(th) },
      };
    };
    const TAU = Math.PI * 2;
    return {
      duration: 0.6,
      view: 'front',
      props: { band: { from: 'handL', via: [0, 0.02, -0.14], to: 'handR', restLength: 3.2, color: '#d8d2c4' } },
      life: { sway: 0, swayRoll: 0, breath: 0.2, head: 0.1, shrug: 0.1 },
      keys: [
        { t: 0.0, pose: mk({ flex: 0.2, hop: 0, heel: 18, th: 0 }), ease: 'out' },
        { t: 0.1, pose: mk({ flex: 0.55, hop: 0, heel: 4, th: 0.1 * TAU }), ease: 'inOut' },
        { t: 0.27, pose: mk({ flex: 0.05, hop: 0, heel: 30, th: 0.27 * TAU }), ease: 'in' },
        { t: 0.5, pose: mk({ flex: 0, hop: 0.045, heel: 40, th: 0.5 * TAU }), ease: 'inOut' },
        { t: 0.8, pose: mk({ flex: 0.05, hop: 0.012, heel: 34, th: 0.8 * TAU }), ease: 'out' },
      ],
    };
  },

  // ---------------------------------------------------------------- hip circles
  // 12 s loop: 6 s one direction, 6 s the other (3 circles each, view from above).
  'hip-circles': (C) => {
    const { P, merge, dims, lens } = C;
    const hx = dims.hipHalf;
    const Lleg = lens.leg * 0.994;
    const w = hx + 0.06;
    const jy = dims.ankleH + Math.sqrt((Lleg * 0.955) ** 2 - (w - hx) ** 2);
    const R = 0.055;
    const mkRaw = (th, spineAdj) => {
      const rot = [6 * Math.cos(th), 0, -4.5 * Math.sin(th)];
      const J = [R * Math.sin(th), jy, R * Math.cos(th)];
      return {
        root: { pos: hipsFor(C, J, rot), rot },
        spine: [spineAdj[0], spineAdj[1], 0],
        head: [0, 0, 0],
        legL: { ik: [w, dims.ankleH, 0], pole: [0.2, 0, 1], flat: true, footYaw: 10 },
        legR: { ik: [-w, dims.ankleH, 0], pole: [-0.2, 0, 1], flat: true, footYaw: 10 },
        _J: J,
      };
    };
    // keep the shoulders over the feet: solve the spine bend that cancels the neck's displacement
    const neckAt = (pose) => { const { _J, ...pp } = pose; const g = probe(C, pp); const n = g('Neck'); return [n.x, n.z]; };
    const ref = neckAt({ ...mkRaw(0, [0, 0]), root: { pos: hipsFor(C, [0, jy, 0], [0, 0, 0]), rot: [0, 0, 0] } });
    const d = 1;
    const mk = (th) => {
      let adj = [0, 0];
      for (let it = 0; it < 4; it++) {
        const cur = neckAt(mkRaw(th, adj));
        const dx = ref[0] - cur[0], dz = ref[1] - cur[1];
        const bx = neckAt(mkRaw(th, [adj[0], adj[1] + d])), bz = neckAt(mkRaw(th, [adj[0] + d, adj[1]]));
        const kx = (bx[0] - cur[0]) / d, kz = (bz[1] - cur[1]) / d;
        if (Math.abs(kx) > 1e-5) adj[1] += dx / kx;
        if (Math.abs(kz) > 1e-5) adj[0] += dz / kz;
      }
      const p = mkRaw(th, adj);
      const J = p._J; delete p._J;
      // hands rest on the hips (they travel with the pelvis)
      const hand = (s) => [s * (hx + 0.125), J[1] + 0.07, J[2] - 0.01];
      return merge(p, {
        armL: { ik: hand(1), pole: [0.9, 0, -0.7], handWorld: [unit([0.2, -0.45, 1]), [-1, -0.1, 0]], grip: 0.35, frame: 'world' },
        armR: { ik: hand(-1), pole: [-0.9, 0, -0.7], handWorld: [unit([-0.2, -0.45, 1]), [1, -0.1, 0]], grip: 0.35, frame: 'world' },
      });
    };
    const N = 16, circles = 3;
    const keys = [];
    for (let h = 0; h < 2; h++) {
      const dir = h === 0 ? 1 : -1;
      for (let i = 0; i < N * circles; i++) {
        keys.push({ t: (h * N * circles + i) / (2 * N * circles), ease: 'linear', pose: mk(dir * (i / N) * TAU2) });
      }
    }
    return { duration: 12, view: 'top', life: { sway: 0, swayRoll: 0, breath: 0.3 }, keys };
  },
};
const TAU2 = Math.PI * 2;
