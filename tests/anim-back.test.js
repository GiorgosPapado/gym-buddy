import './support/el.js';
// Pins the back-group animations (floor contact, planted IK, tempo) on every avatar, including the cuff
// exercises with cuffs off and on. Needs the GLB coaches and body assets; run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar } from './support/avatars.js';
import { getAnimation, hasAnimation } from '../src/anim/index.js';
import { EXERCISES } from '../src/data/exercises/index.js';
import { CUFF_SAFETY, CUFF_ACL } from '../src/data/cuffs.js';

const BACK = EXERCISES.filter((e) => e.id in {
  'cat-cow': 1, 'bird-dog': 1, 'childs-pose': 1, 'superman': 1, 'knee-to-chest': 1, 'dumbbell-bent-over-row': 1,
  'dumbbell-romanian-deadlift': 1, 'band-row': 1, 'thoracic-open-book': 1, 'pelvic-tilt': 1, 'lumbar-rotation': 1, 'bodyweight-hip-hinge': 1,
});
const LIMBS = [['armL', 'LeftHand'], ['armR', 'RightHand'], ['legL', 'LeftFoot'], ['legR', 'RightFoot']];
const N = 24;

const setup = setupAvatar;
function trueMinY(rig) {
  let min = Infinity; const v = new THREE.Vector3();
  for (const m of rig.meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < min) min = v.y; }
  }
  return min;
}
const tempoSum = (e) => (e.tempo ? (e.tempo.down || 0) + (e.tempo.hold || 0) + (e.tempo.up || 0) : null) * (e.repsPerCycle || 1);

test('all 12 back exercises have an animation', () => {
  assert.equal(BACK.length, 12);
  for (const e of BACK) assert.ok(hasAnimation(e.id), e.id);
});

for (const name of AVATARS) {
  test(`${name}: back animations build, stay on the floor/mat, IK targets hold, durations match tempo`, async () => {
    const rig = await setup(name);
    for (const e of BACK) {
      const anim = getAnimation(e.id, rig);
      assert.ok(anim, `${e.id} builds`);
      assert.ok(anim.timeline.keys.length >= 2, e.id);
      const ts = tempoSum(e);
      if (ts) assert.ok(Math.abs(anim.duration - ts) <= 0.15 * ts + 0.6, `${e.id}: duration ${anim.duration} vs tempo ${ts}`);
      let worstIk = 0;
      for (let i = 0; i < N; i++) {
        const P = anim.timeline.sample((i / N) * anim.duration);
        rig.solve(P);
        const off = trueMinY(rig) - anim.floorY;
        // hair/head resting on the mat for side-lying work (ground managed manually there): allow head clearance error
        const tol = e.id === 'thoracic-open-book' ? 0.1 : 0.01;
        assert.ok(Math.abs(off) < tol, `${e.id} t=${i}/${N}: lowest point ${(off * 100).toFixed(1)} cm from floor`);
        for (const [limb, bone] of LIMBS) {
          if (!P[limb].ik) continue;
          const err = rig.bonePos(bone).distanceTo(new THREE.Vector3(...P[limb].ik));
          worstIk = Math.max(worstIk, err);
        }
      }
      assert.ok(worstIk < 0.015, `${e.id}: IK end effector off target by ${(worstIk * 100).toFixed(2)} cm`);
    }
  });
}

// ---------------------------------------------------------------------------
// Cuff exercises: new ids and the extended bird-dog,
// cuffs off AND on, on every avatar.
// ---------------------------------------------------------------------------
const CUFF_IDS = ['standing-hip-extension', 'glute-bridge-march', 'bird-dog'];
const CUFF_EX = EXERCISES.filter((e) => CUFF_IDS.includes(e.id));
const rad = (d) => (d * Math.PI) / 180;

test('back cuff exercises: data invariants', () => {
  assert.equal(CUFF_EX.length, 3);
  for (const e of CUFF_EX) {
    assert.ok(hasAnimation(e.id), e.id);
    assert.equal(e.equipment.includes('cuffs'), e.cuffsOn != null, `${e.id}: cuffs in equipment iff cuffsOn`);
    assert.ok(e.equipment.includes('none') || e.equipment.includes('mat'), `${e.id}: works without cuffs`);
    assert.equal(e.cuffFlag, 'caution', e.id);
    assert.ok(e.cuffCaution && e.safety.includes(CUFF_SAFETY), `${e.id}: caution + safety`);
    assert.equal(e.safety.includes(CUFF_ACL), e.cuffsOn === 'ankles', `${e.id}: ACL line only for ankles`);
  }
  const by = Object.fromEntries(CUFF_EX.map((e) => [e.id, e]));
  assert.deepEqual([by['standing-hip-extension'].cuffsOn, by['standing-hip-extension'].cuffWork], ['ankles', 'L']);
  assert.deepEqual([by['glute-bridge-march'].cuffsOn, by['glute-bridge-march'].cuffWork], ['ankles', 'alt']);
  assert.deepEqual([by['bird-dog'].cuffsOn, by['bird-dog'].cuffWork], ['wrists', 'alt']);
  for (const e of CUFF_EX) {
    for (const p of e.phases) assert.ok(p.at >= 0 && p.at < 1, `${e.id} phase at`);
  }
});

