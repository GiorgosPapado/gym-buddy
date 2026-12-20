// Coach phrase sets and speech-synthesis languages per locale. Pure data: no DOM, no i18n state.
import el from './el.js';
import en from './en.js';
import es from './es.js';
import de from './de.js';
import sr from './sr.js';

export const PHRASES = { en, es, de, el, sr };

/** BCP-47 speech language per locale id (locales.js lists the same ids; `sr` is voice-ready ahead of its UI strings). */
export const SPEECH_LANG = { en: 'en-US', es: 'es-ES', de: 'de-DE', el: 'el-GR', sr: 'sr-RS' };

/** The phrase set of a locale; unknown ids fall back to English. */
export const phrasesFor = (locale) => PHRASES[locale] || PHRASES.en;
/** The speech language of a locale; unknown ids fall back to English. */
export const speechLang = (locale) => SPEECH_LANG[locale] || SPEECH_LANG.en;
