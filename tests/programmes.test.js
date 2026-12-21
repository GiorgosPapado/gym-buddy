import test from 'node:test';
import assert from 'node:assert/strict';
import { getBundle, loadLocale, setLocale } from '../src/i18n/index.js';
import { ROUTINE_DEFS } from '../src/data/routine-defs.js';
import { QUICK_DEFS, PROGRAMME_DEFS } from '../src/data/programmes.js';
import { ROUTINES, QUICK_ROUTINES, ALL_ROUTINES, PROGRAMMES } from '../src/data/routines.js';
import { byId } from '../src/data/exercises/index.js';
import { buildPlan, COUNTDOWN_SEC } from '../src/ui/workout-engine.js';
import { quickRoutines, suggestToday, programmeStatus, QUICK_MAX_MINUTES } from '../src/habit/today.js';
import { flatten, compareBundles } from './support/i18n-keys.js';

await loadLocale('en');
await loadLocale('el');

const allIds = new Set([...ROUTINE_DEFS, ...QUICK_DEFS].map((r) => r.id));

/** Seconds of countdowns, work and rests, at the exercise tempo. */
function estimateSec(routine) {
  const plan = buildPlan(routine, byId);
  return plan.reduce((total, it, idx) => {
    const tempo = it.exercise.tempo;
    const work = it.kind === 'reps' ? it.reps * (tempo.down + tempo.hold + tempo.up) : it.holdSec;
    const sides = it.perSide ? 2 : 1;
    const rests = it.sets - 1 + (idx < plan.length - 1 ? 1 : 0);
    return total + it.sets * sides * (COUNTDOWN_SEC + work) + rests * it.restSec;
  }, 0);
}

test('ids are unique across routines and quick sessions, and across programmes', () => {
  assert.equal(allIds.size, ROUTINE_DEFS.length + QUICK_DEFS.length);
  assert.equal(new Set(PROGRAMME_DEFS.map((p) => p.id)).size, PROGRAMME_DEFS.length);
});

test('quick sessions: 5-10 minutes, existing exercises, honest duration, no cuff switches', () => {
  assert.equal(QUICK_DEFS.length, 4);
  for (const r of QUICK_DEFS) {
    assert.ok(r.quick && !r.warmup, r.id);
    assert.ok(r.minutes >= 5 && r.minutes <= QUICK_MAX_MINUTES, `${r.id} minutes`);
    assert.ok(r.items.length >= 5 && r.items.length <= 8, `${r.id} items`);
    for (const it of r.items) {
      assert.ok(byId(it.exerciseId), `${r.id} -> ${it.exerciseId}`);
      assert.ok(!Object.keys(it).some((k) => /cuff/i.test(k)), `${r.id} cuff key`);
    }
    const sec = estimateSec(r);
    assert.ok(sec >= 240 && sec <= r.minutes * 60, `${r.id}: estimated ${sec}s for ${r.minutes} min`);
  }
  assert.deepEqual(quickRoutines(QUICK_DEFS), QUICK_DEFS);
});

test('programmes: 4 weeks of 3 days, every routineId exists and is not a warm-up', () => {
  assert.equal(PROGRAMME_DEFS.length, 2);
  for (const p of PROGRAMME_DEFS) {
    assert.equal(p.days.length, p.weeks * p.daysPerWeek, p.id);
    assert.deepEqual([p.weeks, p.daysPerWeek], [4, 3]);
    for (const d of p.days) {
      assert.ok(allIds.has(d.routineId), `${p.id} -> ${d.routineId}`);
      assert.ok(!ROUTINE_DEFS.find((r) => r.id === d.routineId)?.warmup, `${p.id} warm-up day`);
    }
  }
});

test('en and el have name and goal for every quick session and programme, with matching keys', () => {
  for (const id of ['en', 'el']) {
    const t = getBundle(id).routines;
    assert.deepEqual(Object.keys(t.routines).sort(), [...allIds].sort(), `${id} routine ids`);
    assert.deepEqual(Object.keys(t.programmes).sort(), PROGRAMME_DEFS.map((p) => p.id).sort(), `${id} programme ids`);
    for (const [k, v] of Object.entries(flatten(t))) assert.ok(String(v).trim(), `${id} empty ${k}`);
  }
  assert.deepEqual(compareBundles(getBundle('en').routines, getBundle('el').routines), []);
});

test('the exported lists follow the locale and keep quick sessions out of ROUTINES', async () => {
  for (const id of ['en', 'el']) {
    await setLocale(id);
    const t = getBundle(id).routines;
    assert.equal(ALL_ROUTINES.length, ROUTINES.length + QUICK_ROUTINES.length);
    assert.ok(!ROUTINES.some((r) => r.quick));
    for (const r of QUICK_ROUTINES) assert.equal(r.name, t.routines[r.id].name);
    for (const p of PROGRAMMES) assert.equal(p.goal, t.programmes[p.id].goal);
  }
});

test('today: programme days resolve and quick sessions are never the primary suggestion', () => {
  const day = 86400000;
  for (let d = 0; d < 30; d++) {
    const s = suggestToday({ routines: ALL_ROUTINES, history: [], now: d * day, tz: 0 });
    assert.ok(!QUICK_DEFS.some((q) => q.id === s.primary.routineId), `day ${d}`);
    assert.ok(s.quick && s.quick !== s.primary.routineId);
  }
  for (const p of PROGRAMMES) {
    const history = p.days.map((_, i) => ({ date: i * day, programmeId: p.id, day: i + 1 }));
    assert.equal(programmeStatus(p, history, 40 * day, 0).finished, true);
    const s = suggestToday({ routines: ALL_ROUTINES, history: [], programme: p, now: 0, tz: 0 });
    assert.deepEqual(s.primary, { kind: 'programme', programmeId: p.id, day: 1, routineId: p.days[0].routineId });
  }
});
