// Routines: structure in routine-defs.js, names and goals in src/i18n/locales/<lang>/routines.js.
// The exported array always holds the active locale's text (refilled in place when the locale changes).
import { ROUTINE_DEFS } from './routine-defs.js';
import { liveList, localiseRoutine } from '../i18n/localise.js';

export const ROUTINES = liveList(ROUTINE_DEFS, localiseRoutine);
