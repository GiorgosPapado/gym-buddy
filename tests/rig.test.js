// Pins the IK pose solver, presets, lerp/mirror and timeline on every test body. Pure Node, no GPU.
// Run: node --test tests/rig.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar, setupSelf } from './support/avatars.js';
import { buildRig, REF_HIPS_Y } from '../src/rig/avatar.js';
import { normalizePose, lerpPose, mirrorPose, buildPresets, PRESET_NAMES, DEFAULT_POSE } from '../src/rig/pose.js';
import { Timeline, applyLife } from '../src/rig/timeline.js';

const DEG = Math.PI / 180;

async function setup(name) {
  const rig = await setupAvatar(name);
  const presets = buildPresets(rig);
  const solve = (spec, over = {}) => { const P = normalizePose(spec, rig); Object.assign(P, over); rig.solve(P); return P; };
  return { rig, presets, solve };
}
function trueMinY(rig) {
  let min = Infinity; const v = new THREE.Vector3();
  for (const m of rig.meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < min) min = v.y; }
  }
  return min;
}
const bp = (rig, n) => rig.bonePos(n);
const footPitch = (rig, S) => { const d = bp(rig, S + 'ToeBase').sub(bp(rig, S + 'Foot')); return Math.atan2(d.y, Math.hypot(d.x, d.z)) / DEG; };
const LIMBS = [['armL', 'LeftHand'], ['armR', 'RightHand'], ['legL', 'LeftFoot'], ['legR', 'RightFoot']];

for (const name of AVATARS) {
  test(`${name}: neutral STAND is grounded, level and flat-footed`, async () => {
    const { rig, presets, solve } = await setup(name);
    for (const spec of [presets.STAND, {}]) {
      const restPitch = rig.dims.footPitch; // deg below horizontal at rest
      solve(spec);
      assert.ok(Math.abs(trueMinY(rig)) < 0.003, `min vertex y ${trueMinY(rig)}`);
      assert.ok(Math.abs(bp(rig, 'LeftFoot').y - bp(rig, 'RightFoot').y) < 0.01);
      for (const S of ['Left', 'Right']) assert.ok(Math.abs(-footPitch(rig, S) - restPitch) < 2, `${S} foot pitch ${-footPitch(rig, S)} vs rest ${restPitch}`);
    }
  });

  test(`${name}: IK targets are reached within 1 cm`, async () => {
    const { rig, presets, solve } = await setup(name);
    for (const pn of ['SQUAT_BOTTOM', 'PLANK_HIGH', 'QUADRUPED', 'SUPINE_KNEES_BENT', 'STAND']) {
      const P = solve(presets[pn], { ground: false });
      for (const [limb, bone] of LIMBS) {
        if (!P[limb].ik) continue;
        const err = bp(rig, bone).distanceTo(new THREE.Vector3(...P[limb].ik));
        assert.ok(err < 0.01, `${pn} ${limb}: ${(err * 100).toFixed(2)} cm off`);
      }
    }
  });

  test(`${name}: grounded presets touch the floor and keep feet/hands planted`, async () => {
    const { rig, presets, solve } = await setup(name);
    for (const pn of PRESET_NAMES) {
      const P = solve(presets[pn]);
      assert.ok(Math.abs(trueMinY(rig)) < 0.005, `${pn}: min y ${trueMinY(rig)}`);
      for (const [limb, bone] of LIMBS) {
        if (!P[limb].ik) continue;
        const err = bp(rig, bone).distanceTo(new THREE.Vector3(...P[limb].ik));
        assert.ok(err < 0.05, `${pn} ${limb}: drifted ${(err * 100).toFixed(1)} cm after grounding`);
      }
    }
  });

  test(`${name}: hinge directions are anatomical`, async () => {
    const { rig, presets, solve } = await setup(name);
    solve(presets.SQUAT_BOTTOM, { ground: false });
    for (const S of ['Left', 'Right']) {
      const hip = bp(rig, S + 'UpLeg'), knee = bp(rig, S + 'Leg'), ank = bp(rig, S + 'Foot');
      const t = (knee.y - hip.y) / (ank.y - hip.y);
      const lineZ = hip.z + (ank.z - hip.z) * t;
      assert.ok(knee.z - lineZ > 0.05, `${S} knee not forward (${knee.z - lineZ})`);
    }
    solve({ arms: { elev: 0, plane: 0, bend: 90 } }, { ground: false });
    for (const S of ['Left', 'Right']) {
      const el = bp(rig, S + 'ForeArm'), wr = bp(rig, S + 'Hand');
      assert.ok(wr.z - el.z > 0.8 * rig.limbs[S[0] + 'arm'].b, `${S} wrist z ${wr.z - el.z}`);
      assert.ok(Math.abs(wr.y - el.y) < 0.05);
    }
    solve({ arms: { elev: 180, plane: 0, bend: 0 } }, { ground: false });
    for (const S of ['Left', 'Right']) assert.ok(bp(rig, S + 'Hand').y > bp(rig, 'Head').y + 0.05, `${S} wrist not above head`);
    solve({ legs: { bend: 90 } }, { ground: false });
    for (const S of ['Left', 'Right']) assert.ok(bp(rig, S + 'Foot').z < bp(rig, S + 'Leg').z - 0.2, `${S} shin not backward`);
  });

  test(`${name}: STAND is left/right symmetric`, async () => {
    const { rig, presets, solve } = await setup(name);
    solve(presets.STAND);
    for (const [l, r] of [['LeftHand', 'RightHand'], ['LeftFoot', 'RightFoot'], ['LeftLeg', 'RightLeg'], ['LeftForeArm', 'RightForeArm']]) {
      const a = bp(rig, l), b = bp(rig, r);
      assert.ok(Math.abs(a.x + b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.z - b.z) < 0.01, `${l}/${r}`);
    }
  });

  test(`${name}: mirrored pose is a mirror image`, async () => {
    const { rig, presets } = await setup(name);
    for (const pn of ['SQUAT_BOTTOM', 'PLANK_HIGH']) {
      const P = normalizePose(presets[pn], rig);
      rig.solve(P);
      const a = ['LeftHand', 'LeftFoot', 'RightHand', 'RightFoot', 'Head'].map((n) => bp(rig, n));
      rig.solve(mirrorPose(P));
      const b = ['RightHand', 'RightFoot', 'LeftHand', 'LeftFoot', 'Head'].map((n) => bp(rig, n));
      a.forEach((v, i) => assert.ok(Math.abs(v.x + b[i].x) < 0.01 && Math.abs(v.y - b[i].y) < 0.01 && Math.abs(v.z - b[i].z) < 0.01, `${pn} #${i}`));
    }
  });
}

