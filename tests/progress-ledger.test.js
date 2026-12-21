import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { CURRENCY, GOLD, emptyState, fold } from '../src/progress/ledger.js';
import { LEAGUE_TIERS, leagueStatus, tierFor } from '../src/progress/league.js';
import { FEATURES, TIERS, tierCan } from '../src/entitlements/tiers.js';

const UTC = 0;
const HOUR = 36e5;
const DAY = 24 * HOUR;
const MONDAY = Date.UTC(2026, 2, 2, 10); // 2026-03-02 10:00 UTC
const squat = { id: 'bodyweight-squat', reps: 36, workSec: 250, planned: 36 };
const session = (date, exercises = [squat]) => ({ date, exercises, durationSec: 300 });
const gold = (events, reason) => events.filter((e) => e.reason === reason).reduce((n, e) => n + e.amount, 0);
const opts = { tz: UTC, goal: 3 };

test('daily cap per exercise: 100 %, 50 %, then nothing', () => {
  const { state, events } = fold(null, [0, 1, 2].map((h) => session(MONDAY + h * HOUR)), opts);
  assert.deepEqual(events.filter((e) => e.type === 'xp').map((e) => e.xp), [10, 5]);
  assert.equal(state.xp['bodyweight-squat'], 15);
  assert.equal(fold(state, [session(MONDAY + DAY)], opts).state.xp['bodyweight-squat'], 25);
});

test('at most 2 paid sessions a day', () => {
  const { events } = fold(null, [0, 1, 2, 3].map((h) => session(MONDAY + h * HOUR)), { tz: UTC, goal: 7 });
  assert.equal(gold(events, 'session'), 2 * GOLD.session);
});

test('a level-up pays once and is reported', () => {
  const { events } = fold(null, [session(MONDAY)], opts);
  assert.deepEqual(events.find((e) => e.type === 'levelUp'), { type: 'levelUp', exerciseId: 'bodyweight-squat', level: 2 });
  assert.equal(gold(events, 'levelUp'), GOLD.levelUp);
});

test('weekly goal and league gold once per week, extra sessions add no bonus and no score', () => {
  const week = [0, 1, 2, 3, 4, 5, 6].map((d) => session(MONDAY + d * DAY));
  const { state, events } = fold(null, week, opts);
  assert.equal(gold(events, 'weeklyGoal'), GOLD.weeklyGoal);
  assert.equal(gold(events, 'league'), GOLD.league);
  assert.equal(leagueStatus(state, MONDAY + 6 * DAY, UTC).score, 30);
  const next = fold(state, [0, 1, 2].map((d) => session(MONDAY + (7 + d) * DAY)), opts);
  assert.equal(gold(next.events, 'weeklyGoal'), GOLD.weeklyGoal);
});

test('sessions too short to count earn no session, weekly or league gold', () => {
  const short = [0, 1, 2].map((d) => session(MONDAY + d * DAY, [{ ...squat, workSec: 20 }]));
  const { events } = fold(null, short, opts);
  assert.equal(gold(events, 'session') + gold(events, 'weeklyGoal') + gold(events, 'league'), 0);
});

test('weeks and days follow the local zone, including a DST change', () => {
  // Athens: UTC+2, then UTC+3 from 2026-03-29 01:00 UTC.
  const athens = (ts) => (ts < Date.UTC(2026, 2, 29, 1) ? -120 : -180);
  const lastSunday = Date.UTC(2026, 2, 29, 20, 59); // Sunday 23:59 local
  const nextMonday = Date.UTC(2026, 2, 29, 21, 1); // Monday 00:01 local
  const entries = [Date.UTC(2026, 2, 27, 10), Date.UTC(2026, 2, 28, 10), lastSunday, nextMonday].map((d) => session(d));
  const { state, events } = fold(null, entries, { tz: athens, goal: 3 });
  assert.equal(gold(events, 'weeklyGoal'), GOLD.weeklyGoal);
  assert.equal(Object.keys(state.weeks).length, 2);
  assert.equal(state.day.sessions, 1); // the minute after midnight is a new day
});

test('a time zone moving backwards does not reopen the daily caps', () => {
  const first = fold(null, [session(Date.UTC(2026, 2, 3, 1)), session(Date.UTC(2026, 2, 3, 2))], opts);
  const again = fold(first.state, [session(Date.UTC(2026, 2, 3, 3))], { tz: 600, goal: 3 });
  assert.equal(again.events.filter((e) => e.type === 'xp').length, 0);
});

