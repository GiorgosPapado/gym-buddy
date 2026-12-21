// Milestone badges, derived from history on every call: no stored state, no migration.
// Text is looked up by the UI under the key `badge.<id>` (added in the Progress UI phase).
import { dailyStreak } from './streak.js';
import { weekStart, dayNumber } from './dates.js';

const SESSION_STEPS = [1, 10, 25, 50, 100];
const STREAK_STEPS = [3, 7, 14, 30];
const WEEK_STEPS = [2, 4, 8, 12];

/** Consecutive Monday-start weeks (ending this or last week) that have at least one session. */
export function activeWeekRun(history, now, tz) {
  const weeks = new Set((history || []).filter((h) => h && Number.isFinite(h.date)).map((h) => weekStart(dayNumber(h.date, tz))));
  let w = weekStart(dayNumber(now, tz));
  if (!weeks.has(w)) w -= 7;
  let n = 0;
  while (weeks.has(w)) { n++; w -= 7; }
  return n;
}

/**
 * @returns {{id:string, group:'sessions'|'streak'|'weeks', target:number, value:number, earned:boolean}[]}
 * `value` is the best the user has reached (for the streak the longest ever), so a badge never un-earns.
 */
export function badges(history, now, tz) {
  const sessions = (history || []).filter((h) => h && Number.isFinite(h.date)).length;
  const streak = dailyStreak(history, now, tz).best;
  const weeks = activeWeekRun(history, now, tz);
  const make = (group, steps, value) => steps.map((target) => ({ id: `${group}-${target}`, group, target, value, earned: value >= target }));
  return [...make('sessions', SESSION_STEPS, sessions), ...make('streak', STREAK_STEPS, streak), ...make('weeks', WEEK_STEPS, weeks)];
}

export const earnedBadges = (history, now, tz) => badges(history, now, tz).filter((b) => b.earned);
