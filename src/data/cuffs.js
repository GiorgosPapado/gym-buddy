// Ankle/wrist cuff weights: one fixed pair, moved between ankles and wrists.
// The load is always CUFF.kg; there is no weight setting.
import { onLocaleChange, getLocale } from '../i18n/index.js';
import { cuffText } from '../i18n/localise.js';

export const CUFF = { kg: 2, color: '#16171a' };

/** Cuff wall thickness (m): clearance used by animations for limbs resting on the mat. */
export const CUFF_THICK = 0.02;

/** Valid values of an exercise's `cuffsOn`. */
export const CUFF_POSITIONS = ['ankles', 'wrists'];

// Texts of the active locale (live bindings, updated when the locale changes; source: locales/<lang>/content.js `cuff`).
/** Appended to `safety` of every cuff exercise. */
export let CUFF_SAFETY = '';
/** Also appended to `safety` of every ankle-cuff exercise. */
export let CUFF_ACL = '';
/** Appended to side-lying-external-rotation (wrist cuffs are heavy for the rotator cuff). */
export let CUFF_HEAVY = '';
export let CUFF_PROGRESS = '';
export let CUFF_DISCLAIMER = '';

function apply() {
  const c = cuffText(getLocale());
  CUFF_SAFETY = c.safety;
  CUFF_ACL = c.ankle;
  CUFF_HEAVY = c.heavy;
  CUFF_PROGRESS = c.progress;
  CUFF_DISCLAIMER = c.disclaimer;
}
apply();
onLocaleChange(apply);
