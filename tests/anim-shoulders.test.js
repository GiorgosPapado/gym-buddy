import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar } from './support/avatars.js';
import { getAnimation } from '../src/anim/index.js';
import shoulders from '../src/anim/shoulders.js';
import { byId } from '../src/data/exercises/index.js';

const IDS = Object.keys(shoulders);
const END = { armL: 'LeftHand', armR: 'RightHand', legL: 'LeftFoot', legR: 'RightFoot' };

const setup = setupAvatar;
function trueMinY(rig) {
  let min = Infinity; const v = new THREE.Vector3();
  for (const m of rig.meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < min) min = v.y; }
  }
  return min;
}

test('all 13 shoulder exercises are animated', () => {
  assert.equal(IDS.length, 13);
});

// ---- wrist cuffs: lateral-raise, front-raise, side-lying-external-rotation ----
const CUFF_IDS = ['lateral-raise', 'front-raise', 'side-lying-external-rotation'];

test('cuff shoulder exercises are wrist-cuff exercises with a bodyweight option', () => {
  for (const id of CUFF_IDS) {
    const e = byId(id);
    assert.equal(e.cuffsOn, 'wrists', id);
    assert.ok(e.equipment.includes('cuffs') && (e.equipment.includes('none') || e.equipment.includes('mat')), id);
  }
  assert.equal(byId('side-lying-external-rotation').cuffWork, 'L');
  assert.equal(byId('side-lying-external-rotation').perSide, true);
});

for (const name of AVATARS) {
  for (const id of CUFF_IDS) {
    for (const cuffs of [false, { on: 'wrists' }]) {
      const tag = cuffs ? 'cuffs on' : 'cuffs off';
      test(`${name}: ${id} (${tag}) grounded, planted limbs stable, tempo, arms clear of the body`, async () => {
        const rig = await setup(name);
        const anim = getAnimation(id, rig, { cuffs });
        assert.ok(anim, 'builds');
        assert.deepEqual(anim.props && anim.props.cuffs, cuffs ? { on: 'wrists' } : undefined);
        const ex = byId(id);
        const sum = Object.values(ex.tempo).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(anim.duration - sum) / sum <= 0.15, `duration ${anim.duration} vs ${sum}`);
        const hipHalf = rig.dims.hipHalf;
        let first = null;
        for (let i = 0; i < 24; i++) {
          rig.solve(anim.timeline.sample((i / 24) * anim.duration));
          const dy = trueMinY(rig) - anim.floorY;
          assert.ok(Math.abs(dy) < 0.01, `${id} sample ${i}: lowest point off floor by ${dy}`);
          const hips = rig.bonePos('Hips'), spine = rig.bonePos('Spine');
          const ax = spine.clone().sub(hips).normalize();
          for (const hand of ['LeftHand', 'RightHand']) {
            const h = rig.bonePos(hand);
            assert.ok(!Number.isNaN(h.x + h.y + h.z), `${hand} NaN`);
            if (id === 'side-lying-external-rotation') {
              if (hand === 'RightHand') continue; // bottom arm lies overhead under the head by design
              const v = h.clone().sub(hips);
              const d = v.sub(ax.clone().multiplyScalar(v.dot(ax))).length();
              assert.ok(d > 0.15, `${hand} sample ${i} too close to the torso axis (${d.toFixed(3)})`);
            } else {
              assert.ok(Math.abs(h.x) > hipHalf + 0.06, `${hand} sample ${i} clips the hips (x=${h.x.toFixed(3)})`);
            }
          }
          // left wrist reaches shoulder height at most (no overhead arm)
          if (id !== 'side-lying-external-rotation') {
            const sh = rig.bonePos('LeftArm'), wr = rig.bonePos('LeftHand');
            assert.ok(wr.y <= sh.y + 0.04, `${id} sample ${i}: wrist above the shoulder`);
          }
          const p = rig.bonePos('LeftFoot').clone();
          if (!first) first = p; else assert.ok(p.distanceTo(first) < 0.015, `${id} left foot drifts ${p.distanceTo(first)}`);
        }
      });
    }
  }

  test(`${name}: raises reach shoulder height and the external rotation arc is small`, async () => {
    const rig = await setup(name);
    for (const id of ['lateral-raise', 'front-raise']) {
      const anim = getAnimation(id, rig, { cuffs: { on: 'wrists' } });
      rig.solve(anim.timeline.sample((1 / 3) * anim.duration));
      const sh = rig.bonePos('LeftArm'), wr = rig.bonePos('LeftHand');
      assert.ok(Math.abs(wr.y - sh.y) < 0.08, `${id}: top of the raise is not at shoulder height (${(wr.y - sh.y).toFixed(3)})`);
    }
    const rot = getAnimation('side-lying-external-rotation', rig, { cuffs: { on: 'wrists' } });
    rig.solve(rot.timeline.sample(0));
    const a = rig.bonePos('LeftHand').clone();
    rig.solve(rot.timeline.sample(0.4 * rot.duration));
    const b = rig.bonePos('LeftHand').clone();
    assert.ok(b.y - a.y > 0.1, `forearm does not rotate up (dy ${(b.y - a.y).toFixed(3)})`);
    const fore = rig.bonePos('LeftHand').distanceTo(rig.bonePos('LeftForeArm'));
    assert.ok(a.distanceTo(b) < fore * 1.6, `arc too large for a small rotation (${a.distanceTo(b).toFixed(3)} vs forearm ${fore.toFixed(3)})`);
  });
}

