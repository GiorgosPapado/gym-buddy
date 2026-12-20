// Speech wrapper: speechSynthesis on the web, the Capacitor TTS plugin inside the Android app. Priorities: 0 low (dropped if busy), 1 normal (queued, stale dropped), 2 interrupt.
// The language is configurable (setLanguage). Only voices of that language are ever used: when the device has none,
// nothing is spoken (the host shows captions only) rather than reading text with a wrong-language voice.
import { countText, makeCueRotator, setPhraseLocale, voiceLabel } from './voice-text.js';
import { speechLang } from '../i18n/phrases/index.js';

let LANG = 'el-GR';        // BCP-47 tag of the coach language (see SPEECH_LANG)
let langNative = null;     // null = not checked yet, true/false = LANG supported by the phone's TTS engine
let cfg = { enabled: true, voiceURI: '', rate: 1 };
let voices = [];
let unlocked = false;
let queue = [];
let speaking = false;
let token = 0; // identifies the utterance in flight; late callbacks of a cancelled one are ignored
const rotators = new Map();
const NOT_FAILURES = ['canceled', 'interrupted', 'not-allowed'];
// Web engines can accept an utterance and stay silent (no voice of the language): only audible speech may hold the countdown.
export const START_LIMIT_MS = 2500;
let started = false; // the utterance in flight reported onstart
let spokenAt = 0;
let abortTest = null; // settles a testSpeak() whose utterance gets cancelled

// ---- Backends, chosen at call time. web: window.speechSynthesis. native: Capacitor TTS plugin (Android WebView has no speechSynthesis).
let nativePlugin = null;   // set by initNative() / setNativePlugin()
let nativeLoading = null;
let nativeVoice = null;    // index (into getSupportedVoices) of the offline voice of LANG, or null = engine default
let nativeList = [];       // the full getSupportedVoices() list: the plugin's `voice` option is an index into it
const badVoices = new Map(); // voiceURI of a chosen native voice that failed -> when
const BAD_VOICE_MS = 60000;
let listening = null;      // the speechSynthesis object we attached 'voiceschanged' to

const webSynth = () => (typeof window !== 'undefined' && window.speechSynthesis) || null;
const nativeBackend = () => nativePlugin && {
  kind: 'native',
  speak(text, rate, done) { // done(err?, fellBack?): err is set when the engine rejected the utterance
    const mine = token;
    const chosen = chosenNativeVoice();
    const run = (index, fellBack) => {
      const o = { text, lang: LANG, rate: rate || 1, volume: 1, queueStrategy: 0 };
      if (index != null) o.voice = index;
      Promise.resolve(nativePlugin.speak(o)).then(() => done(undefined, fellBack), (e) => {
        // The voice picked by the user failed (e.g. a network voice while offline): say the same line with the default one.
        if (mine === token && chosen && !fellBack && chosen.index !== nativeVoice) {
          badVoices.set(chosen.voiceURI, Date.now());
          run(nativeVoice, true);
        } else done(e || new Error('speak failed'));
      });
    };
    run(chosen ? chosen.index : nativeVoice, false);
  },
  stop() { try { Promise.resolve(nativePlugin.stop()).catch(() => {}); } catch {} },
};
const webBackend = () => {
  const synth = webSynth();
  return synth && {
    kind: 'web',
    speak(text, rate, done) {
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      u.lang = LANG;
      if (v) { u.voice = v; u.lang = v.lang; } // pickVoice() only returns voices of LANG
      u.rate = rate || 1;
      const mine = token;
      u.onstart = () => { if (mine === token) started = true; };
      u.onend = () => done();
      u.onerror = (ev) => {
        const code = (ev && ev.error) || 'speak failed';
        // Our own cancel, the browser's, or speech not yet allowed before a tap: not an engine failure.
        if (NOT_FAILURES.includes(code)) done(undefined, false, true); else done(new Error(code));
      };
      synth.speak(u);
    },
    stop() { try { synth.cancel(); } catch {} },
  };
};
function backend() { return nativeBackend() || webBackend(); }
export function isNative() { return !!nativePlugin; }

