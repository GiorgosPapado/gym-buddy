// The on-device weekly league: you against your own past weeks. Read-only and pure; the gold is paid by ledger.js.
// The tier rewards consistency only (weeks in a row with the goal met) and pays nothing extra.
import { dayNumber, weekStart } from '../habit/dates.js';

/** Lowest number of consecutive goal weeks for each tier. */
export const LEAGUE_TIERS = [
  { id: 'bronze', weeks: 0 },
  { id: 'silver', weeks: 2 },
  { id: 'gold', weeks: 4 },
  { id: 'platinum', weeks: 8 },
];

export const tierFor = (run) => LEAGUE_TIERS.reduce((id, t) => (run >= t.weeks ? t.id : id), LEAGUE_TIERS[0].id);

/** The tier after the current one, or null at the top. */
export const nextTier = (run) => LEAGUE_TIERS.find((t) => t.weeks > run) || null;

/**
 * @param state progress state (ledger.js)
 * @returns {{weekKey:number, tier:string, run:number, sessions:number, score:number, lastScore:number, beatLast:boolean, met:boolean}}
 * `run` ends this week, or last week while this week's goal is still open.
 */
export function leagueStatus(state, now, tz) {
  const weeks = state?.weeks || {};
  const weekKey = weekStart(dayNumber(now, tz));
  const cur = weeks[weekKey];
  const met = !!cur?.goalPaid;
  let run = 0;
  for (let w = met ? weekKey : weekKey - 7; weeks[w]?.goalPaid; w -= 7) run++;
  const score = cur?.score || 0;
  const lastScore = weeks[weekKey - 7]?.score || 0;
  return { weekKey, tier: tierFor(run), run, sessions: cur?.sessions || 0, score, lastScore, beatLast: lastScore > 0 && score > lastScore, met };
}
