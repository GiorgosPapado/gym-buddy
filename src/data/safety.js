// General safety notice: shown on first run and in Settings. The texts come from the active locale
// (src/i18n/locales/<lang>/content.js); these are live bindings, updated when the locale changes.
import { onLocaleChange, getLocale } from '../i18n/index.js';
import { safetyText } from '../i18n/localise.js';

export let SAFETY_TITLE = '';
// Short always-visible disclaimer (Settings).
export let FITNESS_DISCLAIMER = '';
export let SAFETY_NOTICE = '';

function apply() {
  const s = safetyText(getLocale());
  SAFETY_TITLE = s.title;
  FITNESS_DISCLAIMER = s.disclaimer;
  SAFETY_NOTICE = s.notice;
}
apply();
onLocaleChange(apply);