function isNativePlatform() { try { return !!(globalThis.Capacitor && globalThis.Capacitor.isNativePlatform && globalThis.Capacitor.isNativePlatform()); } catch { return false; } }
// Test hook and loader: install the native plugin and check support for the coach language. Resolves when the check is done.
export async function setNativePlugin(plugin) {
  resetQueue(); guardUntil = 0; // a new engine starts with a clean queue
  failed = null; noticed = false;
  nativePlugin = plugin || null;
  await checkNativeLanguage();
}
async function checkNativeLanguage() {
  langNative = null; nativeVoice = null; nativeList = []; badVoices.clear();
  const plugin = nativePlugin;
  if (!plugin) return;
  const lang = LANG;
  let ok;
  try { ok = !!(await plugin.isLanguageSupported({ lang })).supported; } catch { ok = false; }
  if (plugin !== nativePlugin || lang !== LANG) return; // the engine or the language changed meanwhile: that check wins
  langNative = ok;
  if (ok) await refreshNativeVoices();
}
// Network voices (e.g. el-gr-x-vfz-server) fail without internet: prefer a local voice of the language when the phone has one.
const isNetworkVoice = (v) => v.localService === false || /network|[-_]server/i.test(`${v.name || ''} ${v.voiceURI || ''}`);
const needsNetwork = (v) => v.localService === false || isNetworkVoice(v);
async function refreshNativeVoices() {
  if (!nativePlugin || !langNative) return;
  try { nativeList = (await nativePlugin.getSupportedVoices()).voices || []; } catch { nativeList = []; }
  const i = nativeList.findIndex((v) => isLangVoice(v) && !needsNetwork(v));
  nativeVoice = i >= 0 ? i : null;
}
/** The voices of the phone in the coach language, offline first. `voiceURI` is the stable id to persist; `index` is resolved at runtime. */
function nativeVoices() {
  return nativeList
    .map((v, index) => ({ v, index }))
    .filter(({ v }) => isLangVoice(v) && (v.voiceURI || v.name))
    .sort((a, b) => needsNetwork(a.v) - needsNetwork(b.v))
    .map(({ v, index }, n) => ({
      name: voiceLabel(n + 1, needsNetwork(v)),
      lang: v.lang, voiceURI: v.voiceURI || v.name, network: needsNetwork(v), index,
    }));
}
/** The voice chosen in Settings, or null when none is chosen, it is gone or it failed recently. */
function chosenNativeVoice() {
  if (!cfg.voiceURI || Date.now() - (badVoices.get(cfg.voiceURI) || -Infinity) < BAD_VOICE_MS) return null;
  return nativeVoices().find((v) => v.voiceURI === cfg.voiceURI) || null;
}
export function initNative() {
  if (nativeLoading || nativePlugin || !isNativePlatform()) return nativeLoading;
  nativeLoading = import('@capacitor-community/text-to-speech')
    .then((m) => setNativePlugin(m.TextToSpeech))
    .catch(() => {});
  return nativeLoading;
}

function loadVoices() {
  if (nativePlugin) {
    if (!langNative) return [];
    const list = nativeVoices();
    return list.length ? list : [{ name: 'Android TTS', lang: LANG, voiceURI: '', default: true }];
  }
  const synth = webSynth();
  try { voices = synth ? synth.getVoices() : []; } catch { voices = []; }
  if (synth && listening !== synth) {
    listening = synth;
    try { synth.addEventListener('voiceschanged', loadVoices); } catch { synth.onvoiceschanged = loadVoices; }
  }
  return voices;
}
initNative();
loadVoices();

export function configure(c) { initNative(); cfg = { ...cfg, ...c }; if (!cfg.enabled) cancel(); }
export function getVoices() { return loadVoices(); }
const primary = (tag) => String(tag || '').toLowerCase().split(/[-_]/)[0];
/** True when the voice speaks the coach language (same primary language subtag; a regional variant is fine, another language never). */
export const isLangVoice = (v) => !!v && primary(v.lang) !== '' && primary(v.lang) === primary(LANG);
export const isGreek = (v) => /^el([-_]|$)/i.test((v && v.lang) || '');
/** True when the device has a voice for the coach language (native: the engine supports it). Unknown yet counts as false. */
export function hasVoice() {
  if (nativePlugin) return langNative === true;
  return (voices.length ? voices : loadVoices()).some(isLangVoice);
}
export const hasGreekVoice = hasVoice;
/** The BCP-47 tag of the coach language. */
export const getLanguage = () => LANG;
/**
 * Sets the coach language by locale id ('en', 'es', 'de', 'el', 'sr'): speech language, device voice and phrase set.
 * Resolves when the native engine has been asked whether it supports the language.
 */
