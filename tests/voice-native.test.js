// Pins the native (Capacitor TTS plugin) backend of src/coach/voice.js with a fake plugin: say, priority-2 interrupt,
// guarded speech not cut by count(), cancel, and the unsupported-language case. Pure Node, no Capacitor.
// Run: node --test tests/voice-native.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

delete globalThis.window; // no speechSynthesis: only the native backend can speak
const voice = await import('../src/coach/voice.js');

function fakePlugin({ supported = true } = {}) {
  const p = { calls: [], stops: 0, pending: [] };
  p.isLanguageSupported = async () => ({ supported });
  p.speak = (o) => { p.calls.push(o); return new Promise((res) => p.pending.push(res)); };
  p.stop = async () => { p.stops++; };
  p.finish = async () => { const r = p.pending.shift(); if (r) r(); await new Promise((r2) => setTimeout(r2, 0)); };
  return p;
}
const texts = (p) => p.calls.map((c) => c.text);

test('say speaks el-GR through the plugin and queues the next after it finishes', async () => {
  const p = fakePlugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true, rate: 1.2 });
  assert.ok(voice.isNative() && voice.hasGreekVoice());
  voice.say('ένα'); voice.say('δύο');
  assert.deepEqual(texts(p), ['ένα']);
  assert.equal(p.calls[0].lang, 'el-GR'); assert.equal(p.calls[0].rate, 1.2);
  await p.finish();
  assert.deepEqual(texts(p), ['ένα', 'δύο']);
});

test('priority 2 interrupts: stop, then speaks; the cancelled utterance finishing late is ignored', async () => {
  const p = fakePlugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true });
  voice.say('a'); voice.say('b'); voice.say('c', { priority: 2 });
  assert.equal(p.stops, 1);
  assert.deepEqual(texts(p), ['a', 'c']);
  await p.finish(); // late resolve of 'a' must not start 'b' or double up
  assert.deepEqual(texts(p), ['a', 'c']);
  voice.cancel();
});

test('sayGuarded is not cut by count(), is spoken in full, then count works', async () => {
  const p = fakePlugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true });
  voice.sayGuarded(['intro', 'safety']);
  assert.ok(voice.isGuarding());
  voice.count(3);
  assert.deepEqual(texts(p), ['intro']);
  await p.finish(); assert.deepEqual(texts(p), ['intro', 'safety']);
  await p.finish(); assert.equal(voice.isGuarding(), false);
  voice.count(3);
  assert.equal(p.calls.length, 3);
});

test('cancel stops the plugin, clears the queue and the guard', async () => {
  const p = fakePlugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true });
  voice.sayGuarded(['x', 'y']);
  voice.cancel();
  assert.equal(p.stops >= 1, true); assert.equal(voice.isGuarding(), false);
  await p.finish(); assert.deepEqual(texts(p), ['x']);
});

test('unsupported el-GR: hasGreekVoice false, no voices listed, nothing spoken', async () => {
  const p = fakePlugin({ supported: false }); await voice.setNativePlugin(p); voice.configure({ enabled: true });
  assert.equal(voice.hasGreekVoice(), false);
  voice.say('x'); voice.sayGuarded(['y']);
  assert.equal(p.calls.length, 0);
  const vs = await new Promise((r) => voice.listVoices(r));
  assert.deepEqual(vs, []);
});

test('supported el-GR lists one Greek voice so the missing-voice hint stays hidden', async () => {
  await voice.setNativePlugin(fakePlugin());
  const vs = await new Promise((r) => voice.listVoices(r));
  assert.ok(vs.some(voice.isGreek));
});

// ---- Failure handling and offline voice preference (fake plugin that rejects speak).
function failingPlugin({ voices } = {}) {
  const p = fakePlugin();
  p.fail = true;
  p.getSupportedVoices = async () => ({ voices: voices || [] });
  p.speak = (o) => { p.calls.push(o); return p.fail ? Promise.reject(new Error('Failed to read text.')) : new Promise((res) => p.pending.push(res)); };
  return p;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('speak rejection: one notice, queue cleared, guard released, cooldown, retry after cooldown clears the state', async () => {
  const p = failingPlugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true });
  let notices = 0; voice.onVoiceFailure(() => notices++);
  const realNow = Date.now; let t = realNow(); Date.now = () => t;
  try {
    voice.sayGuarded(['intro', 'g1', 'g2']);
    assert.ok(voice.isGuarding());
    await tick();
    assert.equal(p.calls.length, 1, 'no retry loop over the rest of the queue');
    assert.equal(voice.isGuarding(), false, 'guard released at once');
    assert.equal(notices, 1);
    assert.match(voice.getVoiceFailure().reason, /Failed to read text/);
    voice.say('x'); voice.say('y', { priority: 2 }); voice.sayGuarded(['z']);
    assert.equal(p.calls.length, 1, 'cooldown: plugin not spammed');
    t += voice.FAIL_COOLDOWN_MS + 1;
    voice.say('retry'); await tick();
    assert.equal(p.calls.length, 2); assert.equal(notices, 1, 'still one notice per session');
    t += voice.FAIL_COOLDOWN_MS + 1; p.fail = false;
    voice.say('ok');
    assert.equal(p.calls.length, 3);
    await p.finish();
    assert.equal(voice.getVoiceFailure(), null, 'success clears voiceFailed');
    voice.say('more'); assert.equal(p.calls.length, 4);
  } finally { Date.now = realNow; voice.cancel(); voice.onVoiceFailure(null); }
});

test('testSpeak reports the real result', async () => {
  const p = failingPlugin(); await voice.setNativePlugin(p); voice.configure({ enabled: true });
  const bad = await voice.testSpeak('x');
  assert.equal(bad.ok, false); assert.match(bad.reason, /Failed to read text/);
  p.fail = false;
  const pending = voice.testSpeak('y'); await tick(); await p.finish();
  assert.deepEqual(await pending, { ok: true });
  assert.equal(voice.getVoiceFailure(), null);
});

test('prefers an offline el-GR voice over a network one; falls back to default when only network voices exist', async () => {
  const net = { name: 'el-gr-x-vfz-server', voiceURI: 'el-gr-x-vfz-server', lang: 'el-GR', localService: false };
  const loc = { name: 'el-gr-x-vfz-local', voiceURI: 'el-gr-x-vfz-local', lang: 'el-GR', localService: true };
  const en = { name: 'en-us-local', voiceURI: 'en-us-local', lang: 'en-US', localService: true };
  let p = failingPlugin({ voices: [en, net, loc] }); p.fail = false;
  await voice.setNativePlugin(p); voice.configure({ enabled: true });
  voice.say('a'); assert.equal(p.calls[0].voice, 2); voice.cancel();
  p = failingPlugin({ voices: [en, net] }); p.fail = false;
  await voice.setNativePlugin(p);
  voice.say('a'); assert.equal('voice' in p.calls[0], false); voice.cancel();
});
