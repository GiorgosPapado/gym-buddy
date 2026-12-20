// Supported locales. `tts` is the speech-synthesis language used by the coach voice.
// `status` is the editorial state of the text; the picker also checks the review ledger (see review.js).
export const SOURCE = 'en';

export const LOCALES = [
  { id: 'en', tts: 'en-US', native: 'English', status: 'stable' },
  { id: 'es', tts: 'es-ES', native: 'Español', status: 'beta' },
  { id: 'de', tts: 'de-DE', native: 'Deutsch', status: 'beta' },
  { id: 'el', tts: 'el-GR', native: 'Ελληνικά', status: 'stable' },
  // Serbian is written in Latin script. Speech voices for sr are scarce, so the coach may stay silent on some devices.
  { id: 'sr', tts: 'sr-RS', native: 'Srpski', status: 'beta' },
];

export const LOCALE_IDS = LOCALES.map((l) => l.id);
export const isLocale = (id) => LOCALE_IDS.includes(id);
export const ttsLang = (id) => (LOCALES.find((l) => l.id === id) || LOCALES[0]).tts;

/**
 * Picks the first supported language of a `navigator.languages`-style list ("es-MX" matches "es").
 * Anything unsupported (or an empty list) gives the source language.
 */
export function detectLocale(languages) {
  const list = Array.isArray(languages) ? languages : languages ? [languages] : [];
  for (const raw of list) {
    const primary = String(raw || '').toLowerCase().split(/[-_]/)[0];
    if (isLocale(primary)) return primary;
  }
  return SOURCE;
}
