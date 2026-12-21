// Turns structure (ids, numbers) plus a locale's text into the objects the UI and voice use.
// Every text field falls back per field: locale, then English, then the id (names) or an empty value.
import { chain, getLocale, getVersion, onLocaleChange, warnMissing } from './index.js';

const first = (locale, key, pick) => {
  for (const b of chain(locale)) {
    const v = pick(b);
    if (v !== undefined && v !== null) return v;
  }
  warnMissing(locale, key);
  return undefined;
};

const cache = new Map();
/** Memoises per locale; entries are dropped when bundles change. */
function cached(kind, locale, id, make) {
  const k = `${kind}|${locale}|${id}`;
  const hit = cache.get(k);
  if (hit && hit.v === getVersion()) return hit.val;
  const val = make();
  cache.set(k, { v: getVersion(), val });
  return val;
}

export const muscleName = (id, locale = getLocale()) => first(locale, `content.muscles.${id}`, (b) => b.content?.muscles?.[id]) ?? id;

/** Safety text lines of a locale (content.safety). */
export function safetyText(locale = getLocale()) {
  return cached('safety', locale, '', () => ({
    title: first(locale, 'content.safety.title', (b) => b.content?.safety?.title) ?? '',
    disclaimer: first(locale, 'content.safety.disclaimer', (b) => b.content?.safety?.disclaimer) ?? '',
    notice: first(locale, 'content.safety.notice', (b) => b.content?.safety?.notice) ?? '',
  }));
}

/** Cuff text lines of a locale (content.cuff). */
export function cuffText(locale = getLocale()) {
  return cached('cuff', locale, '', () => {
    const get = (k) => first(locale, `content.cuff.${k}`, (b) => b.content?.cuff?.[k]) ?? '';
    return { safety: get('safety'), ankle: get('ankle'), heavy: get('heavy'), progress: get('progress'), disclaimer: get('disclaimer') };
  });
}

export function localiseArea(def, locale = getLocale()) {
  return cached('area', locale, def.id, () => ({
    ...def,
    label: first(locale, `content.areas.${def.id}.label`, (b) => b.content?.areas?.[def.id]?.label) ?? def.id,
    blurb: first(locale, `content.areas.${def.id}.blurb`, (b) => b.content?.areas?.[def.id]?.blurb) ?? '',
  }));
}

export function localiseEquipment(def, locale = getLocale()) {
  return cached('equipment', locale, def.id, () => {
    const out = { ...def, label: first(locale, `content.equipment.${def.id}.label`, (b) => b.content?.equipment?.[def.id]?.label) ?? def.id };
    const short = first(locale, `content.equipment.${def.id}.short`, (b) => b.content?.equipment?.[def.id]?.short);
    if (short !== undefined) out.short = short;
    return out;
  });
}

export function localiseRoutine(def, locale = getLocale()) {
  return cached('routine', locale, def.id, () => ({
    ...def,
    name: first(locale, `routines.${def.id}.name`, (b) => b.routines?.routines?.[def.id]?.name) ?? def.id,
    goal: first(locale, `routines.${def.id}.goal`, (b) => b.routines?.routines?.[def.id]?.goal) ?? '',
  }));
}

export function localiseProgramme(def, locale = getLocale()) {
  return cached('programme', locale, def.id, () => ({
    ...def,
    name: first(locale, `routines.programmes.${def.id}.name`, (b) => b.routines?.programmes?.[def.id]?.name) ?? def.id,
    goal: first(locale, `routines.programmes.${def.id}.goal`, (b) => b.routines?.programmes?.[def.id]?.goal) ?? '',
  }));
}

/**
 * Exercise = structure + text. The safety text is composed here: the exercise's own line, then the cuff lines
 * for cuff exercises (general line, ankle line for ankle cuffs, heavy line for `cuffNote: 'heavy'`).
 */
export function localiseExercise(def, locale = getLocale()) {
  return cached('exercise', locale, def.id, () => {
    const text = (field) => first(locale, `exercises.${def.id}.${field}`, (b) => b.exercises?.[def.id]?.[field]);
    const cuff = cuffText(locale);
    const { cuffNote, ...rest } = def;
    const safetyParts = [text('safety') ?? ''];
    let cuffCaution = null;
    if (def.cuffsOn) {
      safetyParts.push(cuff.safety);
      if (def.cuffsOn === 'ankles') safetyParts.push(cuff.ankle);
      if (cuffNote === 'heavy') safetyParts.push(cuff.heavy);
      cuffCaution = cuffNote === 'heavy' ? cuff.heavy : (text('cuffCaution') ?? null);
    }
    const phaseText = text('phases') || [];
    return {
      ...rest,
      cuffCaution,
      name: text('name') ?? def.id,
      summary: text('summary') ?? '',
      muscles: {
        primary: def.muscles.primary.map((m) => muscleName(m, locale)),
        secondary: def.muscles.secondary.map((m) => muscleName(m, locale)),
      },
      setup: text('setup') ?? '',
      steps: text('steps') ?? [],
      cues: text('cues') ?? [],
      mistakes: text('mistakes') ?? [],
      safety: safetyParts.filter(Boolean).join(' '),
      easier: text('easier') ?? '',
      harder: text('harder') ?? '',
      phases: (def.phases || []).map((p, i) => ({ at: p.at, label: phaseText[i]?.label ?? '', say: phaseText[i]?.say ?? null })),
    };
  });
}

/** An exported array that always holds the localised defs of the active locale (same array object, refilled in place). */
export function liveList(defs, localise, after) {
  const list = [];
  const apply = () => {
    const loc = getLocale();
    list.splice(0, list.length, ...defs.map((d) => localise(d, loc)));
    if (after) after(list);
  };
  apply();
  onLocaleChange(apply);
  return list;
}
