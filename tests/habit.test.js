import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyStreak } from '../src/habit/streak.js';
import { weekProgress, normalizeGoal, DEFAULT_WEEKLY_GOAL } from '../src/habit/goals.js';
import { badges, earnedBadges } from '../src/habit/badges.js';
import { suggestToday, programmeStatus, quickRoutines } from '../src/habit/today.js';
import { dayNumber, weekStart } from '../src/habit/dates.js';
import { getHabit, setHabit, getProgramme, setProgramme, resetAll } from '../src/store.js';

const UTC = 0;
const at = (iso) => Date.parse(iso);
// 2026-03-02 is a Monday.
const h = (...isos) => isos.map((i) => ({ date: at(i) }));

test('weeks start on Monday', () => {
  assert.equal(weekStart(dayNumber(at('2026-03-02T10:00:00Z'), UTC)), dayNumber(at('2026-03-02T00:00:00Z'), UTC));
  assert.equal(weekStart(dayNumber(at('2026-03-08T23:59:00Z'), UTC)), dayNumber(at('2026-03-02T00:00:00Z'), UTC));
  assert.equal(weekStart(dayNumber(at('2026-03-09T00:00:00Z'), UTC)), dayNumber(at('2026-03-09T00:00:00Z'), UTC));
});

test('streak: empty history', () => {
  assert.deepEqual(dailyStreak([], at('2026-03-04T10:00:00Z'), UTC), { current: 0, best: 0, activeToday: false });
});

test('streak: consecutive days, today still open does not break it', () => {
  const hist = h('2026-03-02T08:00:00Z', '2026-03-03T08:00:00Z');
  assert.equal(dailyStreak(hist, at('2026-03-04T07:00:00Z'), UTC).current, 2);
  const s = dailyStreak(hist, at('2026-03-03T20:00:00Z'), UTC);
  assert.equal(s.current, 2); assert.equal(s.activeToday, true);
});

test('streak: one missed day per week is forgiven, a second breaks it', () => {
  // Mon, (Tue missed), Wed, Thu -> 3 in the week
  const one = h('2026-03-02T08:00:00Z', '2026-03-04T08:00:00Z', '2026-03-05T08:00:00Z');
  assert.equal(dailyStreak(one, at('2026-03-05T20:00:00Z'), UTC).current, 3);
  // Mon, Thu only: Tue forgiven, Wed is a second miss in the week -> run is just Thu
  const two = h('2026-03-02T08:00:00Z', '2026-03-05T08:00:00Z');
  assert.equal(dailyStreak(two, at('2026-03-05T20:00:00Z'), UTC).current, 1);
});

test('streak: forgiveness resets each week', () => {
  // Fri 6 (Sun 8 missed, Mon 9 ok?) : Sat 7 missed (week 1 forgiven), Sun 8 missed would be a second miss.
  const hist = h('2026-03-05T08:00:00Z', '2026-03-06T08:00:00Z', '2026-03-08T08:00:00Z', '2026-03-10T08:00:00Z', '2026-03-11T08:00:00Z');
  // Sat 7 forgiven (week 1), Mon 9 forgiven (week 2): all connected
  assert.equal(dailyStreak(hist, at('2026-03-11T20:00:00Z'), UTC).current, 5);
});

test('streak: broken by a long gap, best remembers the earlier run', () => {
  const hist = h('2026-02-23T08:00:00Z', '2026-02-24T08:00:00Z', '2026-02-25T08:00:00Z', '2026-03-10T08:00:00Z');
  const s = dailyStreak(hist, at('2026-03-10T20:00:00Z'), UTC);
  assert.equal(s.current, 1); assert.equal(s.best, 3);
});

test('streak: midnight uses the local day, not UTC', () => {
  const tz = -120; // UTC+2
  const hist = h('2026-03-03T22:30:00Z', '2026-03-04T20:00:00Z'); // local 4 Mar 00:30 and 4 Mar 22:00 -> same local day
  assert.equal(dailyStreak(hist, at('2026-03-04T21:00:00Z'), tz).current, 1);
  const hist2 = h('2026-03-03T21:30:00Z', '2026-03-04T21:30:00Z'); // local 3 Mar 23:30 and 5 Mar 23:30? 4 Mar 21:30Z = 4 Mar 23:30
  assert.equal(dailyStreak(hist2, at('2026-03-04T21:40:00Z'), tz).current, 2);
});

test('streak: across a DST change the day count does not skip or repeat', () => {
  // Europe/Athens-like: UTC+2 until 2026-03-29 01:00Z, then UTC+3.
  const tz = (ts) => (ts < at('2026-03-29T01:00:00Z') ? -120 : -180);
  const hist = h('2026-03-27T10:00:00Z', '2026-03-28T10:00:00Z', '2026-03-29T10:00:00Z', '2026-03-30T10:00:00Z');
  assert.equal(dailyStreak(hist, at('2026-03-30T12:00:00Z'), tz).current, 4);
  // Session at 23:30 local on the 28th (21:30Z) and 00:30 local on the 30th (21:30Z on the 29th, offset +3) are two days.
  const edge = h('2026-03-28T21:30:00Z', '2026-03-29T21:30:00Z');
  assert.equal(dailyStreak(edge, at('2026-03-29T22:00:00Z'), tz).current, 2);
});

