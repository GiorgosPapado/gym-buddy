// Coach phrases, German (Germany). Machine-drafted: not yet reviewed by a native speaker.
import { makePhrases } from './build.js';

const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf',
  'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

export function numberWord(n) {
  n = Math.max(0, Math.round(n));
  if (n < 20) return ONES[n];
  if (n < 100) {
    const u = n % 10;
    return (u ? (u === 1 ? 'ein' : ONES[u]) + 'und' : '') + TENS[Math.floor(n / 10)];
  }
  return String(n);
}
/** Before a noun: "ein" instead of "eins" (also in "einundzwanzig"). */
const before = (n) => (n === 1 ? 'ein' : numberWord(n));
function duration(sec) {
  sec = Math.round(sec);
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return m === 1 ? 'eine Minute' : `${numberWord(m)} Minuten`;
  }
  return sec === 1 ? 'eine Sekunde' : `${numberWord(sec)} Sekunden`;
}

export default makePhrases({
  numberWord,
  duration,
  kgWords: (kg) => `je ${numberWord(kg)} Kilo`,
  to: { ankles: 'an den Knöcheln', wrists: 'an den Handgelenken' },
  from: { ankles: 'von den Knöcheln', wrists: 'von den Handgelenken' },
  on: (to, kg) => `Lege die Gewichtsmanschetten ${to} an, ${kg}.`,
  off: () => 'Nimm die Gewichtsmanschetten ab.',
  offFrom: (from) => `Nimm die Gewichtsmanschetten ${from} ab.`,
  move: (from, to) => `Nimm die Gewichtsmanschetten ${from} ab und lege sie ${to} an.`,
  progress: 'Beginne ohne Gewichte, dann mit Gewichten und weniger Wiederholungen.',
  disclaimer: 'Allgemeine Hinweise, keine medizinische Beratung.',
  setOf: (set, sets) => `Satz ${numberWord(set)} von ${numberWord(sets)}.`,
  reps: (n) => `${before(n)} ${n === 1 ? 'Wiederholung' : 'Wiederholungen'}`,
  rightSide: ', rechte Seite.',
  leftSide: ', linke Seite.',
  ready: 'Bereit?',
  changeSide: 'Seite wechseln.',
  go: 'Los geht\u2019s!',
  halfway: 'Halbzeit!',
  last1: 'Die letzte!',
  lastN: (n) => `Die letzten ${numberWord(n)}, gib alles!`,
  done: 'Training abgeschlossen. Gut gemacht!',
  rest: (d) => `Pause: ${d}.`,
  restTen: 'Zehn Sekunden.',
  nextUp: (name) => `Nächste Übung: ${name}.`,
  voiceLabel: (n, network) => `Stimme ${n} (${network ? 'braucht Internet' : 'ohne Internet'})`,
  voiceTest: {
    ok: 'Die Stimme funktioniert.',
    fell: 'Die gewählte Stimme ist ausgefallen; die Standardstimme wurde verwendet.',
    failed: (why) => `Die Stimme ist ausgefallen: ${why}.`,
    failedPlain: 'Die Stimme ist ausgefallen.',
    reasons: {
      'voice off': 'die Sprachansagen sind ausgeschaltet',
      'no voice': 'auf diesem Gerät gibt es keine deutsche Stimme',
      'no speech engine': 'dieses Gerät unterstützt keine Sprachausgabe',
      interrupted: 'unterbrochen',
    },
  },
});
