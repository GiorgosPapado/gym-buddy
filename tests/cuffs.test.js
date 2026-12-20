// Pins the ankle/wrist cuff renderer (src/scene/cuffs.js): the cuffs are plain-Mesh children of the right bones, sit on
// the limb segment through poses and animations, are never smaller than the skin/clothing under them, do not count as Rig
// meshes, and dispose cleanly through src/scene/dispose.js.
// Needs: the body assets in public/ (Self variants, dressed). Pure Node, no GPU.
// Run: npm test   (or: node --test tests/cuffs.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar, setupSelf } from './support/avatars.js';
import { createCuffs, CUFF_COLOR, CUFF_FRACTION, CUFF_WALL, CUFF_POSITIONS } from '../src/scene/cuffs.js';
import { disposeObject } from '../src/scene/dispose.js';
import { buildPresets, normalizePose } from '../src/rig/pose.js';
import { normalizeLook } from '../src/body/preset-catalog.js';
import { getAnimation } from '../src/anim/index.js';

const rigs = {};
async function rigOf(name) { return (rigs[name] ??= await setupAvatar(name)); }

const BONES = { ankles: ['Leg', 'Foot'], wrists: ['ForeArm', 'Hand'] };
const SKIN_TOL = 0.0005; // m: the fit margin must already cover skinning deformation between poses

/** Poses to sweep: presets plus samples of two real animations. Returns solved-pose specs (normalized). */
function poseSamples(rig) {
  const presets = buildPresets(rig);
  const out = ['STAND', 'SQUAT_BOTTOM', 'SUPINE', 'SUPINE_KNEES_BENT', 'QUADRUPED', 'PLANK_HIGH'].map((n) => normalizePose(presets[n], rig));
  for (const id of ['bodyweight-squat', 'dumbbell-lateral-raise']) {
    const anim = getAnimation(id, rig);
    for (let i = 0; i < 6; i++) out.push(anim.timeline.sample((i / 6) * anim.duration));
  }
  return out;
}

/** World radial distances of the skinned vertices dominated by `bone`, measured around the cuff's world axis, inside its band. */
function bandRadii(rig, bone, cuff, meshFilter = () => true) {
  const c = cuff.group.getWorldPosition(new THREE.Vector3());
  const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(cuff.group.getWorldQuaternion(new THREE.Quaternion()));
  const v = new THREE.Vector3(), r = [];
  for (const m of rig.meshes) {
    if (!meshFilter(m)) continue;
    const bi = m.skeleton.bones.indexOf(bone);
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    for (let i = 0; i < m.geometry.attributes.position.count; i++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      if (best !== bi) continue;
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      v.sub(c);
      const t = v.dot(axis);
      if (Math.abs(t) > cuff.height / 2) continue;
      r.push(v.addScaledVector(axis, -t).length());
    }
  }
  return r;
}

function counter(res, key) { const n = { n: 0 }; const f = res[key].bind(res); res[key] = () => { n.n++; f(); }; return n; }

test('exports: fixed colour, placement fraction inside the segment, both positions', () => {
  assert.equal(CUFF_COLOR, '#16171a');
  assert.ok(CUFF_FRACTION > 0.5 && CUFF_FRACTION < 0.95, `CUFF_FRACTION ${CUFF_FRACTION}`);
  assert.deepEqual(CUFF_POSITIONS, ['ankles', 'wrists']);
});

