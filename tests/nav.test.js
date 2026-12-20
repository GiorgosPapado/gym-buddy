// Android Back button decisions, the return after a declined Back and the coach download time limit.
// Pure Node. Run: node --test tests/nav.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeBackAction, returnDelta } from '../src/ui/nav.js';
import { coachState, COACH_WAIT_SEC } from '../src/ui/workout-engine.js';

test('hardware Back: confirm in a workout, exit at the root, go back elsewhere', () => {
  const base = { noticeOpen: false, inWorkout: false, hash: '#/settings', canGoBack: true };
  assert.equal(nativeBackAction({ ...base, inWorkout: true }), 'workout');
  assert.equal(nativeBackAction({ ...base, hash: '#/' }), 'exit');
  assert.equal(nativeBackAction({ ...base, hash: '' }), 'exit');
  assert.equal(nativeBackAction(base), 'back');
  assert.equal(nativeBackAction({ ...base, canGoBack: false }), 'home');
  assert.equal(nativeBackAction({ ...base, noticeOpen: true }), 'exit');
});

test('a declined Back returns to the workout entry', () => {
  assert.equal(returnDelta(3, 2), 1); // Back: one step forward again
  assert.equal(returnDelta(3, 1), 2);
  assert.equal(returnDelta(3, null), -1); // a new entry was pushed on top
});

test('a stalled download stops holding the workout', () => {
  assert.equal(coachState('loading', 0), 'loading');
  assert.equal(coachState('loading', COACH_WAIT_SEC), 'failed');
  assert.equal(coachState('ready', COACH_WAIT_SEC), 'ready');
});