for (const name of AVATARS) {
  for (const cuffs of [false, true]) {
    test(`${name}: back cuff exercises (cuffs ${cuffs ? 'on' : 'off'}) build, stay on the floor/mat, IK holds, duration matches tempo`, async () => {
      const rig = await setup(name);
      for (const e of CUFF_EX) {
        const opt = cuffs ? { cuffs: { on: e.cuffsOn } } : {};
        const anim = getAnimation(e.id, rig, opt);
        assert.ok(anim, `${e.id} builds`);
        if (cuffs) assert.deepEqual(anim.props.cuffs, { on: e.cuffsOn }, `${e.id}: cuffs prop`);
        const ts = tempoSum(e);
        assert.ok(Math.abs(anim.duration - ts) <= 0.15 * ts + 0.6, `${e.id}: duration ${anim.duration} vs tempo ${ts}`);
        let worstIk = 0;
        for (let i = 0; i < N; i++) {
          const P = anim.timeline.sample((i / N) * anim.duration);
          rig.solve(P);
          const off = trueMinY(rig) - anim.floorY;
          assert.ok(Math.abs(off) < 0.01, `${name} ${e.id} t=${i}/${N}: lowest point ${(off * 100).toFixed(1)} cm from floor`);
          for (const [limb, bone] of LIMBS) {
            if (!P[limb].ik) continue;
            worstIk = Math.max(worstIk, rig.bonePos(bone).distanceTo(new THREE.Vector3(...P[limb].ik)));
          }
        }
        assert.ok(worstIk < 0.015, `${name} ${e.id}: IK end effector off target by ${(worstIk * 100).toFixed(2)} cm`);
      }
    });
  }
}

