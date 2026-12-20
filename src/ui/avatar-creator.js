// "Δημιουργία προπονητή": the self-avatar creator screen (Greek). mountCreator(view, ctx) -> { dispose, ready }
// The live preview reuses the app's single 3D viewer (no second renderer): every slider change rebuilds the body
// (debounced) through viewer.setAvatar({ avatar: 'self', self, preview: true }). The body engine (src/body/*) is
// loaded lazily, so this module and its pure helpers stay importable from Node tests.
import { loadBodyModule } from '../body-modules.js';
import { HAIR_STYLES, HAIR_COLORS, OUTFITS, OUTFIT_COLORS, normalizeLook } from '../body/preset-catalog.js';

export const REBUILD_MS = 80;
export const GROUP_TITLES = { body: 'Σώμα', proportions: 'Αναλογίες' };
/** Our own skin-tone palette (light -> dark). `color` is sRGB hex. */
export const SKIN_TONES = [
  { id: 'very-light', label: 'Πολύ ανοιχτό', color: '#f6dcc8' },
  { id: 'light', label: 'Ανοιχτό', color: '#ebc09b' },
  { id: 'medium', label: 'Σιτέ', color: '#d9a47a' },
  { id: 'olive', label: 'Ελαιώδες', color: '#bb8156' },
  { id: 'dark', label: 'Σκούρο', color: '#8d5a3b' },
  { id: 'very-dark', label: 'Πολύ σκούρο', color: '#5d3a26' },
];
export const DEFAULT_SKIN = SKIN_TONES[2].color;
const VIEWS = [['front', 'Μπροστά'], ['side', 'Πλάγια'], ['auto', 'Περιστροφή']];

const MSG = {
  title: 'Δημιουργία προπονητή',
  intro: 'Ρύθμισε το σώμα του προπονητή ώστε να σου μοιάζει. Όλα γίνονται μόνο στη συσκευή σου.',
  skin: 'Χρώμα δέρματος', hair: 'Μαλλιά', hairStyle: 'Στυλ μαλλιών', hairColor: 'Χρώμα μαλλιών',
  outfit: 'Ρούχα', outfitStyle: 'Στυλ ρούχων', outfitColor: 'Χρώμα ρούχων',
  save: 'Αποθήκευση', reset: 'Επαναφορά', cancel: 'Ακύρωση',
  saved: 'Ο προπονητής αποθηκεύτηκε',
  saveFailed: 'Αποτυχία αποθήκευσης',
  noPreview: 'Η προεπισκόπηση δεν είναι διαθέσιμη.',
  unavailable: 'Η δημιουργία προπονητή δεν είναι διαθέσιμη ακόμη.',
  photos: 'Από φωτογραφίες',
  photosHint: 'Βγάλε μια φωτογραφία ολόσωμη, όρθιος, με τα χέρια λίγο ανοιχτά και ολόκληρο το σώμα στο κάδρο. Η πλάγια είναι προαιρετική. Οι φωτογραφίες δεν φεύγουν από τη συσκευή.',
  front: 'Φωτογραφία μπροστά', side: 'Φωτογραφία πλάγια (προαιρετική)',
  measure: 'Υπολογισμός από φωτογραφίες', measuring: 'Υπολογισμός…',
  measured: 'Οι αναλογίες ενημερώθηκαν. Μπορείς να τις διορθώσεις με τα ρυθμιστικά.',
  // Non-blocking: shown after the sliders were already updated. Keys of `hints` are the WARN codes from src/body/measure.js.
  warn: {
    general: 'Αυτό δεν φαίνεται σωστό. Καλύτερα ξαναβγάλε τη φωτογραφία: όρθια στάση, ίσια προς την κάμερα, κάμερα στο ύψος της μέσης.',
    hints: {
      extreme: 'Κάποιες αναλογίες βγήκαν ασυνήθιστες.',
      proportions: 'Οι αναλογίες ποδιών και κορμού δεν φαίνονται σωστές.',
      turned: 'Το σώμα φαίνεται γυρισμένο ή λοξό.',
      'low-visibility': 'Μέρος του σώματος φαίνεται θαμπά ή κρύβεται.',
      cropped: 'Τα πόδια ή το κεφάλι κόβονται από το κάδρο. Βάλε όλο το σώμα μέσα στη φωτογραφία.',
      'multiple-people': 'Βρέθηκε πάνω από ένα άτομο στη φωτογραφία. Χρησιμοποιήθηκε το πιο μεγάλο, καλύτερα να είσαι μόνος στο κάδρο.',
    },
  },
  sideSkipped: 'Η πλάγια φωτογραφία δεν χρησιμοποιήθηκε (δεν φαίνεται καθαρά ολόκληρο το σώμα). Οι αναλογίες βγήκαν μόνο από τη φωτογραφία μπροστά.',
  errors: {
    decode: 'Η φωτογραφία δεν μπορεί να ανοιχτεί (π.χ. μορφή HEIC). Δοκίμασε JPG ή PNG.',
    'no-front': 'Διάλεξε πρώτα τη φωτογραφία μπροστά.',
    'no-person': 'Δεν βρέθηκε σώμα στη φωτογραφία.',
    'not-visible': 'Το σώμα δεν φαίνεται ολόκληρο. Βάλε όλο το σώμα στο κάδρο.',
    unsupported: 'Η ανάλυση φωτογραφιών δεν λειτουργεί σε αυτή τη συσκευή.',
    default: 'Η ανάλυση απέτυχε. Δοκίμασε άλλη φωτογραφία.',
  },
};
export { MSG as CREATOR_TEXT };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- pure helpers (unit-tested) ----------
export const decimals = (step) => { const t = String(step); return t.includes('.') ? t.split('.')[1].length : 0; };
export const formatParam = (p, v) => Number(v).toFixed(decimals(p.step));

