import './support/el.js';
// Pins the Greek cuff-weight voice phrases (src/coach/voice-text.js). Pure: no GLBs or browser. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/coach/voice-text.js';

const allPhrases = () => [
  T.cuffOnText('ankles'), T.cuffOnText('wrists'), T.cuffOffText(), T.cuffOffText('ankles'),
  T.cuffMoveText('ankles', 'wrists'), T.cuffMoveText('wrists', 'ankles'),
  T.cuffProgressHintText(), T.cuffDisclaimerText(), T.cuffSafetyText(),
];

test('on phrases: ankles vs wrists, fixed weight', () => {
  assert.equal(T.cuffOnText('ankles'), 'Φόρεσε τα βαράκια στους αστραγάλους, δύο κιλά το καθένα.');
  assert.equal(T.cuffOnText('wrists'), 'Φόρεσε τα βαράκια στους καρπούς, δύο κιλά το καθένα.');
  assert.equal(T.cuffOnText(null), null);
  assert.equal(T.cuffKgWords(), 'δύο κιλά το καθένα');
});
test('off and move phrases', () => {
  assert.equal(T.cuffOffText(), 'Βγάλε τα βαράκια.');
  assert.equal(T.cuffOffText('wrists'), 'Βγάλε τα βαράκια από τους καρπούς.');
  assert.equal(T.cuffMoveText('ankles', 'wrists'), 'Βγάλε τα βαράκια από τους αστραγάλους και βάλε τα στους καρπούς.');
  assert.equal(T.cuffMoveText('ankles', 'ankles'), null);
  assert.equal(T.cuffMoveText(null, 'wrists'), null);
});
test('cuffChangeText covers on, off, move and unchanged', () => {
  assert.equal(T.cuffChangeText(null, 'ankles'), T.cuffOnText('ankles'));
  assert.equal(T.cuffChangeText('wrists', null), T.cuffOffText('wrists'));
  assert.equal(T.cuffChangeText('ankles', 'wrists'), T.cuffMoveText('ankles', 'wrists'));
  assert.equal(T.cuffChangeText('ankles', 'ankles'), null);
  assert.equal(T.cuffChangeText(null, null), null);
});
test('hint, disclaimer and safety lines', () => {
  assert.equal(T.cuffProgressHintText(), 'Ξεκίνα χωρίς βαράκια, μετά με βαράκια και λιγότερες επαναλήψεις.');
  assert.match(T.cuffDisclaimerText(), /όχι ιατρική συμβουλή/);
  assert.equal(T.cuffSafetyText(), 'Αν νιώσεις πόνο στο γόνατο ή στη μέση, σταμάτα και ρώτα τον γιατρό σου αν επιμένει.');
});
test('phrases are Greek only and short enough for TTS', () => {
  for (const p of allPhrases()) {
    assert.match(p, /[Ͱ-Ͽ]/, `not Greek: ${p}`);
    assert.doesNotMatch(p, /[A-Za-z]/, `Latin letter in: ${p}`);
    assert.ok(p.length <= 140, `too long (${p.length}): ${p}`);
  }
});
test('guidance is spoken once per exercise intro, empty when cuffs are off', () => {
  assert.deepEqual(T.cuffGuidancePhrases(null), []);
  const g = T.cuffGuidancePhrases('wrists');
  assert.equal(g.length, 4);
  assert.equal(g[0], T.cuffOnText('wrists'));
  assert.ok(g.includes(T.cuffSafetyText()));
});
test('setIntro: unchanged when cuffs off, phrase only on the first set when on', () => {
  const base = { set: 0, sets: 2, kind: 'reps', reps: 8, name: 'Άρση ποδιού', first: true };
  assert.equal(T.setIntro({ ...base, cuffsOn: null }), T.setIntro(base));
  assert.doesNotMatch(T.setIntro(base), /βαράκια/);
  assert.match(T.setIntro({ ...base, cuffsOn: 'ankles' }), /^Άρση ποδιού\. Φόρεσε τα βαράκια στους αστραγάλους, δύο κιλά το καθένα\. Σετ ένα από δύο\./);
  assert.doesNotMatch(T.setIntro({ ...base, set: 1, first: false, cuffsOn: 'ankles' }), /βαράκια/);
});
