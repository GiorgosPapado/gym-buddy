import knees from './knees.js';
import back from './back.js';
import core from './core.js';
import shoulders from './shoulders.js';
import other from './other.js';
import { getLocale } from '../../i18n/index.js';
import { liveList, localiseExercise } from '../../i18n/localise.js';

/** Structure only (ids, numbers, flags). Text is added per locale by localiseExercise(). */
export const EXERCISE_DEFS = [...knees, ...back, ...core, ...shoulders, ...other];

let map = new Map();
// Localised exercises of the active locale; the array is refilled in place when the locale changes.
export const EXERCISES = liveList(EXERCISE_DEFS, localiseExercise, (list) => { map = new Map(list.map((e) => [e.id, e])); });

export const byId = (id) => map.get(id) || null;

export const byArea = (areaId) => EXERCISES.filter((e) => e.areas.includes(areaId));

const norm = (s) => String(s || '').toLocaleLowerCase(getLocale()).normalize('NFD').replace(/[̀-ͯ]/g, '');

export function filter({ area, equipment, level, q } = {}) {
  const query = norm(q);
  return EXERCISES.filter((e) => {
    if (area && !e.areas.includes(area)) return false;
    if (equipment && !e.equipment.includes(equipment)) return false;
    if (level && e.level !== level) return false;
    if (query && !norm(`${e.name} ${e.id} ${e.summary} ${[...e.muscles.primary, ...e.muscles.secondary].join(' ')}`).includes(query)) return false;
    return true;
  });
}