for (const name of AVATARS) {
  for (const on of CUFF_POSITIONS) {
    const [boneName, childName] = BONES[on];

    test(`${name}/${on}: two black Mesh cuffs on the right bones, rig.meshes untouched`, async (t) => {
      const rig = await rigOf(name);
      const before = [...rig.meshes];
      const lowest = rig.lowestPoint();
      const h = createCuffs(rig, rig.model, { on });
      assert.equal(h.cuffs.length, 2);
      assert.equal(h.children.length, 0, 'handle itself holds no geometry');
      h.attach(); h.attach(); // idempotent
      try {
        for (const [i, S] of ['Left', 'Right'].entries()) {
          const c = h.cuffs[i];
          assert.equal(c.group.parent, rig.bones[S + boneName], `${S} cuff parent`);
          assert.equal(rig.bones[S + boneName].children.filter((o) => o === c.group).length, 1);
          c.group.traverse((o) => {
            assert.ok(!o.isSkinnedMesh, 'plain Mesh only');
            if (o.isMesh) assert.equal(o.material.color.getHexString(), CUFF_COLOR.slice(1));
          });
          const pos = c.group.children[0].geometry.attributes.position.array;
          assert.ok(pos.every(Number.isFinite), 'finite geometry');
        }
        assert.deepEqual(rig.meshes, before, 'rig.meshes unchanged');
        rig.model.updateMatrixWorld(true);
        assert.equal(rig.lowestPoint(), lowest, 'floor contact unaffected');
        t.diagnostic(`${name}/${on}: inner radius L ${h.cuffs[0].inner.toFixed(4)} R ${h.cuffs[1].inner.toFixed(4)} m, outer ${(h.cuffs[0].inner + CUFF_WALL).toFixed(4)}, height ${h.cuffs[0].height.toFixed(3)}`);
      } finally { h.dispose(); }
    });

    test(`${name}/${on}: stays on its limb segment, outside the skin/clothing, no NaN across poses and animations`, async (t) => {
      const rig = await rigOf(name);
      const h = createCuffs(rig, rig.model, { on });
      h.attach();
      let worstGap = Infinity;
      try {
        for (const P of poseSamples(rig)) {
          rig.solve(P);
          rig.model.updateMatrixWorld(true);
          for (const [i, S] of ['Left', 'Right'].entries()) {
            const c = h.cuffs[i], bone = rig.bones[S + boneName], child = rig.bones[S + childName];
            const e = c.group.matrixWorld.elements;
            assert.ok(e.every(Number.isFinite), 'finite matrix');
            const a = bone.getWorldPosition(new THREE.Vector3()), b = child.getWorldPosition(new THREE.Vector3());
            const seg = b.clone().sub(a), len = seg.length();
            const w = c.group.getWorldPosition(new THREE.Vector3()).sub(a);
            const t01 = w.dot(seg) / (len * len);
            const off = w.clone().addScaledVector(seg, -t01).length();
            assert.ok(t01 > CUFF_FRACTION - 0.12 && t01 < CUFF_FRACTION + 0.12, `${S} cuff at ${t01.toFixed(2)} of the segment`);
            assert.ok(off < 0.03, `${S} cuff ${off.toFixed(3)} m off the limb axis`);
            const ws = c.group.getWorldScale(new THREE.Vector3());
            assert.ok(Math.abs(ws.x - 1) < 1e-3 && Math.abs(ws.y - 1) < 1e-3, 'cuff has metric world scale');
            const radii = bandRadii(rig, bone, c);
            assert.ok(radii.length > 0, `${S}: skin vertices found in the band`);
            const maxR = Math.max(...radii);
            worstGap = Math.min(worstGap, c.inner - maxR);
            assert.ok(maxR <= c.inner + SKIN_TOL, `${S} cuff buried: skin radius ${maxR.toFixed(4)} > inner ${c.inner.toFixed(4)}`);
          }
        }
        t.diagnostic(`${name}/${on}: smallest clearance skin->cuff inner wall over all samples ${(worstGap * 1000).toFixed(1)} mm`);
      } finally { h.dispose(); }
    });

    test(`${name}/${on}: dispose frees geometry and materials once, removes every child`, async () => {
      const rig = await rigOf(name);
      const nBefore = rig.bones['Left' + boneName].children.length;
      const h = createCuffs(rig, rig.model, { on });
      h.attach();
      const geos = [], mats = new Set();
      for (const c of h.cuffs) c.group.traverse((o) => { if (o.geometry) geos.push(counter(o.geometry, 'dispose')); if (o.material) mats.add(o.material); });
      const matCounts = [...mats].map((m) => counter(m, 'dispose'));
      assert.ok(geos.length >= 6 && matCounts.length >= 4);
      assert.ok(![...mats].some((m) => m.userData.shared), 'per-instance resources, not markShared');
      h.dispose();
      h.dispose(); // idempotent
      assert.ok(geos.every((g) => g.n === 1), 'every geometry disposed exactly once');
      assert.ok(matCounts.every((m) => m.n === 1), 'every material disposed exactly once');
      for (const c of h.cuffs) assert.equal(c.group.parent, null);
      assert.equal(rig.bones['Left' + boneName].children.length, nBefore, 'bone children restored');
      assert.equal(h.children.length, 0);
    });
  }

  test(`${name}: disposeObject on a cuff group frees it; adding/removing the handle attaches and disposes`, async () => {
    const rig = await rigOf(name);
    const h = createCuffs(rig, rig.model, { on: 'ankles' });
    const scene = new THREE.Scene();
    scene.add(h);
    assert.equal(h.cuffs[0].group.parent, rig.bones.LeftLeg, 'attached on add');
    const n = counter(h.cuffs[0].group.children[0].geometry, 'dispose');
    scene.remove(h);
    assert.equal(n.n, 1, 'disposed on remove');
    assert.equal(h.cuffs[0].group.parent, null);
    const h2 = createCuffs(rig, rig.model, { on: 'wrists' });
    const n2 = counter(h2.cuffs[1].group.children[0].geometry, 'dispose');
    disposeObject(h2.cuffs[1].group);
    assert.equal(n2.n, 1);
    h2.dispose();
  });
}

test('createCuffs rejects an unknown position', async () => {
  const rig = await rigOf('Self');
  assert.throws(() => createCuffs(rig, rig.model, { on: 'knees' }), /ankles|wrists/);
  assert.throws(() => createCuffs(rig, rig.model, {}), /ankles|wrists/);
});

test('Self: the cuff sits outside the dressed garments (tee-leggings, tank-shorts) and never inside the bare body', async () => {
  const bare = await setupSelf({}, { look: null });
  for (const style of ['tank-shorts', 'tee-leggings']) {
    const dressed = await setupSelf({}, { look: normalizeLook({ outfit: { style } }) });
    assert.ok(dressed.meshes.length > 1, `${style}: garments present`);
    for (const on of CUFF_POSITIONS) {
      const [boneName] = BONES[on];
      const hb = createCuffs(bare, bare.model, { on }), hd = createCuffs(dressed, dressed.model, { on });
      hb.attach(); hd.attach();
      try {
        for (const [i, S] of ['Left', 'Right'].entries()) {
          assert.ok(hd.cuffs[i].inner >= hb.cuffs[i].inner - 0.0015, `${on} ${S}: dressed inner ${hd.cuffs[i].inner} < bare ${hb.cuffs[i].inner}`);
          const garments = bandRadii(dressed, dressed.bones[S + boneName], hd.cuffs[i], (m) => m.name !== 'SelfBody');
          if (garments.length) assert.ok(Math.max(...garments) <= hd.cuffs[i].inner, `${on} ${S}: garment radius ${Math.max(...garments)} reaches the cuff`);
          const body = bandRadii(dressed, dressed.bones[S + boneName], hd.cuffs[i], (m) => m.name === 'SelfBody');
          assert.ok(Math.max(...body) < hd.cuffs[i].inner, `${on} ${S}: skin inside the cuff`);
        }
      } finally { hb.dispose(); hd.dispose(); }
    }
  }
});
