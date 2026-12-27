// Scoring rules for one history entry: work fraction, XP, exercise level and "does this count as a session". Pure.
// History item: { id, reps, workSec?, setsDone?, planned? }. Entries saved before workSec existed have neither.
import knees from '../data/exercises/knees.js';
import back from '../data/exercises/back.js';
import core from '../data/exercises/core.js';
import shoulders from '../data/exercises/shoulders.js';
import other from '../data/exercises/other.js';
import { ROUTINE_DEFS } from '../data/routine-defs.js';

export const MAX_LEVEL = 20;
export const BASE_XP = 10;
export const DIFFICULTY = { beginner: 1, intermediate: 1.5, advanced: 2 };
export const MIN_FRACTION = 0.5;
export const MIN_SESSION_SEC = 180;

const EXERCISE_BY_ID = new Map([...knees, ...back, ...core, ...shoulders, ...other].map((e) => [e.id, e]));
const ROUTINE_BY_ID = new Map(ROUTINE_DEFS.map((r) => [r.id, r]));

export const exerciseOf = (id) => EXERCISE_BY_ID.get(id) || null;

const isNum = (v) => Number.isFinite(v) && v >= 0;

/**
 * Planned volume of an item (reps, or seconds for hold/timed), over all sets and sides. The item's own `planned` wins;
 * older entries fall back to the routine's override and then the exercise prescription.
 */
export function plannedVolume(item, exercise, routineId) {
  if (Number.isFinite(item?.planned) && item.planned > 0) return item.planned;
  const o = ROUTINE_BY_ID.get(routineId)?.items.find((i) => i.exerciseId === exercise.id) || {};
  const p = exercise.prescription || {};
  const sets = o.sets ?? p.sets ?? 1;
  const per = (exercise.kind || 'reps') === 'reps'
    ? o.reps ?? p.reps ?? 10
    : o.holdSec ?? o.durationSec ?? p.holdSec ?? p.durationSec ?? 30;
  return sets * per * (exercise.perSide ? 2 : 1);
}

/** Share of the planned work that was done, 0..1; anything under one half is 0 (a skipped set earns nothing). */
export function workFrac(item, exercise = exerciseOf(item?.id), routineId) {
  if (!exercise) return 0;
  const timed = (exercise.kind || 'reps') !== 'reps';
  // Legacy rule: old entries recorded no hold time, so a listed hold/timed item counts as done.
  if (timed && !isNum(item.workSec)) return 1;
  const done = timed ? item.workSec : item.reps;
  if (!isNum(done)) return 0;
  const frac = Math.min(1, done / plannedVolume(item, exercise, routineId));
  return frac >= MIN_FRACTION ? frac : 0;
}

/** How many exercises of an entry were really worked on: any rep, or any seconds of a hold/timed one. Skipped ones do not count. */
export const workedCount = (entry) => (Array.isArray(entry?.exercises) ? entry.exercises : []).filter((it) => {
  const timed = (exerciseOf(it?.id)?.kind || 'reps') !== 'reps';
  // Same legacy rule as workFrac: old entries recorded no hold time.
  return timed ? !isNum(it.workSec) || it.workSec > 0 : it?.reps > 0;
}).length;

/** XP for a work fraction, before the daily cap. `factor` is the cap share (1 or 0.5). */
export const xpFor = (exercise, frac, factor = 1) =>
  (frac >= MIN_FRACTION ? Math.round(BASE_XP * (DIFFICULTY[exercise?.level] ?? 1) * Math.min(1, frac) * factor) : 0);

/** Familiarity level 1..20. It never changes the prescription. */
export const levelOf = (xp) => Math.min(MAX_LEVEL, 1 + Math.floor(Math.sqrt(Math.max(0, xp || 0) / 10)));

/** A session counts when at least half its items were done and it holds at least 3 minutes of work. */
export function sessionCounts(entry) {
  const items = Array.isArray(entry?.exercises) ? entry.exercises.filter(Boolean) : [];
  if (!items.length) return false;
  const done = items.filter((it) => workFrac(it, exerciseOf(it.id), entry.routineId) > 0).length;
  if (done * 2 < items.length) return false;
  // Old entries have no workSec: their total duration is the only time measure.
  const sec = items.some((it) => isNum(it.workSec))
    ? items.reduce((n, it) => n + (isNum(it.workSec) ? it.workSec : 0), 0)
    : entry.durationSec || 0;
  return sec >= MIN_SESSION_SEC;
}