export function setLanguage(localeId) {
  const tag = speechLang(localeId);
  setPhraseLocale(localeId);
  if (tag === LANG) return Promise.resolve();
  LANG = tag;
  resetQueue(); guardUntil = 0; failed = null; noticed = false;
  const b = backend(); if (b) b.stop();
  started = false;
  voices = [];
  return checkNativeLanguage();
}
export function listVoices(cb) {
  initNative();
  // Native: wait for the language support check, then report one synthetic voice (or none).
  if (nativeLoading || nativePlugin) { Promise.resolve(nativeLoading).then(refreshNativeVoices).then(() => cb(loadVoices())); return; }
  // Android: empty until 'voiceschanged'; poll briefly as a fallback.
  let tries = 0;
  const tick = () => { const v = loadVoices(); if (v.length || tries++ > 10) cb(v); else setTimeout(tick, 300); };
  tick();
  const synth = webSynth();
  if (synth) try { synth.addEventListener('voiceschanged', () => cb(loadVoices())); } catch {}
}
export function pickVoice() {
  if (nativePlugin) return null;
  const v = voices.length ? voices : loadVoices();
  const mine = v.filter(isLangVoice); // a voice of another language (saved earlier, or by a previous language) is ignored
  return mine.find((x) => x.voiceURI === cfg.voiceURI) || mine.find((x) => x.default) || mine[0] || null;
}
export function unlock() {
  initNative();
  const synth = webSynth();
  if (unlocked || nativePlugin || !synth) return;
  unlocked = true;
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch {}
}
// Utterance queue. Items are { text, kind: 'say' | 'count' }.
let curKind = 'say';
let pendingCount = null; // latest number waiting for the sentence being spoken to finish
let watchdog = null;
export const COUNT_STALE_MS = 1500;
/** Upper bound for one utterance, so an engine that never reports the end cannot hang the queue or the countdown. */
export const utteranceLimitMs = (text, rate = 1) => Math.round(5000 + (String(text).length * 150) / Math.max(0.5, rate));
function armWatchdog(text, expire) {
  clearTimeout(watchdog);
  watchdog = setTimeout(expire, utteranceLimitMs(text, cfg.rate || 1));
  if (watchdog && watchdog.unref) watchdog.unref(); // Node tests
}
/** Stop the utterance in flight but keep the queue. */
function interrupt() { token++; speaking = false; clearTimeout(watchdog); settleTest(); const b = backend(); if (b) b.stop(); }
function resetQueue() { token++; queue = []; pendingCount = null; speaking = false; clearTimeout(watchdog); settleTest(); }
function settleTest() { const f = abortTest; abortTest = null; if (f) f(); }
function markSpoken() { started = false; spokenAt = Date.now(); }
function stopAll() { resetQueue(); const b = backend(); if (b) b.stop(); }
export function cancel() { guardUntil = 0; stopAll(); }

// Guarded speech (set intros, cuff safety guidance, rest and finish announcements): spoken in full, never cut by
// `count`; the host holds the countdown while isGuarding(). A priority-2 say() or cancel() still overrides.
const GUARD_MAX_MS = 60000; // second safety net behind the per-utterance watchdog
let guardUntil = 0;
function guardActive() {
  if (!guardUntil) return false;
  if (Date.now() > guardUntil || (!speaking && !queue.length)) { guardUntil = 0; return false; }
  return true;
}
/** True when nothing tells us the web utterance in flight can be heard. */
function silent() {
  if (nativePlugin || started) return false;
  return (voices.length > 0 && !voices.some(isLangVoice)) || Date.now() - spokenAt > START_LIMIT_MS;
}
/** True while the countdown should wait for speech. */
export function isGuarding() { return guardActive() && !silent(); }
// Failure state (native engine rejected speak, typically a network voice while offline). While failed, say()
// is dropped except one retry per cooldown, so turning Wi-Fi on works without a restart and the plugin is not spammed.
export const FAIL_COOLDOWN_MS = 10000;
let failed = null;       // { reason, at } | null
let noticed = false;     // the host was told once this session
let failListener = null;
export function getVoiceFailure() { return failed ? { reason: failed.reason } : null; }
export function onVoiceFailure(cb) { failListener = cb || null; }
function recordFailure(err, notify = true) {
  const reason = String((err && (err.message || err.errorMessage || err.error)) || err || 'speak failed');
  failed = { reason, at: Date.now() };
  resetQueue(); guardUntil = 0; // no retry loop; the workout goes on silently
  if (notify && !noticed && failListener) { noticed = true; try { failListener(reason); } catch {} }
  return reason;
}
const cooling = () => !!failed && Date.now() - failed.at < FAIL_COOLDOWN_MS;
// No voice for the language (native: unsupported or not yet checked; web: voices loaded and none matches): captions only.
const noVoice = () => (nativePlugin ? langNative !== true : voices.length > 0 && !voices.some(isLangVoice));
const canSpeak = () => backend() && cfg.enabled && !noVoice() && !cooling();
/** Speak these lines in full after the sentence already being spoken (a number being counted is cut). */
export function announce(texts) {
  const list = (texts || []).filter(Boolean);
  if (!canSpeak() || !list.length) return;
  if (!guardActive()) {
    queue = []; // queued chatter is stale once an announcement is due
    if (speaking && curKind === 'count') interrupt();
  }
  pendingCount = null;
  queue.push(...list.map((text) => ({ text, kind: 'say' })));
  guardUntil = Date.now() + GUARD_MAX_MS;
  next();
}
/** Like announce(), but cuts whatever is being spoken. */
export function sayGuarded(texts) {
  if (!canSpeak() || !(texts || []).some(Boolean)) return;
  cancel();
  announce(texts);
}

