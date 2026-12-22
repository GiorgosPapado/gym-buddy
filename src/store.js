// localStorage (settings/history/favorites) + IndexedDB blob store (media, avatar, selfAvatar). Everything is failure-safe.
import { normalizeLook } from './body/preset-catalog.js';
import { detectLocale, isLocale } from './i18n/locales.js';
import { normalizeGoal } from './habit/goals.js';
import { fold, normalizeState, PROGRESS_VERSION } from './progress/ledger.js';
import { levelOf } from './progress/score.js';
import { WARDROBE_VERSION, balance, normalizeUnlocked, unlock } from './cosmetics/wardrobe.js';
const K = { settings: 'gb:settings', history: 'gb:history', favs: 'gb:favs', prefs: 'gb:prefs', habit: 'gb:habit', programme: 'gb:programme', progress: 'gb:progress', wardrobe: 'gb:wardrobe' };

export const DEFAULT_SETTINGS = { voiceOn: true, voiceURI: '', voiceRate: 1, avatar: 'self', speed: 1, units: 'kg', locale: 'en' };
/** Demo playback speeds offered in the UI (slower and faster than normal). */
export const SPEEDS = [0.5, 0.75, 1, 1.5, 2];
/** Values the `avatar` setting may take. 'self' is the built-in parametric coach (editable in the creator). */
export const AVATAR_KINDS = ['self', 'custom'];

function read(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
}
// A fresh install that stores a pref, favourite or history entry before the first getSettings() must still count as
// fresh (and not as an existing Greek user): the first write of any other key decides freshness by saving the settings first.
function write(key, val) {
  try {
    if (key !== K.settings && localStorage.getItem(K.settings) == null) getSettings();
    localStorage.setItem(key, JSON.stringify(val)); return true;
  } catch { return false; }
}

// v3 removed the bundled model coaches: a saved id of one of them moves to 'self' once. A custom upload is kept.
// v4 added `locale`: anyone with saved data keeps Greek (the only language before v4); a fresh install gets the device language, else English.
const SETTINGS_VERSION = 4;
const REMOVED_AVATARS = ['remy', 'michelle', 'xbot'];
const hasSavedData = () => [K.history, K.favs, K.prefs].some((k) => { try { return localStorage.getItem(k) != null; } catch { return false; } });
const deviceLanguages = () => (typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);
export const getSettings = () => {
  const raw = read(K.settings, null);
  const fresh = raw === null || typeof raw !== 'object';
  const saved = fresh ? {} : raw;
  if (fresh || (saved.v || 1) < SETTINGS_VERSION || !isLocale(saved.locale)) {
    if (REMOVED_AVATARS.includes(saved.avatar)) saved.avatar = DEFAULT_SETTINGS.avatar;
    if (!isLocale(saved.locale)) saved.locale = fresh && !hasSavedData() ? detectLocale(deviceLanguages()) : 'el';
    saved.v = SETTINGS_VERSION;
    write(K.settings, saved);
  }
  const out = { ...DEFAULT_SETTINGS, ...saved };
  if (!AVATAR_KINDS.includes(out.avatar)) out.avatar = DEFAULT_SETTINGS.avatar;
  if (!SPEEDS.includes(out.speed)) out.speed = DEFAULT_SETTINGS.speed;
  return out;
};
export function setSettings(patch) {
  const cur = getSettings();
  const next = { ...patch };
  if ('locale' in next && !isLocale(next.locale)) delete next.locale;
  // A voice belongs to one language, so changing the language clears the chosen voice.
  if (next.locale && next.locale !== cur.locale) next.voiceURI = '';
  const s = { ...cur, ...next };
  write(K.settings, s);
  return s;
}

export const getHistory = () => { const h = read(K.history, []); return Array.isArray(h) ? h : []; };
export function addHistory(entry) { const h = getHistory(); h.unshift({ date: Date.now(), ...entry }); write(K.history, h.slice(0, 500)); return h; }

export const getFavorites = () => { const f = read(K.favs, []); return Array.isArray(f) ? f : []; };
export function toggleFavorite(id) {
  const f = getFavorites(); const i = f.indexOf(id);
  if (i >= 0) f.splice(i, 1); else f.push(id);
  write(K.favs, f); return f;
}
/** Per-exercise small prefs (e.g. demo source). */
export const getPref = (exId, def = null) => (read(K.prefs, {})[exId] ?? def);
export function setPref(exId, val) { const p = read(K.prefs, {}); p[exId] = val; write(K.prefs, p); }

/** Habit settings, e.g. { weeklyGoal } (sessions per week, 1-7; the habit logic clamps it). */
export const getHabit = () => { const h = read(K.habit, {}); return h && typeof h === 'object' && !Array.isArray(h) ? h : {}; };
export function setHabit(patch) { const h = { ...getHabit(), ...patch }; write(K.habit, h); return h; }
/** The active programme: { id, startedAt } or null. */
export const getProgramme = () => { const p = read(K.programme, null); return p && typeof p === 'object' && typeof p.id === 'string' ? p : null; };
export function setProgramme(p) { if (p == null) { try { localStorage.removeItem(K.programme); } catch {} return null; } const v = { id: p.id, startedAt: p.startedAt ?? Date.now(), ...(p.run > 1 && { run: p.run }) }; write(K.programme, v); return v; }

