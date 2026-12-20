import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AVATARS, setupAvatar } from './support/avatars.js';
import { getAnimation } from '../src/anim/index.js';
import other from '../src/anim/other.js';
import exercises from '../src/data/exercises/other.js';
import { MAT_THICKNESS } from '../src/scene/props.js';

const IDS = Object.keys(other);
const AIRBORNE = { 'jumping-jacks': 0.09, 'jump-rope': 0.06 }; // allowed max height above floor
const FEET_FREE = new Set(['jumping-jacks', 'jump-rope']);

const setup = setupAvatar;

test('every OTHER exercise has an animation', () => {
  for (const e of exercises) assert.ok(IDS.includes(e.id), 'missing ' + e.id);
  assert.equal(IDS.length, exercises.length);
});

for (const name of AVATARS) {
  test(`${name}: OTHER animations are grounded, planted and timed`, async () => {
    const rig = await setup(name);
    for (const id of IDS) {
      const anim = getAnimation(id, rig);
      assert.ok(anim, id);
      const floor = anim.floorY;
      const maxUp = AIRBORNE[id] ?? 0.01;
      const feet = { L: [], R: [] };
      for (let i = 0; i < 24; i++) {
        const P = anim.timeline.sample((i / 24) * anim.duration);
        rig.solve(P);
        const low = rig.lowestPoint() - floor;
        assert.ok(low > -0.012 && low < maxUp, `${id} sample ${i}: lowest ${low.toFixed(3)}`);
        feet.L.push(rig.bonePos('LeftFoot')); feet.R.push(rig.bonePos('RightFoot'));
      }
      if (!FEET_FREE.has(id)) {
        for (const s of ['L', 'R']) {
          const pts = feet[s];
          const drift = Math.max(...pts.map((p) => p.distanceTo(pts[0])));
          // standing/kneeling exercises: planted feet (hip circles etc. keep feet fixed)
          if (['hip-circles', 'wrist-circles', 'wrist-flexor-stretch', 'dumbbell-biceps-curl', 'dumbbell-overhead-triceps-extension', 'jump-rope'].includes(id) || true) {
            assert.ok(drift < 0.015 || id === 'seated-forward-fold', `${id} foot ${s} drift ${drift.toFixed(3)}`);
          }
        }
      }
      const ex = exercises.find((e) => e.id === id);
      if (ex.kind === 'reps' && ex.tempo) {
        const sum = ex.tempo.down + (ex.tempo.hold || 0) + ex.tempo.up;
        assert.ok(Math.abs(anim.duration - sum) / sum <= 0.15, `${id} duration ${anim.duration} vs ${sum}`);
      }
    }
  });
}
