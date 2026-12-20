// Animations for src/data/exercises/core.js — see src/anim/index.js for the format.
// Style template: src/anim/knees.js. Every IK target is derived from rig dims / limb lengths,
// and body-contact heights are settled with the solver itself so both avatars sit on the floor/mat.
import * as THREE from 'three';
import { normalizePose, lerpPose } from '../rig/pose.js';

const DEG = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const eulerQ = (d) => new THREE.Quaternion().setFromEuler(new THREE.Euler(d[0] * DEG, d[1] * DEG, d[2] * DEG, 'YXZ'));
const arr = (v) => [v.x, v.y, v.z];
// spine = [flexion(+fwd), side bend(+left), rotation(+left)]
const LIFE = { sway: 0, swayRoll: 0 };

/** Hands lightly behind the head, elbows wide (FK in the chest frame, so they follow the torso). */
const HANDS_BEHIND_HEAD = { elev: 112, plane: 82, rot: 85, bend: 150, frame: 'parent', grip: 0.2 };

export default {
  // ---------------------------------------------------------------- planks (holds)
  // Hold: one 4 s breathing cycle (matches the life layer's breath), micro bracing only.
  'forearm-plank': (C) => {
    const base = forearmPlank(C);
    const a = C.merge(base, { head: [-7, 0, 0], armL: { prot: 6 }, armR: { prot: 6 } });
    const b = C.merge(base, { head: [-5, 0, 0], spine: [-1.2, 0, 0], armL: { prot: 8 }, armR: { prot: 8 } });
    return {
      duration: 4,
      view: 'side',
      life: LIFE,
      props: { mat: true },
      keys: [
        { t: 0, pose: a, ease: 'inOut' },
        { t: 0.5, pose: b, ease: 'inOut' },
      ],
    };
  },

  'side-plank': (C) => {
    const base = sidePlank(C);
    const a = C.merge(base, { head: [0, 0, 0] });
    const b = C.merge(base, { head: [0, 0, 2], spine: [0, -1.5, 0] });
    return {
      duration: 4,
      view: 'threeQuarter',
      life: LIFE,
      props: { mat: true },
      keys: [
        { t: 0, pose: a, ease: 'inOut' },
        { t: 0.5, pose: b, ease: 'inOut' },
      ],
    };
  },

  // ---------------------------------------------------------------- supine work
  // 2 s lower, 1 s hold, 2 s return per side; L+R in one 10.4 s cycle.
  'dead-bug': (C) => {
    const { P, merge } = C;
    const rest = merge(P.SUPINE, {
      head: [3, 0, 0],
      armL: { elev: 90, plane: 0, bend: 4, grip: 0.2, sup: 0 }, armR: { elev: 90, plane: 0, bend: 4, grip: 0.2, sup: 0 },
      legL: { flat: false, elev: 92, plane: 0, bend: 92, ankle: 8, rot: 0 },
      legR: { flat: false, elev: 92, plane: 0, bend: 92, ankle: 8, rot: 0 },
    });
    // right arm overhead + left leg out (low, hovering), lumbar stays down.
    // With wrist cuffs the arm reach is shorter (less lever) so the low back does not lift.
    const ext = merge(rest, {
      armR: { elev: C.cuff ? 140 : 158, plane: 0, bend: 6 },
      legL: { elev: 24, bend: 4, ankle: 12 },
    });
    const extM = C.mirror(ext);
    const k = (t, pose, ease = 'inOut') => ({ t, pose, ease });
    return {
      duration: 10.4,
      view: 'side',
      life: LIFE,
      props: { mat: true },
      keys: [
        k(0, rest), k(2 / 10.4, ext, 'hold'), k(3 / 10.4, ext), k(5 / 10.4, rest, 'hold'),
        k(5.2 / 10.4, rest), k(7.2 / 10.4, extM, 'hold'), k(8.2 / 10.4, extM), k(10.2 / 10.4, rest, 'hold'),
      ],
    };
  },

  // Supine heel tap: knees held at 90 degrees (short lever, no knee extension), one heel lowers to tap the mat
  // by hip extension only, then returns to tabletop. 2 s lower, 1 s hold (tap), 2 s return per side; L+R in 10.4 s.
  'supine-heel-tap': (C) => {
    const { merge } = C;
    const rest = merge(supineTabletop(C), {
      arms: { elev: 14, plane: 90, bend: 4, sup: 70, grip: 0.1 },
      legL: { bend: 90 }, legR: { bend: 90 },
    });
    const hipZ = probe(C, rest, C.MAT)('LeftUpLeg').z;
    // hip angle at which the heel just touches the mat (knee stays at 90)
    const heelLow = (elev) => {
      const s = merge(rest, { legL: { elev } });
      probe(C, s, C.MAT);
      return lowIn(C, (v) => v.x > 0.02 && v.z > hipZ + 0.2) - (C.MAT + 0.004);
    };
    const elev = bisect(heelLow, 15, 90);
    const tapL = merge(rest, { legL: { elev } });
    const tapR = C.mirror(tapL);
    const k = (t, pose, ease = 'inOut') => ({ t, pose, ease });
    return {
      duration: 10.4,
      view: 'side',
      life: LIFE,
      props: { mat: true },
      keys: [
        k(0, rest), k(2 / 10.4, tapL, 'hold'), k(3 / 10.4, tapL), k(5 / 10.4, rest, 'hold'),
        k(5.2 / 10.4, rest), k(7.2 / 10.4, tapR, 'hold'), k(8.2 / 10.4, tapR), k(10.2 / 10.4, rest, 'hold'),
      ],
    };
  },

  // 2 s up, 1 s squeeze, 2 s down. Upper-spine flexion only, feet flat.
  'crunch': (C) => {
    const base = C.merge(supineBent(C), { arms: HANDS_BEHIND_HEAD, head: [2, 0, 0] });
    const top = C.merge(base, { spine: [27, 0, 0], head: [8, 0, 0] });
    const squeeze = C.merge(base, { spine: [30, 0, 0], head: [8, 0, 0] });
    const d = 5.4;
    return {
      duration: d,
      view: 'side',
      life: LIFE,
      props: { mat: true },
      keys: [
        { t: 0, pose: base, ease: 'inOut' },
        { t: 2 / d, pose: top, ease: 'inOut' },
        { t: 3 / d, pose: squeeze, ease: 'inOut' },
        { t: 5 / d, pose: base, ease: 'hold' },
      ],
    };
  },

  // 2 s per side (1 out, 1 back-through), left elbow->right knee then right elbow->left knee.
  'bicycle-crunch': (C) => {
    const { merge } = C;
    const base = merge(C.P.SUPINE, { arms: HANDS_BEHIND_HEAD, head: [4, 0, 0] });
    const A = merge(base, {
      spine: [40, 0, -40], head: [-4, 0, 0],
      armL: { plane: 15, elev: 98 }, armR: { plane: 100 },
      legR: { flat: false, elev: 138, plane: 0, bend: 130, ankle: 8, rot: 0 },
      legL: { flat: false, elev: 20, plane: 0, bend: 6, ankle: 12, rot: 0 },
    });
    const B = C.mirror(A);
    return {
      duration: 4,
      view: 'threeQuarter',
      life: LIFE,
      props: { mat: true },
      keys: [
        { t: 0, pose: A, ease: 'inOut' },
        { t: 0.5, pose: B, ease: 'inOut' },
      ],
    };
  },

  // 3 s lower, 2 s raise (steps text: raise 2 s / lower 3 s) + short rest. Raise first.
  'lying-leg-raise': (C) => {
    const { merge } = C;
    const flat = merge(C.P.SUPINE, {
      head: [3, 0, 0],
      arms: { elev: 14, plane: 90, bend: 4, sup: 70, grip: 0.1 },
      legs: { flat: false, elev: 14, plane: 90, bend: 2, rot: 6, ankle: 4 },
    });
    const flatL = merge(flat, { legs: { plane: 0 } });
    const up = merge(flatL, { legs: { elev: 91, bend: 8 } });
    const mid = merge(flatL, { legs: { elev: 55, bend: 5 } });
    const d = 5.4;
    return {
      duration: d,
      view: 'side',
      life: LIFE,
      props: { mat: true },
      keys: [
        { t: 0, pose: flatL, ease: 'inOut' },
        { t: 2 / d, pose: up, ease: 'inOut' },
        { t: 3.2 / d, pose: merge(mid, { legs: { elev: 72 } }), ease: 'inOut' },
        { t: 5 / d, pose: flatL, ease: 'hold' },
      ],
    };
  },

  // 2 s curl the pelvis up, 1 s hold, 3 s lower (steps text) + rest.
  'reverse-crunch': (C) => {
    const { merge } = C;
    const base = merge(supineTabletop(C), { arms: { elev: 14, plane: 90, bend: 4, sup: 70, grip: 0.1 } });
    const curl = reverseCurl(C, base, 28);
    const d = 6.4;
    return {
      duration: d,
      view: 'side',
      life: LIFE,
      props: { mat: true },
      keys: [
        { t: 0, pose: base, ease: 'inOut' },
        { t: 2 / d, pose: curl, ease: 'inOut' },
        { t: 3 / d, pose: curl, ease: 'inOut' },
        { t: 6 / d, pose: base, ease: 'hold' },
      ],
    };
  },

  // ---------------------------------------------------------------- seated / standing
  'russian-twist': (C) => {
    const keys = russianTwistKeys(C);
    return {
      duration: 4,
      view: 'threeQuarter',
      life: LIFE,
      props: { mat: true },
      keys,
    };
  },

  'dumbbell-side-bend': (C) => {
    const { merge } = C;
    const st = stand(C, { w: C.dims.hipHalf + 0.05, drop: 0 });
    const base = merge(st, {
      head: [0, 0, 0],
      armL: { elev: 4, plane: 90, bend: 4, frame: 'world', grip: 0.85, level: 1, sup: 10 },
      armR: { ...HANDS_BEHIND_HEAD },
    });
    // bend toward the dumbbell side (left), hips drift slightly the other way
    const bent = merge(base, {
      root: { pos: [st.root.pos[0] - 0.035, st.root.pos[1], st.root.pos[2]], rot: [0, 0, -2] },
      spine: [0, 40, 0],
      head: [0, 0, 0],
      armL: { elev: -2, plane: 90, bend: 4, frame: 'world', grip: 0.85, level: 1, sup: 10 },
    });
    const d = 5.4;
    return {
      duration: d,
      view: 'front',
      life: LIFE,
      props: { dumbbells: { L: true, kg: 6 } },
      keys: [
        { t: 0, pose: base, ease: 'inOut' },
        { t: 2 / d, pose: bent, ease: 'inOut' },
        { t: 3 / d, pose: bent, ease: 'inOut' },
        { t: 5 / d, pose: base, ease: 'hold' },
      ],
    };
  },

  'standing-oblique-crunch': (C) => {
    const { merge } = C;
    const base = obliqueBase(C);
    const top = obliqueTop(C, base);
    const d = 5.4;
    return {
      duration: d,
      view: 'front',
      life: LIFE,
      keys: [
        { t: 0, pose: base, ease: 'inOut' },
        { t: 2 / d, pose: top, ease: 'inOut' },
        { t: 3 / d, pose: merge(top, { spine: [10, 62, 0] }), ease: 'inOut' },
        { t: 5 / d, pose: base, ease: 'hold' },
      ],
    };
  },

  'pallof-press': (C) => pallof(C),

  // ---------------------------------------------------------------- mountain climbers
  'mountain-climbers': (C) => mountainClimbers(C),
};