for (const name of AVATARS) {
  test(`${name}: side-lying-external-rotation forearm turns about 55 deg from the start, elbow stays put`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('side-lying-external-rotation', rig, { cuffs: { on: 'wrists' } });
    const at = (t) => {
      rig.solve(anim.timeline.sample(t * anim.duration));
      return { dir: rig.bonePos('LeftHand').clone().sub(rig.bonePos('LeftForeArm')).normalize(), elbow: rig.bonePos('LeftForeArm').clone() };
    };
    const s = at(0);
    let max = 0;
    for (let i = 1; i <= 20; i++) {
      const p = at(i / 20);
      max = Math.max(max, Math.acos(Math.min(1, s.dir.dot(p.dir))) * 180 / Math.PI);
      assert.ok(p.elbow.distanceTo(s.elbow) < 0.02, `elbow slides (${p.elbow.distanceTo(s.elbow).toFixed(3)})`);
    }
    assert.ok(max > 50 && max < 60, `forearm arc ${max.toFixed(1)} deg, expected about 55`);
    const top = at(0.5);
    assert.ok(Math.abs(Math.acos(s.dir.dot(top.dir)) * 180 / Math.PI - max) < 1, 'hold is not at the top of the arc');
  });
}

for (const name of AVATARS) {
  for (const id of IDS) {
    test(`${name}: ${id} grounded, planted limbs stable, duration matches tempo`, async () => {
      const rig = await setup(name);
      const anim = getAnimation(id, rig);
      assert.ok(anim, 'builds');
      const ex = byId(id);
      if (ex.tempo) {
        const sum = Object.values(ex.tempo).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(anim.duration - sum) / sum <= 0.15, `duration ${anim.duration} vs ${sum}`);
      }
      const samples = [];
      for (let i = 0; i < 24; i++) {
        const P = anim.timeline.sample((i / 24) * anim.duration);
        rig.solve(P);
        const dy = trueMinY(rig) - anim.floorY;
        assert.ok(Math.abs(dy) < 0.01, `${id} sample ${i}: lowest point off floor by ${dy}`);
        samples.push({ P, pos: Object.fromEntries(Object.entries(END).map(([k, b]) => [k, rig.bonePos(b).clone()])) });
      }
      for (const limb of Object.keys(END)) {
        const first = samples[0].P[limb].ik;
        if (!first) continue;
        const constant = samples.every((s) => s.P[limb].ik.every((v, i) => Math.abs(v - first[i]) < 1e-6));
        if (!constant) continue;
        const p0 = samples[0].pos[limb];
        for (const s of samples) assert.ok(s.pos[limb].distanceTo(p0) < 0.015, `${id} ${limb} drifts ${s.pos[limb].distanceTo(p0)}`);
      }
    });
  }
}

