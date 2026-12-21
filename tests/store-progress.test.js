import test from 'node:test';
import assert from 'node:assert/strict';
import { addHistory, getHistory, getProgress, resetAll, setHabit, syncProgress } from '../src/store.js';

function install(initial = {}) {
  const ls = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: (k) => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: (k) => ls.delete(k),
  };
  return ls;
}
const DAY = 864e5;
const START = Date.UTC(2025, 0, 6, 12);
const squat = { id: 'bodyweight-squat', reps: 36, workSec: 250, planned: 36 };
// Old history: newest first, no workSec or planned, one routine entry with a timed item.
const legacy = (n) => Array.from({ length: n }, (_, i) => ({
  date: START + (n - 1 - i) * DAY, routineId: 'ex::x', durationSec: 400,
  exercises: [{ id: 'bodyweight-squat', reps: 36 }, { id: 'forearm-plank', reps: 0 }],
}));

test('the first sync back-fills old history once, deterministically', () => {
  const run = () => {
    install({ 'gb:history': JSON.stringify(legacy(500)) });
    const first = syncProgress({ tz: 0 });
    assert.equal(first.backfilled, true);
    assert.deepEqual(syncProgress({ tz: 0 }).events, []);
    return getProgress();
  };
  const a = run();
  assert.ok(a.gold.earned > 0);
  assert.equal(a.xp['bodyweight-squat'], 5000);
  assert.equal(a.xp['forearm-plank'], 5000);
  assert.deepEqual(run(), a);
});

test('a 501st history entry does not lower the earned gold', () => {
  install({ 'gb:history': JSON.stringify(legacy(500)) });
  syncProgress({ tz: 0 });
  const before = getProgress().gold.earned;
  addHistory({ date: START + 600 * DAY, exercises: [squat], durationSec: 300 });
  syncProgress({ tz: 0 });
  assert.equal(getHistory().length, 500);
  assert.ok(getProgress().gold.earned > before);
});

test('the saved weekly goal is used', () => {
  install();
  setHabit({ weeklyGoal: 1 });
  addHistory({ date: START, exercises: [squat], durationSec: 300 });
  const { events, backfilled } = syncProgress({ tz: 0 });
  assert.equal(backfilled, true);
  assert.ok(events.some((e) => e.reason === 'weeklyGoal'));
});

test('a record from a newer version is not overwritten; resetAll clears progress', async () => {
  const ls = install({ 'gb:progress': JSON.stringify({ v: 2, lastAt: 1, extra: true }) });
  addHistory({ date: START, exercises: [squat] });
  assert.deepEqual(syncProgress({ tz: 0 }).events, []);
  assert.equal(JSON.parse(ls.get('gb:progress')).extra, true);
  await resetAll();
  assert.equal(ls.has('gb:progress'), false);
  assert.equal(getProgress().gold.earned, 0);
});