/** Group PARAMS by `group`, in first-seen order: [[groupId, [param…]], …]. */
export function groupParams(PARAMS) {
  const map = new Map();
  for (const p of PARAMS) { const g = p.group || 'body'; if (!map.has(g)) map.set(g, []); map.get(g).push(p); }
  return [...map];
}

/** Starting state of the editor: saved avatar (clamped) or defaults. mod = { defaultParams, clampParams }. */
export function makeDraft(saved, mod) {
  const params = mod.clampParams({ ...mod.defaultParams(), ...((saved && saved.params) || {}) });
  const skin = saved && typeof saved.skin === 'string' && /^#[0-9a-f]{6}$/i.test(saved.skin) ? saved.skin : DEFAULT_SKIN;
  return { params, skin, ...normalizeLook(saved) };
}
/** Record version written by the creator; tests/avatar-creator.test.js pins it equal to SELF_AVATAR_VERSION of src/store.js. */
export const CREATOR_SELF_VERSION = 2;
/** The object stored in IndexedDB / sent to the viewer. */
export function toSelfObject(draft, mod) {
  return { v: CREATOR_SELF_VERSION, params: mod.clampParams({ ...draft.params }), skin: draft.skin, ...normalizeLook(draft) };
}

// ARIA radiogroup pattern (roving tabindex): exactly one radio of a group is a tab stop; arrows move focus AND select.
/** Index the arrow/Home/End `key` moves to from `index` in a group of `count` radios, or -1 for any other key (wraps around). */
export function radioTarget(key, index, count) {
  if (!(count > 0)) return -1;
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': return (index + 1) % count;
    case 'ArrowLeft': case 'ArrowUp': return (index - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return -1;
  }
}
/** Which radio holds tabindex 0: the checked one, else the first (e.g. a stored colour outside the palette: nothing checked). */
export function tabStopIndex(checked, count) {
  if (!(count > 0)) return -1;
  return checked >= 0 && checked < count ? checked : 0;
}
/** Applies the roving tabindex to the radio elements of one group (`checked` = aria-checked flags in DOM order). */
export function rovingTabindex(radios, checked) {
  const stop = tabStopIndex(checked.findIndex(Boolean), radios.length);
  radios.forEach((r, i) => r.setAttribute('tabindex', i === stop ? '0' : '-1'));
}

/**
 * Coalesces rapid triggers: at most one run per `ms`, never two runs at once, always ends on the latest state.
 * `run` may be async. cancel() stops everything.
 */
export function createRebuilder(run, ms = REBUILD_MS, clock = { setTimeout, clearTimeout }) {
  const { setTimeout, clearTimeout } = clock; // injectable so tests can drive time deterministically
  let timer = 0, busy = false, again = false, dead = false;
  async function fire() {
    timer = 0;
    if (dead) return;
    if (busy) { again = true; return; }
    busy = true;
    try { await run(); } catch (e) { console.error('preview rebuild failed', e); } finally { busy = false; }
    if (again && !dead) { again = false; trigger(); }
  }
  function trigger() { if (dead || timer) return; timer = setTimeout(fire, ms); }
  return {
    trigger,
    /** run as soon as possible (still serialised with a running rebuild) */
    now() { if (dead) return; clearTimeout(timer); timer = 0; fire(); },
    cancel() { dead = true; clearTimeout(timer); timer = 0; },
  };
}