// An uploaded .glb is not built at true scale: buildRig must normalise it. Simulated with a Self body, no GLB needed.
test('buildRig rescales a model without trueScale to the reference hips height', async () => {
  const { model } = await setupSelf({ height: 200 });
  delete model.userData.trueScale;
  model.scale.multiplyScalar(100); // e.g. a centimetre-unit export
  model.updateMatrixWorld(true);
  const rig = buildRig(model, []);
  assert.ok(Math.abs(rig.dims.hipsY - REF_HIPS_Y) < 1e-3, `hipsY ${rig.dims.hipsY} != ${REF_HIPS_Y}`);
});

test('buildRig rejects a skeleton with a missing required bone', async () => {
  const { model, bones } = await setupSelf();
  bones.LeftLeg.name = 'NotALeg';
  assert.throws(() => buildRig(model, []), /missing bone LeftLeg/);
});

test('mirrorPose is an involution', async () => {
  const { rig, presets } = await setup('Self');
  for (const pn of PRESET_NAMES) {
    const p = normalizePose(presets[pn], rig);
    assert.deepStrictEqual(mirrorPose(mirrorPose(p)), p, pn);
  }
});

test('lerpPose: numeric lerp, mode mismatch throws, handWorld stays unit length', async () => {
  const { rig, presets } = await setup('Self');
  const a = normalizePose(presets.QUADRUPED, rig), b = normalizePose(presets.PLANK_HIGH, rig);
  const m = lerpPose(a, b, 0.5);
  assert.ok(Math.abs(m.root.rot[0] - (a.root.rot[0] + b.root.rot[0]) / 2) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...m.armL.handWorld[0]) - 1) < 1e-9);
  assert.throws(() => lerpPose(normalizePose(presets.STAND, rig), a, 0.5), /mode mismatch/);
  assert.equal(lerpPose(DEFAULT_POSE, DEFAULT_POSE, 0.3).legL.flat, true);
});

test('Timeline loops and eases; applyLife does not mutate', async () => {
  const { rig, presets } = await setup('Self');
  const A = normalizePose(presets.STAND, rig), B = normalizePose(presets.SQUAT_BOTTOM, rig);
  const tl = new Timeline([{ t: 0, pose: A, ease: 'inOut' }, { t: 0.5, pose: B, ease: 'inOut' }], 4);
  assert.deepStrictEqual(tl.sample(0), A);
  assert.deepStrictEqual(tl.sample(2), B);
  assert.deepStrictEqual(tl.sample(4), A);
  const q = tl.sample(0.5);
  assert.ok(q.root.pos[1] < A.root.pos[1] && q.root.pos[1] > B.root.pos[1]);
  const snap = structuredClone(A);
  const L = applyLife(A, 1.3);
  assert.deepStrictEqual(A, snap);
  assert.notDeepStrictEqual(L.spine, A.spine);
  assert.deepStrictEqual(applyLife(A, 1.3, { enabled: false }), A);
});