test('weekly goal: default 3, clamp 1-7, progress capped at 1', () => {
  assert.equal(DEFAULT_WEEKLY_GOAL, 3);
  assert.equal(normalizeGoal(0), 1); assert.equal(normalizeGoal(99), 7); assert.equal(normalizeGoal('x'), 3); assert.equal(normalizeGoal(undefined), 3);
  const hist = h('2026-03-01T08:00:00Z', '2026-03-02T08:00:00Z', '2026-03-02T18:00:00Z');
  const now = at('2026-03-04T08:00:00Z');
  assert.deepEqual(weekProgress(hist, now, undefined, UTC), { done: 2, goal: 3, ratio: 2 / 3, met: false, remaining: 1 });
  const p = weekProgress([...hist, ...h('2026-03-03T08:00:00Z', '2026-03-03T09:00:00Z')], now, 3, UTC);
  assert.equal(p.ratio, 1); assert.equal(p.met, true); assert.equal(p.remaining, 0);
});

test('badges: derived from history, never un-earned', () => {
  assert.equal(earnedBadges([], at('2026-03-04T08:00:00Z'), UTC).length, 0);
  const hist = h('2026-03-02T08:00:00Z', '2026-03-03T08:00:00Z', '2026-03-04T08:00:00Z');
  const ids = earnedBadges(hist, at('2026-03-04T09:00:00Z'), UTC).map((b) => b.id);
  assert.deepEqual(ids, ['sessions-1', 'streak-3']);
  const later = badges(hist, at('2026-04-20T09:00:00Z'), UTC).filter((b) => b.earned).map((b) => b.id);
  assert.ok(later.includes('streak-3') && later.includes('sessions-1'));
});

const routines = [
  { id: 'a', level: 'beginner', minutes: 20 }, { id: 'b', level: 'beginner', minutes: 20 },
  { id: 'q1', level: 'beginner', minutes: 5 }, { id: 'q2', level: 'beginner', minutes: 10 },
  { id: 'w', level: 'beginner', minutes: 5, warmup: true }, { id: 'long', level: 'beginner', minutes: 11 },
];
const programme = { id: 'p1', days: [{ routineId: 'a' }, { routineId: 'b' }, { routineId: 'a' }] };

test('quick routines are <= 10 minutes and not warm-ups', () => {
  assert.deepEqual(quickRoutines(routines).map((r) => r.id), ['q1', 'q2']);
});

test('today: no programme gives one routine plus a different quick one', () => {
  const s = suggestToday({ routines, history: [], now: at('2026-03-04T08:00:00Z'), tz: UTC });
  assert.equal(s.primary.kind, 'routine');
  assert.ok(['a', 'b', 'q1', 'q2'].includes(s.primary.routineId));
  assert.notEqual(s.quick, s.primary.routineId);
  assert.ok(['q1', 'q2'].includes(s.quick));
});

test('today: nothing available gives null', () => {
  assert.deepEqual(suggestToday({ routines: [], history: [], now: 0, tz: UTC }), { primary: null, quick: null, waitingDay: null });
});

test('programme: day 1 open, day 2 locked until a later calendar day', () => {
  const now1 = at('2026-03-04T08:00:00Z');
  assert.deepEqual(suggestToday({ routines, history: [], programme, now: now1, tz: UTC }).primary, { kind: 'programme', programmeId: 'p1', day: 1, routineId: 'a' });
  const hist = [{ date: at('2026-03-04T08:00:00Z'), programmeId: 'p1', day: 1 }];
  const same = suggestToday({ routines, history: hist, programme, now: at('2026-03-04T22:00:00Z'), tz: UTC });
  assert.equal(same.primary.kind, 'routine'); assert.equal(same.waitingDay, 2);
  assert.equal(programmeStatus(programme, hist, at('2026-03-04T22:00:00Z'), UTC).unlocked, false);
  const next = suggestToday({ routines, history: hist, programme, now: at('2026-03-05T00:01:00Z'), tz: UTC });
  assert.deepEqual(next.primary, { kind: 'programme', programmeId: 'p1', day: 2, routineId: 'b' });
});

test('programme: day 3 does not unlock if day 2 is missing; finished programme', () => {
  const skip = [{ date: at('2026-03-01T08:00:00Z'), programmeId: 'p1', day: 1 }, { date: at('2026-03-02T08:00:00Z'), programmeId: 'p1', day: 3 }];
  const st = programmeStatus(programme, skip, at('2026-03-10T08:00:00Z'), UTC);
  assert.deepEqual([st.doneDays, st.nextDay, st.unlocked], [[1], 2, true]);
  const all = [1, 2, 3].map((d) => ({ date: at(`2026-03-0${d}T08:00:00Z`), programmeId: 'p1', day: d }));
  const f = programmeStatus(programme, all, at('2026-03-10T08:00:00Z'), UTC);
  assert.equal(f.finished, true); assert.equal(f.nextDay, null);
  assert.equal(programmeStatus(programme, [{ date: 1, programmeId: 'other', day: 1 }], 5e9, UTC).doneDays.length, 0);
});

test('store: habit and programme keys round-trip and resetAll clears them', async () => {
  const ls = new Map();
  globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  assert.deepEqual(getHabit(), {}); assert.equal(getProgramme(), null);
  setHabit({ weeklyGoal: 4 }); setProgramme({ id: 'p1', startedAt: 5 });
  assert.equal(getHabit().weeklyGoal, 4); assert.deepEqual(getProgramme(), { id: 'p1', startedAt: 5 });
  setProgramme(null); assert.equal(getProgramme(), null);
  setProgramme({ id: 'p1' });
  await resetAll();
  assert.equal(ls.has('gb:habit'), false); assert.equal(ls.has('gb:programme'), false);
});
