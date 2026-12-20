import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, initState, reduce, summarize, target } from '../src/ui/workout-engine.js';
import { EXERCISES, ROUTINES, byId } from '../src/ui/_fixtures.js';

const run = (s, ...evs) => evs.reduce((st, e) => reduce(st, e), s);
const toActive = (s) => run(s, { type: 'tick', dt: 3.1 });
const cycles = (s, n) => { for (let i = 0; i < n; i++) s = reduce(s, { type: 'cycle' }); return s; };

test('routine overrides sets/reps/holdSec/restSec', () => {
  const plan = buildPlan(ROUTINES[0], byId);
  assert.equal(plan.length, 3);
  assert.deepEqual([plan[0].sets, plan[0].reps, plan[0].restSec], [2, 8, 10]);
  assert.equal(plan[1].holdSec, 20);
  assert.equal(plan[2].sets, 2); // default from prescription
  assert.equal(plan[2].restSec, 20); // exercise restSec
});

test('countdown -> active after 3s, cycles count reps and finish set into rest', () => {
  let s = initState(buildPlan({ items: [{ exerciseId: 'glute-bridge', sets: 2, reps: 4 }] }, byId));
  assert.equal(s.status, 'countdown');
  s = reduce(s, { type: 'cycle' });
  assert.equal(s.rep, 0); // cycles ignored during countdown
  s = toActive(s);
  assert.equal(s.status, 'active');
  s = cycles(s, 3);
  assert.equal(s.rep, 3);
  s = reduce(s, { type: 'cycle' });
  assert.equal(s.status, 'rest');
  assert.equal(s.next.set, 1);
  assert.equal(s.totalReps, 4);
});

test('repsPerCycle 2 and cap at target', () => {
  const ex = { ...EXERCISES[0], id: 'x', repsPerCycle: 2 };
  let s = initState(buildPlan({ items: [{ exerciseId: 'x', sets: 1, reps: 5 }] }, () => ex));
  s = cycles(toActive(s), 2);
  assert.equal(s.rep, 4);
  s = reduce(s, { type: 'cycle' });
  assert.equal(s.status, 'done');
  assert.equal(s.totalReps, 5);
});

test('perSide runs two sides before rest', () => {
  let s = initState(buildPlan({ items: [{ exerciseId: 'side-lunge', sets: 2, reps: 2 }] }, byId));
  s = cycles(toActive(s), 2);
  assert.equal(s.status, 'countdown');
  assert.equal(s.side, 1);
  assert.ok(s.fx.some((f) => f.type === 'switchSide'));
  s = cycles(toActive(s), 2);
  assert.equal(s.status, 'rest');
  assert.deepEqual([s.next.set, s.next.side], [1, 0]);
});

test('hold uses timer, rest counts down then next item countdown', () => {
  let s = initState(buildPlan({ items: [{ exerciseId: 'plank', sets: 1, holdSec: 5, restSec: 4 }, { exerciseId: 'glute-bridge' }] }, byId));
  s = toActive(s);
  s = run(s, { type: 'tick', dt: 2 });
  assert.ok(Math.abs(s.timeLeft - 3) < 1e-9);
  s = run(s, { type: 'tick', dt: 3 });
  assert.equal(s.status, 'rest');
  assert.equal(s.next.i, 1);
  s = run(s, { type: 'tick', dt: 4 });
  assert.equal(s.status, 'countdown');
  assert.equal(s.i, 1);
});

test('pause freezes ticks and cycles', () => {
  let s = toActive(initState(buildPlan({ items: [{ exerciseId: 'glute-bridge' }] }, byId)));
  s = run(s, { type: 'pause' });
  const e = s.elapsed;
  s = run(s, { type: 'tick', dt: 5 }, { type: 'cycle' });
  assert.equal(s.rep, 0); assert.equal(s.elapsed, e);
  s = run(s, { type: 'resume' }, { type: 'cycle' });
  assert.equal(s.rep, 1);
});

test('skip, prev and adjustRep', () => {
  let s = toActive(initState(buildPlan({ items: [{ exerciseId: 'glute-bridge', sets: 2, reps: 10, restSec: 5 }] }, byId)));
  s = run(s, { type: 'adjustRep', delta: 3 });
  assert.equal(s.rep, 3);
  s = run(s, { type: 'adjustRep', delta: -9 });
  assert.equal(s.rep, 0); assert.equal(s.totalReps, 0);
  s = run(s, { type: 'cycle' }, { type: 'prev' }); // restarts set
  assert.equal(s.status, 'countdown'); assert.equal(s.rep, 0);
  s = run(s, { type: 'skip' });
  assert.equal(s.status, 'active');
  s = run(s, { type: 'skip' });
  assert.equal(s.status, 'rest');
  s = run(s, { type: 'skip' });
  assert.equal(s.status, 'countdown'); assert.equal(s.set, 1);
  s = run(s, { type: 'prev' });
  assert.equal(s.set, 0);
});

test('done state and summary', () => {
  let s = initState(buildPlan({ items: [{ exerciseId: 'glute-bridge', sets: 1, reps: 2 }] }, byId));
  s = cycles(toActive(s), 2);
  assert.equal(s.status, 'done');
  const sum = summarize(s);
  assert.equal(sum.totalReps, 2);
  assert.equal(sum.exercises[0].id, 'glute-bridge');
  assert.ok(sum.durationSec >= 3);
  assert.equal(target(initState(buildPlan({ items: [{ exerciseId: 'plank', holdSec: 12 }] }, byId))), 12);
});

