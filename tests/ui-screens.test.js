import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/ui/data.js';
import { setLocale } from '../src/i18n/index.js';
import { LOCALE_IDS } from '../src/i18n/locales.js';
import { todayHtml, progressHtml, programmeHtml, programmeSession, countsForProgramme, historyName } from '../src/ui/screens.js';
import { emptyState } from '../src/progress/ledger.js';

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
    assert.doesNotMatch(html, /(today|progress|programme|badge|tabs)\.[a-zA-Z]|undefined|NaN/, id);
  }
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

test('a programme day left early does not count', () => {
  assert.equal(countsForProgramme(false, { exercises: [{ id: 'glute-bridge', reps: 1 }], durationSec: 25 }), false);
  assert.equal(countsForProgramme(true, { exercises: [] }), true);
});

test('history names follow the active language and fall back to the stored name', () => {
  const r = D.QUICK_ROUTINES[0];
  assert.equal(historyName(D, { routineId: r.id, name: 'old' }), r.name);
  assert.equal(historyName(D, { routineId: 'gone', name: 'old' }), 'old');
});
