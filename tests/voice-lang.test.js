import './support/el.js';
// Language-configurable coach voice: the frozen Greek phrase snapshot, the other phrase sets, and the rule that a
// language without a device voice is never spoken with another language's voice (web and native).
// Pure Node, fake speechSynthesis and fake Capacitor plugin. Run: node --test tests/voice-lang.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let spoken = [];
let list = [];
globalThis.window = {
  speechSynthesis: {
    getVoices: () => list, addEventListener() {},
    speak(u) { spoken.push(u); }, cancel() {},
  },
};
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
const voice = await import('../src/coach/voice.js');
const T = await import('../src/coach/voice-text.js');
const { PHRASES, SPEECH_LANG, phrasesFor, speechLang } = await import('../src/i18n/phrases/index.js');

const golden = JSON.parse(readFileSync(new URL('./fixtures/voice-golden-el.json', import.meta.url), 'utf8'));

test('Greek coach output equals the frozen snapshot (recorded from the original hard-coded Greek)', async () => {
  await voice.setLanguage('el');
  for (const [n, w] of Object.entries(golden.numbers)) assert.equal(T.numberWord(Number(n)), w, `number ${n}`);
  for (const [s, w] of Object.entries(golden.durations)) assert.equal(T.durationWords(Number(s)), w, `duration ${s}`);
  for (const [args, text] of golden.intros) assert.equal(T.setIntro(args), text, JSON.stringify(args));
  const m = golden.misc;
  for (const on of ['ankles', 'wrists', 'x']) {
    assert.equal(T.cuffOnText(on), m['on:' + on]); assert.equal(T.cuffOffText(on), m['off:' + on]);
    assert.deepEqual(T.cuffGuidancePhrases(on), m['guid:' + on]);
  }
  assert.equal(T.cuffOffText(), m.offNone);
  for (const a of [null, 'ankles', 'wrists']) for (const b of [null, 'ankles', 'wrists']) assert.equal(T.cuffChangeText(a, b), m[`chg:${a}>${b}`]);
  assert.equal(T.cuffKgWords(), m.kg); assert.equal(T.cuffProgressHintText(), m.hint); assert.equal(T.cuffDisclaimerText(), m.disc);
  assert.equal(T.goText(), m.go); assert.deepEqual([30, 60, 90].map(T.restText), m.rest); assert.equal(T.restTenText(), m.restTen);
  assert.equal(T.nextUpText('Πλάκα'), m.next); assert.equal(T.halfwayText(), m.half);
  assert.deepEqual([1, 2, 3, 4, 5, 8].map(T.lastRepsText), m.last); assert.equal(T.doneText(), m.done); assert.equal(T.switchText(), m.sw);
  assert.deepEqual([1, 7, 10, 23].map(T.countText), m.count);
  const results = [{ ok: true }, { ok: true, fallback: true }, ...['voice off', 'no Greek voice', 'no speech engine', 'interrupted', 'network'].map((reason) => ({ ok: false, reason })), {}];
  assert.deepEqual(results.map((r) => T.voiceTestText(r)), m.test);
});

test('every locale has a BCP-47 speech language and a complete phrase set', () => {
  assert.deepEqual(SPEECH_LANG, { en: 'en-US', es: 'es-ES', de: 'de-DE', el: 'el-GR', sr: 'sr-RS' });
  const keys = Object.keys(PHRASES.el).sort();
  for (const [id, p] of Object.entries(PHRASES)) {
    assert.deepEqual(Object.keys(p).sort(), keys, id);
    assert.ok(p.cuffOnText('ankles') && p.cuffOnText('wrists') && p.cuffMoveText('ankles', 'wrists'), id);
    assert.equal(p.cuffOnText('knees'), null, id);
    assert.equal(p.cuffChangeText('ankles', 'ankles'), null, id);
    for (const n of [0, 1, 2, 3, 5, 11, 20, 21, 22, 30, 45, 99]) assert.match(p.numberWord(n), /\S/, `${id} ${n}`);
    for (const reason of ['voice off', 'no voice', 'no speech engine', 'interrupted']) assert.notEqual(p.voiceTestText({ ok: false, reason }), p.voiceTestText({ ok: false }), `${id} ${reason}`);
  }
  assert.equal(speechLang('xx'), 'en-US'); assert.equal(phrasesFor('xx'), PHRASES.en);
});

