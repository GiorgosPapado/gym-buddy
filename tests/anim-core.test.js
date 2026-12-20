import './support/el.js';
// Pins the core-group animations (floor contact, planted-limb drift, timing) on every avatar, cuffs off and on,
// plus the supine-heel-tap 90-degree knee and the dead-bug cuff arm-reach change. Needs the GLB/body assets.
// Run: node --test tests/anim-core.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar } from './support/avatars.js';
import { getAnimation } from '../src/anim/index.js';
import core from '../src/anim/core.js';
import coreDefs from '../src/data/exercises/core.js';
import { EXERCISES } from '../src/data/exercises/index.js';
import { CUFF_SAFETY, CUFF_ACL } from '../src/data/cuffs.js';

// The group file is structure only; the tests also read the localised text (safety, cuffCaution).
const coreIds = new Set(coreDefs.map((e) => e.id));
const exercises = EXERCISES.filter((e) => coreIds.has(e.id));

const LIMBS = [['armL', 'LeftHand'], ['armR', 'RightHand'], ['legL', 'LeftFoot'], ['legR', 'RightFoot']];
const rigs = {};
async function rigOf(name) {
  if (!rigs[name]) {
    rigs[name] = await setupAvatar(name);
  }
  return rigs[name];
}
function trueMinY(rig) {
  let min = Infinity; const v = new THREE.Vector3();
  for (const m of rig.meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 2) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < min) min = v.y; }
  }
  return min;
}

test('every core exercise has an animation', () => {
  for (const e of exercises) assert.equal(typeof core[e.id], 'function', e.id);
  assert.equal(exercises.length, Object.keys(core).length);
});

test('core cuff exercises: equipment and cuff fields are consistent', () => {
  for (const e of exercises) {
    assert.equal(e.equipment.includes('cuffs'), e.cuffsOn != null, e.id);
  }
  const hb = exercises.find((e) => e.id === 'supine-heel-tap');
  const db = exercises.find((e) => e.id === 'dead-bug');
  assert.equal(hb.cuffsOn, 'ankles');
  assert.equal(db.cuffsOn, 'wrists');
  for (const e of [hb, db]) {
    assert.equal(e.cuffWork, 'alt'); assert.ok(e.cuffStarter);
    assert.ok(e.safety.includes(CUFF_SAFETY), e.id);
    assert.ok(e.equipment.includes('none') && e.equipment.includes('mat'), e.id);
    assert.ok(e.cuffCaution, e.id);
  }
  assert.ok(hb.safety.includes(CUFF_ACL));
});

// cuffs off, then on for the exercises that support cuffs
const MODES = [['', false], [' (cuffs on)', true]];

for (const name of AVATARS) {
  for (const e of exercises) {
    for (const [suffix, cuffsOnFlag] of MODES) {
    if (cuffsOnFlag && !e.cuffsOn) continue;
    test(`${name}: ${e.id} builds, touches the floor, keeps planted limbs, has sane timing${suffix}`, async () => {
      const rig = await rigOf(name);
      const anim = getAnimation(e.id, rig, cuffsOnFlag ? { cuffs: { on: e.cuffsOn } } : undefined);
      if (cuffsOnFlag) assert.equal(anim.props.cuffs.on, e.cuffsOn);
      assert.ok(anim, 'animation built');
      // timing: reps exercises follow the tempo (x reps per cycle) within 15% (+ <=0.6 s reset)
      if (e.tempo) {
        const sum = (e.tempo.down || 0) + (e.tempo.hold || 0) + (e.tempo.up || 0);
        const want = sum * (e.repsPerCycle || 1);
        assert.ok(anim.duration >= want * 0.85 && anim.duration <= want * 1.15 + 0.6, `duration ${anim.duration} vs tempo ${want}`);
      }
      // phases fall inside the cycle
      for (const ph of e.phases) assert.ok(ph.at >= 0 && ph.at < 1);
      // limbs that are IK-planted in every key must not drift
      const planted = LIMBS.filter(([limb]) => {
        const first = anim.timeline.keys[0].pose[limb].ik;
        return first && anim.timeline.keys.every((k) => k.pose[limb].ik && k.pose[limb].ik.every((x, i) => Math.abs(x - first[i]) < 1e-9));
      });
      const ref = {};
      for (let i = 0; i < 24; i++) {
        const P = anim.timeline.sample((i / 24) * anim.duration);
        rig.solve(P);
        const low = i % 6 === 0 ? trueMinY(rig) : rig.lowestPoint();
        assert.ok(Math.abs(low - anim.floorY) < 0.01, `${e.id} sample ${i}: lowest ${low.toFixed(3)} vs floor ${anim.floorY}`);
        for (const [limb, bone] of planted) {
          const p = rig.bonePos(bone).clone();
          ref[limb] = ref[limb] || p;
          assert.ok(p.distanceTo(ref[limb]) < 0.015, `${e.id} ${limb} drifted ${(p.distanceTo(ref[limb]) * 100).toFixed(1)} cm at sample ${i}`);
        }
      }
    });
    }
  }

  test(`${name}: supine-heel-tap keeps the knees at 90 degrees and taps the mat (cuffs off and on)`, async () => {
    const rig = await rigOf(name);
    for (const opts of [undefined, { cuffs: { on: 'ankles' } }]) {
      const anim = getAnimation('supine-heel-tap', rig, opts);
      let minAnkle = Infinity;
      for (let i = 0; i < 24; i++) {
        rig.solve(anim.timeline.sample((i / 24) * anim.duration));
        for (const s of ['Left', 'Right']) {
          const h = rig.bonePos(`${s}UpLeg`), k = rig.bonePos(`${s}Leg`), a = rig.bonePos(`${s}Foot`);
          const ang = h.clone().sub(k).angleTo(a.clone().sub(k)) * 180 / Math.PI;
          assert.ok(Math.abs(ang - 90) <= 8, `${name} sample ${i} ${s} knee ${ang.toFixed(1)} deg`);
          minAnkle = Math.min(minAnkle, a.y);
        }
      }
      assert.ok(minAnkle < anim.floorY + 0.14, `${name}: heel never reaches the mat (ankle min ${minAnkle.toFixed(3)})`);
    }
  });

  test(`${name}: dead-bug cuffs off is unchanged; cuffs on only shortens the arm reach`, async () => {
    const rig = await rigOf(name);
    const off = getAnimation('dead-bug', rig);
    const on = getAnimation('dead-bug', rig, { cuffs: { on: 'wrists' } });
    assert.equal(off.props.cuffs, undefined);
    assert.equal(off.duration, on.duration);
    const reach = (a) => Math.max(...a.timeline.keys.map((k) => Math.max(k.pose.armL.elev, k.pose.armR.elev)));
    assert.equal(reach(off), 158);
    assert.ok(reach(on) < reach(off) && reach(on) >= 130, `reach on ${reach(on)}`);
    // legs (unloaded) are identical with and without cuffs
    off.timeline.keys.forEach((k, i) => {
      assert.deepEqual(on.timeline.keys[i].pose.legL, k.pose.legL);
      assert.deepEqual(on.timeline.keys[i].pose.legR, k.pose.legR);
    });
  });
}
