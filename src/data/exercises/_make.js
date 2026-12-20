// Fills schema defaults so exercise files stay readable. Output is a structure object (ids, numbers, flags); no text.
// All text is in src/i18n/locales/<lang>/exercises/<group>.js and is added by localiseExercise().
// Cuff fields: an exercise supports the cuffs when
// cuffsOn is 'ankles' | 'wrists' (then 'cuffs' is also in equipment); cuffWork is 'L'|'R'|'both'|'alt';
// cuffFlag is null | 'caution'; cuffNote is 'custom' (the locale file has a cuffCaution line) | 'heavy' (the shared heavy-load line).
// Cuffs are never on by default.
export const ex = (o) => ({
  perSide: false,
  repsPerCycle: 1,
  props: [],
  animation: null,
  cuffsOn: null,
  cuffWork: null,
  cuffStarter: false,
  cuffFlag: null,
  ...o,
});
