// Sentences are spoken in full: counts wait or are dropped, announcements are not cut, a silent engine cannot hang
// the queue, and web errors are reported. Fake speechSynthesis; pure Node. Run: node --test tests/voice-queue.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { countText, voiceTestText } from '../src/coach/voice-text.js';

const spoken = [];
let current = null;
globalThis.window = {
  speechSynthesis: {
    getVoices: () => [], addEventListener() {},
    speak(u) { current = u; spoken.push(u.text); },
    cancel() { const u = current; current = null; u?.onerror?.({ error: 'interrupted' }); },
  },
};
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
const voice = await import('../src/coach/voice.js');
const finish = () => { const u = current; current = null; u?.onend?.(); };
const fail = (error) => { const u = current; current = null; u?.onerror?.({ error }); };
const reset = () => { voice.cancel(); spoken.length = 0; };

test('a count never cuts a sentence: only the latest number follows it', () => {
  reset();
  voice.say('Στη μέση!');
  voice.count(5); voice.count(6);
  assert.deepEqual(spoken, ['Στη μέση!']);
  finish();
  assert.deepEqual(spoken, ['Στη μέση!', countText(6)]);
});

test('a stale number is dropped', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  reset();
  voice.say('μια μεγάλη οδηγία');
  voice.count(4);
  t.mock.timers.tick(voice.COUNT_STALE_MS + 1);
  finish();
  assert.deepEqual(spoken, ['μια μεγάλη οδηγία']);
});

test('a new number replaces a number and keeps the queued sentence', () => {
  reset();
  voice.count(1); voice.say('Στη μέση!'); voice.count(2);
  finish();
  assert.deepEqual(spoken, [countText(1), countText(2), 'Στη μέση!']);
});

test('announcements: not cut by counts, spoken after the current sentence, guard until done', () => {
  reset();
  voice.say('υπόδειξη');
  voice.announce(['Διάλειμμα.', 'Επόμενη άσκηση.']);
  assert.ok(voice.isGuarding());
  voice.count(3); voice.count(2); voice.count(1);
  finish(); finish(); finish();
  assert.deepEqual(spoken, ['υπόδειξη', 'Διάλειμμα.', 'Επόμενη άσκηση.']);
  assert.equal(voice.isGuarding(), false);
});

test('an announcement cuts a number; go and cancel still stop speech at once', () => {
  reset();
  voice.count(9); voice.announce(['Διάλειμμα.']);
  assert.deepEqual(spoken, [countText(9), 'Διάλειμμα.']);
  voice.say('Πάμε!', { priority: 2 });
  assert.equal(spoken.at(-1), 'Πάμε!');
  voice.announce(['x']); voice.cancel();
  assert.equal(voice.isGuarding(), false);
});

test('an engine that never reports the end cannot hang the countdown', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  reset();
  voice.announce(['πρώτη', 'δεύτερη']);
  t.mock.timers.tick(voice.utteranceLimitMs('πρώτη') + 1);
  assert.deepEqual(spoken, ['πρώτη', 'δεύτερη']);
  t.mock.timers.tick(voice.utteranceLimitMs('δεύτερη') + 1);
  assert.equal(voice.isGuarding(), false);
});

test('web errors are failures, cancel and interrupt are not', async () => {
  reset();
  const interrupted = voice.testSpeak('α');
  voice.cancel();
  assert.deepEqual(await interrupted, { ok: false, reason: 'interrupted' });
  assert.equal(voice.getVoiceFailure(), null);
  voice.say('β'); fail('canceled');
  assert.equal(voice.getVoiceFailure(), null);
  const bad = voice.testSpeak('γ'); fail('network');
  assert.deepEqual(await bad, { ok: false, reason: 'network' });
  assert.equal(voice.getVoiceFailure().reason, 'network');
});

test('the voice test line is Greek for every reason', () => {
  for (const reason of ['voice off', 'no Greek voice', 'no speech engine', 'interrupted', 'network', 'Failed to read text.']) {
    assert.doesNotMatch(voiceTestText({ ok: false, reason }), /[A-Za-z]/);
  }
});

// ---- native (Capacitor plugin) backend
const tick = () => new Promise((r) => setTimeout(r, 0));
const VOICES = [
  { name: 'English', lang: 'en-US', voiceURI: 'en', localService: true },
  { name: 'el-gr-x-vfz-network', lang: 'el-GR', voiceURI: 'el-net', localService: false },
  { name: 'el-gr-x-vfz-local', lang: 'el-GR', voiceURI: 'el-loc', localService: true },
];
function plugin(voices = VOICES, failing = []) {
  const p = { calls: [] };
  p.isLanguageSupported = async () => ({ supported: true });
  p.getSupportedVoices = async () => ({ voices });
  p.speak = (o) => { p.calls.push(o); return failing.includes(o.voice) ? Promise.reject(new Error('no network')) : Promise.resolve(); };
  p.stop = async () => {};
  return p;
}

test('native: lists el-GR voices in Greek, defaults to the offline one, uses the chosen one by id', async () => {
  const p = plugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true, voiceURI: '' });
  const list = await new Promise((r) => voice.listVoices(r));
  assert.deepEqual(list.map((v) => [v.voiceURI, v.network]), [['el-loc', false], ['el-net', true]]);
  assert.match(list[1].name, /χρειάζεται internet/);
  await voice.testSpeak('α');
  assert.equal(p.calls.at(-1).voice, 2);
  voice.configure({ voiceURI: 'el-net' });
  assert.deepEqual(await voice.testSpeak('β'), { ok: true });
  assert.equal(p.calls.at(-1).voice, 1);
  voice.configure({ voiceURI: 'gone' });
  await voice.testSpeak('γ');
  assert.equal(p.calls.at(-1).voice, 2);
});

test('native: a failing chosen voice falls back to the offline default', async () => {
  const p = plugin(VOICES, [1]); await voice.setNativePlugin(p); voice.configure({ enabled: true, voiceURI: 'el-net' });
  voice.say('α'); await tick();
  assert.deepEqual(p.calls.map((c) => [c.text, c.voice]), [['α', 1], ['α', 2]]);
  assert.equal(voice.getVoiceFailure(), null);
  voice.say('β'); await tick();
  assert.equal(p.calls.at(-1).voice, 2, 'not retried with the failed voice right away');
  assert.deepEqual(await voice.testSpeak('γ'), { ok: true, fallback: true });
});

test('native: a speak that never resolves cannot hang the guard', async (t) => {
  const p = plugin(); p.speak = (o) => { p.calls.push(o); return new Promise(() => {}); };
  await voice.setNativePlugin(p); voice.configure({ enabled: true, voiceURI: '' });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  voice.announce(['α']);
  assert.ok(voice.isGuarding());
  t.mock.timers.tick(voice.utteranceLimitMs('α') + 1);
  assert.equal(voice.isGuarding(), false);
});
