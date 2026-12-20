// Weekly goal (sessions per Monday-start week) and its progress.
import { activeDays, dayNumber, weekStart } from './dates.js';

export const DEFAULT_WEEKLY_GOAL = 3;
export const MIN_WEEKLY_GOAL = 1;
export const MAX_WEEKLY_GOAL = 7;

/** A user-set goal clamped to 1-7; anything else gives the default. */
export function normalizeGoal(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(MAX_WEEKLY_GOAL, Math.max(MIN_WEEKLY_GOAL, n)) : DEFAULT_WEEKLY_GOAL;
}

/** Sessions (history entries) in the Monday-start week that holds `now`. */
export function sessionsInWeek(history, now, tz) {
  const w = weekStart(dayNumber(now, tz));
  let n = 0;
  for (const h of history || []) {
    if (h && Number.isFinite(h.date) && weekStart(dayNumber(h.date, tz)) === w) n++;
  }
  return n;
}

/** @returns {{done:number, goal:number, ratio:number, met:boolean, remaining:number}} ratio is capped at 1 (the ring). */
export function weekProgress(history, now, goal = DEFAULT_WEEKLY_GOAL, tz) {
  const g = normalizeGoal(goal);
  const done = sessionsInWeek(history, now, tz);
  return { done, goal: g, ratio: Math.min(1, done / g), met: done >= g, remaining: Math.max(0, g - done) };
}

/** Number of distinct training days in the current week (for a 7-dot week strip). */
export function activeDaysThisWeek(history, now, tz) {
  const w = weekStart(dayNumber(now, tz));
  return [...activeDays(history, tz)].filter((d) => weekStart(d) === w).length;
}