// Deterministic pseudo-random numbers for the property test.
const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function randomHistory(seed) {
  const r = rng(seed);
  const ids = ['bodyweight-squat', 'reverse-lunge', 'lateral-step-down', 'forearm-plank'];
  let date = MONDAY;
  return Array.from({ length: 80 }, () => {
    date += Math.floor(r() * 1.5 * DAY) + 1;
    return session(date, ids.filter(() => r() < 0.6).map((id) => ({ id, reps: Math.floor(r() * 50), workSec: Math.floor(r() * 200) })));
  });
}

test('folding in pieces equals one fold, and repeating it credits nothing', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const history = randomHistory(seed);
    const whole = fold(null, history, opts);
    const r = rng(seed + 100);
    let state = null;
    const events = [];
    for (let i = 0; i < history.length;) {
      i += 1 + Math.floor(r() * 7);
      const step = fold(state, history.slice(0, i).reverse(), opts); // the stored history is newest first
      state = step.state; events.push(...step.events);
    }
    assert.deepEqual(state, whole.state, `seed ${seed}`);
    assert.deepEqual(events, whole.events, `seed ${seed}`);
    assert.deepEqual(fold(state, history, opts).events, []);
  }
});

test('fold does not modify the state it is given', () => {
  const { state } = fold(null, [session(MONDAY)], opts);
  const copy = structuredClone(state);
  fold(state, [session(MONDAY + HOUR)], opts);
  assert.deepEqual(state, copy);
});

test('league tier follows consecutive goal weeks and pays nothing by itself', () => {
  const entries = [];
  const paid = [];
  let state = null;
  for (let w = 0; w < 9; w++) {
    const week = [0, 1, 2].map((d) => session(MONDAY + (w * 7 + d) * DAY));
    entries.push(...week);
    const step = fold(state, week, opts);
    state = step.state;
    paid.push(gold(step.events, 'league'));
  }
  assert.ok(paid.every((n) => n === GOLD.league), 'the same league gold in every tier');
  const now = MONDAY + 8 * 7 * DAY + 3 * DAY;
  const st = leagueStatus(state, now, UTC);
  assert.deepEqual([st.tier, st.run, st.met], ['platinum', 9, true]);
  assert.equal(leagueStatus(state, now + 7 * DAY, UTC).run, 9); // this week still open
  assert.equal(leagueStatus(state, now + 14 * DAY, UTC).tier, 'bronze');
  assert.deepEqual(LEAGUE_TIERS.map((t) => tierFor(t.weeks)), ['bronze', 'silver', 'gold', 'platinum']);
});

// ---- Product pins: gold comes only from exercising ----
const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const sources = () => readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.js'))
  .map((f) => ({ file: f.replaceAll('\\', '/'), text: readFileSync(join(SRC, f), 'utf8') }));

test('gold is only ever written by the ledger', () => {
  const writes = /gold\??\.earned\s*(\+\+|--|[+\-*/]?=(?!=))|\.earned\s*\+=/;
  assert.deepEqual(sources().filter((s) => writes.test(s.text)).map((s) => s.file), ['progress/ledger.js']);
  assert.equal(CURRENCY, 'gold');
});

test('no randomness and no money anywhere in progress', () => {
  for (const s of sources().filter((x) => x.file.startsWith('progress/'))) {
    assert.doesNotMatch(s.text, /Math\.random|crypto\.|\bprice\b|purchase|\bbuy\b|\bsku\b|\bmoney\b/i, s.file);
  }
});

test('nothing earned means no gold, and no tier grants gold', () => {
  assert.equal(fold(null, [], opts).state.gold.earned, 0);
  assert.equal(emptyState().gold.earned, 0);
  assert.equal(fold(null, [session(MONDAY, [{ ...squat, reps: 0 }])], opts).state.gold.earned, 0);
  assert.ok(FEATURES.every((f) => !/gold|coin|cosmetic/i.test(f)));
  for (const tier of TIERS) assert.equal(tierCan(tier, 'gold'), false);
});

test('a repeat programme run earns nothing but is not credited later either', async () => {
  const { fold } = await import('../src/progress/ledger.js');
  const entry = { date: Date.UTC(2026, 0, 7), routineId: 'x', run: 2, durationSec: 600, exercises: [{ id: 'glute-bridge', reps: 36, workSec: 600, planned: 36 }] };
  const { state, events } = fold(null, [entry], { tz: 0, goal: 1 });
  assert.deepEqual(events, []);
  assert.equal(state.gold.earned, 0);
  assert.equal(state.lastAt, entry.date);
});