test('halfway and last fx', () => {
  let s = toActive(initState(buildPlan({ items: [{ exerciseId: 'glute-bridge', sets: 1, reps: 10 }] }, byId)));
  const seen = [];
  for (let i = 0; i < 9; i++) { s = reduce(s, { type: 'cycle' }); seen.push(...s.fx.map((f) => f.type)); }
  assert.ok(seen.includes('half')); assert.ok(seen.includes('last'));
});

test('introWithCuffs: unchanged without cuffs, once-per-exercise guidance and change phrases', async () => {
  const { introWithCuffs } = await import('../src/ui/workout-engine.js');
  const V = await import('../src/coach/voice-text.js');
  const a = { set: 0, sets: 2, kind: 'reps', reps: 8, perSide: false, side: 0, name: 'Άσκηση', first: true };
  // cuffs off, nothing worn before: identical to the old intro
  assert.equal(introWithCuffs(a, null, null), V.setIntro(a));
  assert.equal(introWithCuffs({ ...a, first: false, set: 1 }, 'ankles', 'ankles'), V.setIntro({ ...a, first: false, set: 1 }));
  // first set with cuffs on: put-on phrase from setIntro + guidance once
  const on = introWithCuffs(a, null, 'ankles');
  assert.ok(on.includes(V.cuffOnText('ankles')));
  for (const p of V.cuffGuidancePhrases('ankles').slice(1)) assert.equal(on.split(p).length - 1, 1, p);
  assert.equal(on.split(V.cuffOnText('ankles')).length - 1, 1);
  // later sets and the second side never repeat cuff text
  assert.equal(introWithCuffs({ ...a, first: false, set: 1 }, 'ankles', 'ankles'), V.setIntro({ ...a, first: false, set: 1 }));
  assert.equal(introWithCuffs({ ...a, first: false, perSide: true, side: 1 }, 'ankles', 'ankles'), V.setIntro({ ...a, first: false, perSide: true, side: 1 }));
  // change between exercises
  const move = introWithCuffs(a, 'ankles', 'wrists');
  assert.ok(move.includes(V.cuffChangeText('ankles', 'wrists')) && !move.includes(V.cuffOnText('wrists')));
  const off = introWithCuffs(a, 'wrists', null);
  assert.ok(off.includes(V.cuffChangeText('wrists', null)) && !off.includes(V.cuffSafetyText()));
  // same position on consecutive exercises: no put-on again, guidance still once
  const same = introWithCuffs(a, 'ankles', 'ankles');
  assert.ok(!same.includes(V.cuffOnText('ankles')) && same.includes(V.cuffSafetyText()));
});

test('cuffs are never switched on by a routine: plan items carry no cuff state and the initial state is off', async () => {
  const { initialCuffState } = await import('../src/ui/cuffs-ui.js');
  const cuffEx = { ...byId('glute-bridge'), id: 'fake-cuff-ex', cuffsOn: 'ankles', equipment: ['none', 'cuffs'] };
  const plan = buildPlan({ items: [{ exerciseId: 'fake-cuff-ex', sets: 2 }, { exerciseId: 'plank' }] }, (id) => (id === 'fake-cuff-ex' ? cuffEx : byId(id)));
  assert.ok(plan.every((it) => !('cuffs' in it)));
  const st = initialCuffState(plan, { getPref: () => true }); // even a saved "on" is ignored inside a routine
  assert.deepEqual([...st.values()], [false, false]);
  const s = initState(plan);
  assert.ok(!('cuffs' in s));
});

test('rep counting is driven by the cycle clock: at 2x the same dt yields twice the cycles, rest/hold timers stay real-time', async () => {
  const { createCycleClock } = await import('../src/viewer3d.js');
  const run = (speed) => {
    const clock = createCycleClock();
    let s = toActive(initState(buildPlan({ items: [{ exerciseId: 'glute-bridge', sets: 1, reps: 20 }] }, byId)));
    const dur1 = 3; let reps = 0;
    for (let i = 0; i < 61; i++) { // 61 frames of 0.1 s, the way viewer3d advances: dt * speed / dur1
      const ev = clock.advance((0.1 * speed) / dur1);
      for (let c = 0; c < ev.cycles; c++) { s = reduce(s, { type: 'cycle' }); reps = s.rep; }
    }
    return reps;
  };
  assert.equal(run(1), 2);
  assert.equal(run(2), 4);
  // timers use tick dt only, independent of demo speed
  let h = toActive(initState(buildPlan({ items: [{ exerciseId: 'plank', sets: 1, holdSec: 10 }] }, byId)));
  if (h.status === 'active') { const t0 = h.timeLeft; h = reduce(h, { type: 'tick', dt: 1 }); assert.equal(t0 - h.timeLeft, 1); }
});

test('a routine can override the duration of a timed exercise', () => {
  const ex = { id: 'circles', kind: 'timed', prescription: { sets: 2, durationSec: 40 } };
  const [item] = buildPlan({ items: [{ exerciseId: 'circles', sets: 1, durationSec: 25 }] }, () => ex);
  assert.equal(item.holdSec, 25);
});
