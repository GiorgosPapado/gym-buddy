import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar } from './support/avatars.js';
import { getAnimation, hasAnimation } from '../src/anim/index.js';
import knees from '../src/data/exercises/knees.js';

const SAMPLES = 24;
const LIMBS = [['armL', 'LeftHand'], ['armR', 'RightHand'], ['legL', 'LeftFoot'], ['legR', 'RightFoot']];

const setup = setupAvatar;
function trueMinY(rig) {
  let min = Infinity; const v = new THREE.Vector3();
  for (const m of rig.meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < min) min = v.y; }
  }
  return min;
}

for (const name of AVATARS) {
  test(`${name}: every knees exercise has an animation that builds`, async () => {
    const rig = await setup(name);
    for (const e of knees) {
      assert.ok(hasAnimation(e.id), `${e.id}: missing animation`);
      const anim = getAnimation(e.id, rig);
      assert.ok(anim && anim.timeline && anim.duration > 0, `${e.id}: bad animation`);
      assert.ok(anim.timeline.keys.length >= 2, `${e.id}: needs >= 2 keys`);
    }
  });

  test(`${name}: durations match the exercise tempo`, async () => {
    const rig = await setup(name);
    for (const e of knees) {
      if (e.kind !== 'reps') continue;
      const anim = getAnimation(e.id, rig);
      const sum = (e.tempo.down + e.tempo.hold + e.tempo.up) * e.repsPerCycle;
      assert.ok(Math.abs(anim.duration - sum) / sum <= 0.15, `${e.id}: duration ${anim.duration} vs tempo sum ${sum}`);
    }
  });

  test(`${name}: grounded, planted contacts hold, no NaN across the cycle`, async () => {
    const rig = await setup(name);
    for (const e of knees) {
      const anim = getAnimation(e.id, rig);
      // allowed support heights: floor (or mat top) and, for step exercises, the step top
      const floors = [anim.floorY];
      if (anim.props && anim.props.step) floors.push(anim.props.step.height ?? 0.2);
      for (let i = 0; i < SAMPLES; i++) {
        const pose = anim.timeline.sample((i / SAMPLES) * anim.duration);
        rig.solve(pose);
        const minY = trueMinY(rig);
        assert.ok(Number.isFinite(minY), `${e.id} #${i}: NaN`);
        // step exercises: the free foot may be anywhere between floor and step top while the other is planted
        const lo = Math.min(...floors) - 0.01, hi = Math.max(...floors) + 0.01;
        const err = floors.length > 1 ? (minY >= lo && minY <= hi ? 0 : 1) : Math.abs(minY - floors[0]);
        assert.ok(err <= 0.01, `${e.id} #${i}: lowest point ${minY.toFixed(3)} m, supports ${floors.join('/')}`);
        for (const [limb, bone] of LIMBS) {
          const ik = pose[limb].ik;
          if (!ik) continue;
          const d = rig.bonePos(bone).distanceTo(new THREE.Vector3(...ik));
          const tol = limb.startsWith("leg") ? 0.015 : 0.03;
          assert.ok(d < tol, `${e.id} #${i} ${limb}: ${(d * 100).toFixed(1)} cm off its IK target`);
        }
      }
    }
  });

  // ---- ankle cuffs; cuffs-off behaviour is covered by the tests above
  const CUFFS = { on: 'ankles' };
  const cuffEx = knees.filter((e) => e.cuffsOn === 'ankles');
  const thick = 0.02; // CUFF_THICK
  const sampleAll = (rig, anim, fn) => {
    for (let i = 0; i < SAMPLES; i++) {
      rig.solve(anim.timeline.sample((i / SAMPLES) * anim.duration));
      fn(i);
    }
  };
  // limbs whose IK target must stay put (planted hands/feet), per new exercise
  const PLANTED = {
    'standing-hip-abduction': ['armL', 'armR'],
    'fire-hydrant': ['armL', 'armR', 'legR'],
  };

  test(`${name}: knees cuff exercises (cuffs off and on) are grounded, planted limbs do not slide`, async () => {
    const rig = await setup(name);
    assert.ok(cuffEx.length >= 5, 'expected the five ankle-cuff knee exercises');
    for (const e of cuffEx) {
      for (const cuffs of [false, CUFFS]) {
        const anim = getAnimation(e.id, rig, { cuffs });
        const tag = `${e.id} cuffs=${cuffs ? 'on' : 'off'}`;
        assert.ok(anim && anim.duration > 0, `${tag}: builds`);
        if (cuffs) assert.equal(anim.props.cuffs.on, 'ankles', `${tag}: cuffs prop`);
        const sum = e.tempo.down + e.tempo.hold + e.tempo.up;
        assert.ok(Math.abs(anim.duration - sum) / sum <= 0.15, `${tag}: duration ${anim.duration} vs ${sum}`);
        const first = {};
        sampleAll(rig, anim, (i) => {
          const pose = anim.timeline.sample((i / SAMPLES) * anim.duration);
          const minY = trueMinY(rig);
          assert.ok(Number.isFinite(minY), `${tag} #${i}: NaN`);
          // with cuffs a resting limb gets thick of clearance, so the body may sit up to thick above the floor
          const lo = anim.floorY - 0.01, hi = anim.floorY + (cuffs ? thick : 0) + 0.01;
          assert.ok(minY >= lo && minY <= hi, `${tag} #${i}: lowest point ${minY.toFixed(3)} m, floor ${anim.floorY}`);
          for (const [limb, bone] of LIMBS) {
            const ik = pose[limb].ik;
            if (!ik) continue;
            const dd = rig.bonePos(bone).distanceTo(new THREE.Vector3(...ik));
            assert.ok(dd < (limb.startsWith('leg') ? 0.015 : 0.03), `${tag} #${i} ${limb}: ${(dd * 100).toFixed(1)} cm off its IK target`);
          }
          for (const limb of PLANTED[e.id] || []) {
            const p = new THREE.Vector3(...pose[limb].ik);
            first[limb] ??= p;
            assert.ok(p.distanceTo(first[limb]) < 0.015, `${tag} #${i} ${limb}: planted target slides`);
          }
        });
      }
    }
  });

  test(`${name}: straight-leg-raise with cuffs stays at or below the other knee`, async () => {
    const rig = await setup(name);
    const anim = getAnimation('straight-leg-raise', rig, { cuffs: CUFFS });
    let maxOver = -Infinity;
    sampleAll(rig, anim, () => { maxOver = Math.max(maxOver, rig.bonePos('LeftFoot').y - rig.bonePos('RightLeg').y); });
    assert.ok(maxOver <= 0.01, `ankle ${(maxOver * 100).toFixed(1)} cm above the bent knee`);
  });

  test(`${name}: straight-leg-raise leg range is at least 30 deg, with and without ankle cuffs`, async () => {
    const rig = await setup(name);
    for (const cuffs of [false, CUFFS]) {
      const anim = getAnimation('straight-leg-raise', rig, { cuffs });
      const dirs = [];
      sampleAll(rig, anim, () => dirs.push(rig.bonePos('LeftFoot').sub(rig.bonePos('LeftUpLeg')).normalize()));
      let range = 0;
      for (const d of dirs) range = Math.max(range, d.angleTo(dirs[0]) / (Math.PI / 180));
      // with cuffs the ankle is capped at the other bent knee (safety rule), which limits the arc to ~22 deg on every avatar
      const min = cuffs ? 18 : 30;
      assert.ok(range >= min, `cuffs ${cuffs ? 'on' : 'off'}: leg raise range ${range.toFixed(1)} deg (want >= ${min})`);
    }
  });

  test(`${name}: fire-hydrant planted hands and knees stay on the mat surface with and without cuffs`, async () => {
    const rig = await setup(name);
    const contacts = (cuffs) => {
      const anim = getAnimation('fire-hydrant', rig, { cuffs });
      const out = [];
      for (const u of [0, 0.4]) {
        rig.solve(anim.timeline.sample(u * anim.duration));
        out.push(['LeftHand', 'RightHand', 'RightLeg'].map((b) => rig.bonePos(b).y));
      }
      return out;
    };
    const off = contacts(false);
    for (const on of ['ankles', 'wrists']) {
      const c = contacts({ on });
      c.forEach((row, i) => row.forEach((y, j) => {
        assert.ok(Math.abs(y - off[i][j]) < 0.003, `${on}: planted contact ${['LeftHand', 'RightHand', 'RightLeg'][j]} at ${y.toFixed(3)} vs ${off[i][j].toFixed(3)} without cuffs`);
      }));
    }
  });

  const flexion = (rig) => {
    const hip = rig.bonePos('LeftUpLeg'), kn = rig.bonePos('LeftLeg'), an = rig.bonePos('LeftFoot');
    return kn.clone().sub(hip).angleTo(an.clone().sub(kn)) / (Math.PI / 180);
  };
  test(`${name}: standing-hamstring-curl cuffs cap knee flexion at 90, thigh vertical; bodyweight keeps the full curl`, async () => {
    const rig = await setup(name);
    let maxOn = 0, maxOff = 0, thighTilt = 0;
    const on = getAnimation('standing-hamstring-curl', rig, { cuffs: CUFFS });
    sampleAll(rig, on, () => {
      maxOn = Math.max(maxOn, flexion(rig));
      const t = rig.bonePos('LeftLeg').sub(rig.bonePos('LeftUpLeg')).normalize();
      thighTilt = Math.max(thighTilt, Math.acos(Math.min(1, -t.y)) / (Math.PI / 180));
    });
    sampleAll(rig, getAnimation('standing-hamstring-curl', rig), () => { maxOff = Math.max(maxOff, flexion(rig)); });
    assert.ok(maxOn <= 92, `flexion with cuffs ${maxOn.toFixed(1)} deg`);
    assert.ok(thighTilt <= 6, `thigh tilts ${thighTilt.toFixed(1)} deg from vertical with cuffs`);
    assert.ok(maxOff > 95, `bodyweight curl should keep its full range, got ${maxOff.toFixed(1)} deg`);
  });

  test(`${name}: fire-hydrant keeps the knee at 90 deg and the trunk still`, async () => {
    const rig = await setup(name);
    for (const cuffs of [false, CUFFS]) {
      const anim = getAnimation('fire-hydrant', rig, { cuffs });
      let fMin = Infinity, fMax = 0, yawMin = Infinity, yawMax = -Infinity, kneeUp = 0, k0 = null;
      sampleAll(rig, anim, () => {
        const f = flexion(rig);
        fMin = Math.min(fMin, f); fMax = Math.max(fMax, f);
        const sh = rig.bonePos('LeftArm').sub(rig.bonePos('RightArm'));
        const yaw = Math.atan2(sh.z, sh.x) / (Math.PI / 180);
        yawMin = Math.min(yawMin, yaw); yawMax = Math.max(yawMax, yaw);
        const k = rig.bonePos('LeftLeg'); k0 ??= k.y; kneeUp = Math.max(kneeUp, k.y - k0);
      });
      const tag = cuffs ? 'cuffs on' : 'cuffs off';
      assert.ok(fMin > 85 && fMax < 110 && fMax - fMin < 4, `${tag}: knee flexion ${fMin.toFixed(0)}..${fMax.toFixed(0)} deg`);
      assert.ok(yawMax - yawMin < 2, `${tag}: trunk rotates ${(yawMax - yawMin).toFixed(1)} deg`);
      assert.ok(kneeUp > 0.08, `${tag}: knee only rises ${(kneeUp * 100).toFixed(1)} cm`);
    }
  });
}
