// A web engine that stays silent must not hold the countdown; `not-allowed` is no failure; a cancelled voice test
// always settles; only Greek voices are used. Fake speechSynthesis; pure Node. Run: node --test tests/voice-silent.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

let current = null;
let list = [];
globalThis.window = {
  speechSynthesis: {
    getVoices: () => list, addEventListener() {},
    speak(u) { current = u; },
    cancel() { current = null; }, // like a broken engine: no callback at all
  },
};
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
const voice = await import('../src/coach/voice.js');

test('no onstart: the hold is released shortly; a started utterance keeps it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  voice.cancel();
  voice.announce(['εισαγωγή']);
  assert.ok(voice.isGuarding());
  t.mock.timers.tick(voice.START_LIMIT_MS + 1);
  assert.equal(voice.isGuarding(), false);
  current.onstart(); // late start: hold again until it ends
  assert.ok(voice.isGuarding());
  current.onend();
  assert.equal(voice.isGuarding(), false);
});

test('voices are loaded and none is Greek: no hold', () => {
  voice.cancel();
  list = [{ lang: 'en-US', voiceURI: 'en', default: true }];
  voice.getVoices();
  voice.announce(['εισαγωγή']);
  assert.equal(voice.isGuarding(), false);
  list = []; voice.getVoices();
});

test('a saved non-Greek voice is ignored', () => {
  list = [{ lang: 'en-US', voiceURI: 'en' }, { lang: 'el-GR', voiceURI: 'el' }];
  voice.getVoices();
  voice.configure({ voiceURI: 'en' });
  assert.equal(voice.pickVoice().voiceURI, 'el');
  voice.configure({ voiceURI: '' });
  list = []; voice.getVoices();
});

test('not-allowed is not a failure', async () => {
  voice.cancel();
  voice.say('α'); current.onerror({ error: 'not-allowed' });
  assert.equal(voice.getVoiceFailure(), null);
  const pending = voice.testSpeak('β'); current.onerror({ error: 'not-allowed' });
  assert.deepEqual(await pending, { ok: false, reason: 'interrupted' });
  assert.equal(voice.getVoiceFailure(), null);
});

test('cancel settles a pending voice test even when the engine sends no callback', async () => {
  voice.cancel();
  const pending = voice.testSpeak('γ');
  voice.cancel();
  assert.deepEqual(await pending, { ok: false, reason: 'interrupted' });
});