/** XP per exercise, gold earned and league weeks (see progress/ledger.js). Read-only: it does not credit anything. */
export const getProgress = () => normalizeState(read(K.progress, null));
/**
 * Credits the history entries not yet counted; call it after addHistory. The first call ever counts the whole saved
 * history (`backfilled`, so the UI need not announce every event). Safe to repeat.
 * @returns {{state:object, events:object[], backfilled:boolean}}
 */
export function syncProgress({ tz } = {}) {
  const raw = read(K.progress, null);
  // A record from a newer app version is left alone.
  if (raw?.v > PROGRESS_VERSION) return { state: normalizeState(raw), events: [], backfilled: false };
  const history = getHistory();
  const { state, events } = fold(raw, history, { tz, goal: normalizeGoal(getHabit().weeklyGoal) });
  write(K.progress, state);
  return { state, events, backfilled: raw == null && history.length > 0 };
}

/** Wardrobe: the ids of the unlocked looks, the gold left to spend and each exercise's level. Read-only. */
export function getWardrobe() {
  const unlocked = normalizeUnlocked(read(K.wardrobe, null));
  const p = getProgress();
  const earned = p.gold?.earned || 0;
  const levels = Object.fromEntries(Object.entries(p.xp || {}).map(([id, xp]) => [id, levelOf(xp)]));
  return { unlocked, earned, levels, balance: balance(earned, unlocked) };
}
/** Unlocks one look with gold (see cosmetics/wardrobe.js). Repeating it never charges twice. @returns {{ok:boolean, reason?:string, wardrobe:object}} */
export function unlockItem(id) {
  const cur = getWardrobe();
  const r = unlock(cur, id);
  if (r.ok && !write(K.wardrobe, { v: WARDROBE_VERSION, owned: r.state.unlocked })) return { ok: false, reason: 'storage', wardrobe: cur };
  return { ok: r.ok, ...(r.reason && { reason: r.reason }), wardrobe: getWardrobe() };
}

/** Consecutive-week streak (weeks starting Monday) ending this or last week. */
export function weeklyStreak(history = getHistory(), now = Date.now()) {
  const weekOf = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const weeks = new Set(history.map((h) => weekOf(h.date)));
  const WEEK = 7 * 864e5;
  let w = weekOf(now);
  if (!weeks.has(w)) w -= WEEK;
  let n = 0;
  while (weeks.has(w)) { n++; w = weekOf(w - WEEK / 2); }
  return n;
}

// ---- IndexedDB ----
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('gym-buddy', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('blobs');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}
async function idb(mode, fn) {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const t = d.transaction('blobs', mode);
      const req = fn(t.objectStore('blobs'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  } catch { return null; }
}
const mkey = (exId, kind) => `media:${exId}:${kind}`;
export const putMedia = (exId, kind, file) => idb('readwrite', (s) => s.put(file, mkey(exId, kind)));
export const getMedia = (exId, kind) => idb('readonly', (s) => s.get(mkey(exId, kind)));
export const deleteMedia = (exId, kind) => idb('readwrite', (s) => s.delete(mkey(exId, kind)));
export const putAvatar = (file) => idb('readwrite', (s) => s.put(file, 'avatar'));
export const getAvatar = () => idb('readonly', (s) => s.get('avatar'));

/**
 * The user's own coach: { v: 3, params, skin, hair:{style,color}, outfit:{style,top,bottom}, acc:{head,wrists} } (later phases add faceTexture: Blob).
 * v1 records (hair/outfit null) read back as v2 with the default look. Resolves the stored key, or null when IndexedDB is unavailable.
 */
export const SELF_AVATAR_VERSION = 3;
export const putSelfAvatar = (obj) => idb('readwrite', (s) => s.put({ ...obj, ...normalizeLook(obj), v: SELF_AVATAR_VERSION }, 'selfAvatar'));
export async function getSelfAvatar() {
  const v = await idb('readonly', (s) => s.get('selfAvatar'));
  if (!(v && typeof v === 'object' && v.params && typeof v.params === 'object')) return null;
  // A record written by a NEWER app version (v > 2) is returned normalised but with its own `v` kept: it is never relabelled
  // as v2 (the shape of its extra fields is unknown). Only putSelfAvatar, i.e. an explicit save, writes v2.
  const rv = Number.isFinite(v.v) && v.v > SELF_AVATAR_VERSION ? v.v : SELF_AVATAR_VERSION;
  return { ...v, ...normalizeLook(v), v: rv };
}

export async function resetAll() {
  try { Object.values(K).forEach((k) => localStorage.removeItem(k)); } catch {}
  await idb('readwrite', (s) => s.clear());
}
