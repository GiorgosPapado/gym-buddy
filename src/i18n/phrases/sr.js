// Coach phrases, Serbian (Latin script, sr-RS). Machine-drafted: not yet reviewed by a native speaker.
// Serbian is a low-resource TTS language: many phones have no sr voice, in which case the coach shows captions only.
import { makePhrases } from './build.js';

const ONES = ['nula', 'jedan', 'dva', 'tri', 'četiri', 'pet', 'šest', 'sedam', 'osam', 'devet', 'deset', 'jedanaest', 'dvanaest',
  'trinaest', 'četrnaest', 'petnaest', 'šesnaest', 'sedamnaest', 'osamnaest', 'devetnaest'];
const TENS = ['', '', 'dvadeset', 'trideset', 'četrdeset', 'pedeset', 'šezdeset', 'sedamdeset', 'osamdeset', 'devedeset'];

export function numberWord(n) {
  n = Math.max(0, Math.round(n));
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  return String(n);
}
/** Gender of the last word: feminine (sekunda, serija) or neuter (ponavljanje). */
function gendered(n, gender) {
  const w = numberWord(n);
  if (n % 100 >= 11 && n % 100 <= 19) return w;
  if (n % 10 === 1) return w.replace(/jedan$/, gender === 'f' ? 'jedna' : 'jedno');
  if (n % 10 === 2 && gender === 'f') return w.replace(/dva$/, 'dve');
  return w;
}
/** Noun form after a number: one / 2-4 / other (also for 11-14). */
function form(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && !(m100 >= 12 && m100 <= 14)) return few;
  return many;
}
function duration(sec) {
  sec = Math.round(sec);
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return `${numberWord(m)} ${form(m, 'minut', 'minuta', 'minuta')}`;
  }
  return `${gendered(sec, 'f')} ${form(sec, 'sekunda', 'sekunde', 'sekundi')}`;
}

export default makePhrases({
  numberWord,
  duration,
  kgWords: (kg) => `po ${numberWord(kg)} ${form(kg, 'kilogram', 'kilograma', 'kilograma')}`,
  to: { ankles: 'na gležnjeve', wrists: 'na ručne zglobove' },
  from: { ankles: 'sa gležnjeva', wrists: 'sa ručnih zglobova' },
  on: (to, kg) => `Stavi tegove ${to}, ${kg}.`,
  off: () => 'Skini tegove.',
  offFrom: (from) => `Skini tegove ${from}.`,
  move: (from, to) => `Skini tegove ${from} i stavi ih ${to}.`,
  progress: 'Počni bez tegova, pa ih dodaj uz manje ponavljanja.',
  disclaimer: 'Opšte smernice, nisu medicinski savet.',
  setOf: (set, sets) => `Serija ${numberWord(set)} od ${numberWord(sets)}.`,
  reps: (n) => `${gendered(n, 'n')} ${form(n, 'ponavljanje', 'ponavljanja', 'ponavljanja')}`,
  rightSide: ', desna strana.',
  leftSide: ', leva strana.',
  ready: 'Spreman?',
  changeSide: 'Promeni stranu.',
  go: 'Idemo!',
  halfway: 'Pola!',
  last1: 'Poslednje!',
  lastN: (n) => `Poslednjih ${numberWord(n)}, daj sve od sebe!`,
  done: 'Trening je završen. Bravo!',
  rest: (d) => `Pauza ${d}.`,
  restTen: 'Deset sekundi.',
  nextUp: (name) => `Sledeća vežba: ${name}.`,
  voiceLabel: (n, network) => `Glas ${n} (${network ? 'treba internet' : 'bez interneta'})`,
  voiceTest: {
    ok: 'Glas radi.',
    fell: 'Izabrani glas nije uspeo; čuo se podrazumevani.',
    failed: (why) => `Glas nije uspeo: ${why}.`,
    failedPlain: 'Glas nije uspeo.',
    reasons: {
      'voice off': 'glasovna uputstva su isključena',
      'no voice': 'na ovom uređaju nema srpskog glasa',
      'no speech engine': 'ovaj uređaj ne podržava govor',
      interrupted: 'prekinuto',
    },
  },
});