test('only Greek text is Greek: other languages contain no Greek letters', () => {
  const args = { set: 1, sets: 3, kind: 'reps', reps: 21, name: 'Bridge', first: true, cuffsOn: 'wrists' };
  for (const id of ['en', 'es', 'de', 'sr']) {
    const p = PHRASES[id];
    const all = [p.setIntro(args), p.setIntro({ ...args, kind: 'hold', holdSec: 90, perSide: true, side: 1 }), p.restText(75), p.lastRepsText(3), p.doneText(), p.voiceTestText({ ok: true }), p.voiceLabel(1, true)].join(' ');
    assert.doesNotMatch(all, /[Ͱ-Ͽ]/, id);
  }
});

test('number words and plural forms read naturally', () => {
  const E = PHRASES.en, S = PHRASES.es, D = PHRASES.de, R = PHRASES.sr;
  assert.equal(E.numberWord(45), 'forty-five'); assert.equal(E.durationWords(90), '90 seconds'.replace('90', 'ninety'));
  assert.equal(S.numberWord(21), 'veintiuno'); assert.equal(S.numberWord(31), 'treinta y uno'); assert.equal(S.durationWords(60), 'un minuto');
  assert.equal(D.numberWord(21), 'einundzwanzig'); assert.equal(D.numberWord(30), 'dreißig'); assert.equal(D.durationWords(1), 'eine Sekunde');
  assert.equal(R.numberWord(23), 'dvadeset tri');
  assert.equal(R.durationWords(1), 'jedna sekunda'); assert.equal(R.durationWords(2), 'dve sekunde'); assert.equal(R.durationWords(5), 'pet sekundi');
  assert.equal(R.durationWords(21), 'dvadeset jedna sekunda'); assert.equal(R.durationWords(12), 'dvanaest sekundi'); assert.equal(R.durationWords(120), 'dva minuta');
  assert.match(E.setIntro({ set: 0, sets: 1, kind: 'reps', reps: 1 }), /^One rep\. Ready\?$/);
  assert.match(S.setIntro({ set: 0, sets: 1, kind: 'reps', reps: 21 }), /^Veintiuna repeticiones\./);
  assert.match(D.setIntro({ set: 1, sets: 3, kind: 'reps', reps: 1 }), /^Satz zwei von drei\. Ein Wiederholung\./);
});

test('voice-text follows the coach language chosen with voice.setLanguage', async () => {
  await voice.setLanguage('en');
  assert.equal(T.goText(), 'Go!'); assert.equal(voice.getLanguage(), 'en-US');
  await voice.setLanguage('sr');
  assert.equal(T.goText(), 'Idemo!'); assert.equal(voice.getLanguage(), 'sr-RS');
  await voice.setLanguage('el');
  assert.equal(T.goText(), 'Πάμε!'); assert.equal(voice.getLanguage(), 'el-GR');
});