/** Vertices (world space) of the current pose whose dominant bone name matches `re`. */
function regionVerts(rig, re) {
  const out = [];
  for (const m of rig.meshes) {
    const { position, skinIndex, skinWeight } = m.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let k = 0;
      for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j;
      if (!re.test(m.skeleton.bones[skinIndex.getComponent(i, k)].name)) continue;
      const v = new THREE.Vector3();
      m.getVertexPosition(i, v);
      out.push(v.applyMatrix4(m.matrixWorld));
    }
  }
  return out;
}
const lowestY = (verts) => verts.reduce((min, v) => Math.min(min, v.y), Infinity);

for (const name of AVATARS) {
  test(`${name}: prone-y-t-raise keeps head, chest, pelvis and thighs on the mat while only the arms lift`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('prone-y-t-raise', rig);
    const above = (re) => lowestY(regionVerts(rig, re)) - anim.floorY;
    for (let i = 0; i < 12; i++) {
      rig.solve(anim.timeline.sample((i / 12) * anim.duration));
      for (const [part, re] of [['head', /Head|Neck/], ['chest', /Spine[12]/], ['pelvis', /Hips|UpLeg/], ['feet', /(?<!Up)Leg|Foot|Toe/]]) {
        assert.ok(above(re) < 0.02, `sample ${i}: ${part} hovers ${above(re).toFixed(3)} m above the mat`);
      }
    }
    rig.solve(anim.timeline.sample(0));
    const down = above(/ForeArm|Hand/);
    rig.solve(anim.timeline.sample(0.5 * anim.duration));
    const up = above(/ForeArm|Hand/);
    assert.ok(down < 0.02, `arms do not start on the mat (${down.toFixed(3)})`);
    assert.ok(up - down > 0.06, `arms lift only ${(up - down).toFixed(3)} m`);
  });

  for (const id of ['push-up', 'knee-push-up']) {
    test(`${name}: ${id} rests palms and ${id === 'push-up' ? 'toes' : 'knees and toes'} on the mat, inside its edges`, async () => {
      const rig = await setup(name);
      const anim = getAnimation(id, rig);
      const { width = 0.61, length = 1.83 } = anim.props.mat;
      const parts = [['palms', /Hand/], ['toes', /Foot|Toe/]];
      if (id === 'knee-push-up') parts.push(['knees', /(Left|Right)(Up)?Leg/]);
      for (const u of [0, 0.25, 0.5, 0.75]) {
        rig.solve(anim.timeline.sample(u * anim.duration));
        for (const [part, re] of parts) {
          const verts = regionVerts(rig, re);
          const gap = lowestY(verts) - anim.floorY;
          assert.ok(Math.abs(gap) < 0.015, `t=${u}: ${part} off the mat by ${gap.toFixed(3)} m`);
          for (const v of verts) {
            if (v.y - anim.floorY > 0.02) continue; // only what actually touches
            assert.ok(Math.abs(v.z) < length / 2 && Math.abs(v.x) < width / 2, `t=${u}: ${part} off the mat at x=${v.x.toFixed(2)} z=${v.z.toFixed(2)}`);
          }
        }
      }
    });
  }
}

for (const name of AVATARS) {
  test(`${name}: dumbbell-shoulder-press keeps the dumbbell bars near-horizontal`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('dumbbell-shoulder-press', rig);
    for (let i = 0; i < 24; i++) {
      rig.solve(anim.timeline.sample((i / 24) * anim.duration));
      for (const side of ['L', 'R']) {
        const ay = Math.abs(rig.gripFrame(side).axis.y);
        assert.ok(ay < 0.4, `sample ${i} ${side}: bar axis y=${ay.toFixed(2)}`);
      }
    }
  });
}
