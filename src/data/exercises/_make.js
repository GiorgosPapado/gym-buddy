// Fills schema defaults so exercise files stay readable. Output is a full exercise object.
// Cuff fields: an exercise supports the cuffs when
// cuffsOn is 'ankles' | 'wrists' (then 'cuffs' is also in equipment); cuffWork is 'L'|'R'|'both'|'alt';
// cuffFlag is null | 'caution'; cuffCaution is a Greek guard-rail line. Cuffs are never on by default.
export const ex = (o) => ({
  perSide: false,
  repsPerCycle: 1,
  props: [],
  animation: null,
  cuffsOn: null,
  cuffWork: null,
  cuffStarter: false,
  cuffFlag: null,
  cuffCaution: null,
  ...o,
});