test('web: speaks with a voice of the language, never with another language', async () => {
  voice.cancel(); spoken = [];
  list = [{ lang: 'en-US', voiceURI: 'en', default: true }, { lang: 'el-GR', voiceURI: 'el' }, { lang: 'de_DE', voiceURI: 'de' }];
  await voice.setLanguage('de'); voice.getVoices();
  assert.equal(voice.pickVoice().voiceURI, 'de'); assert.ok(voice.hasVoice());
  voice.say('Los geht\u2019s!');
  assert.equal(spoken.length, 1); assert.equal(spoken[0].voice.voiceURI, 'de');
  voice.cancel(); spoken = [];
  await voice.setLanguage('sr'); voice.getVoices();
  assert.equal(voice.pickVoice(), null); assert.equal(voice.hasVoice(), false);
  voice.say('Idemo!'); voice.announce(['Pauza.']);
  assert.equal(spoken.length, 0, 'captions only: nothing is spoken');
  assert.equal(voice.isGuarding(), false, 'no hold on the countdown');
  assert.deepEqual(await voice.testSpeak('x'), { ok: false, reason: 'no voice' });
  assert.equal(T.voiceTestText({ ok: false, reason: 'no voice' }), 'Glas nije uspeo: na ovom uređaju nema srpskog glasa.');
  await voice.setLanguage('el'); list = []; voice.getVoices();
});

test('a saved voice of a previous language is ignored after switching language', async () => {
  list = [{ lang: 'el-GR', voiceURI: 'el' }, { lang: 'es-ES', voiceURI: 'es' }];
  await voice.setLanguage('es'); voice.getVoices();
  voice.configure({ voiceURI: 'el' });
  assert.equal(voice.pickVoice().voiceURI, 'es');
  voice.configure({ voiceURI: '' });
  await voice.setLanguage('el'); list = []; voice.getVoices();
});

function fakePlugin({ supported = ['el-GR'], voices = [] } = {}) {
  const p = { calls: [], checks: [] };
  p.isLanguageSupported = async ({ lang }) => { p.checks.push(lang); return { supported: supported.includes(lang) }; };
  p.getSupportedVoices = async () => ({ voices });
  p.speak = (o) => { p.calls.push(o); return new Promise(() => {}); };
  p.stop = async () => {};
  return p;
}

test('native: speaks only a supported language, with its own lang and offline voice', async () => {
  const voices = [
    { name: 'en', voiceURI: 'en', lang: 'en-US', localService: true },
    { name: 'de-net', voiceURI: 'de-net', lang: 'de-DE', localService: false },
    { name: 'de-loc', voiceURI: 'de-loc', lang: 'de-DE', localService: true },
  ];
  const p = fakePlugin({ supported: ['el-GR', 'de-DE'], voices });
  await voice.setNativePlugin(p); // Greek default
  voice.configure({ enabled: true, voiceURI: '' });
  await voice.setLanguage('de');
  assert.deepEqual(p.checks, ['el-GR', 'de-DE']);
  assert.ok(voice.hasVoice());
  assert.deepEqual(voice.getVoices().map((v) => [v.voiceURI, v.name]), [['de-loc', 'Stimme 1 (ohne Internet)'], ['de-net', 'Stimme 2 (braucht Internet)']]);
  voice.say('Bereit?');
  assert.equal(p.calls[0].lang, 'de-DE'); assert.equal(p.calls[0].voice, 2);
  voice.cancel();
});

test('native: an unsupported language (Serbian) speaks nothing, even before a language is confirmed', async () => {
  const p = fakePlugin({ supported: ['el-GR'] });
  await voice.setNativePlugin(p);
  voice.configure({ enabled: true });
  const pending = voice.setLanguage('sr'); // check in flight: nothing may be spoken yet
  voice.say('Idemo!');
  assert.equal(p.calls.length, 0);
  await pending;
  assert.equal(voice.hasVoice(), false); assert.deepEqual(voice.getVoices(), []);
  voice.say('Idemo!'); voice.announce(['Pauza.']); voice.count(3);
  assert.equal(p.calls.length, 0);
  assert.deepEqual(await voice.testSpeak('x'), { ok: false, reason: 'no voice' });
  await voice.setLanguage('el');
  assert.ok(voice.hasVoice());
  voice.say('Πάμε!');
  assert.equal(p.calls.length, 1); assert.equal(p.calls[0].lang, 'el-GR');
  voice.cancel();
  await voice.setNativePlugin(null);
});
