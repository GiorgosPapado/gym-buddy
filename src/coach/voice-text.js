// Pure phrase generation for the voice coach (Modern Greek).
import { CUFF, CUFF_SAFETY } from '../data/cuffs.js';
const ONES = ['μηδέν', 'ένα', 'δύο', 'τρία', 'τέσσερα', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννέα', 'δέκα', 'έντεκα', 'δώδεκα',
  'δεκατρία', 'δεκατέσσερα', 'δεκαπέντε', 'δεκαέξι', 'δεκαεπτά', 'δεκαοκτώ', 'δεκαεννέα'];
const TENS = ['', '', 'είκοσι', 'τριάντα', 'σαράντα', 'πενήντα', 'εξήντα', 'εβδομήντα', 'ογδόντα', 'ενενήντα'];
/** Neuter number words (for reps, seconds). */
export function numberWord(n) {
  n = Math.max(0, Math.round(n));
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  return String(n);
}
const FEM = { 1: 'μία', 2: 'δύο', 3: 'τρεις', 4: 'τέσσερις' };
export function durationWords(sec) {
  sec = Math.round(sec);
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return m === 1 ? 'ένα λεπτό' : `${numberWord(m)} λεπτά`;
  }
  return sec === 1 ? 'ένα δευτερόλεπτο' : `${numberWord(sec)} δευτερόλεπτα`;
}
const capFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// --- Ankle/wrist cuff weights (fixed pair, CUFF.kg each) ---
/** Accusative plural with article, after "σε": "στους αστραγάλους" / "στους καρπούς". */
const CUFF_TO = { ankles: 'στους αστραγάλους', wrists: 'στους καρπούς' };
/** Accusative after "από": "από τους αστραγάλους" / "από τους καρπούς". */
const CUFF_FROM = { ankles: 'από τους αστραγάλους', wrists: 'από τους καρπούς' };
/** "δύο κιλά το καθένα" (neuter: κιλά, το καθένα). */
export const CUFF_KG_WORDS = `${numberWord(CUFF.kg)} κιλά το καθένα`;
const cuffTo = (on) => CUFF_TO[on] || null;
/** Put-on phrase, e.g. "Φόρεσε τα βαράκια στους αστραγάλους, δύο κιλά το καθένα." Null when `on` is invalid. */
export function cuffOnText(on) {
  const to = cuffTo(on);
  return to ? `Φόρεσε τα βαράκια ${to}, ${CUFF_KG_WORDS}.` : null;
}
/** Take-off phrase; `from` ('ankles'|'wrists') is optional. */
export function cuffOffText(from) {
  return CUFF_FROM[from] ? `Βγάλε τα βαράκια ${CUFF_FROM[from]}.` : 'Βγάλε τα βαράκια.';
}
/** Move phrase between exercises: "Βγάλε τα βαράκια από τους αστραγάλους και βάλε τα στους καρπούς." Null when either side is invalid or equal. */
export function cuffMoveText(from, to) {
  if (!CUFF_FROM[from] || !CUFF_TO[to] || from === to) return null;
  return `Βγάλε τα βαράκια ${CUFF_FROM[from]} και βάλε τα ${CUFF_TO[to]}.`;
}
/**
 * Phrase for a cuff state change between exercises (or null when unchanged):
 * off->on = put on, on->off = take off, ankles<->wrists = move.
 */
export function cuffChangeText(prevOn, nextOn) {
  const p = CUFF_FROM[prevOn] ? prevOn : null;
  const n = CUFF_TO[nextOn] ? nextOn : null;
  if (p === n) return null;
  if (!p) return cuffOnText(n);
  if (!n) return cuffOffText(p);
  return cuffMoveText(p, n);
}
export const cuffProgressHintText = () => 'Ξεκίνα χωρίς βαράκια, μετά με βαράκια και λιγότερες επαναλήψεις.';
export const cuffDisclaimerText = () => 'Γενικές οδηγίες, όχι ιατρική συμβουλή.';
export const cuffSafetyText = () => CUFF_SAFETY;
/** Phrases spoken once in the intro of an exercise done with cuffs (never per rep). Empty when cuffs are off. */
export function cuffGuidancePhrases(on) {
  if (!cuffTo(on)) return [];
  return [cuffOnText(on), cuffProgressHintText(), cuffSafetyText(), cuffDisclaimerText()];
}

export function setIntro({ set, sets, kind, reps, holdSec, perSide, side, name, first, cuffsOn }) {
  const parts = [];
  if (first && name) parts.push(name + '.');
  if (first && cuffTo(cuffsOn)) parts.push(cuffOnText(cuffsOn));
  if (perSide && side === 1) parts.push('Άλλαξε πλευρά.');
  else if (sets > 1) parts.push(`Σετ ${numberWord(set + 1)} από ${numberWord(sets)}.`);
  const amount = kind === 'reps' ? `${capFirst(numberWord(reps))} επαναλήψεις` : capFirst(durationWords(holdSec));
  parts.push(amount + (perSide ? (side === 1 ? ', δεξιά πλευρά.' : ', αριστερή πλευρά.') : '.'));
  parts.push('Έτοιμος;');
  return parts.join(' ');
}
export const goText = () => 'Πάμε!';
/** Greek result line of the Settings voice test ({ ok, fallback?, reason? } from voice.testSpeak). */
export function voiceTestText({ ok, fallback, reason } = {}) {
  if (ok) return fallback ? 'Η επιλεγμένη φωνή απέτυχε· ακούστηκε η προεπιλεγμένη.' : 'Η φωνή δουλεύει.';
  const why = { 'voice off': 'οι φωνητικές οδηγίες είναι κλειστές', 'no Greek voice': 'δεν υπάρχει ελληνική φωνή', 'no speech engine': 'η συσκευή δεν υποστηρίζει ομιλία', interrupted: 'διακόπηκε' }[reason];
  return why ? `Η φωνή απέτυχε: ${why}.` : 'Η φωνή απέτυχε.';
}
export function countText(n) { return numberWord(n); }
export function restText(sec) { return `Διάλειμμα ${durationWords(sec)}.`; }
export const restTenText = () => 'Δέκα δευτερόλεπτα.';
export const nextUpText = (name) => `Επόμενη άσκηση: ${name}.`;
export const halfwayText = () => 'Στη μέση!';
export function lastRepsText(remaining) { return remaining <= 1 ? 'Τελευταία!' : `Οι ${FEM[remaining] ? FEM[remaining] : numberWord(remaining)} τελευταίες, δώσε τα όλα!`; }
export const doneText = () => 'Η προπόνηση ολοκληρώθηκε. Μπράβο!';
export const switchText = () => 'Άλλαξε πλευρά.';
export function shouldCue(rep, target, every = 3) {
  return rep > 0 && rep % every === 0 && rep < target - 2 && rep !== Math.floor(target / 2);
}
export function makeCueRotator(cues = []) {
  let k = 0;
  return () => (cues.length ? cues[k++ % cues.length] : null);
}