for (const name of AVATARS) {
  test(`${name}: bird-dog is identical with cuffs on (only the arms are weighted, the animation is unchanged)`, async () => {
    const rig = await setup(name);
    const off = getAnimation('bird-dog', rig), on = getAnimation('bird-dog', rig, { cuffs: { on: 'wrists' } });
    assert.equal(on.duration, off.duration);
    assert.equal(JSON.stringify(on.timeline.keys), JSON.stringify(off.timeline.keys), 'bird-dog keys must not depend on cuffs');
  });

  test(`${name}: standing-hip-extension keeps the pelvis level, hip extension <= 15 deg, hands on the chair`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('standing-hip-extension', rig, { cuffs: { on: 'ankles' } });
    assert.ok(anim.props.chair, 'chair prop');
    const at = (u) => { rig.solve(anim.timeline.sample(u * anim.duration)); return {
      hipL: rig.bonePos('LeftUpLeg'), hipR: rig.bonePos('RightUpLeg'), ankL: rig.bonePos('LeftFoot'), ankR: rig.bonePos('RightFoot'),
      spine: rig.bonePos('Spine2'), handL: rig.bonePos('LeftHand'), handR: rig.bonePos('RightHand'), hips: rig.bonePos('Hips'),
    }; };
    const r = at(0), x = at(0.5); // 0.5 = middle of the hold at maximum extension
    assert.ok(Math.abs(x.hipL.y - x.hipR.y) < 0.015, 'pelvis level');
    assert.ok(x.hipL.distanceTo(r.hipL) < 0.02, 'pelvis does not travel');
    assert.ok(x.ankR.distanceTo(r.ankR) < 0.015, 'stance foot planted');
    assert.ok(x.ankL.z < r.ankL.z - 0.05, 'free leg moves back');
    // hip extension relative to the trunk = backward swing of the hip->ankle line from vertical minus the forward trunk lean
    const lean = anim.timeline.sample(0).root.rot[0];
    const swing = (s) => Math.atan2(-(s.ankL.z - s.hipL.z), s.hipL.y - s.ankL.y) / rad(1);
    const rel = swing(x) - lean;
    assert.ok(rel <= 15 && rel >= 8, `hip extension relative to the trunk ${rel.toFixed(1)} deg (want 8..15)`);
    assert.ok(swing(r) - lean <= 1, 'leg starts at or in front of the trunk line');
    for (const s of [r, x]) assert.ok(s.handL.z > 0.04 && s.handR.z > 0.04, 'hands forward on the chair back');
    const rail = 0.86 * (anim.props.chair.scale || 1); // chair-back rail top (createChair: 0.78 + 0.08)
    for (const s of [r, x]) for (const h of [s.handL, s.handR]) assert.ok(Math.abs(h.y - rail) < 0.04, `hands rest on the rail: hand y ${h.y.toFixed(3)} vs rail ${rail.toFixed(3)}`);
  });

  test(`${name}: standing-hip-extension hand height follows the avatar and the chair scales to meet it (cuffs off and on)`, async () => {
    const rig = await setup(name);
    for (const cuffs of [false, { on: 'ankles' }]) {
      const anim = getAnimation('standing-hip-extension', rig, { cuffs });
      const scale = anim.props.chair.scale;
      assert.ok(scale >= 0.7 && scale <= 1.6, `chair scale ${scale} within the clamp`);
      for (const u of [0, 0.5]) {
        rig.solve(anim.timeline.sample(u * anim.duration));
        const sh = rig.bonePos('LeftArm');
        for (const n of ['LeftHand', 'RightHand']) {
          const h = rig.bonePos(n);
          assert.ok(Math.abs(h.y - 0.86 * scale) < 0.04, `${n} y ${h.y.toFixed(3)} vs rail ${(0.86 * scale).toFixed(3)} (scale ${scale.toFixed(2)})`);
          assert.ok(h.y < sh.y - 0.1, `${n} rests clearly below the shoulder`);
        }
      }
    }
  });

  test(`${name}: glute-bridge-march lifts one knee at a time, hips stay level and high, feet planted`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('glute-bridge-march', rig, { cuffs: { on: 'ankles' } });
    const at = (sec) => { rig.solve(anim.timeline.sample(sec)); return {
      hipL: rig.bonePos('LeftUpLeg'), hipR: rig.bonePos('RightUpLeg'), kL: rig.bonePos('LeftLeg'), kR: rig.bonePos('RightLeg'),
      aL: rig.bonePos('LeftFoot'), aR: rig.bonePos('RightFoot'),
    }; };
    const rest = at(0), top = at(1.8 - 0.8), marchL = at(3.3), marchR = at(8.3), down = at(0);
    assert.ok(top.hipL.y > rest.hipL.y - 0.001 && marchL.hipL.y > 0.12, 'hips stay up');
    for (const s of [marchL, marchR]) {
      assert.ok(Math.abs(s.hipL.y - s.hipR.y) < 0.02, `pelvis level (${(Math.abs(s.hipL.y - s.hipR.y) * 100).toFixed(1)} cm)`);
    }
    assert.ok(marchL.aL.y > marchL.aR.y + 0.2, 'left foot lifted');
    assert.ok(marchR.aR.y > marchR.aL.y + 0.2, 'right foot lifted');
    assert.ok(marchL.hipL.distanceTo(top.hipL) < 0.03 && marchR.hipL.distanceTo(top.hipL) < 0.03, 'hips do not drop or travel');
    assert.ok(Math.abs(marchL.kL.y - marchL.hipL.y) > 0.05, 'knee moved');
    assert.ok(down.aL.distanceTo(rest.aL) < 1e-6);
  });
}

for (const name of AVATARS) {
  test(`${name}: thoracic-open-book rotates the chest about the spine axis (pelvis and chest stay put, top hand opens)`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('thoracic-open-book', rig);
    const at = (u) => { rig.solve(anim.timeline.sample(u * anim.duration)); return { hips: rig.bonePos('Hips'), chest: rig.bonePos('Spine2'), hand: rig.bonePos('LeftHand'), head: rig.bonePos('Head') }; };
    const rest = at(0), open = at(0.45);
    assert.ok(rest.hips.distanceTo(open.hips) < 0.02, 'pelvis stays planted');
    assert.ok(Math.abs(rest.chest.y - open.chest.y) < 0.03, `chest height changed by ${(open.chest.y - rest.chest.y) * 100} cm (side-bend instead of rotation?)`);
    assert.ok(Math.abs(rest.head.y - open.head.y) < 0.06, 'head stays on the mat level');
    assert.ok(rest.hand.distanceTo(open.hand) > 0.4, 'top arm opens');
  });
}