// =====================================================================================
// helpers
// =====================================================================================

/** Probe: solve a spec ungrounded and return a bone-position getter (does not touch the animation). */
function probe(C, spec, floor = 0) {
  const P = normalizePose(spec, C.rig);
  P.ground = false; P.floorY = floor;
  C.rig.solve(P);
  return (n) => C.rig.bonePos(n).clone();
}

/** Lowest skinned-vertex height among the sampled contact vertices that satisfy pred(worldPos). Call after a solve. */
function lowIn(C, pred) {
  const v = new THREE.Vector3();
  let m = Infinity;
  for (const [mesh, i] of C.rig.samples) {
    mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld);
    if (v.y < m && pred(v)) m = v.y;
  }
  return m;
}

/** Adjust root height until the solver's floor contact lift is zero (feet/IK stay planted). */
function settle(C, spec, floor = 0, n = 4) {
  for (let i = 0; i < n; i++) {
    const P = normalizePose(spec, C.rig);
    P.floorY = floor;
    C.rig.solve(P);
    spec.root.pos[1] += C.rig.bonePos('Hips').y - P.root.pos[1];
  }
  return spec;
}

/** Move a bone to a world target by translating the root (orientation untouched). */
function holdBone(C, spec, bone, target, floor = 0) {
  for (let i = 0; i < 3; i++) {
    const cur = probe(C, spec, floor)(bone);
    spec.root.pos[0] += target.x - cur.x; spec.root.pos[1] += target.y - cur.y; spec.root.pos[2] += target.z - cur.z;
  }
  return spec;
}

