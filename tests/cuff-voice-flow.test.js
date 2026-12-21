import './support/el.js';
// Pins: cuff guidance is spoken in full at the exercise intro (the countdown `count` must not cancel it), the ACL line
// follows the safety line for ankles, and the spoken cuff state drives the next intro's change phrase.
// Needs: pure Node (fake speechSynthesis stub, real voice.js queue logic). Run: node --test tests/cuff-voice-flow.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { CUFF_SAFETY, CUFF_ACL } from '../src/data/cuffs.js';
import { introPartsWithCuffs, introWithCuffs } from '../src/ui/workout-engine.js';
import * as V from '../src/coach/voice-text.js';

// Fake speechSynthesis installed before voice.js is imported (it reads window at import time).
const spoken = [];
let current = null;
globalThis.window = {
  speechSynthesis: {
    getVoices: () => [], addEventListener() {},
    speak(u) { current = u; spoken.push(u.text); },
    cancel() { current = null; },
  },
};
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
const voice = await import('../src/coach/voice.js');
const finish = () => { const u = current; current = null; u && u.onend && u.onend(); };

const a = { set: 0, sets: 2, kind: 'reps', reps: 10, perSide: false, side: 0, name: 'Άσκηση', first: true };

test('reproduces the cancel: a plain priority-2 count drops the rest of a normal intro', () => {
  spoken.length = 0; voice.cancel();
  voice.say('intro', { priority: 2 }); voice.say('guidance', { priority: 1 });
  voice.say('τρία', { priority: 2 });
  assert.deepEqual(spoken, ['intro', 'τρία']);
});

test('guarded guidance is spoken in full and not cancelled by count', () => {
  spoken.length = 0; voice.cancel();
  const p = introPartsWithCuffs(a, null, 'ankles');
  voice.sayGuarded([p.intro, ...p.guidance]);
  assert.ok(voice.isGuarding());
  voice.count(3); voice.count(2); // would have cancelled before
  assert.equal(spoken.length, 1);
  for (let i = 0; i < p.guidance.length + 1; i++) finish();
  assert.deepEqual(spoken, [p.intro, ...p.guidance]);
  assert.ok(spoken.includes(CUFF_SAFETY) && spoken.includes(CUFF_ACL));
  assert.equal(voice.isGuarding(), false);
  voice.count(3);
  assert.equal(spoken.at(-1), V.countText(3));
});

test('explicit say/cancel still overrides the guard', () => {
  voice.sayGuarded(['x', 'y']); assert.ok(voice.isGuarding());
  voice.cancel(); assert.equal(voice.isGuarding(), false);
});

test('guidance parts: ACL only for ankles, nothing when cuffs off or not first set', () => {
  assert.ok(!introPartsWithCuffs(a, null, 'wrists').guidance.includes(CUFF_ACL));
  assert.ok(introPartsWithCuffs(a, null, 'wrists').guidance.includes(CUFF_SAFETY));
  assert.deepEqual(introPartsWithCuffs(a, null, null).guidance, []);
  assert.deepEqual(introPartsWithCuffs({ ...a, first: false, set: 1 }, 'ankles', 'ankles').guidance, []);
  assert.equal(introWithCuffs(a, null, null), V.setIntro(a));
});

test('mid-exercise toggle: updated spoken state yields the right change phrase next exercise', () => {
  // Exercise 1 started with cuffs off (spoken = null); user turns ankles on mid-exercise -> spoken = 'ankles'.
  // Next exercise with cuffs off must speak the take-off phrase; with the stale state it would speak none.
  const stale = introPartsWithCuffs(a, null, null).intro;
  const fresh = introPartsWithCuffs(a, 'ankles', null).intro;
  assert.ok(fresh.startsWith(V.cuffChangeText('ankles', null)));
  assert.notEqual(stale, fresh);
});
