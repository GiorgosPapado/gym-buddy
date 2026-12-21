// Routines: structure in routine-defs.js, names and goals in src/i18n/locales/<lang>/routines.js.
// The exported arrays always hold the active locale's text (refilled in place when the locale changes).
// Quick sessions and programmes are defined in programmes.js. Quick sessions are kept out of ROUTINES:
// ALL_ROUTINES is the list for Today suggestions and for looking up a routine by id.
import { ROUTINE_DEFS } from './routine-defs.js';
import { QUICK_DEFS, PROGRAMME_DEFS } from './programmes.js';
import { liveList, localiseRoutine, localiseProgramme } from '../i18n/localise.js';

export const ROUTINES = liveList(ROUTINE_DEFS, localiseRoutine);
export const QUICK_ROUTINES = liveList(QUICK_DEFS, localiseRoutine);
export const ALL_ROUTINES = liveList([...ROUTINE_DEFS, ...QUICK_DEFS], localiseRoutine);
export const PROGRAMMES = liveList(PROGRAMME_DEFS, localiseProgramme);
