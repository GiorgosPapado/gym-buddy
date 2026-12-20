// Calendar-day helpers for the habit logic. Pure: the clock and the time zone are always passed in.
// A "day number" is the count of local calendar days since 1970-01-01 (a Thursday); weeks start on Monday.
export const DAY_MS = 864e5;

/**
 * Minutes WEST of UTC at `ts` (same sign as Date#getTimezoneOffset). `tz` may be a number (fixed offset),
 * a function ts -> offset (to model DST changes in tests) or undefined (the device's own zone).
 */
export function offsetAt(ts, tz) {
  if (typeof tz === 'function') return tz(ts);
  if (typeof tz === 'number') return tz;
  return new Date(ts).getTimezoneOffset();
}

/** Local calendar day number of a timestamp. */
export const dayNumber = (ts, tz) => Math.floor((ts - offsetAt(ts, tz) * 60000) / DAY_MS);

/** Day number of the Monday of the week that holds `day`. */
export const weekStart = (day) => day - ((day + 3) % 7);

/** Set of day numbers that have at least one history entry. Entries without a finite date are ignored. */
export function activeDays(history, tz) {
  const out = new Set();
  for (const h of history || []) if (h && Number.isFinite(h.date)) out.add(dayNumber(h.date, tz));
  return out;
}