// ---------- screen ----------
/**
 * ctx = {
 *   viewer,                         // contract viewer (optional methods used if present: setAvatar, showIdle, setView)
 *   place(slotEl),                  // moves the persistent 3D stage into slotEl
 *   saved,                          // stored self avatar or null
 *   save(obj) -> Promise<boolean>,  // persists + selects it
 *   exit(saved:boolean),            // navigate away (the host restores the previous coach when saved === false)
 *   toast(msg),
 * }
 * Returns synchronously; `ready` resolves once the screen is rendered. dispose() is safe at any time.
 */
export function mountCreator(view, ctx) {
  let disposed = false, cleanup = null;
  const ready = init().catch((e) => console.error('creator failed', e));
  return { ready, dispose() { disposed = true; if (cleanup) cleanup(); } };

  async function init() {
  const { viewer } = ctx;
  view.innerHTML = '<div class="cr-load muted">…</div>';

  let mod;
  try {
    mod = await loadBodyModule('params');
  } catch (e) {
    console.warn('body engine unavailable', e);
    if (disposed) return;
    view.innerHTML = `<header class="hd"><button class="icon-btn back" data-cancel aria-label="Πίσω">‹</button><h1>${MSG.title}</h1></header><p class="empty">${MSG.unavailable}</p>`;
    view.querySelector('[data-cancel]').addEventListener('click', () => ctx.exit(false));
    return;
  }
  if (disposed) return;

  const draft = makeDraft(ctx.saved, mod);
  const hasPreview = !!(viewer && viewer.setAvatar);
  let previewOk = !hasPreview;

  const sliders = groupParams(mod.PARAMS).map(([g, list]) => `<section class="blk"><h2>${esc(GROUP_TITLES[g] || g)}</h2>${list.map((p) => `
      <label class="set col"><span>${esc(p.label)}: <b data-val="${esc(p.id)}">${formatParam(p, draft.params[p.id])}</b></span>
      <input type="range" data-pid="${esc(p.id)}" min="${p.min}" max="${p.max}" step="${p.step}" value="${draft.params[p.id]}" aria-label="${esc(p.label)}"></label>`).join('')}</section>`).join('');
  const chips = (list, attr, cur, label) => `<div class="chips" role="radiogroup" aria-label="${esc(label)}">${list.map((x) => `<button type="button" role="radio" class="chip" ${attr}="${x.id}" aria-checked="${x.id === cur}">${esc(x.label)}</button>`).join('')}</div>`;
  const hairSw = HAIR_COLORS.map((c) => `<button type="button" role="radio" class="swatch" data-hair-color="${c.color}" style="--sw:${c.color}" title="${esc(c.label)}" aria-label="${esc(c.label)}" aria-checked="${c.color === draft.hair.color}"></button>`).join('');
  const outfitSw = OUTFIT_COLORS.map((c) => `<button type="button" role="radio" class="swatch pair" data-outfit-pair="${c.id}" style="--sw:linear-gradient(135deg,${c.top} 50%,${c.bottom} 50%)" title="${esc(c.label)}" aria-label="${esc(c.label)}" aria-checked="${c.top === draft.outfit.top && c.bottom === draft.outfit.bottom}"></button>`).join('');
  const swatches = SKIN_TONES.map((t) => `<button type="button" role="radio" class="swatch" data-skin="${t.color}" style="--sw:${t.color}" title="${esc(t.label)}" aria-label="${esc(t.label)}" aria-checked="${t.color === draft.skin}"></button>`).join('');

  view.innerHTML = `<div class="ex-layout cr">
    <div class="viewer-col"><div class="viewer-box cr-box" id="vbox"><button class="icon-btn back" data-cancel aria-label="Πίσω">‹</button>
      <div class="vo top"><span class="badge soft" data-note hidden>${MSG.noPreview}</span></div>
      <div class="vo bottom"><div class="seg" role="group" aria-label="Γωνία κάμερας">${VIEWS.map(([k, l]) => `<button data-view="${k}" class="${k === 'auto' ? 'on' : ''}">${l}</button>`).join('')}</div></div></div></div>
    <div class="content"><header class="hd"><h1>${MSG.title}</h1></header><p class="muted">${MSG.intro}</p>
      <section class="blk"><h2>${MSG.photos}</h2><p class="muted">${MSG.photosHint}</p>
        <label class="set col"><span>${MSG.front}</span><input type="file" accept="image/*" data-photo="front"></label>
        <label class="set col"><span>${MSG.side}</span><input type="file" accept="image/*" data-photo="side"></label>
        <button type="button" class="btn" data-measure>${MSG.measure}</button><p class="muted" data-measure-msg role="status"></p></section>
      ${sliders}
      <section class="blk"><h2>${MSG.skin}</h2><div class="swatches" role="radiogroup" aria-label="${MSG.skin}">${swatches}</div></section>
      <section class="blk"><h2>${MSG.hair}</h2>${chips(HAIR_STYLES, 'data-hair-style', draft.hair.style, MSG.hairStyle)}
        <div class="swatches" role="radiogroup" aria-label="${MSG.hairColor}">${hairSw}</div></section>
      <section class="blk"><h2>${MSG.outfit}</h2>${chips(OUTFITS, 'data-outfit-style', draft.outfit.style, MSG.outfitStyle)}
        <div class="swatches" role="radiogroup" aria-label="${MSG.outfitColor}">${outfitSw}</div></section>
      <div class="cr-actions"><button class="btn primary" data-save>${MSG.save}</button><button class="btn" data-reset>${MSG.reset}</button><button class="btn" data-cancel>${MSG.cancel}</button></div>
    </div></div>`;
  const $ = (sel) => view.querySelector(sel);
  const $$ = (sel) => [...view.querySelectorAll(sel)];
  const box = $('#vbox'), note = $('[data-note]'), saveBtn = $('[data-save]');
  ctx.place(box);
  if (viewer) {
    try { if (viewer.showIdle) viewer.showIdle(); viewer.setView('auto'); } catch {}
  }
  saveBtn.disabled = !previewOk;

  const snapshot = () => toSelfObject(draft, mod);
  const rebuilder = createRebuilder(async () => {
    if (!hasPreview) return;
    const r = await viewer.setAvatar({ avatar: 'self', self: snapshot(), preview: true });
    if (disposed || (r && r.stale)) return;
    previewOk = !!(r && r.ok);
    note.hidden = previewOk; saveBtn.disabled = !previewOk;
  });
  rebuilder.now();

  const syncControls = () => {
    $$('[data-pid]').forEach((inp) => { inp.value = draft.params[inp.dataset.pid]; });
    const byId = new Map(mod.PARAMS.map((p) => [p.id, p]));
    $$('[data-val]').forEach((b) => { b.textContent = formatParam(byId.get(b.dataset.val), draft.params[b.dataset.val]); });
    $$('[data-skin]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.skin === draft.skin)));
    $$('[data-hair-style]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.hairStyle === draft.hair.style)));
    $$('[data-hair-color]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.hairColor === draft.hair.color)));
    $$('[data-outfit-style]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.outfitStyle === draft.outfit.style)));
    $$('[data-outfit-pair]').forEach((b) => { const c = OUTFIT_COLORS.find((x) => x.id === b.dataset.outfitPair); b.setAttribute('aria-checked', String(c.top === draft.outfit.top && c.bottom === draft.outfit.bottom)); });
    syncRoving();
  };
  function syncRoving() {
    $$('[role="radiogroup"]').forEach((g) => {
      const radios = [...g.querySelectorAll('[role="radio"]')];
      rovingTabindex(radios, radios.map((r) => r.getAttribute('aria-checked') === 'true'));
    });
  }
  syncRoving();
  view.addEventListener('keydown', (e) => {
    const cur = e.target.closest && e.target.closest('[role="radio"]');
    const group = cur && cur.closest('[role="radiogroup"]');
    if (!group || e.altKey || e.ctrlKey || e.metaKey) return;
    const radios = [...group.querySelectorAll('[role="radio"]')];
    const to = radioTarget(e.key, radios.indexOf(cur), radios.length);
    if (to < 0) return;
    e.preventDefault();
    radios[to].focus();
    radios[to].click(); // selects it (the click handler updates aria-checked, the roving tabindex and the preview)
  });
  const byId = new Map(mod.PARAMS.map((p) => [p.id, p]));
  view.addEventListener('input', (e) => {
    const inp = e.target.closest && e.target.closest('[data-pid]');
    if (!inp) return;
    const p = byId.get(inp.dataset.pid);
    draft.params[p.id] = +inp.value;
    const out = $(`[data-val="${p.id}"]`); if (out) out.textContent = formatParam(p, +inp.value);
    rebuilder.trigger();
  });
  $$('[data-skin]').forEach((b) => b.addEventListener('click', () => { draft.skin = b.dataset.skin; syncControls(); rebuilder.trigger(); }));
  const pick = (sel, fn) => $$(sel).forEach((b) => b.addEventListener('click', () => { fn(b); syncControls(); rebuilder.trigger(); }));
  pick('[data-hair-style]', (b) => { draft.hair.style = b.dataset.hairStyle; });
  pick('[data-hair-color]', (b) => { draft.hair.color = b.dataset.hairColor; });
  pick('[data-outfit-style]', (b) => { draft.outfit.style = b.dataset.outfitStyle; });
  pick('[data-outfit-pair]', (b) => { const c = OUTFIT_COLORS.find((x) => x.id === b.dataset.outfitPair); draft.outfit.top = c.top; draft.outfit.bottom = c.bottom; });
  $$('[data-view]').forEach((b) => b.addEventListener('click', () => { if (viewer) viewer.setView(b.dataset.view); $$('[data-view]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('[data-reset]').addEventListener('click', () => { draft.params = mod.clampParams(mod.defaultParams()); draft.skin = DEFAULT_SKIN; Object.assign(draft, normalizeLook(null)); syncControls(); rebuilder.trigger(); });
  $$('[data-cancel]').forEach((b) => b.addEventListener('click', () => ctx.exit(false)));
  const measureBtn = $('[data-measure]'), measureMsg = $('[data-measure-msg]');
  const MEASURED_KEYS = ['height', 'shoulders', 'armLength', 'legLength', 'torsoLength'];
  // Disables the sliders, reset and measure button while a measurement runs (they would race with its result).
  const setBusy = (busy) => {
    if (disposed) return;
    [measureBtn, $('[data-reset]'), ...$$('[data-pid]')].forEach((el) => { el.disabled = busy; });
  };
  measureBtn.addEventListener('click', async () => {
    const files = Object.fromEntries($$('[data-photo]').map((i) => [i.dataset.photo, i.files && i.files[0]]));
    if (!files.front) { measureMsg.textContent = MSG.errors['no-front']; return; }
    setBusy(true); measureMsg.textContent = MSG.measuring;
    try {
      const [det, meas] = await Promise.all([loadBodyModule('detect'), loadBodyModule('measure')]);
      const front = await det.measurePhoto(files.front, { view: 'front' });
      let side = null, sideFailed = false;
      if (files.side) {
        // The side photo is optional: a failure there falls back to front-only instead of aborting.
        try { side = await det.measurePhoto(files.side, { view: 'side' }); } catch (e) { sideFailed = true; console.warn('side photo skipped', e); }
      }
      if (disposed) return;
      // Re-read the current draft after the awaits and write back only the measured keys, so slider edits made
      // while measuring (the sliders are disabled, this is a safety net) are not overwritten.
      const r = meas.paramsFromMeasurements({ front, side, heightCm: draft.params.height, base: { ...draft.params } });
      for (const k of MEASURED_KEYS) draft.params[k] = r.params[k];
      syncControls(); rebuilder.trigger();
      const hints = (r.warnings || []).map((c) => MSG.warn.hints[c]).filter(Boolean);
      const parts = [MSG.measured];
      if (sideFailed) parts.push(MSG.sideSkipped);
      if (r.warnings && r.warnings.length) parts.push(MSG.warn.general, ...hints);
      measureMsg.textContent = parts.join(' ');
    } catch (e) {
      if (!disposed) measureMsg.textContent = MSG.errors[e && e.code] || MSG.errors.default;
      console.warn('photo measure failed', e);
    } finally { if (!disposed) setBusy(false); }
  });
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    const ok = await ctx.save(snapshot());
    if (disposed) return;
    if (ok) { ctx.exit(true); return; }
    saveBtn.disabled = !previewOk;
    ctx.toast(MSG.saveFailed);
  });

  cleanup = () => {
    rebuilder.cancel();
    if (viewer) { try { viewer.setView(null); } catch {} }
  };
  }
}
