// Coach phrases, English (US).
import { makePhrases } from './build.js';

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

export function numberWord(n) {
  n = Math.max(0, Math.round(n));
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  return String(n);
}
function duration(sec) {
  sec = Math.round(sec);
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return m === 1 ? 'one minute' : `${numberWord(m)} minutes`;
  }
  return sec === 1 ? 'one second' : `${numberWord(sec)} seconds`;
}

export default makePhrases({
  numberWord,
  duration,
  kgWords: (kg) => `${numberWord(kg)} kilograms each`,
  to: { ankles: 'on your ankles', wrists: 'on your wrists' },
  from: { ankles: 'off your ankles', wrists: 'off your wrists' },
  on: (to, kg) => `Put the cuff weights ${to}, ${kg}.`,
  off: () => 'Take the cuff weights off.',
  offFrom: (from) => `Take the cuff weights ${from}.`,
  move: (from, to) => `Take the cuff weights ${from} and put them ${to}.`,
  progress: 'Start without the weights, then add them with fewer reps.',
  disclaimer: 'General guidance, not medical advice.',
  setOf: (set, sets) => `Set ${numberWord(set)} of ${numberWord(sets)}.`,
  reps: (n) => `${numberWord(n)} ${n === 1 ? 'rep' : 'reps'}`,
  rightSide: ', right side.',
  leftSide: ', left side.',
  ready: 'Ready?',
  changeSide: 'Switch sides.',
  go: 'Go!',
  halfway: 'Halfway!',
  last1: 'Last one!',
  lastN: (n) => `Last ${numberWord(n)}, give it everything!`,
  done: 'Workout complete. Well done!',
  rest: (d) => `Rest for ${d}.`,
  restTen: 'Ten seconds.',
  nextUp: (name) => `Next exercise: ${name}.`,
  voiceLabel: (n, network) => `Voice ${n} (${network ? 'needs internet' : 'works offline'})`,
  voiceTest: {
    ok: 'The voice works.',
    fell: 'The chosen voice failed; the default voice was used.',
    failed: (why) => `The voice failed: ${why}.`,
    failedPlain: 'The voice failed.',
    reasons: {
      'voice off': 'voice guidance is turned off',
      'no voice': 'there is no English voice on this device',
      'no speech engine': 'this device does not support speech',
      interrupted: 'interrupted',
    },
  },
});
