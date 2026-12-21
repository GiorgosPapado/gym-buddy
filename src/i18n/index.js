// i18n core: active locale, text bundles, t(), plural, dates. No DOM or network access at import time.
// Bundle shape: { ui: {nested strings}, content: {areas, equipment, muscles, safety, cuff}, routines: {routines}, exercises: {id: text} }.
// Bundled eagerly: en (source). el (existing users keep Greek), es, de and sr load on demand, so the main chunk stays small.
import { LOCALES, SOURCE, isLocale, detectLocale } from './locales.js';
import { REVIEWED, hashText } from './review.js';
import en from './locales/en/index.js';

export { LOCALES, SOURCE, detectLocale };

const bundles = new Map([['en', en]]);
const loaders = {
  el: () => import('./locales/el/index.js'),
  es: () => import('./locales/es/index.js'),
  de: () => import('./locales/de/index.js'),
  sr: () => import('./locales/sr/index.js'),
};

// Greek until the app applies the saved setting (settings.locale) at startup through setLocale().
let current = 'el';
const listeners = new Set();
let version = 0; // bumped when bundles change, so localise caches can invalidate

export const getLocale = () => current;
export const getVersion = () => version;
export const hasBundle = (id) => bundles.has(id);

/** The bundle of a locale, or null while it is not loaded (use loadLocale first). */
export const getBundle = (id) => bundles.get(id) || null;

/** Loads a locale's bundle (no-op for bundled ones). Returns the bundle. */
export async function loadLocale(id) {
  if (!bundles.has(id) && !loaders[id]) throw new Error(`Unknown locale: ${id}`);
  const need = [id, LEGACY_FALLBACK].filter((x) => !bundles.has(x) && loaders[x]);
  if (need.length) {
    const mods = await Promise.all(need.map((x) => loaders[x]()));
    need.forEach((x, i) => bundles.set(x, mods[i].default));
    version += 1;
  }
  return bundles.get(id);
}

/** Registers (or replaces) a bundle directly. Used by tests with stub locales and by build-time packs. */
export function registerBundle(id, bundle) {
  bundles.set(id, bundle);
  version += 1;
}

let latest = 0;
/** Switches the active language. The last call wins: an older, slower call does not overwrite a newer one. */
export function setLocale(id) {
  if (!isLocale(id) && !bundles.has(id)) return Promise.reject(new Error(`Unknown locale: ${id}`));
  const ticket = ++latest;
  return loadLocale(id).then(() => {
    if (ticket !== latest) return current;
    current = id;
    version += 1;
    if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = id;
    for (const fn of [...listeners]) {
      try { fn(id); } catch (err) { console.error('[i18n] locale listener failed', err); } // one failing listener must not leave the rest half-updated
    }
    return id;
  });
}

/** Subscribes to locale changes; returns the unsubscribe function. */
export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const warned = new Set();
export function warnMissing(locale, key) {
  if (locale === SOURCE || !(import.meta.env && import.meta.env.DEV)) return;
  const id = `${locale}:${key}`;
  if (warned.has(id)) return;
  warned.add(id);
  console.warn(`[i18n] missing "${key}" in "${locale}", using fallback`);
}

const dig = (obj, path) => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);

// Until the English text is complete (phase A3), Greek is the last fallback, so a missing field (above all a safety line)
// is shown in Greek and never as an empty string. Remove LEGACY_FALLBACK when en is complete.
const LEGACY_FALLBACK = 'el';

/** Fallback chain of bundles for a locale: the locale itself, the source language, then the legacy Greek text. */
export const chain = (locale = current) => [bundles.get(locale), bundles.get(SOURCE), bundles.get(LEGACY_FALLBACK)].filter((b, i, a) => b && a.indexOf(b) === i);

/**
 * Translates a UI key ("home.title"). Falls back to the English text, then to the key itself.
 * A value may be a string with {name} placeholders, or a plural object { one, other, ... }
 * selected with vars.count through Intl.PluralRules.
 */
export function t(key, vars = {}, locale = current) {
  let val;
  for (const b of chain(locale)) {
    val = dig(b.ui, key);
    if (val !== undefined) break;
  }
  if (val === undefined) { warnMissing(locale, `ui.${key}`); return key; }
  if (val && typeof val === 'object') {
    const rule = new Intl.PluralRules(locale).select(Number(vars.count ?? 0));
    val = val[rule] ?? val.other ?? '';
  }
  return String(val).replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined ? String(vars[name]) : m));
}

/** Formats a date in the active locale (Intl.DateTimeFormat options). */
export const fmtDate = (date, opts = { dateStyle: 'medium' }, locale = current) => new Intl.DateTimeFormat(locale, opts).format(date);

// ---- review ledger (safety-relevant text)

/** Safety-relevant text of a bundle by key: notice, disclaimer, cuff lines, and each exercise's safety and cuff caution. */
export function safetyEntries(bundle) {
  const out = {};
  const c = (bundle && bundle.content) || {};
  for (const [k, v] of Object.entries(c.safety || {})) out[`content.safety.${k}`] = v;
  for (const [k, v] of Object.entries(c.cuff || {})) out[`content.cuff.${k}`] = v;
  for (const [id, e] of Object.entries((bundle && bundle.exercises) || {})) {
    if (e.safety) out[`exercises.${id}.safety`] = e.safety;
    if (e.cuffCaution) out[`exercises.${id}.cuffCaution`] = e.cuffCaution;
  }
  return out;
}

/** True when every English safety text has a ledger entry for this locale with the current English hash. */
export function isReviewed(id, ledger = REVIEWED, source = bundles.get(SOURCE)) {
  const src = safetyEntries(source);
  const keys = Object.keys(src);
  if (!keys.length) return false;
  const rec = ledger[id] || {};
  return keys.every((k) => rec[k] === hashText(src[k]));
}

/** A locale shows "(beta)" in the picker until its status is stable or its safety text is fully reviewed. */
export function isBeta(id, ledger = REVIEWED, source = bundles.get(SOURCE)) {
  const meta = LOCALES.find((l) => l.id === id);
  if (!meta) return true;
  return meta.status !== 'stable' && !isReviewed(id, ledger, source);
}
