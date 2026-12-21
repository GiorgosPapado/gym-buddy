// The only place that gives XP and gold. Gold comes from exercising alone: it is never sold, never random.
// fold() credits each history entry once (entries are taken by date, after state.lastAt). Pure: no storage, no clock.
import { dayNumber, weekStart } from '../habit/dates.js';
import { normalizeGoal } from '../habit/goals.js';
import { exerciseOf, levelOf, sessionCounts, workFrac, xpFor } from './score.js';

export const PROGRESS_VERSION = 1;
export const CURRENCY = 'gold';
export const GOLD = Object.freeze({ session: 5, levelUp: 3, weeklyGoal: 20, league: 10 });
export const PAID_SESSIONS_PER_DAY = 2;
/** Share of the XP for the 1st, 2nd, ... credit of one exercise on one day; later credits give nothing. */
export const DAILY_XP_SHARE = [1, 0.5];
const KEPT_WEEKS = 53;

export const emptyState = () => ({ v: PROGRESS_VERSION, lastAt: 0, xp: {}, gold: { earned: 0 }, day: null, weeks: {} });

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

/** A safe deep copy of a stored state; anything unusable becomes the empty value. */
export function normalizeState(raw) {
  const s = emptyState();
  const r = obj(raw);
  if (!r) return s;
  if (Number.isFinite(r.lastAt)) s.lastAt = r.lastAt;
  s.xp = { ...obj(r.xp) };
  if (Number.isFinite(r.gold?.earned) && r.gold.earned > 0) s.gold.earned = r.gold.earned;
  if (obj(r.day)) s.day = { key: r.day.key, sessions: r.day.sessions || 0, perEx: { ...r.day.perEx } };
  for (const [k, w] of Object.entries(obj(r.weeks) || {})) s.weeks[k] = { ...w };
  return s;
}

function pay(state, events, reason, amount) {
  state.gold.earned += amount;
  events.push({ type: 'gold', reason, amount });
}

function credit(state, events, entry, { tz, goal }) {
  if (entry.run > 1) return; // repeating a finished programme earns no XP or gold
  const dayKey = dayNumber(entry.date, tz);
  // Only a LATER day resets the caps, so a time-zone change backwards cannot open them again.
  if (!state.day || dayKey > state.day.key) state.day = { key: dayKey, sessions: 0, perEx: {} };
  const day = state.day;
  let sessionXp = 0;

  for (const item of Array.isArray(entry.exercises) ? entry.exercises : []) {
    const exercise = exerciseOf(item?.id);
    if (!exercise) continue;
    const frac = workFrac(item, exercise, entry.routineId);
    if (!frac) continue;
    const n = day.perEx[exercise.id] || 0;
    day.perEx[exercise.id] = n + 1;
    const xp = xpFor(exercise, frac, DAILY_XP_SHARE[n] ?? 0);
    if (!xp) continue;
    const before = state.xp[exercise.id] || 0;
    const total = before + xp;
    state.xp[exercise.id] = total;
    sessionXp += xp;
    events.push({ type: 'xp', exerciseId: exercise.id, xp, total });
    const gained = levelOf(total) - levelOf(before);
    if (gained > 0) {
      events.push({ type: 'levelUp', exerciseId: exercise.id, level: levelOf(total) });
      pay(state, events, 'levelUp', GOLD.levelUp * gained);
    }
  }

  if (!sessionCounts(entry)) return;
  day.sessions++;
  if (day.sessions <= PAID_SESSIONS_PER_DAY) pay(state, events, 'session', GOLD.session);

  const weekKey = weekStart(dayKey);
  const week = state.weeks[weekKey] || (state.weeks[weekKey] = { sessions: 0, score: 0, goal, goalPaid: false, leaguePaid: false });
  week.goal = goal;
  week.sessions++;
  // The league score stops at the goal: training more than planned cannot raise it.
  if (week.sessions <= goal) week.score += sessionXp;
  if (week.sessions < goal) return;
  if (!week.goalPaid) { week.goalPaid = true; pay(state, events, 'weeklyGoal', GOLD.weeklyGoal); }
  if (!week.leaguePaid) { week.leaguePaid = true; pay(state, events, 'league', GOLD.league); }
}

/**
 * Credits every entry newer than state.lastAt, oldest first. The input is not modified.
 * @param opts.tz minutes west of UTC or a function ts -> minutes (see habit/dates.js)
 * @param opts.goal weekly goal (sessions)
 * @returns {{state:object, events:object[]}}
 */
export function fold(prev, entries, { tz, goal } = {}) {
  const state = normalizeState(prev);
  const events = [];
  const fresh = (entries || []).filter((e) => e && Number.isFinite(e.date) && e.date > state.lastAt).sort((a, b) => a.date - b.date);
  for (const entry of fresh) {
    credit(state, events, entry, { tz, goal: normalizeGoal(goal) });
    state.lastAt = entry.date;
  }
  const old = Object.keys(state.weeks).map(Number).sort((a, b) => b - a).slice(KEPT_WEEKS);
  for (const k of old) delete state.weeks[k];
  return { state, events };
}
