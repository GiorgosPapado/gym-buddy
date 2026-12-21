// What to suggest on the Today screen, and programme day unlocking. Pure: routines, history, programme state and clock are passed in.
// Programme shape (from src/data/programmes.js): { id, days: [{ routineId }] }, day numbers are 1-based.
// Programme state (store gb:programme): { id, startedAt, run? }. History entries of a programme session carry `programmeId`
// and `day`, plus `run` (2, 3, ...) when a finished programme is being repeated.
import { pickToday } from '../ui/workout-engine.js';
import { dayNumber } from './dates.js';

export const QUICK_MAX_MINUTES = 10;

/** Routines of at most 10 minutes that are not warm-ups. */
export const quickRoutines = (routines) => (routines || []).filter((r) => !r.warmup && Number.isFinite(r.minutes) && r.minutes <= QUICK_MAX_MINUTES);

/**
 * Programme progress from history.
 * Only the latest run counts: the highest of `run` (from the programme state) and the runs found in history.
 * @returns {{doneDays:number[], nextDay:number|null, unlocked:boolean, finished:boolean, lastDoneDay:number|null, run:number}}
 * Day N+1 unlocks only after day N is done and on a later calendar day than the one it was done on.
 */
export function programmeStatus(programme, history, now, tz, run = 1) {
  const mine = (history || []).filter((h) => h?.programmeId === programme?.id);
  const latest = mine.reduce((n, h) => Math.max(n, h.run || 1), run || 1);
  const total = programme?.days?.length || 0;
  const doneAt = new Map(); // day -> latest local day number it was done
  for (const h of mine.filter((x) => (x.run || 1) === latest)) {
    if (!Number.isInteger(h.day) || !Number.isFinite(h.date)) continue;
    const dn = dayNumber(h.date, tz);
    if (!doneAt.has(h.day) || doneAt.get(h.day) < dn) doneAt.set(h.day, dn);
  }
  // Days count as done only while they form an unbroken run 1..k.
  let k = 0;
  while (doneAt.has(k + 1)) k++;
  const doneDays = Array.from({ length: k }, (_, i) => i + 1);
  if (k >= total) return { doneDays, nextDay: null, unlocked: false, finished: total > 0, lastDoneDay: k || null, run: latest };
  const unlocked = k === 0 || dayNumber(now, tz) > doneAt.get(k);
  return { doneDays, nextDay: k + 1, unlocked, finished: false, lastDoneDay: k || null, run: latest };
}

/**
 * Exactly one primary suggestion plus one quick alternative.
 * primary: { kind:'programme', programmeId, day, routineId } when a programme is active and its next day is unlocked,
 *          else { kind:'routine', routineId } from pickToday, else null.
 * quick: a routine id (never the primary one), rotating by `dayIndex`, or null.
 * `waitingDay` is set when the next programme day exists but unlocks tomorrow.
 */
export function suggestToday({ routines, history, programme = null, run = 1, now, tz }) {
  const dayIdx = dayNumber(now, tz);
  let primary = null;
  let waitingDay = null;
  if (programme) {
    const st = programmeStatus(programme, history, now, tz, run);
    if (st.nextDay && st.unlocked) {
      const routineId = programme.days[st.nextDay - 1]?.routineId;
      if (routineId) primary = { kind: 'programme', programmeId: programme.id, day: st.nextDay, routineId };
    } else if (st.nextDay) waitingDay = st.nextDay;
  }
  if (!primary) {
    // Quick sessions are only ever the alternative, not the suggestion of the day.
    const r = pickToday((routines || []).filter((x) => !x.quick), history || [], dayIdx);
    if (r) primary = { kind: 'routine', routineId: r.id };
  }
  const quick = quickRoutines(routines).filter((r) => r.id !== primary?.routineId);
  return { primary, quick: quick.length ? quick[dayIdx % quick.length].id : null, waitingDay };
}
