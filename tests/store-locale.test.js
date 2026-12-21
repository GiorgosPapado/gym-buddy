import test from 'node:test';
import assert from 'node:assert/strict';
import { getSettings, setSettings } from '../src/store.js';

function install(initial = {}) {
  const ls = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: (k) => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: (k) => ls.delete(k),
  };
  return ls;
}
const setLanguages = (languages) => Object.defineProperty(globalThis, 'navigator', { value: { languages, language: languages[0] }, configurable: true, writable: true });

test('existing saved settings of any version get locale el', () => {
  for (const v of [undefined, 1, 2, 3]) {
    install({ 'gb:settings': JSON.stringify({ ...(v ? { v } : {}), voiceOn: false, avatar: 'self' }) });
    setLanguages(['en-US']);
    const s = getSettings();
    assert.equal(s.locale, 'el', `v${v}`);
    assert.equal(s.voiceOn, false);
    assert.equal(JSON.parse(localStorage.getItem('gb:settings')).v, 4);
  }
});

test('a saved v4 locale is kept', () => {
  install({ 'gb:settings': JSON.stringify({ v: 4, locale: 'de' }) });
  assert.equal(getSettings().locale, 'de');
});

test('a fresh install gets the device language, else en', () => {
  install();
  setLanguages(['es-MX', 'en']);
  assert.equal(getSettings().locale, 'es');
  install();
  setLanguages(['fr-FR', 'de-AT']);
  assert.equal(getSettings().locale, 'de');
  install();
  setLanguages(['fr-FR']);
  assert.equal(getSettings().locale, 'en');
  install();
  setLanguages([]);
  assert.equal(getSettings().locale, 'en');
});

test('saved history without a settings record still counts as an existing user (el)', () => {
  install({ 'gb:history': '[]' });
  setLanguages(['en-US']);
  assert.equal(getSettings().locale, 'el');
});

test('changing the language clears voiceURI; other changes keep it', () => {
  install({ 'gb:settings': JSON.stringify({ v: 4, locale: 'el', voiceURI: 'greek-voice' }) });
  assert.equal(setSettings({ speed: 1.5 }).voiceURI, 'greek-voice');
  assert.equal(setSettings({ locale: 'el' }).voiceURI, 'greek-voice');
  const s = setSettings({ locale: 'en' });
  assert.equal(s.locale, 'en');
  assert.equal(s.voiceURI, '');
  assert.equal(getSettings().voiceURI, '');
});

test('an unsupported locale in a patch is ignored', () => {
  install({ 'gb:settings': JSON.stringify({ v: 4, locale: 'el' }) });
  assert.equal(setSettings({ locale: 'xx' }).locale, 'el');
});

test('a fresh install that stores a pref before the first getSettings() still counts as fresh', async () => {
  const { setPref } = await import('../src/store.js');
  install();
  setLanguages(['es-ES']);
  setPref('squat', 'clip');
  assert.equal(getSettings().locale, 'es');
});
