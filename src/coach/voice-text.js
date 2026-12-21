// Phrase generation for the voice coach. The wording and grammar of each language live in src/i18n/phrases/<id>.js;
// this module picks the set of the coach language (the active i18n locale unless voice.js set one explicitly).
import { CUFF_SAFETY } from '../data/cuffs.js';
import { getLocale } from '../i18n/index.js';
import { phrasesFor } from '../i18n/phrases/index.js';

let override = null;
/** Pins the coach phrase language (a locale id such as 'sr'); null follows the active i18n locale. */
export function setPhraseLocale(id) { override = id || null; }
export const phraseLocale = () => override || getLocale();
const P = () => phrasesFor(phraseLocale());

/** Number words (reps, seconds) in the coach language. */
export const numberWord = (n) => P().numberWord(n);
export const durationWords = (sec) => P().durationWords(sec);

// --- Ankle/wrist cuff weights (fixed pair, CUFF.kg each) ---
/** Spoken weight, e.g. "δύο κιλά το καθένα" (evaluated per call: follows the coach language). */
export const cuffKgWords = () => P().cuffKgWords;
/** Put-on phrase. Null when `on` is invalid. */
export const cuffOnText = (on) => P().cuffOnText(on);
/** Take-off phrase; `from` ('ankles'|'wrists') is optional. */
export const cuffOffText = (from) => P().cuffOffText(from);
/** Move phrase between exercises. Null when either side is invalid or equal. */
export const cuffMoveText = (from, to) => P().cuffMoveText(from, to);
/** Phrase for a cuff state change between exercises (or null when unchanged): off->on, on->off, ankles<->wrists. */
export const cuffChangeText = (prevOn, nextOn) => P().cuffChangeText(prevOn, nextOn);
export const cuffProgressHintText = () => P().cuffProgressHintText();
export const cuffDisclaimerText = () => P().cuffDisclaimerText();
export const cuffSafetyText = () => CUFF_SAFETY;
/** Phrases spoken once in the intro of an exercise done with cuffs (never per rep). Empty when cuffs are off. */
export function cuffGuidancePhrases(on) {
  if (!P().cuffHasPosition(on)) return [];
  return [cuffOnText(on), cuffProgressHintText(), cuffSafetyText(), cuffDisclaimerText()];
}

export const setIntro = (args) => P().setIntro(args);
export const goText = () => P().goText();
/** Result line of the Settings voice test ({ ok, fallback?, reason? } from voice.testSpeak), in the coach language. */
export const voiceTestText = (r) => P().voiceTestText(r);
/** Label of the n-th (1-based) selectable voice. */
export const voiceLabel = (n, network) => P().voiceLabel(n, network);
export const countText = (n) => P().countText(n);
export const restText = (sec) => P().restText(sec);
export const restTenText = () => P().restTenText();
export const nextUpText = (name) => P().nextUpText(name);
export const halfwayText = () => P().halfwayText();
export const lastRepsText = (remaining) => P().lastRepsText(remaining);
export const doneText = () => P().doneText();
export const switchText = () => P().switchText();
export function shouldCue(rep, target, every = 3) {
  return rep > 0 && rep % every === 0 && rep < target - 2 && rep !== Math.floor(target / 2);
}
export function makeCueRotator(cues = []) {
  let k = 0;
  return () => (cues.length ? cues[k++ % cues.length] : null);
}
