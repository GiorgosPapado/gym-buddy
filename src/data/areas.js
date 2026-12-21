// Body areas and equipment: structure in area-defs.js, labels in src/i18n/locales/<lang>/content.js.
// The exported arrays always hold the active locale's text (refilled in place when the locale changes).
import { AREA_DEFS, EQUIPMENT_DEFS } from './area-defs.js';
import { liveList, localiseArea, localiseEquipment } from '../i18n/localise.js';

export const AREAS = liveList(AREA_DEFS, localiseArea);
export const EQUIPMENT = liveList(EQUIPMENT_DEFS, localiseEquipment);
