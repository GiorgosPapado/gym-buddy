// Coach phrases, Spanish (Spain). Machine-drafted: not yet reviewed by a native speaker.
import { makePhrases } from './build.js';

const ONES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce',
  'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós',
  'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];

export function numberWord(n) {
  n = Math.max(0, Math.round(n));
  if (n < 30) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' y ' + ONES[n % 10] : '');
  return String(n);
}
/** Number before a noun: "un", "una" for 1 (and 21, 31, ...), else the plain word. */
const before = (n, fem) => {
  const w = numberWord(n);
  if (!/uno$/.test(w)) return w;
  return w.replace(/uno$/, fem ? 'una' : n === 1 ? 'un' : 'uno').replace(/veintiuno$/, fem ? 'veintiuna' : 'veintiún');
};
function duration(sec) {
  sec = Math.round(sec);
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return m === 1 ? 'un minuto' : `${numberWord(m)} minutos`;
  }
  return sec === 1 ? 'un segundo' : `${numberWord(sec)} segundos`;
}

export default makePhrases({
  numberWord,
  duration,
  kgWords: (kg) => `${numberWord(kg)} kilos cada una`,
  to: { ankles: 'en los tobillos', wrists: 'en las muñecas' },
  from: { ankles: 'de los tobillos', wrists: 'de las muñecas' },
  on: (to, kg) => `Colócate las pesas ${to}, ${kg}.`,
  off: () => 'Quítate las pesas.',
  offFrom: (from) => `Quítate las pesas ${from}.`,
  move: (from, to) => `Quítate las pesas ${from} y colócatelas ${to}.`,
  progress: 'Empieza sin pesas y luego añádelas con menos repeticiones.',
  disclaimer: 'Pautas generales, no consejo médico.',
  setOf: (set, sets) => `Serie ${numberWord(set)} de ${numberWord(sets)}.`,
  reps: (n) => `${before(n, true)} ${n === 1 ? 'repetición' : 'repeticiones'}`,
  rightSide: ', lado derecho.',
  leftSide: ', lado izquierdo.',
  ready: '¿Listo?',
  changeSide: 'Cambia de lado.',
  go: '¡Vamos!',
  halfway: '¡Mitad!',
  last1: '¡La última!',
  lastN: (n) => `¡Las últimas ${numberWord(n)}, dalo todo!`,
  done: 'Entrenamiento completado. ¡Muy bien!',
  rest: (d) => `Descanso de ${d}.`,
  restTen: 'Diez segundos.',
  nextUp: (name) => `Siguiente ejercicio: ${name}.`,
  voiceLabel: (n, network) => `Voz ${n} (${network ? 'necesita internet' : 'sin internet'})`,
  voiceTest: {
    ok: 'La voz funciona.',
    fell: 'La voz elegida falló; se oyó la predeterminada.',
    failed: (why) => `La voz falló: ${why}.`,
    failedPlain: 'La voz falló.',
    reasons: {
      'voice off': 'las indicaciones de voz están desactivadas',
      'no voice': 'no hay ninguna voz en español en este dispositivo',
      'no speech engine': 'este dispositivo no admite voz',
      interrupted: 'interrumpido',
    },
  },
});
