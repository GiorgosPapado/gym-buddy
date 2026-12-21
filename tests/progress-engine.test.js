// The history fields the progress ledger and habit/today.js read, as written by the workout engine.
import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, initState, reduce, summarize } from '../src/ui/workout-engine.js';
import { byId } from '../src/ui/_fixtures.js';
import { programmeStatus } from '../src/habit/today.js';

const run = (s, ...evs) => evs.reduce((st, e) => reduce(st, e), s);
const go = { type: 'skip' }; // ends a countdown or a rest
const plan = (items) => initState(buildPlan({ items }, byId));

test('hold: only active, unpaused time counts and a set needs half the hold', () => {
  let s = run(plan([{ exerciseId: 'plank', sets: 3, holdSec: 10, restSec: 5 }]), { type: 'tick', dt: 1 }, go);
  s = run(s, { type: 'pause' }, { type: 'tick', dt: 50 }, { type: 'resume' }, { type: 'tick', dt: 12 }); // full set
  s = run(s, { type: 'tick', dt: 2 }, go, go, { type: 'tick', dt: 5 }, go); // rest, then half a set, skipped
  s = run(s, go, go, { type: 'tick', dt: 4 }, go); // under half
  const [it] = summarize(s).exercises;
  assert.equal(s.status, 'done');
  assert.deepEqual([it.workSec, it.setsDone, it.planned], [19, 2, 30]);
});

test('reps: active time and sets are recorded, a skipped set is not done', () => {
  let s = run(plan([{ exerciseId: 'glute-bridge', sets: 2, reps: 4, restSec: 5 }]), go);
  s = run(s, { type: 'tick', dt: 6 }, { type: 'cycle' }, { type: 'cycle' }, go, go, go, go); // 2 of 4, then nothing
  const [it] = summarize(s).exercises;
  assert.deepEqual([it.reps, it.workSec, it.setsDone, it.planned], [2, 6, 1, 8]);
  assert.equal(summarize(run(plan([{ exerciseId: 'glute-bridge' }]), go, go)).exercises[0].setsDone, 0);
});

test('per side volume counts both sides; skipExercise keeps a half done set', () => {
  let s = run(plan([{ exerciseId: 'side-lunge', sets: 1, reps: 2 }]), go, { type: 'cycle' }, { type: 'skipExercise' });
  const [it] = summarize(s).exercises;
  assert.deepEqual([it.setsDone, it.planned], [1, 4]);
});

test('programme fields are added only when given, and programmeStatus reads them', () => {
  const s = run(plan([{ exerciseId: 'glute-bridge' }]), go);
  assert.ok(!('programmeId' in summarize(s)) && !('minutes' in summarize(s)));
  const entry = { date: Date.UTC(2026, 2, 2), ...summarize(s, { programmeId: 'p', day: 1, minutes: 8 }) };
  assert.equal(entry.minutes, 8);
  const st = programmeStatus({ id: 'p', days: [{}, {}] }, [entry], entry.date, 0);
  assert.deepEqual(st.doneDays, [1]);
});

test('rep work is scaled by the demo speed', async () => {
  const { reduce } = await import('../src/ui/workout-engine.js');
  const s = { status: 'active', paused: false, elapsed: 0, i: 0, plan: [{ kind: 'reps' }], workByItem: [0] };
  const worked = (rate) => reduce(s, { type: 'tick', dt: 2, rate }).workByItem[0];
  assert.equal(worked(2), 4);
  assert.equal(worked(0.5), 1);
  assert.equal(worked(undefined), 2);
});
