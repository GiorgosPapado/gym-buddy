// Coach phrases, Modern Greek. Number words are neuter (reps, seconds); the feminine forms are for "last N reps".
import { makePhrases } from './build.js';

const ONES = ['μηδέν', 'ένα', 'δύο', 'τρία', 'τέσσερα', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννέα', 'δέκα', 'έντεκα', 'δώδεκα',
  'δεκατρία', 'δεκατέσσερα', 'δεκαπέντε', 'δεκαέξι', 'δεκαεπτά', 'δεκαοκτώ', 'δεκαεννέα'];
const TENS = ['', '', 'είκοσι', 'τριάντα', 'σαράντα', 'πενήντα', 'εξήντα', 'εβδομήντα', 'ογδόντα', 'ενενήντα'];
const FEM = { 1: 'μία', 2: 'δύο', 3: 'τρεις', 4: 'τέσσερις' };

export function numberWord(n) {
  n = Math.max(0, Math.round(n));
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  return String(n);
}
function duration(sec) {
  sec = Math.round(sec);
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return m === 1 ? 'ένα λεπτό' : `${numberWord(m)} λεπτά`;
  }
  return sec === 1 ? 'ένα δευτερόλεπτο' : `${numberWord(sec)} δευτερόλεπτα`;
}

export default makePhrases({
  numberWord,
  duration,
  kgWords: (kg) => `${numberWord(kg)} κιλά το καθένα`,
  to: { ankles: 'στους αστραγάλους', wrists: 'στους καρπούς' },
  from: { ankles: 'από τους αστραγάλους', wrists: 'από τους καρπούς' },
  on: (to, kg) => `Φόρεσε τα βαράκια ${to}, ${kg}.`,
  off: () => 'Βγάλε τα βαράκια.',
  offFrom: (from) => `Βγάλε τα βαράκια ${from}.`,
  move: (from, to) => `Βγάλε τα βαράκια ${from} και βάλε τα ${to}.`,
  progress: 'Ξεκίνα χωρίς βαράκια, μετά με βαράκια και λιγότερες επαναλήψεις.',
  disclaimer: 'Γενικές οδηγίες, όχι ιατρική συμβουλή.',
  setOf: (set, sets) => `Σετ ${numberWord(set)} από ${numberWord(sets)}.`,
  reps: (n) => `${numberWord(n)} επαναλήψεις`,
  rightSide: ', δεξιά πλευρά.',
  leftSide: ', αριστερή πλευρά.',
  ready: 'Έτοιμος;',
  changeSide: 'Άλλαξε πλευρά.',
  go: 'Πάμε!',
  halfway: 'Στη μέση!',
  last1: 'Τελευταία!',
  lastN: (n) => `Οι ${FEM[n] ? FEM[n] : numberWord(n)} τελευταίες, δώσε τα όλα!`,
  done: 'Η προπόνηση ολοκληρώθηκε. Μπράβο!',
  rest: (d) => `Διάλειμμα ${d}.`,
  restTen: 'Δέκα δευτερόλεπτα.',
  nextUp: (name) => `Επόμενη άσκηση: ${name}.`,
  voiceLabel: (n, network) => `Φωνή ${n} (${network ? 'χρειάζεται internet' : 'χωρίς internet'})`,
  voiceTest: {
    ok: 'Η φωνή δουλεύει.',
    fell: 'Η επιλεγμένη φωνή απέτυχε· ακούστηκε η προεπιλεγμένη.',
    failed: (why) => `Η φωνή απέτυχε: ${why}.`,
    failedPlain: 'Η φωνή απέτυχε.',
    reasons: {
      'voice off': 'οι φωνητικές οδηγίες είναι κλειστές',
      'no voice': 'δεν υπάρχει ελληνική φωνή',
      'no speech engine': 'η συσκευή δεν υποστηρίζει ομιλία',
      interrupted: 'διακόπηκε',
    },
  },
});
