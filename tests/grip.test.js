import test from 'node:test';
import assert from 'node:assert/strict';
import { AVATARS, setupAvatar } from './support/avatars.js';
import { ANIMS, getAnimation } from '../src/anim/index.js';

// The dumbbell bar must sit the same way on every avatar, whatever its rest-pose finger splay.
// Bound in degrees between the bar and its intended orientation (level for all, vertical for the goblet squat).
// The engine keeps a well-behaved rig within ~0.1 deg, so 2 deg leaves only numerical slack.
const MAX_TILT_DEG = 2;
const VERTICAL = new Set(['goblet-squat']);

const setup = setupAvatar;

for (const name of AVATARS) {
  test(`${name}: every dumbbell exercise keeps the bar on its intended axis`, async () => {
    const rig = await setup(name);
    let checked = 0;
    for (const id of Object.keys(ANIMS)) {
      const anim = getAnimation(id, rig);
      const d = anim.props && anim.props.dumbbells;
      if (!d) continue;
      checked++;
      for (let i = 0; i < 24; i++) {
        rig.solve(anim.timeline.sample((i / 24) * anim.duration));
        for (const side of ['L', 'R']) {
          if (!d[side]) continue;
          const ay = Math.abs(rig.gripFrame(side).axis.y);
          const tilt = (VERTICAL.has(id) ? Math.acos(Math.min(1, ay)) : Math.asin(Math.min(1, ay))) * (180 / Math.PI);
          assert.ok(tilt <= MAX_TILT_DEG, `${id} sample ${i} ${side}: bar tilt ${tilt.toFixed(1)} deg`);
        }
      }
    }
    assert.ok(checked >= 8, `expected >=8 dumbbell exercises, saw ${checked}`);
  });
}