function bisect(f, lo, hi, n = 14) {
  for (let i = 0; i < n; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

function rootPos(C, joint, rot) {
  return arr(joint.clone().add(C.dims.rest.hipOffset.clone().applyQuaternion(eulerQ(rot))));
}

/** Pole direction that bends an IK limb S -> (elbow E) -> W toward E. */
function poleToward(S, E, W) {
  const t = W.clone().sub(S).normalize();
  const d = E.clone().sub(S);
  return arr(d.addScaledVector(t, -d.dot(t)).normalize());
}

/** Shift a preset-style spec (root.pos, ik targets) in world space. */
function shifted(spec, dy, dz = 0, dx = 0) {
  const o = structuredClone(spec);
  if (o.root && o.root.pos) { o.root.pos[0] += dx; o.root.pos[1] += dy; o.root.pos[2] += dz; }
  for (const k of ['armL', 'armR', 'legL', 'legR']) if (o[k] && o[k].ik) { o[k].ik[0] += dx; o[k].ik[1] += dy; o[k].ik[2] += dz; }
  return o;
}

/** Standing base: both feet planted by IK, hips lowered by `drop` (soft knees). */
function stand(C, { w, drop = 0, dx = 0 }) {
  const d = C.dims, hx = d.hipHalf;
  const L = C.lens.leg * 0.994;
  const spec = { ground: true };
  const legs = {};
  let jy = Infinity;
  for (const s of [1, -1]) jy = Math.min(jy, d.ankleH + Math.sqrt(L * L - (s * w - (s * hx + dx)) ** 2));
  jy -= drop;
  spec.root = { pos: rootPos(C, V(dx, jy, 0), [0, 0, 0]), rot: [0, 0, 0] };
  legs.legL = { ik: [w, d.ankleH, 0], pole: [0.12, 0, 1], flat: true, footYaw: 8 };
  legs.legR = { ik: [-w, d.ankleH, 0], pole: [-0.12, 0, 1], flat: true, footYaw: 8 };
  return { ...spec, ...legs };
}

// -------------------------------------------------------------------------------------
// planks
// -------------------------------------------------------------------------------------

/** Toe-planted body line (ankles at the toes, straight line) with root pitch bisected so the shoulders reach `shoulderY`. */
function plankLine(C, zToe, shoulderY, armsProbe, footLift = 0) {
  const { dims: d, rig } = C;
  const F = C.MAT, hx = d.hipHalf;
  const tuck = [80, 0, 0];
  const toeVec = rig.limbs.Lleg.f0.clone().multiplyScalar(d.footLen).applyEuler(new THREE.Euler(tuck[0] * DEG, 0, 0, 'YXZ'));
  const ankleY = F + d.toeH - toeVec.y + footLift, ankleZ = zToe - toeVec.z;
  const Ld = C.lens.leg * 0.995;
  const A = V(0, ankleY, ankleZ);
  const make = (al) => {
    const joint = A.clone().add(V(0, Math.sin(al * DEG), Math.cos(al * DEG)).multiplyScalar(Ld));
    const rot = [90 - al, 0, 0];
    return {
      root: { pos: rootPos(C, joint, rot), rot },
      legL: { ik: [hx, ankleY, ankleZ], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
      legR: { ik: [-hx, ankleY, ankleZ], pole: [0, -1, 0], flat: false, footWorld: tuck, toeFlat: true },
      ...armsProbe,
    };
  };
  const al = bisect((a) => {
    const p = probe(C, make(a), F);
    return (p('LeftArm').y + p('RightArm').y) / 2 - shoulderY;
  }, -25, 45);
  return { spec: make(al), al, ankleY, ankleZ };
}

function forearmPlank(C) {
  const { lens } = C;
  const F = C.MAT;
  let rF = 0.04; // forearm axis height above the mat (refined from the mesh below)
  let footLift = 0;
  let arms = { armL: { prot: 6 }, armR: { prot: 6 } };
  let spec;
  // Shoulder height depends on the final IK (auto-shrug) and contact heights on the mesh, so alternate:
  // pitch the body, re-aim the forearms, measure where the mesh really touches, correct, repeat.
  for (let i = 0; i < 3; i++) {
    ({ spec } = plankLine(C, -0.8, F + rF + lens.upperArm, arms, footLift));
    const p = probe(C, spec, F);
    arms = {};
    for (const [side, bone] of [['armL', 'LeftArm'], ['armR', 'RightArm']]) {
      const S = p(bone);
      const E = V(S.x, F + rF, S.z);
      const W = V(S.x, F + rF, S.z + lens.foreArm * 0.985);
      arms[side] = { ik: arr(W), pole: poleToward(S, E, W), prot: 6, handWorld: [[0, 0, 1], [0, -1, 0]], grip: 0, sup: 0 };
    }
    probe(C, { ...spec, ...arms }, F);
    footLift += F - lowIn(C, (v) => v.z < -0.45);
    rF += F - lowIn(C, (v) => v.z > 0.3);
  }
  ({ spec } = plankLine(C, -0.8, F + rF + lens.upperArm, arms, footLift));
  Object.assign(spec, arms);
  spec.head = [-7, 0, 0];
  return settle(C, spec, F, 2);
}

function sidePlank(C) {
  const { dims: d, lens } = C;
  const F = C.MAT, hx = d.hipHalf;
  const rF = 0.04;
  // lying on the LEFT side along the mat (head toward -Z), chest facing +X
  const make = (t, x0) => ({
    root: { pos: [0, 0.3, x0], rot: [0, 90, -90 + t] },
    head: [0, 0, 0],
    // bottom arm placeholder (reaching forward, off the floor) for the probe; top arm reaches to the ceiling
    armL: { elev: 90, plane: 0, bend: 0, frame: 'parent', grip: 0.1 },
    armR: { elev: 176, plane: 90, bend: 4, rot: 20, frame: 'world', grip: 0.2, sup: 10 },
    legL: { flat: false, elev: 0, plane: 90, bend: 0, rot: 0, footYaw: 0, ankle: 8 },
    legR: { flat: false, elev: -6, plane: 90, bend: 0, rot: 0, footYaw: 0, ankle: 8 },
  });
  // grounded probe: the bottom foot edge defines the floor; bisect body pitch so the bottom shoulder is one upper-arm above the elbow
  const grounded = (t) => {
    const s = make(t, -0.28);
    for (let i = 0; i < 3; i++) {
      const P = normalizePose(s, C.rig); P.floorY = F; C.rig.solve(P);
      s.root.pos[1] += C.rig.bonePos('Hips').y - P.root.pos[1];
    }
    return s;
  };
  const t = bisect((tt) => { const s = grounded(tt); return probe(C, s, F)('LeftArm').y - (F + rF + lens.upperArm); }, 0, 40);
  const spec = grounded(t);
  const p = probe(C, spec, F);
  const S = p('LeftArm');
  const E = V(S.x, F + rF, S.z);
  const W = V(S.x + lens.foreArm * 0.985, F + rF, S.z);
  spec.armL = { ik: arr(W), pole: poleToward(S, E, W), handWorld: [[1, 0, 0], [0, -1, 0]], grip: 0, sup: 0, prot: 4 };
  // re-settle: only the root height moves (everything is FK except the planted forearm)
  return settle(C, spec, F, 3);
}

// -------------------------------------------------------------------------------------
// supine bases
// -------------------------------------------------------------------------------------

/** Feet flat on the mat, knees ~100 degrees (SUPINE_KNEES_BENT raised onto the mat). */
function supineBent(C) {
  return settle(C, shifted(C.P.SUPINE_KNEES_BENT, C.MAT), C.MAT, 2);
}

/** Tabletop: hips and knees at 90 degrees, shins parallel to the floor. */
function supineTabletop(C) {
  return C.merge(C.P.SUPINE, {
    head: [3, 0, 0],
    legL: { flat: false, elev: 90, plane: 0, bend: 92, ankle: 8, rot: 0 },
    legR: { flat: false, elev: 90, plane: 0, bend: 92, ankle: 8, rot: 0 },
  });
}

/** Posterior pelvic curl: pelvis rolls up about the lower back while the ribcage stays on the mat. */
function reverseCurl(C, base, deg) {
  const spec = C.merge(base, {});
  const chest = probe(C, base, C.MAT)('Spine2');
  spec.root.rot = [base.root.rot[0] + deg, 0, 0];
  spec.spine = [-deg, 0, 0];
  holdBone(C, spec, 'Spine2', chest, C.MAT);
  // thighs travel toward the chest as the pelvis curls
  spec.legL = { ...spec.legL, elev: base.legL.elev + deg + 12, bend: 112 };
  spec.legR = { ...spec.legR, elev: base.legR.elev + deg + 12, bend: 112 };
  return spec;
}

// -------------------------------------------------------------------------------------
// russian twist
// -------------------------------------------------------------------------------------

function russianTwistKeys(C) {
  const { dims: d, lens, merge } = C;
  const F = C.MAT, hx = d.hipHalf;
  const lean = -34; // torso ~45 degrees behind vertical
  const wf = hx + 0.05;
  const mk = (twist) => {
    // sit bones at z=0.05; heels planted ~0.55 m ahead, knees bent
    const spec = {
      root: { pos: [0, 0.2, 0.05], rot: [lean, 0, 0] },
      spine: [-4, 0, twist],
      head: [8, 0, 0],
      legL: { ik: [wf, F + d.ankleH, 0.62], pole: [0.1, 1, 0], flat: true, footYaw: 8 },
      legR: { ik: [-wf, F + d.ankleH, 0.62], pole: [-0.1, 1, 0], flat: true, footYaw: 8 },
      armL: { ik: [0.02, 1, 0.3], pole: [0.5, -1, 0], grip: 0.85, sup: 0 },
      armR: { ik: [-0.02, 1, 0.3], pole: [-0.5, -1, 0], grip: 0.85, sup: 0 },
    };
    return spec;
  };
  const poses = {};
  for (const [name, tw] of [['c', 0], ['l', 42], ['r', -42], ['lh', 21], ['rh', -21]]) {
    const s = mk(tw);
    settle(C, s, F, 4);
    clasp(C, s, 0.28, 0.06);
    poses[name] = s;
  }
  const k = (t, pose, ease = 'inOut') => ({ t, pose, ease });
  // twist to the right (-) first, return through centre, then to the left (+): one second each way
  return [k(0, poses.c), k(0.25, poses.r), k(0.5, poses.c), k(0.75, poses.l)];
}

/** Hands clasped in front of the chest: target = shoulder midpoint + chest-frame offset. */
function clasp(C, spec, fwd, down) {
  for (let i = 0; i < 2; i++) {
    const p = probe(C, spec, C.MAT);
    const mid = p('LeftArm').add(p('RightArm')).multiplyScalar(0.5);
    const chestQ = C.rig.bones.Spine2.getWorldQuaternion(new THREE.Quaternion()).multiply(C.rig.rest.get(C.rig.bones.Spine2).wq.clone().invert());
    const un = eulerQ([-(spec.root.rot[0] + spec.spine[0]), 0, 0]); // undo the lean: offset is level, twist follows the torso
    const off = V(0, down, fwd).applyQuaternion(un).applyQuaternion(chestQ);
    const tgt = mid.clone().add(off);
    spec.armL.ik = arr(tgt.clone().add(V(0.02, 0, 0).applyQuaternion(chestQ)));
    spec.armR.ik = arr(tgt.clone().add(V(-0.02, 0, 0).applyQuaternion(chestQ)));
  }
  return spec;
}

// -------------------------------------------------------------------------------------
// standing oblique crunch (left side)
// -------------------------------------------------------------------------------------

function obliqueBase(C) {
  const { dims: d, merge } = C;
  const w = d.hipHalf + 0.05;
  const s = stand(C, { w, drop: 0.0 });
  // FK left leg (no IK) so it can lift; the right leg stays planted
  const o = merge(s, {
    legL: { ik: null, pole: [0, 0, 1], flat: true, elev: 0, plane: 90, bend: 3, footYaw: 8 },
    armL: { ...HANDS_BEHIND_HEAD },
    armR: { elev: 28, plane: 90, bend: 8, grip: 0.2, sup: 20 },
    head: [0, 0, 0],
  });
  o.legL.ik = null;
  return o;
}
function obliqueTop(C, base) {
  const { dims: d, merge } = C;
  const w = d.hipHalf + 0.05;
  // weight over the right (standing) foot
  const sx = -0.045;
  const s = stand(C, { w, drop: 0, dx: sx });
  const top = merge(base, {
    root: { pos: s.root.pos, rot: [0, 0, 3] },
    spine: [10, 60, 0],
    legL: { flat: false, elev: 118, plane: 44, bend: 108, ankle: 0, rot: 0, footYaw: 0 },
    armL: { elev: 58, plane: 55, rot: 85, bend: 150 },
    armR: { elev: 36, plane: 90, bend: 8 },
  });
  return top;
}

// -------------------------------------------------------------------------------------
// pallof press (left-side anchor)
// -------------------------------------------------------------------------------------

function pallof(C) {
  const { dims: d, lens, merge } = C;
  const w = d.hipHalf + 0.09;
  const st = stand(C, { w, drop: 0.045 });
  const pr = probe(C, st);
  const shMid = pr('LeftArm').add(pr('RightArm')).multiplyScalar(0.5);
  const chestY = shMid.y - 0.13;
  const pose = (reach, brace) => {
    const z = 0.1 + reach * (lens.arm * 0.9 - 0.02) + (1 - reach) * 0.14;
    const y = chestY + 0.02 * reach;
    return merge(st, {
      root: { pos: [st.root.pos[0] - 0.012 * brace, st.root.pos[1], st.root.pos[2]], rot: [0, 0, 0] },
      spine: [0, 0, 1.6 * brace],
      head: [0, 0, 0],
      armL: { ik: [0.025, y, z], pole: [0.8, -1, -0.3], grip: 0.85, sup: 0 },
      armR: { ik: [-0.025, y, z], pole: [-0.8, -1, -0.3], grip: 0.85, sup: 0 },
    });
  };
  const chest = pose(0, 0), press = pose(1, 1);
  const dur = 6.4;
  return {
    duration: dur,
    view: 'threeQuarter',
    life: LIFE,
    props: {
      anchor: { pos: [0.95, chestY, 0], yaw: -Math.PI / 2 },
      band: { from: [0.95, chestY, 0], to: ['handL', 'handR'], restLength: 0.7, color: '#e2483d' },
    },
    keys: [
      { t: 0, pose: chest, ease: 'inOut' },
      { t: 2 / dur, pose: press, ease: 'inOut' },
      { t: 4 / dur, pose: press, ease: 'inOut' },
      { t: 6 / dur, pose: chest, ease: 'hold' },
    ],
  };
}

// -------------------------------------------------------------------------------------
// mountain climbers
// -------------------------------------------------------------------------------------

function mountainClimbers(C) {
  const { dims: d, merge, P } = C;
  const F = C.MAT, hx = d.hipHalf;
  const dz = -0.75;
  let high = shifted(P.PLANK_HIGH, F, dz);
  {
    // bake the solver's contact lift into the planted targets, then switch grounding off so moving feet cannot drag the hands
    const Pn = normalizePose(high, C.rig);
    Pn.floorY = F; C.rig.solve(Pn);
    high = shifted(high, C.rig.bonePos('Hips').y - Pn.root.pos[1]);
    high.ground = false;
  }
  const p = probe(C, high, F);
  const hipZ = p('LeftUpLeg').z, hipY = p('LeftUpLeg').y;
  const back = high.legL.ik;
  // forward foot: ball of the foot on the mat under the chest, knee driven toward the chest
  const fwdZ = hipZ + 0.3;
  const leg = (side, state) => {
    const s = side === 'L' ? 1 : -1;
    const x = s * (hx + 0.02);
    const poles = { back: [0, 1, 0], mid: [s * 0.05, 1, 0.5], low: [s * 0.05, 1, 0.5], fwd: [s * 0.05, 1, 0.9] };
    const pos = { back: [x, back[1], back[2]], mid: [x, back[1] + 0.1, (back[2] + fwdZ) / 2 + 0.06], low: [x, back[1] + 0.03, (back[2] + fwdZ) / 2 - 0.08], fwd: [x, back[1] + 0.01, fwdZ] };
    return { ik: pos[state], pole: poles[state], flat: false, footWorld: [80, 0, 0], toeFlat: true };
  };
  const pose = (l, r, rise = 0) => merge(high, {
    root: { pos: [high.root.pos[0], high.root.pos[1] + rise, high.root.pos[2]] },
    legL: leg('L', l), legR: leg('R', r),
  });
  // key 0: left leg back, right knee driven; 0.5: swapped; mid keys: both feet passing (hips a touch higher)
  const A = pose('back', 'fwd'), M1 = pose('mid', 'low'), M2 = pose('low', 'mid'), B = pose('fwd', 'back');
  return {
    duration: 1.2,
    view: 'side',
    life: LIFE,
    props: { mat: true },
    keys: [
      { t: 0, pose: A, ease: 'inOut' },
      { t: 0.25, pose: M1, ease: 'inOut' },
      { t: 0.5, pose: B, ease: 'inOut' },
      { t: 0.75, pose: M2, ease: 'inOut' },
    ],
  };
}
