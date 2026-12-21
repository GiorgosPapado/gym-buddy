// Daily streak with one forgiven rest day per Monday-start week. The forgiveness is automatic and free.
import { activeDays, dayNumber, weekStart } from './dates.js';

/**
 * Streak (in active days) of the run that ends at `endDay`. Walking back, a missed day is forgiven when it is the
 * first miss of its week; a second miss in the same week ends the run. Forgiven days are not counted.
 * Misses before the first ever session never count.
 */
function runEndingAt(days, endDay, first) {
  const used = new Set(); // weeks whose forgiveness is spent
  let n = 0;
  for (let d = endDay; d >= first; d--) {
    if (days.has(d)) { n++; continue; }
    const w = weekStart(d);
    if (used.has(w)) break;
    used.add(w);
  }
  return n;
}

/**
 * @param history entries { date: ms }
 * @param now injected clock (ms)
 * @param tz minutes west of UTC, a function ts -> minutes, or undefined for the device zone
 * @returns {{current:number, best:number, activeToday:boolean}}
 * Today without a session yet does not break the streak (the day is not over): the run is read from yesterday.
 */
export function dailyStreak(history, now, tz) {
  const days = activeDays(history, tz);
  const today = dayNumber(now, tz);
  if (!days.size) return { current: 0, best: 0, activeToday: false };
  const first = Math.min(...days);
  const activeToday = days.has(today);
  const current = runEndingAt(days, activeToday ? today : today - 1, first);
  let best = current;
  for (const d of days) if (d <= today) best = Math.max(best, runEndingAt(days, d, first));
  return { current, best, activeToday };
}