function next() {
  const b = backend();
  if (!b || speaking) return;
  if (pendingCount) {
    if (Date.now() - pendingCount.at <= COUNT_STALE_MS) queue.unshift({ text: pendingCount.text, kind: 'count' });
    pendingCount = null;
  }
  if (!queue.length) return;
  const { text, kind } = queue.shift();
  speaking = true; curKind = kind;
  if (guardUntil) guardUntil = Date.now() + GUARD_MAX_MS;
  markSpoken();
  const mine = ++token;
  const done = (err) => {
    if (mine !== token) return;
    clearTimeout(watchdog);
    if (err) { recordFailure(err); return; }
    failed = null; speaking = false; next();
  };
  armWatchdog(text, () => { if (mine === token) { interrupt(); next(); } });
  try { b.speak(text, cfg.rate || 1, done); } catch (e) { clearTimeout(watchdog); recordFailure(e); }
}
// Settings "test" button: speaks once, bypassing the cooldown, and resolves { ok, fallback?, reason? } with the real
// outcome. `fallback` = the chosen voice failed and the default one spoke instead.
export function testSpeak(text) {
  return new Promise((resolve) => {
    const b = backend();
    if (!b) return resolve({ ok: false, reason: 'no speech engine' });
    if (!cfg.enabled) return resolve({ ok: false, reason: 'voice off' });
    if (noVoice()) return resolve({ ok: false, reason: 'no voice' });
    guardUntil = 0; stopAll();
    badVoices.clear(); // the user asks to try the chosen voice now
    speaking = true; curKind = 'say';
    markSpoken();
    const mine = ++token;
    const interrupted = { ok: false, reason: 'interrupted' };
    abortTest = () => resolve(interrupted); // cancel() may leave the engine without any callback
    const done = (err, fellBack, aborted) => {
      if (mine !== token) return resolve(interrupted);
      abortTest = null;
      clearTimeout(watchdog);
      if (err) return resolve({ ok: false, reason: recordFailure(err, false) });
      speaking = false;
      if (aborted) resolve(interrupted);
      else { failed = null; resolve(fellBack ? { ok: true, fallback: true } : { ok: true }); }
      next();
    };
    armWatchdog(text, () => done(new Error('timeout')));
    try { b.speak(text, cfg.rate || 1, done); } catch (e) { done(e); }
  });
}
export function say(text, { priority = 1 } = {}) {
  if (!canSpeak() || !text) return;
  const item = { text, kind: 'say' };
  if (priority >= 2) { guardUntil = 0; stopAll(); queue.push(item); next(); return; }
  if (priority === 0 && (speaking || queue.length)) return;
  queue.push(item);
  if (!guardUntil && queue.length > 2) queue.splice(0, queue.length - 2); // never trim an announcement
  next();
}
/** A number never cuts a sentence: it follows it (latest number only), or is dropped when stale. */
export function count(n) {
  if (!canSpeak() || isGuarding()) return;
  const text = countText(n);
  if (speaking && curKind !== 'count') { pendingCount = { text, at: Date.now() }; return; }
  if (speaking) interrupt();
  queue.unshift({ text, kind: 'count' });
  next();
}
export function cue(exercise) {
  if (!exercise) return;
  if (!rotators.has(exercise.id)) rotators.set(exercise.id, makeCueRotator(exercise.cues));
  const t = rotators.get(exercise.id)();
  if (t) say(t, { priority: 0 });
}
export function phase(p) { if (p && p.say) say(p.say, { priority: 0 }); }
