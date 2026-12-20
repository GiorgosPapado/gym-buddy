import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/coach/voice-text.js';

test('numberWord', () => {
  assert.equal(T.numberWord(12), 'δώδεκα');
  assert.equal(T.numberWord(3), 'τρία');
  assert.equal(T.numberWord(30), 'τριάντα');
  assert.equal(T.numberWord(45), 'σαράντα πέντε');
});
test('durationWords', () => {
  assert.equal(T.durationWords(30), 'τριάντα δευτερόλεπτα');
  assert.equal(T.durationWords(60), 'ένα λεπτό');
  assert.equal(T.durationWords(120), 'δύο λεπτά');
});
test('setIntro reps', () => {
  assert.equal(T.setIntro({ set: 1, sets: 3, kind: 'reps', reps: 12 }), 'Σετ δύο από τρία. Δώδεκα επαναλήψεις. Έτοιμος;');
});
test('setIntro first, hold and sides', () => {
  assert.match(T.setIntro({ set: 0, sets: 1, kind: 'hold', holdSec: 30, name: 'Σανίδα', first: true }), /^Σανίδα\. Τριάντα δευτερόλεπτα\. Έτοιμος;$/);
  assert.match(T.setIntro({ set: 0, sets: 2, kind: 'reps', reps: 8, perSide: true, side: 0 }), /αριστερή πλευρά/);
  assert.match(T.setIntro({ set: 0, sets: 2, kind: 'reps', reps: 8, perSide: true, side: 1 }), /^Άλλαξε πλευρά\./);
});
test('rest and misc phrases', () => {
  assert.equal(T.restText(30), 'Διάλειμμα τριάντα δευτερόλεπτα.');
  assert.equal(T.nextUpText('Γέφυρα γλουτών'), 'Επόμενη άσκηση: Γέφυρα γλουτών.');
  assert.equal(T.goText(), 'Πάμε!');
  assert.equal(T.lastRepsText(1), 'Τελευταία!');
  assert.equal(T.lastRepsText(2), 'Οι δύο τελευταίες, δώσε τα όλα!');
});
test('cue cadence and rotation', () => {
  const hits = [];
  for (let r = 1; r <= 12; r++) if (T.shouldCue(r, 12)) hits.push(r);
  assert.deepEqual(hits, [3, 9]);
  const next = T.makeCueRotator(['α', 'β']);
  assert.deepEqual([next(), next(), next()], ['α', 'β', 'α']);
  assert.equal(T.makeCueRotator([])(), null);
});
