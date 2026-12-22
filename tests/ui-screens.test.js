import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/ui/data.js';
import { setLocale } from '../src/i18n/index.js';
import { LOCALE_IDS } from '../src/i18n/locales.js';
import { todayHtml, progressHtml, programmeHtml, programmeSession, countsForProgramme, historyName } from '../src/ui/screens.js';
import { emptyState, GOLD } from '../src/progress/ledger.js';
import { LEAGUE_TIERS, nextTier } from '../src/progress/league.js';
import { dayNumber, weekStart } from '../src/habit/dates.js';

const DAY = 864e5;
const now = Date.UTC(2026, 0, 7, 12);
const programme = () => D.PROGRAMMES[0];
const ctx = (o = {}) => ({ D, history: [], habit: {}, programmeState: null, progress: emptyState(), now, tz: 0, ...o });

test('screens render without missing keys in every language', async () => {
  for (const id of LOCALE_IDS) {
    await setLocale(id);
    const history = [{ date: now - DAY, routineId: D.QUICK_ROUTINES[0].id, durationSec: 400, totalReps: 20, exercises: [] }];
    const html = todayHtml(ctx({ history, programmeState: { id: programme().id } }))
      + progressHtml(ctx({ history }))
      + programmeHtml(ctx({ id: programme().id })).body;
    assert.doesNotMatch(html, /(today|progress|programme|badge|tabs|league)\.[a-zA-Z]|undefined|NaN/, id);
  }
  await setLocale('el');
});

// `run` weeks with the goal met, ending this week when `met`, else last week.
const leagueState = (run, met, score = 40, lastScore = 30) => {
  const s = emptyState(), wk = weekStart(dayNumber(now, 0));
  for (let i = 0; i < run; i++) s.weeks[(met ? wk : wk - 7) - i * 7] = { sessions: 3, score: lastScore, goal: 3, goalPaid: true, leaguePaid: true };
  s.weeks[wk] = { sessions: met ? 3 : 1, score, goal: 3, goalPaid: met, leaguePaid: met };
  return s;
};
const leagueHtml = (progress) => /<div class="card league">[^]*?<\/div><\/div>/.exec(progressHtml(ctx({ progress })))[0];

test('league card: every tier in every language, with the next tier until the top', async () => {
  assert.deepEqual([0, 2, 7, 8].map((n) => nextTier(n)?.id), ['silver', 'gold', 'platinum', undefined]);
  for (const id of LOCALE_IDS) {
    await setLocale(id);
    for (const { weeks } of LEAGUE_TIERS) assert.doesNotMatch(leagueHtml(leagueState(weeks, true)), /league\.[a-z]|undefined|NaN|\{/, `${id} ${weeks}`);
  }
  await setLocale('en');
  assert.match(leagueHtml(leagueState(2, true)), /Silver<\/span>[^]*in a row: 2<[^]*Gold at 4 weeks/);
  assert.match(leagueHtml(leagueState(8, true)), /Platinum<\/span>[^]*top tier/);
  await setLocale('el');
});

test('league card: an open week keeps the run and promises the gold; a met week reports it', async () => {
  await setLocale('en');
  const open = leagueHtml(leagueState(2, false, 10));
  assert.match(open, /in a row: 2</);
  assert.ok(open.includes(`Meet your weekly goal for +${GOLD.league} gold.`) && !open.includes('More XP than last week'));
  const met = leagueHtml(leagueState(2, true));
  assert.ok(met.includes(`Weekly goal met: +${GOLD.league} gold.`) && met.includes('More XP than last week'));
  await setLocale('el');
});

test('today offers the programme day, links every quick session and waits a day after it', () => {
  const state = { id: programme().id };
  const html = todayHtml(ctx({ programmeState: state }));
  assert.ok(html.includes(`#/workout/p::${state.id}::1`));
  for (const r of D.QUICK_ROUTINES) assert.ok(html.includes(`#/routine/${r.id}`), r.id);
  const history = [{ date: now, programmeId: state.id, day: 1 }];
  assert.ok(!todayHtml(ctx({ programmeState: state, history })).includes('#/workout/p::'));
});

test('programmeSession only resolves the unlocked next day', () => {
  const { id, days } = programme();
  assert.equal(programmeSession(D, `p::${id}::1`, [], now, 0).routine.id, days[0].routineId);
  assert.equal(programmeSession(D, `p::${id}::2`, [], now, 0), null);
  const history = [{ date: now, programmeId: id, day: 1 }];
  assert.equal(programmeSession(D, `p::${id}::2`, history, now, 0), null);
  assert.equal(programmeSession(D, `p::${id}::2`, history, now + DAY, 0).day, 2);
  assert.equal(programmeSession(D, 'p::nope::1', [], now, 0), null);
});

test('a programme day counts only as a real session, finished or not', () => {
  assert.equal(countsForProgramme({ exercises: [{ id: 'glute-bridge', reps: 1 }], durationSec: 25 }), false);
  assert.equal(countsForProgramme({ exercises: [] }), false);
});

test('the week ring ignores sessions too short to earn gold', () => {
  const short = { date: now, routineId: 'x', durationSec: 20, exercises: [{ id: 'glute-bridge', reps: 1, workSec: 20 }] };
  assert.match(todayHtml(ctx({ history: [short] })), /<b>0\/3<\/b>/);
});

test('a finished programme can be restarted and the repeat starts at day 1', () => {
  const p = programme();
  const history = p.days.map((d, i) => ({ date: now - (p.days.length - i) * DAY, programmeId: p.id, day: i + 1 }));
  const html = programmeHtml({ D, id: p.id, history, programmeState: { id: p.id }, now, tz: 0 }).body;
  assert.match(html, /data-restart="2"/);
  assert.equal(programmeSession(D, `p::${p.id}::1`, history, now, 0, 1), null);
  assert.equal(programmeSession(D, `p::${p.id}::1`, history, now, 0, 2).run, 2);
  const again = [...history, { date: now, programmeId: p.id, day: 1, run: 2 }];
  assert.equal(programmeSession(D, `p::${p.id}::2`, again, now + DAY, 0).run, 2);
});

test('history names follow the active language and fall back to the stored name', () => {
  const r = D.QUICK_ROUTINES[0];
  assert.equal(historyName(D, { routineId: r.id, name: 'old' }), r.name);
  assert.equal(historyName(D, { routineId: 'gone', name: 'old' }), 'old');
});
