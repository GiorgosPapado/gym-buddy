import test from 'node:test';
import assert from 'node:assert/strict';
import { exerciseOf, levelOf, plannedVolume, sessionCounts, workFrac, xpFor } from '../src/progress/score.js';

const squat = exerciseOf('bodyweight-squat'); // beginner, 3 x 12 reps
const plank = exerciseOf('forearm-plank'); // beginner, 3 x 30 s
const stepDown = exerciseOf('lateral-step-down'); // advanced, 3 x 8 per side

test('level boundaries and the cap', () => {
  for (const [xp, level] of [[0, 1], [9, 1], [10, 2], [39, 2], [40, 3], [89, 3], [90, 4], [159, 4], [160, 5], [810, 10], [3239, 18], [3240, 19], [3609, 19], [3610, 20], [1e6, 20]]) {
    assert.equal(levelOf(xp), level, `${xp} xp`);
  }
});

test('beginner, intermediate and advanced full items give 10, 15 and 20 XP', () => {
  assert.equal(xpFor(squat, 1), 10);
  assert.equal(xpFor(exerciseOf('reverse-lunge'), 1), 15);
  assert.equal(xpFor(stepDown, 1), 20);
  assert.equal(xpFor(squat, 1, 0.5), 5);
});

test('work fraction: capped at 1, under one half is nothing, a skipped set earns nothing', () => {
  assert.equal(workFrac({ id: squat.id, reps: 36, workSec: 90 }), 1);
  assert.equal(workFrac({ id: squat.id, reps: 99, workSec: 90 }), 1);
  assert.equal(workFrac({ id: squat.id, reps: 18, workSec: 40 }), 0.5);
  assert.equal(workFrac({ id: squat.id, reps: 17, workSec: 40 }), 0);
  assert.equal(workFrac({ id: squat.id, reps: 0, workSec: 40 }), 0);
  assert.equal(workFrac({ id: plank.id, reps: 0, workSec: 45 }), 0.5);
  assert.equal(workFrac({ id: plank.id, reps: 0, workSec: 0 }), 0);
  assert.equal(workFrac({ id: 'no-such-exercise', reps: 10 }), 0);
});

test('planned volume: the item, else the routine override, else the prescription', () => {
  assert.equal(plannedVolume({ planned: 8 }, squat, 'warm-up'), 8);
  assert.equal(plannedVolume({}, exerciseOf('glute-bridge'), 'warm-up'), 8); // 1 x 8 in the warm-up
  assert.equal(plannedVolume({}, squat, 'ex::bodyweight-squat'), 36);
  assert.equal(plannedVolume({}, stepDown), 48);
});

test('legacy hold items without workSec count as done', () => {
  assert.equal(workFrac({ id: plank.id, reps: 0 }), 1);
  assert.equal(workFrac({ id: squat.id, reps: 0 }), 0);
});

test('a session needs half its items done and 3 minutes of work', () => {
  const full = (workSec) => ({ id: squat.id, reps: 36, workSec });
  const none = { id: plank.id, reps: 0, workSec: 0 };
  assert.ok(sessionCounts({ exercises: [full(180)] }));
  assert.ok(!sessionCounts({ exercises: [full(179)], durationSec: 900 }));
  assert.ok(sessionCounts({ exercises: [full(180), none] }));
  assert.ok(!sessionCounts({ exercises: [full(180), none, none] }));
  assert.ok(!sessionCounts({ exercises: [] }));
  assert.ok(sessionCounts({ durationSec: 300, exercises: [{ id: squat.id, reps: 36 }] }));
});
