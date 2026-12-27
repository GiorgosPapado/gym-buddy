// Gym Buddy UI (vanilla JS; all text comes from t()). mountApp(rootEl, { viewer, data? }) -> { destroy, navigate }
import * as store from '../store.js';
import * as voice from '../coach/voice.js';
import * as T from '../coach/voice-text.js';
import * as CU from './cuffs-ui.js';
import { nativeBackAction, returnDelta, initNativeBack } from './nav.js';
import { buildPlan, coachState, introPartsWithCuffs, resolveItem, initState, reduce, summarize } from './workout-engine.js';
import * as S from './screens.js';
import * as safetyText from '../data/safety.js';
import { t, setLocale, getLocale, fmtDate, isBeta } from '../i18n/index.js';
import { LOCALES } from '../i18n/locales.js';
import { getItem } from '../cosmetics/catalogue.js';
import { applyReminder, canNotify, normalizeReminder, reminderIcs } from '../habit/reminders.js';
import { workedCount } from '../progress/score.js';

const LEVEL_IDS = ['beginner', 'intermediate', 'advanced'];
const levelName = (k) => (LEVEL_IDS.includes(k) ? t(`level.${k}`) : '');
const VIEW_IDS = ['front', 'side', 'threeQuarter', 'auto'];
const SPEEDS = store.SPEEDS;
const AVATAR_IDS = ['self', 'custom'];
const CIRC = 2 * Math.PI * 52;
const USER_SKIPS = ['skip', 'skipExercise', 'prev'];

const langName = () => (LOCALES.find((l) => l.id === getLocale()) || {}).native || '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (sec) => { sec = Math.max(0, Math.round(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
const $ = (el, sel) => el.querySelector(sel);
const $$ = (el, sel) => [...el.querySelectorAll(sel)];

export function mountApp(rootEl, { viewer, data: injected } = {}) {
  let D = injected || null;
  let settings = store.getSettings();
  let eqFilter = '';
  let teardown = null;
  let mediaUrl = null;
  let handlers = { cycle: null, phase: null };
  let offMotion = null; // removes the current overlay's gb:motion listener
  let destroyed = false;
  let fellBackFrom = null; // saved coach that failed to load while another one is shown
  let selfAvatar = null; // stored self avatar ({ v, params, skin, ... }), loaded at startup
  let leaveGuard = null; // set during a workout: returns false to stay
  let guardHash = '';
  let guardIndex = 0;
  let navIndex = 0; // position of the current history entry, stored in history.state
  let exitWorkout = null;
  let exitApp = () => {};
  let noticeOpen = false; // first-run safety notice
  let creatorActive = false; // true while the creator screen previews drafts in the shared viewer

  rootEl.classList.add('gb-app');
  rootEl.innerHTML = '<main class="view" id="gb-view" aria-live="polite"><p class="empty">…</p></main><nav class="tabs" id="gb-tabs"></nav><div class="toast" id="gb-toast" role="status"></div>';
  const view = $(rootEl, '#gb-view');
  const tabs = $(rootEl, '#gb-tabs');
  const toastEl = $(rootEl, '#gb-toast');
  const stage = document.createElement('div');
  stage.className = 'stage';
  const loadEl = document.createElement('p');
  loadEl.className = 'stage-status';
  loadEl.setAttribute('role', 'status');
  loadEl.hidden = true;
  stage.addEventListener('gb:status', (e) => {
    const { status, busy } = e.detail;
    loadEl.hidden = !busy && status !== 'failed';
    loadEl.textContent = status === 'failed' ? t('stage.failed') : t('stage.loading');
  });
  // The viewer emits from mount() on, so its listeners come first.
  stage.addEventListener('gb:avatar-error', (e) => onAvatarError(e));
  if (viewer) {
    try { viewer.mount(stage); } catch (err) { // no WebGL: keep the app usable without the 3D coach
      console.error('3D viewer unavailable', err);
      viewer = null;
      rootEl.classList.add('no-3d');
      view.insertAdjacentHTML('beforebegin', `<p class="hint banner" role="alert">${t('stage.no3d')}</p>`);
    }
  }
  if (viewer) {
    stage.appendChild(loadEl);
    viewer.onCycle((c) => handlers.cycle && handlers.cycle(c));
    viewer.onPhase((i, p) => handlers.phase && handlers.phase(i, p));
    try { viewer.setSpeed(settings.speed); } catch {}
  }
  voice.configure({ enabled: settings.voiceOn, voiceURI: settings.voiceURI, rate: settings.voiceRate });
  const unlockOnce = () => { voice.unlock(); };
  rootEl.addEventListener('pointerdown', unlockOnce, { once: true });

  const TABS = [['#/', 'today', '🏠'], ['#/library', 'library', '📋'], ['#/progress', 'progress', '📈'], ['#/settings', 'settings', '⚙️']];
  /** Text outside the screens (tab bar, aria labels): redrawn when the language changes. */
  function renderChrome() {
    tabs.setAttribute('aria-label', t('tabs.aria'));
    tabs.innerHTML = TABS.map(([h, k, i]) => `<a href="${h}" data-tab="${h}"><span class="ti" aria-hidden="true">${i}</span><span>${t(`tabs.${k}`)}</span></a>`).join('');
  }

  function toast(msg, ms = 2200) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('show'), ms); }
  const voiceHelp = () => t(voice.isNative() ? 'voice.helpNative' : 'voice.helpWeb', { language: langName() });
  voice.onVoiceFailure(() => toast(voiceHelp(), 9000)); // once per session
  // The viewer falls back to the default coach when an avatar fails to load. Mirror that in the setting so Settings never
  // shows a coach that is not on screen. Listened on the stage too: it is detached (no bubbling) until first placed.
  const seenErrors = new WeakSet();
  function onAvatarError(e) {
    if (seenErrors.has(e)) return; seenErrors.add(e);
    const { message, avatar, fallback } = e.detail || {};
    if (message) toast(message, 5000);
    // Keep the saved choice (the failure may be transient, e.g. offline); only the display falls back.
    if (fallback && !creatorActive && settings.avatar === avatar) { fellBackFrom = avatar; syncAvatarNote(); }
  }
  rootEl.addEventListener('gb:avatar-error', onAvatarError);
  rootEl.addEventListener('gb:media-error', (e) => toast(e.detail.message));
  const syncAvatarNote = () => { const n = $(view, '#s-avnote'); if (n) n.textContent = fellBackFrom && fellBackFrom === settings.avatar ? t('stage.fellBack') : ''; };
  const syncAvatarSeg = () => {
    $$(view, '[data-av]').forEach((x) => x.classList.toggle('on', x.dataset.av === settings.avatar));
    fellBackFrom = null; syncAvatarNote();
  };
  const emitAvatar = (detail) => rootEl.dispatchEvent(new CustomEvent('gb:avatar', { detail }));
  /** gb:avatar detail for a setting value, or null when no .glb was uploaded. self: null means the default coach. */
  async function avatarDetail(kind) {
    if (kind === 'custom') { const blob = await store.getAvatar(); return blob ? { avatar: kind, blob } : null; }
    selfAvatar = selfAvatar || (await store.getSelfAvatar());
    return { avatar: 'self', self: selfAvatar || null };
  }
  /** Make the viewer show the coach chosen in Settings (after the creator previewed a draft, or at startup). */
  async function applyAvatarSetting() {
    let d = await avatarDetail(settings.avatar);
    if (destroyed) return;
    if (!d) { settings = store.setSettings({ avatar: store.DEFAULT_SETTINGS.avatar }); d = await avatarDetail(settings.avatar); }
    emitAvatar(d);
  }
  function place(slot) { slot.appendChild(stage); window.dispatchEvent(new Event('resize')); }
  const exName = (id) => (D.byId(id) || {}).name || id;
  const rx = (ex) => {
    const p = ex.prescription || {};
    const side = ex.perSide ? t('rx.perSide') : '';
    if (p.reps != null) return `${p.sets} × ${p.reps}${side}`;
    return `${p.sets} × ${p.holdSec ?? p.durationSec}${t('common.secShort')}${side}`;
  };
  const eqIcons = (ex) => (ex.equipment || []).map((id) => { const e = D.EQUIPMENT.find((x) => x.id === id); return e ? `<span title="${esc(e.label)}">${e.icon}</span>` : ''; }).join('');
  const back = (fallback = '#/library') => `<button class="icon-btn back" data-back="${fallback}" aria-label="${t('common.back')}">‹</button>`;
  function bindBack(root) { $$(root, '[data-back]').forEach((b) => b.addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = b.dataset.back; })); }

  const cuffBadge = (ex) => { const tag = CU.cuffTag(ex); return `<div class="cuff-badges"><span class="pill cuff-pill" title="${esc(CU.cuffLoadText(ex))}">${t('cuffs.badge')}</span>${tag ? `<span class="pill cuff-tag ${tag.kind}" title="${esc(tag.title)}">${tag.text}</span>` : ''}</div>`; };
  /** Per-exercise cuffs switch (off by default). Only for exercises with a cuff variant. */
  const cuffToggle = (ex, on) => CU.hasCuffs(ex) ? `<button type="button" class="cuff-toggle" role="switch" data-cuff aria-checked="${on}" aria-label="${esc(t('cuffs.toggleAria', { limbs: CU.cuffLimbs(ex).toLowerCase() }))}"><span class="cuff-knob" aria-hidden="true"></span><span>${t('cuffs.toggle')}</span></button>` : '';
  function card(ex) {
    return `<a class="card ex-card" href="#/exercise/${esc(ex.id)}"><div class="row"><h3>${esc(ex.name)}</h3><span class="pill lvl-${esc(ex.level)}">${levelName(ex.level)}</span></div>
      ${CU.hasCuffs(ex) ? cuffBadge(ex) : ''}
      <div class="row meta"><span class="rx">${esc(rx(ex))}</span><span class="eq">${eqIcons(ex)}</span></div>
      <p class="muted">${esc((ex.muscles?.primary || []).join(', '))}</p></a>`;
  }
  function eqChips(sel) {
    return `<div class="chips" role="group" aria-label="${t('equipment.aria')}"><button class="chip ${!sel ? 'on' : ''}" data-eq="">${t('equipment.all')}</button>${D.EQUIPMENT.map((e) => `<button class="chip ${sel === e.id ? 'on' : ''}" data-eq="${e.id}" title="${esc(e.label)}" aria-label="${esc(e.label)}">${e.icon} ${esc(CU.eqChipText(e))}</button>`).join('')}</div>`;
  }

  // ---------- media ----------
  async function applyMedia(ex) {
    if (!viewer || !viewer.setMedia) return;
    if (mediaUrl) { URL.revokeObjectURL(mediaUrl); mediaUrl = null; }
    const pref = store.getPref(ex.id, 'procedural');
    if (pref !== 'procedural') {
      const blob = await store.getMedia(ex.id, pref);
      if (blob) { mediaUrl = URL.createObjectURL(blob); viewer.setMedia({ type: pref, src: mediaUrl }); return; }
    }
    viewer.setMedia({ type: 'procedural' });
  }
  function loadExercise(ex, cuffsOn = false) { if (!viewer) return; if (cuffsOn && CU.hasCuffs(ex)) viewer.showExercise(ex, CU.cuffsViewerOpts(ex, true)); else viewer.showExercise(ex); viewer.setSpeed(settings.speed); applyMedia(ex); }

  // ---------- screens ----------
  const habitContext = () => ({ D, history: store.getHistory(), habit: store.getHabit(), programmeState: store.getProgramme(), now: Date.now() });
  function today() { view.innerHTML = S.todayHtml(habitContext()); }
  function library() {
    const history = store.getHistory();
    const programmes = S.programmesOf(D);
    const quick = S.routinesOf(D).filter((r) => r.quick);
    view.innerHTML = `<header class="hd"><h1>${t('tabs.library')}</h1></header>
      <input class="search" type="search" id="q" placeholder="${t('home.searchPlaceholder')}" aria-label="${t('home.searchAria')}" autocomplete="off">
      <h2 class="sec">${t('home.equipment')}</h2>${eqChips(eqFilter)}
      <div id="results"></div><div id="main">
      <h2 class="sec">${t('home.areas')}</h2><div class="areas">${D.AREAS.map((a) => `<a class="area" href="#/area/${a.id}"><span class="ai" aria-hidden="true">${a.icon}</span><span>${esc(a.label)}</span></a>`).join('')}</div>
      <h2 class="sec">${t('home.routines')}</h2><div class="hscroll">${D.ROUTINES.map(S.routineCard).join('') || `<p class="empty">${t('routines.none')}</p>`}</div>
      ${quick.length ? `<h2 class="sec">${t('today.quick')}</h2><div class="hscroll">${quick.map(S.routineCard).join('')}</div>` : ''}
      ${programmes.length ? `<h2 class="sec">${t('programme.title')}</h2><div class="list">${programmes.map((p) => S.programmeCard(p, history, Date.now(), undefined, store.getProgramme()?.id === p.id, store.getProgramme()?.id === p.id ? store.getProgramme().run : 1)).join('')}</div>` : ''}</div>`;
    const results = $(view, '#results'), main = $(view, '#main');
    const runSearch = () => {
      const q = $(view, '#q').value.trim();
      main.hidden = !!q;
      if (!q) { results.innerHTML = ''; return; }
      const list = D.filter({ q, equipment: eqFilter || undefined });
      results.innerHTML = list.length ? `<div class="list">${list.map(card).join('')}</div>` : `<p class="empty">${t('home.noResults')}</p>`;
    };
    $(view, '#q').addEventListener('input', runSearch);
    $$(view, '[data-eq]').forEach((b) => b.addEventListener('click', () => { eqFilter = b.dataset.eq; $$(view, '[data-eq]').forEach((x) => x.classList.toggle('on', x.dataset.eq === eqFilter)); runSearch(); }));
  }
  function programmeScreen(id) {
    const page = S.programmeHtml({ ...habitContext(), id });
    if (!page) return notFound();
    view.innerHTML = `<header class="hd">${back()}<h1>${esc(page.title)}</h1></header>${page.body}`;
    bindBack(view);
    const restart = $(view, '[data-restart]');
    if (restart) restart.addEventListener('click', () => { store.setProgramme({ id, run: +restart.dataset.restart }); programmeScreen(id); });
    const enrol = $(view, '[data-enrol]');
    if (enrol) enrol.addEventListener('click', () => { store.setProgramme({ id }); programmeScreen(id); });
    const leaveBtn = $(view, '[data-leave]');
    if (leaveBtn) leaveBtn.addEventListener('click', () => { store.setProgramme(null); programmeScreen(id); });
  }
  function routineDetail(id) {
    const r = S.routinesOf(D).find((x) => x.id === id);
    if (!r) return notFound();
    view.innerHTML = `<header class="hd">${back()}<h1>${r.icon} ${esc(r.name)}</h1></header><p class="muted">${esc(r.goal)} · ${t('common.minutes', { count: r.minutes })} · ${levelName(r.level)}</p>
      <ol class="list steps-list">${r.items.map((it) => { const ex = D.byId(it.exerciseId); return ex ? `<li><a class="card ex-card" href="#/exercise/${esc(ex.id)}"><h3>${esc(ex.name)}</h3><span class="rx">${esc(rx({ ...ex, prescription: { ...ex.prescription, sets: it.sets ?? ex.prescription.sets, ...(it.reps != null ? { reps: it.reps } : {}), ...(it.holdSec != null ? { holdSec: it.holdSec } : {}), ...(it.durationSec != null ? { holdSec: it.durationSec } : {}) } }))}</span></a></li>` : ''; }).join('')}</ol>
      <div class="sticky-cta"><a class="btn primary big" href="#/workout/${esc(r.id)}">${t('routines.start')}</a></div>`;
    bindBack(view);
  }
  function area(id) {
    const a = D.AREAS.find((x) => x.id === id);
    if (!a) return notFound();
    let lvl = '', eq = eqFilter;
    const draw = () => {
      const list = D.filter({ area: id, equipment: eq || undefined, level: lvl || undefined });
      $(view, '#list').innerHTML = list.length ? list.map(card).join('') : `<p class="empty">${t('area.none')}</p>`;
    };
    view.innerHTML = `<header class="hd">${back()}<div><h1>${a.icon} ${esc(a.label)}</h1><p class="muted">${esc(a.blurb)}</p></div></header>
      ${eqChips(eq)}<div class="chips" role="group" aria-label="${t('area.level')}"><button class="chip on" data-lvl="">${t('area.anyLevel')}</button>${LEVEL_IDS.map((k) => `<button class="chip" data-lvl="${k}">${levelName(k)}</button>`).join('')}</div><div class="list" id="list"></div>`;
    $$(view, '[data-eq]').forEach((b) => b.addEventListener('click', () => { eq = b.dataset.eq; $$(view, '[data-eq]').forEach((x) => x.classList.toggle('on', x.dataset.eq === eq)); draw(); }));
    $$(view, '[data-lvl]').forEach((b) => b.addEventListener('click', () => { lvl = b.dataset.lvl; $$(view, '[data-lvl]').forEach((x) => x.classList.toggle('on', x.dataset.lvl === lvl)); draw(); }));
    bindBack(view); draw();
  }

  function overlayControls(ex, opts = {}) {
    return `<div class="vo top"><span class="badge" data-rep>${t('overlay.reps', { n: 0 })}</span><span class="badge phase" data-phase aria-live="polite"></span><span class="badge soft" data-nomotion hidden>${t('overlay.noMotion')}</span></div>
      <div class="vo bottom"><button class="vbtn" data-play aria-label="${t('overlay.pause')}">❚❚</button>
      <div class="seg" role="group" aria-label="${t('overlay.speed')}">${SPEEDS.map((s) => `<button data-speed="${s}" class="${s === settings.speed ? 'on' : ''}">${s}×</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="${t('overlay.camera')}">${VIEW_IDS.map((k) => `<button data-view="${k}">${t(`view.${k}`)}</button>`).join('')}</div></div>`;
  }
  function bindOverlay(box, ex) {
    let playing = true, reps = 0;
    const nm = $(box, '[data-nomotion]');
    const syncMotion = () => { nm.hidden = viewer.hasMotion !== false; };
    if (offMotion) offMotion();
    syncMotion(); rootEl.addEventListener('gb:motion', syncMotion);
    offMotion = () => { rootEl.removeEventListener('gb:motion', syncMotion); offMotion = null; };
    const playBtn = $(box, '[data-play]');
    playBtn.addEventListener('click', () => { playing = !playing; playing ? viewer.play() : viewer.pause(); playBtn.textContent = playing ? '❚❚' : '▶︎'; playBtn.setAttribute('aria-label', t(playing ? 'overlay.pause' : 'overlay.play')); });
    $$(box, '[data-speed]').forEach((b) => b.addEventListener('click', () => { viewer.setSpeed(+b.dataset.speed); $$(box, '[data-speed]').forEach((x) => x.classList.toggle('on', x === b)); }));
    $$(box, '[data-view]').forEach((b) => b.addEventListener('click', () => { viewer.setView(b.dataset.view); $$(box, '[data-view]').forEach((x) => x.classList.toggle('on', x === b)); }));
    handlers.cycle = () => { reps += ex.repsPerCycle || 1; $(box, '[data-rep]').textContent = t('overlay.reps', { n: reps }); };
    handlers.phase = (i, p) => { $(box, '[data-phase]').textContent = p.label || ''; };
  }

  function section(title, body) { return body && body.length ? `<section class="blk"><h2>${title}</h2>${body}</section>` : ''; }
  const ul = (arr, cls = '') => (arr && arr.length ? `<ul class="${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  function cuffsSection(ex) {
    const c = CU.cuffSection(ex); if (!c) return '';
    return `<section class="blk cuffs"><h2>${t('cuffs.title')}</h2><p class="cuff-load"><b>${esc(c.load)}</b>${c.tag ? ` <span class="pill cuff-tag ${c.tag.kind}" title="${esc(c.tag.title)}">${c.tag.text}</span>` : ''}</p>
      ${ul(c.safety, 'warn')}<p>${esc(c.progress)}</p><p class="muted">${esc(c.disclaimer)}</p></section>`;
  }
  function exercise(id) {
    const ex = D.byId(id);
    if (!ex) return notFound();
    const fav = store.getFavorites().includes(id);
    const pref = store.getPref(id, 'procedural');
    let cuffsOn = CU.getCuffsEnabled(ex, store.getPref);
    view.innerHTML = `<div class="ex-layout"><div class="viewer-col"><div class="viewer-box" id="vbox">${back()}${overlayControls(ex)}</div></div>
      <div class="content"><header class="hd"><div><h1>${esc(ex.name)}</h1><p class="muted">${esc((ex.areas || []).map((a) => (D.AREAS.find((x) => x.id === a) || {}).label || a).join(' · '))}</p></div><button class="icon-btn" id="fav" aria-pressed="${fav}" aria-label="${t('exercise.fav')}">${fav ? '★' : '☆'}</button></header>
      <p>${esc(ex.summary)}</p>
      <div class="facts"><span class="pill lvl-${esc(ex.level)}">${levelName(ex.level)}</span><span class="pill">${esc(rx(ex))}</span><span class="pill">${esc(t('exercise.rest', { sec: ex.restSec }))}</span><span class="pill">${eqIcons(ex)}</span></div>
      ${CU.hasCuffs(ex) ? `<div class="cuff-row">${cuffToggle(ex, cuffsOn)}</div>` : ''}
      <a class="btn primary big" href="#/workout/ex::${esc(ex.id)}">${t('exercise.start')}</a>
      ${section(t('exercise.muscles'), `<p><b>${t('exercise.primary')}:</b> ${esc((ex.muscles?.primary || []).join(', '))}</p><p><b>${t('exercise.secondary')}:</b> ${esc((ex.muscles?.secondary || []).join(', '))}</p>`)}
      ${section(t('exercise.setup'), `<p>${esc(ex.setup)}</p>`)}
      ${section(t('exercise.steps'), ul(ex.steps, 'steps').replace('<ul', '<ol').replace('</ul>', '</ol>'))}
      ${section(t('exercise.cues'), ul(ex.cues))}
      ${section(t('exercise.mistakes'), ul(ex.mistakes, 'bad'))}
      ${CU.plainSafety(ex) ? section(t('exercise.safety'), `<p class="warn">${esc(CU.plainSafety(ex))}</p>`) : ''}
      ${cuffsSection(ex)}
      ${ex.easier || ex.harder ? section(t('exercise.alternatives'), `${ex.easier ? `<p><b>${t('exercise.easier')}:</b> ${esc(ex.easier)}</p>` : ''}${ex.harder ? `<p><b>${t('exercise.harder')}:</b> ${esc(ex.harder)}</p>` : ''}`) : ''}
      <section class="blk demo"><h2>${t('exercise.demo')}</h2><div class="seg wide" role="group" aria-label="${t('exercise.demo')}">
        ${[['procedural', 'demoProcedural'], ['clip', 'demoClip'], ['video', 'demoVideo']].map(([k, l]) => `<button data-src="${k}" class="${pref === k ? 'on' : ''}">${t(`exercise.${l}`)}</button>`).join('')}</div>
        <label class="file">${t('exercise.addClip')}<input type="file" accept=".glb,model/gltf-binary" data-file="clip"></label>
        <label class="file">${t('exercise.addVideo')}<input type="file" accept=".mp4,.webm,video/mp4,video/webm" data-file="video"></label></section></div></div>`;
    const box = $(view, '#vbox');
    place(box); bindBack(view);
    if (viewer) { loadExercise(ex, cuffsOn); viewer.restart(); viewer.play(); bindOverlay(box, ex); }
    else $$(box, '.vo').forEach((x) => x.remove());
    teardown = () => { handlers = { cycle: null, phase: null }; if (viewer) viewer.pause(); };
    const cuffBtn = $(view, '[data-cuff]');
    if (cuffBtn) cuffBtn.addEventListener('click', () => {
      cuffsOn = CU.setCuffsEnabled(ex, !cuffsOn, store.setPref); cuffBtn.setAttribute('aria-checked', cuffsOn);
      if (viewer) { loadExercise(ex, cuffsOn); viewer.restart(); viewer.play(); }
    });
    $(view, '#fav').addEventListener('click', (e) => { const on = store.toggleFavorite(id).includes(id); e.currentTarget.textContent = on ? '★' : '☆'; e.currentTarget.setAttribute('aria-pressed', on); });
    $$(view, '[data-src]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.src;
      if (k !== 'procedural' && !(await store.getMedia(id, k))) { toast(t(k === 'clip' ? 'exercise.needClip' : 'exercise.needVideo')); return; }
      store.setPref(id, k); $$(view, '[data-src]').forEach((x) => x.classList.toggle('on', x === b)); await applyMedia(ex);
    }));
    $$(view, '[data-file]').forEach((inp) => inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const kind = inp.dataset.file;
      const ok = await store.putMedia(id, kind, f);
      if (ok === null) { toast(t('exercise.fileFailed')); return; }
      store.setPref(id, kind); $$(view, '[data-src]').forEach((x) => x.classList.toggle('on', x.dataset.src === kind)); await applyMedia(ex); toast(t('exercise.fileSaved'));
    }));
  }

  // ---------- workout player ----------
  function workout(param) {
    let plan;
    let title = '';
    let routine = null, session = null; // session: the programme day being run
    if (param.startsWith('ex::')) { const ex = D.byId(param.slice(4)); if (!ex) return notFound(); plan = [resolveItem(ex)]; title = ex.name; }
    else {
      if (param.startsWith('p::')) { const state = store.getProgramme(); session = S.programmeSession(D, param, store.getHistory(), Date.now(), undefined, state?.id === param.split('::')[1] ? state.run : 1); }
      // Back onto a finished programme day: show the programme instead of "not found".
      if (param.startsWith('p::') && !session) return location.replace(`#/programme/${encodeURIComponent(param.split('::')[1])}`);
      const r = session ? session.routine : S.routinesOf(D).find((x) => x.id === param);
      if (!r) return notFound();
      plan = buildPlan(r, D.byId); title = r.name; routine = r;
    }
    if (!plan.length) return notFound();
    let st = initState(plan);
    const cuffState = CU.initialCuffState(plan, { inherit: param.startsWith('ex::'), getPref: store.getPref }); // routines never start with cuffs on
    const cuffOn = (ex) => cuffState.get(ex.id) === true;
    let paceT = 0, safetyKey = '', loadWait = 0;
    const coach = () => coachState(viewer ? viewer.status || 'ready' : 'failed', loadWait);
    let spokenCuff = null; // cuff position announced by the voice so far (null = none worn)
    let saved = false, lastKey = '', curItem = -1, wake = null, timer = 0, lastT = performance.now(), cueTimer = 0;
    view.innerHTML = `<section class="wk"><div class="viewer-box wk-viewer" id="vbox"><button class="icon-btn" id="exit" aria-label="${t('workout.exit')}">✕</button>
      <div class="vo top"><span class="badge" id="wk-side"></span><span class="badge phase" id="wk-phase" aria-live="polite"></span></div></div><div class="wk-panel" id="panel"><div id="wk-main"></div><div id="wk-safety" class="wk-safety"></div></div></section>`;
    const box = $(view, '#vbox'), panel = $(view, '#panel'), main = $(view, '#wk-main'), safety = $(view, '#wk-safety');
    place(box);
    const item = () => st.plan[st.i];

    async function lock() { try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch { wake = null; } }
    const onVis = () => { if (document.visibilityState === 'visible' && st.status !== 'done') lock(); };
    document.addEventListener('visibilitychange', onVis); lock();

    function showItem(i) {
      if (i === curItem) return; curItem = i; loadExercise(st.plan[i].exercise, cuffOn(st.plan[i].exercise));
    }
    function sync(fx) {
      const it = item();
      for (const f of fx) {
        switch (f.type) {
          case 'setStart': {
            showItem(f.i); const p = st.plan[f.i];
            if (viewer) { viewer.pause(); viewer.restart(); }
            const first = f.set === 0 && f.side === 0;
            const curCuff = cuffOn(p.exercise) ? p.exercise.cuffsOn : null;
            const parts = introPartsWithCuffs({ set: f.set, sets: p.sets, kind: p.kind, reps: p.reps, holdSec: p.holdSec, perSide: p.perSide, side: f.side, name: p.exercise.name, first }, spokenCuff, curCuff);
            voice.announce([parts.intro, ...parts.guidance]); // countdown is held until spoken
            if (first) spokenCuff = curCuff;
            break;
          }
          case 'count': voice.count(f.n); break;
          case 'go': voice.say(T.goText(), { priority: 2 }); if (viewer) { viewer.restart(); viewer.play(); } break;
          case 'rep': {
            voice.count(f.n);
            if (T.shouldCue(f.n, f.target)) { clearTimeout(cueTimer); cueTimer = setTimeout(() => voice.cue(it.exercise), 900); }
            break;
          }
          case 'half': voice.say(T.halfwayText(), { priority: 1 }); break;
          case 'last': voice.say(T.lastRepsText(f.remaining), { priority: 1 }); break;
          case 'rest': {
            if (viewer) viewer.pause();
            const nx = st.plan[st.next.i];
            if (st.next.i !== st.i) showItem(st.next.i);
            voice.announce([T.restText(f.sec) + (f.nextItem ? ' ' + T.nextUpText(nx.exercise.name) : '')]);
            break;
          }
          case 'restTen': voice.say(T.restTenText(), { priority: 1 }); break;
          case 'done': voice.announce([T.doneText()]); if (viewer) viewer.pause(); finish(); break;
        }
      }
    }
    function finish() {
      if (saved) return; saved = true;
      let sum = summarize(st, { minutes: routine?.minutes });
      const routineId = routine ? routine.id : param;
      if (session && S.countsForProgramme({ ...sum, routineId })) sum = summarize(st, { minutes: routine.minutes, programmeId: session.programmeId, day: session.day, run: session.run });
      // Marked even when too short to count as a programme day: a repeat never earns.
      if (session?.run > 1) sum = { ...sum, run: session.run };
      if (st.elapsed > 1) { store.addHistory({ routineId, name: title, ...sum }); store.syncProgress(); }
    }
    function dispatch(e) {
      const wasPaused = st.paused;
      if (USER_SKIPS.includes(e.type)) { voice.cancel(); clearTimeout(cueTimer); paceT = 0; }
      st = reduce(st, e);
      if (st.paused !== wasPaused && viewer && st.status === 'active') st.paused ? viewer.pause() : viewer.play();
      if (st.paused !== wasPaused) { st.paused ? voice.cancel() : 0; }
      sync(st.fx);
      draw();
    }

    function ring(frac, big, small) {
      return `<div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="52"/><circle class="ring-fg" cx="60" cy="60" r="52" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - frac)}"/></svg><div class="ring-t"><b>${big}</b><span>${small || ''}</span></div></div>`;
    }
    function frac() {
      const it = item();
      if (st.status === 'rest') return st.restTotal ? st.restLeft / st.restTotal : 0;
      if (st.status === 'countdown') return st.countdown / 3;
      if (it.kind !== 'reps') return it.holdSec ? st.timeLeft / it.holdSec : 0;
      return st.rep / it.reps;
    }
    function drawSafety() {
      const ex = st.status === 'done' ? null : st.plan[st.status === 'rest' ? st.next.i : st.i].exercise;
      const k = ex ? `${ex.id}|${cuffOn(ex)}` : '';
      if (k === safetyKey) return;
      safetyKey = k;
      const s = ex ? CU.workoutSafety(ex, cuffOn(ex)) : null;
      safety.innerHTML = s ? `${s.text ? `<p><b>⚠️ ${t('workout.safety')}:</b> ${esc(s.text)}</p>` : ''}${ul(s.cuffs, 'warn')}` : '';
    }
    function draw() {
      drawSafety();
      const fg = $(panel, '.ring-fg'); const f = Math.max(0, Math.min(1, frac()));
      const it = item();
      const key = [st.status, st.paused, st.i, st.set, st.side, st.rep, Math.ceil(st.countdown), Math.ceil(st.restLeft), Math.ceil(st.timeLeft), cuffOn(it.exercise), coach()].join('|');
      if (key === lastKey) { if (fg) fg.setAttribute('stroke-dashoffset', CIRC * (1 - f)); return; }
      lastKey = key;
      const sideEl = $(view, '#wk-side');
      if (st.status === 'done') {
        const s = summarize(st);
        sideEl.textContent = '';
        main.innerHTML = `<div class="finish"><div class="trophy" aria-hidden="true">🏆</div><h1>${t('workout.great')}</h1><p class="muted">${t('workout.done')}</p>${session?.run > 1 && S.countsForProgramme({ ...s, routineId: routine.id }) ? `<p class="hint">${t('programme.repeatHint')}</p>` : ''}${routine && !S.countsForProgramme({ ...s, routineId: routine.id }) ? `<p class="hint">${t('workout.notCounted')}</p>` : ''}
          <div class="stats"><div><b>${fmtTime(s.durationSec)}</b><span>${t('workout.duration')}</span></div><div><b>${workedCount(s)}</b><span>${t('workout.exercises')}</span></div><div><b>${s.totalReps}</b><span>${t('workout.reps')}</span></div></div>
          <a class="btn primary big" href="#/">${t('workout.end')}</a><a class="btn" href="#/progress">${t('workout.history')}</a></div>`;
        return;
      }
      sideEl.textContent = it.perSide ? t(st.side === 0 ? 'workout.left' : 'workout.right') : '';
      sideEl.hidden = !it.perSide;
      const setLbl = t('workout.set', { n: st.set + 1, total: it.sets });
      let center;
      if (st.status === 'rest') {
        const nx = st.plan[st.next.i];
        center = `<p class="kicker">${t('workout.rest')}</p>${ring(f, Math.ceil(st.restLeft), t('common.secLong'))}<p class="next">${t('workout.next')} <b>${esc(nx.exercise.name)}</b><br><span class="muted">${st.next.i === st.i ? t('workout.set', { n: st.next.set + 1, total: nx.sets }) : esc(rx(nx.exercise))}</span></p>
          <div class="ctl"><button class="btn" data-ev="adjust:10">${t('workout.plus10')}</button><button class="btn primary" data-ev="skip">${t('workout.skipRest')}</button></div>`;
      } else {
        const main = st.status === 'countdown' ? `<span class="cd">${Math.ceil(st.countdown)}</span>` : it.kind === 'reps' ? `<span class="reps"><b>${st.rep}</b> / ${it.reps}</span>` : ring(f, Math.ceil(st.timeLeft), t('common.secLong'));
        center = `<p class="kicker">${esc(it.exercise.name)}</p><p class="setlbl">${setLbl}</p><div class="big">${main}</div>
          ${st.status === 'countdown' ? `<p class="muted">${t('workout.getReady')}</p>` : ''}
          <div class="ctl"><button class="icon-btn lg" data-ev="prev" aria-label="${t('workout.prev')}">⏮</button>
          ${it.kind === 'reps' ? `<button class="icon-btn lg" data-ev="adjust:-1" aria-label="${t('workout.minusRep')}">−</button>` : ''}
          <button class="icon-btn xl" data-ev="${st.paused ? 'resume' : 'pause'}" aria-label="${t(st.paused ? 'workout.resume' : 'workout.pause')}">${st.paused ? '▶︎' : '❚❚'}</button>
          ${it.kind === 'reps' ? `<button class="icon-btn lg" data-ev="adjust:1" aria-label="${t('workout.plusRep')}">+</button>` : ''}
          <button class="icon-btn lg" data-ev="skip" aria-label="${t('workout.skip')}">⏭</button></div>`;
      }
      const cuffRow = st.status === 'rest' ? '' : cuffToggle(it.exercise, cuffOn(it.exercise));
      const note = coach() === 'loading' ? t('stage.loading') : coach() === 'failed' && it.kind === 'reps' ? t('workout.noCoach') : '';
      main.innerHTML = `<div class="prog" aria-label="${t('workout.progress')}">${st.plan.map((_, k) => `<i class="${k < st.i ? 'd' : k === st.i ? 'c' : ''}"></i>`).join('')}</div>${center}${note ? `<p class="muted" role="status">${note}</p>` : ''}${cuffRow}`;
    }
    panel.addEventListener('click', (e) => {
      const cb = e.target.closest('[data-cuff]');
      if (cb) {
        const ex = item().exercise, on = !cuffOn(ex); cuffState.set(ex.id, on);
        const prevCuff = spokenCuff;
        spokenCuff = on ? ex.cuffsOn : null; // keep the announced state in sync so the next intro speaks the right change phrase
        // Switched on mid-workout: the setStart intro already passed, so speak the safety guidance now (joint-care line for ankles).
        if (on && prevCuff !== ex.cuffsOn && st.status !== 'rest') {
          const g = introPartsWithCuffs({ first: true, kind: 'reps', reps: 1, sets: 1, set: 0, side: 0 }, null, ex.cuffsOn).guidance;
          voice.announce([T.cuffOnText(ex.cuffsOn), ...g]);
        }
        if (!on && voice.isGuarding()) voice.cancel();
        if (param.startsWith('ex::')) CU.setCuffsEnabled(ex, on, store.setPref);
        if (viewer) { loadExercise(ex, on); viewer.restart(); if (st.status === 'active' && !st.paused) viewer.play(); else viewer.pause(); }
        lastKey = ''; draw(); return;
      }
      const b = e.target.closest('[data-ev]'); if (!b) return;
      const [t, v] = b.dataset.ev.split(':');
      if (t === 'adjust' && st.status === 'rest') { st = { ...st, restLeft: st.restLeft + 10, restTotal: st.restTotal + 10 }; lastKey = ''; draw(); return; }
      dispatch(t === 'adjust' ? { type: 'adjustRep', delta: +v } : { type: t });
    });
    // One confirmation for both the ✕ button and the phone's Back button.
    const inProgress = () => st.status !== 'done' && st.elapsed >= 5;
    const leave = () => {
      if (inProgress() && !confirm(t('workout.confirmStop'))) return false;
      if (st.elapsed > 20 && st.totalReps > 0) finish();
      leaveGuard = null;
      return true;
    };
    leaveGuard = leave; guardHash = location.hash; guardIndex = navIndex;
    exitWorkout = () => { if (leave()) history.length > 1 ? history.back() : (location.hash = '#/'); };
    const onUnload = (e) => { if (inProgress()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', onUnload);
    $(view, '#exit').addEventListener('click', () => exitWorkout());
    handlers.cycle = () => dispatch({ type: 'cycle' });
    handlers.phase = (i, p) => { const el = $(view, '#wk-phase'); if (el) el.textContent = p.label || ''; if (st.status === 'active' && !st.paused) voice.phase(p); };
    timer = setInterval(() => {
      const now = performance.now(); const dt = Math.min(0.5, (now - lastT) / 1000); lastT = now;
      if (st.status === 'done') return;
      if (!noticeOpen && viewer && viewer.status === 'loading') loadWait += dt;
      // Hold the countdown until the intro is spoken, the coach is there and the safety notice is closed.
      if (st.status === 'countdown' && (noticeOpen || voice.isGuarding() || coach() === 'loading')) return draw();
      dispatch({ type: 'tick', dt, rate: settings.speed });
      // Without a coach there are no animation cycles: count reps at the exercise tempo instead.
      if (coach() === 'failed' && st.status === 'active' && !st.paused && item().kind === 'reps') {
        const t = item().exercise.tempo || {};
        paceT += dt * settings.speed;
        if (paceT >= ((t.down || 0) + (t.hold || 0) + (t.up || 0) || 3)) { paceT = 0; dispatch({ type: 'cycle' }); }
      }
    }, 100);
    rootEl.classList.add('in-workout');
    teardown = () => {
      leaveGuard = null; window.removeEventListener('beforeunload', onUnload);
      clearInterval(timer); clearTimeout(cueTimer); voice.cancel(); handlers = { cycle: null, phase: null };
      document.removeEventListener('visibilitychange', onVis); try { wake && wake.release(); } catch {}
      if (viewer) viewer.pause(); rootEl.classList.remove('in-workout');
    };
    sync(st.fx); draw();
  }

  // ---------- progress / settings ----------
  function progressScreen() {
    view.innerHTML = S.progressHtml({ ...habitContext(), progress: store.getProgress(), wardrobe: store.getWardrobe() });
    $$(view, '[data-goal]').forEach((b) => b.addEventListener('click', () => {
      const y = window.scrollY;
      store.setHabit({ weeklyGoal: +b.dataset.goal }); progressScreen(); window.scrollTo(0, y);
    }));
  }
  // ---------- wardrobe ----------
  let pendingEquip = []; // owned item ids to put into the creator draft once it opens
  function wardrobeScreen(confirming = null) {
    view.innerHTML = S.wardrobeHtml({ w: store.getWardrobe(), confirming, custom: settings.avatar === 'custom', back: back('#/progress') });
    bindBack(view);
    $$(view, '[data-buy]').forEach((b) => b.addEventListener('click', () => { const y = window.scrollY; wardrobeScreen(b.dataset.buy); window.scrollTo(0, y); }));
    $$(view, '[data-cancel-buy]').forEach((b) => b.addEventListener('click', () => { const y = window.scrollY; wardrobeScreen(); window.scrollTo(0, y); }));
    $$(view, '[data-confirm]').forEach((b) => b.addEventListener('click', () => {
      const y = window.scrollY;
      const r = store.unlockItem(b.dataset.confirm);
      toast(r.ok ? t('wardrobe.unlocked', { item: S.itemLabel(getItem(b.dataset.confirm)) }) : t('wardrobe.failed'));
      wardrobeScreen(); window.scrollTo(0, y);
    }));
    $$(view, '[data-equip]').forEach((b) => b.addEventListener('click', () => { pendingEquip = [b.dataset.equip]; location.hash = '#/creator'; }));
  }
  const syncReminder = (ask = false) => applyReminder(store.getHabit().reminder, { channel: t('reminder.title'), title: t('reminder.push'), body: t('reminder.pushBody') }, { ask });
  function reminderBlock() {
    const r = normalizeReminder(store.getHabit().reminder), native = canNotify();
    return `<section class="blk"><h2>${t('reminder.title')}</h2>
        ${native ? `<label class="set"><span>${t('reminder.on')}</span><input type="checkbox" id="s-rem" ${r.on ? 'checked' : ''}></label>` : ''}
        <label class="set"><span>${t('reminder.time')}</span><input type="time" id="s-remtime" value="${r.time}" required></label>
        ${native ? '' : `<button type="button" class="btn" id="s-remics">${t('reminder.calendar')}</button>`}
        <p class="hint" id="s-remmsg" role="status">${t(native ? 'reminder.hintApp' : 'reminder.hintWeb')}</p></section>`;
  }
  function bindReminder() {
    const save = (patch) => store.setHabit({ reminder: { ...normalizeReminder(store.getHabit().reminder), ...patch } });
    const box = $(view, '#s-rem'), msg = $(view, '#s-remmsg'), time = $(view, '#s-remtime');
    const show = (state) => {
      if (state === 'denied' || state === 'error') { save({ on: false }); box.checked = false; }
      msg.textContent = t({ on: 'reminder.isOn', denied: 'reminder.denied', error: 'reminder.failed' }[state] || 'reminder.hintApp', { time: time.value });
    };
    time.addEventListener('change', async () => {
      if (!time.value) return;
      save({ time: time.value });
      if (box?.checked) show(await syncReminder());
    });
    box?.addEventListener('change', async () => { save({ on: box.checked }); show(await syncReminder(true)); });
    if (box?.checked) syncReminder().then(show); // the permission may have been taken back in the phone's settings
    $(view, '#s-remics')?.addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([reminderIcs({ time: time.value, title: t('reminder.push') })], { type: 'text/calendar' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'workout-reminder.ics' });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      msg.textContent = t('reminder.saved');
    });
  }
  function settingsScreen() {
    const langBtns = LOCALES.map((l) => `<button data-lang="${l.id}" class="${getLocale() === l.id ? 'on' : ''}">${esc(l.native)}${isBeta(l.id) ? ` ${esc(t('settings.beta'))}` : ''}</button>`).join('');
    view.innerHTML = `<header class="hd"><h1>${t('settings.title')}</h1></header>
      <section class="blk"><h2>${t('settings.language')}</h2><div class="seg wide wrap" role="group" aria-label="${t('settings.languageAria')}">${langBtns}</div></section>
      <section class="blk"><h2>${t('settings.voiceSection')}</h2>
        <label class="set"><span>${t('settings.voiceOn')}</span><input type="checkbox" id="s-voice" ${settings.voiceOn ? 'checked' : ''}></label>
        <label class="set col"><span>${t('settings.voice')}</span><select id="s-voicesel"><option value="">${t('voice.auto', { language: langName() })}</option></select></label>
        <p class="hint" id="s-hint" hidden>${t('voice.noneFound', { language: langName() })}</p>
        <label class="set col"><span>${t('settings.rate')} <b id="s-ratev">${settings.voiceRate}×</b></span><input type="range" id="s-rate" min="0.6" max="1.4" step="0.1" value="${settings.voiceRate}"></label>
        <button class="btn" id="s-test">${t('settings.test')}</button>
        <p class="muted" id="s-testres" role="status"></p>
        <p class="hint" id="s-voicehelp" hidden>${voiceHelp()}</p></section>
      ${reminderBlock()}
      <section class="blk"><h2>${safetyText.SAFETY_TITLE}</h2><p class="hint">${safetyText.SAFETY_NOTICE}</p></section>
      <section class="blk"><h2>${t('settings.coach')}</h2><div class="seg wide wrap" role="group" aria-label="${t('settings.avatarAria')}">${AVATAR_IDS.map((k) => `<button data-av="${k}" class="${settings.avatar === k ? 'on' : ''}">${t(`avatar.${k}`)}</button>`).join('')}</div>
        <a class="btn big" href="#/creator" id="s-creator">${t('settings.editCoach')}</a>
        <p class="muted" id="s-avnote" role="status"></p>
        <label class="file">${t('settings.uploadAvatar')}<input type="file" accept=".glb,model/gltf-binary" id="s-avfile"></label></section>
      <section class="blk"><h2>${t('settings.demo')}</h2><div class="seg wide" role="group" aria-label="${t('settings.demoSpeed')}">${SPEEDS.map((s) => `<button data-dspeed="${s}" class="${settings.speed === s ? 'on' : ''}">${s}×</button>`).join('')}</div></section>
      <section class="blk"><h2>${t('settings.units')}</h2><div class="seg wide" role="group" aria-label="${t('settings.units')}">${['kg', 'lb'].map((u) => `<button data-unit="${u}" class="${settings.units === u ? 'on' : ''}">${u}</button>`).join('')}</div></section>
      <section class="blk"><h2>${t('settings.data')}</h2><button class="btn danger" id="s-reset">${t('settings.reset')}</button></section>
      <section class="blk"><a class="btn" href="./third-party-notices.txt" ${voice.isNative() ? '' : 'target="_blank" rel="noopener"'}>${t('settings.licenses')}</a><p class="hint" id="s-disclaimer">${safetyText.FITNESS_DISCLAIMER}</p></section>`;
    bindReminder();
    const save = (patch) => { settings = store.setSettings(patch); voice.configure({ enabled: settings.voiceOn, voiceURI: settings.voiceURI, rate: settings.voiceRate }); };
    $(view, '#s-voice').addEventListener('change', (e) => save({ voiceOn: e.target.checked }));
    $(view, '#s-rate').addEventListener('input', (e) => { $(view, '#s-ratev').textContent = e.target.value + '×'; save({ voiceRate: +e.target.value }); });
    $(view, '#s-test').addEventListener('click', async () => {
      voice.unlock();
      const res = $(view, '#s-testres'); res.textContent = t('settings.testing');
      const r = await voice.testSpeak(T.setIntro({ set: 1, sets: 3, kind: 'reps', reps: 12 }) + ' ' + [3, 2, 1].map(T.numberWord).join(', ') + ', ' + T.goText());
      if (!res.isConnected) return;
      res.textContent = T.voiceTestText(r);
      $(view, '#s-voicehelp').hidden = !!r.ok;
    });
    const sel = $(view, '#s-voicesel');
    const fillVoices = (vs) => {
      if (destroyed || !sel.isConnected) return;
      const sorted = [...vs];
      const native = voice.isNative();
      const list = sorted.filter((v) => v.voiceURI && voice.isLangVoice(v)); // the entry without an id is the automatic choice
      sel.innerHTML = `<option value="">${t('voice.auto', { language: langName() })}</option>` + list.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === settings.voiceURI ? 'selected' : ''}>${esc(native ? v.name : `${v.name} (${v.lang})`)}</option>`).join('');
      $(view, '#s-hint').hidden = voice.hasVoice() || vs.some(voice.isLangVoice);
      if (native) $(view, '#s-voicehelp').hidden = voice.hasVoice();
      sel.closest('label').hidden = !list.length;
    };
    voice.listVoices(fillVoices);
    sel.addEventListener('change', () => save({ voiceURI: sel.value }));
    $$(view, '[data-av]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.av;
      const d = await avatarDetail(k);
      if (!d) { toast(t('settings.needGlb')); return; }
      if (!sel.isConnected) return; // left Settings while the data was loading
      save({ avatar: k }); syncAvatarSeg(); emitAvatar(d);
    }));
    $(view, '#s-avfile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if ((await store.putAvatar(f)) === null) { toast(t('settings.saveFailed')); return; }
      save({ avatar: 'custom' }); syncAvatarSeg(); emitAvatar({ avatar: 'custom', blob: f }); toast(t('settings.coachChanged'));
    });
    $$(view, '[data-dspeed]').forEach((b) => b.addEventListener('click', () => { save({ speed: +b.dataset.dspeed }); $$(view, '[data-dspeed]').forEach((x) => x.classList.toggle('on', x === b)); }));
    $$(view, '[data-lang]').forEach((b) => b.addEventListener('click', () => changeLocale(b.dataset.lang)));
    $$(view, '[data-unit]').forEach((b) => b.addEventListener('click', () => { save({ units: b.dataset.unit }); $$(view, '[data-unit]').forEach((x) => x.classList.toggle('on', x === b)); }));
    $(view, '#s-reset').addEventListener('click', async () => {
      if (!confirm(t('settings.resetConfirm'))) return;
      await store.resetAll(); if (canNotify()) syncReminder(); selfAvatar = null; settings = store.getSettings(); save({}); toast(t('settings.resetDone')); settingsScreen();
      applyAvatarSetting(); // the erased coach must not stay on screen
    });
  }
  // ---------- self avatar creator ----------
  async function creatorScreen() {
    let handle = null, saved = false, gone = false;
    creatorActive = true;
    view.innerHTML = '<p class="empty">…</p>';
    teardown = () => {
      gone = true; creatorActive = false;
      if (handle) handle.dispose();
      // The viewer may still show a draft: restore the chosen coach (a save already loaded the new one).
      if (!saved && viewer && !(viewer.avatar === settings.avatar && settings.avatar !== 'self')) applyAvatarSetting();
    };
    let mountCreator;
    try { ({ mountCreator } = await import('./avatar-creator.js')); } catch (err) {
      console.error(err);
      if (!gone && !destroyed) { view.innerHTML = `<header class="hd">${back('#/settings')}<h1>${t('creator.title')}</h1></header>`; bindBack(view); offerReload(); }
      return;
    }
    if (gone || destroyed) return;
    handle = mountCreator(view, {
      viewer, place, toast, saved: selfAvatar, unlocked: store.getWardrobe().unlocked, equip: pendingEquip.splice(0),
      async save(obj) {
        if ((await store.putSelfAvatar(obj)) === null) return false;
        selfAvatar = obj; saved = true;
        settings = store.setSettings({ avatar: 'self' });
        emitAvatar({ avatar: 'self', self: obj });
        toast(t('creator.saved'));
        return true;
      },
      exit() { location.hash = '#/settings'; },
    });
  }
  /** A lazy part of the app could not be loaded (offline, or replaced by an update): offer a reload. */
  function offerReload() {
    if ($(rootEl, '#gb-reload')) return;
    view.insertAdjacentHTML('beforebegin', `<div class="hint banner" id="gb-reload" role="alert"><p>${t('common.reloadMsg')}</p><button type="button" class="btn primary">${t('common.reload')}</button></div>`);
    $(rootEl, '#gb-reload button').addEventListener('click', () => location.reload());
  }
  function notFound() { view.innerHTML = `<header class="hd">${back()}<h1>${t('common.notFoundTitle')}</h1></header><p class="empty">${t('common.notFoundText')}</p>`; bindBack(view); }

  // ---------- router ----------
  const LIB = '#/library';
  const TAB_OF = { today: '#/', home: '#/', routines: LIB, routine: LIB, programme: LIB, area: LIB, exercise: LIB, history: '#/progress', wardrobe: '#/progress', creator: '#/settings' };
  function route() {
    if (destroyed || !D) return;
    const arrived = history.state?.gb ?? null;
    if (leaveGuard) {
      if (location.hash === guardHash) return;
      // Stay: step back to the workout's own history entry, so that the next Back asks again.
      if (!leaveGuard()) { history.go(returnDelta(guardIndex, arrived)); return; }
    }
    if (arrived == null) history.replaceState({ gb: ++navIndex }, ''); else navIndex = arrived;
    if (teardown) { try { teardown(); } catch {} teardown = null; }
    if (offMotion) offMotion();
    handlers = { cycle: null, phase: null };
    const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').map(decodeURIComponent);
    const [name, arg] = [parts[0] || 'today', parts.slice(1).join('/')];
    const wk = name === 'workout';
    tabs.hidden = wk || name === 'creator';
    $$(tabs, 'a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (TAB_OF[name] ?? '#/' + name)));
    view.scrollTop = 0; window.scrollTo(0, 0);
    view.className = 'view' + (wk ? ' wkview' : '') + (name === 'creator' ? ' crview' : '');
    switch (name) {
      case 'today': case 'home': return today();
      case 'library': case 'routines': return library();
      case 'programme': return programmeScreen(arg);
      case 'area': return area(arg);
      case 'exercise': return exercise(arg);
      case 'routine': return routineDetail(arg);
      case 'workout': return workout(arg);
      case 'progress': case 'history': return progressScreen();
      case 'wardrobe': return wardrobeScreen();
      case 'settings': return settingsScreen();
      case 'creator': return creatorScreen();
      default: return notFound();
    }
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('vite:preloadError', offerReload);
  initNativeBack(({ canGoBack }) => {
    const action = nativeBackAction({ noticeOpen, inWorkout: !!leaveGuard, hash: location.hash, canGoBack });
    if (action === 'exit') exitApp();
    else if (action === 'workout') exitWorkout();
    else if (action === 'back') history.back();
    else location.hash = '#/';
  }, (fn) => { exitApp = fn; });
  function showSafetyNotice() {
    noticeOpen = true; view.inert = true; tabs.inert = true;
    const box = document.createElement('div');
    box.className = 'modal';
    box.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="gb-safety-h"><h2 id="gb-safety-h">${safetyText.SAFETY_TITLE}</h2><p>${safetyText.SAFETY_NOTICE}</p><button type="button" class="btn primary big">${t('common.ack')}</button></div>`;
    $(box, 'button').addEventListener('click', () => {
      settings = store.setSettings({ safetyAck: true });
      noticeOpen = false; view.inert = false; tabs.inert = false; box.remove();
    });
    rootEl.appendChild(box);
  }
  /** Switches the language: loads the bundle, saves the setting, redraws the tabs and the current screen. */
  async function changeLocale(id) {
    try { await setLocale(id); } catch (err) { console.error(err); toast(t('settings.languageFailed')); return; }
    settings = store.setSettings({ locale: id });
    await voice.setLanguage(id);
    if (canNotify()) syncReminder(); // the scheduled text follows the language
    voice.configure({ enabled: settings.voiceOn, voiceURI: settings.voiceURI, rate: settings.voiceRate });
    renderChrome();
    if (location.hash.startsWith('#/settings')) settingsScreen(); else route();
  }
  (async () => {
    // The saved language is applied before the first screen, so nothing flashes in another language.
    try { await setLocale(settings.locale); } catch (err) { console.error(err); }
    voice.setLanguage(getLocale());
    renderChrome();
    if (!settings.safetyAck) showSafetyNotice();
    if (!D) D = await import('./data.js');
    if (destroyed) return;
    if (canNotify() && normalizeReminder(store.getHabit().reminder).on) syncReminder(); // an app update or a restore may have dropped it
    store.syncProgress(); // credits history saved before XP and gold existed
    selfAvatar = await store.getSelfAvatar();
    if (destroyed) return;
    // the viewer already loads the default coach; only an upload or a saved self avatar replaces it
    if (settings.avatar !== store.DEFAULT_SETTINGS.avatar || selfAvatar) await applyAvatarSetting();
    route();
  })().catch((err) => { console.error(err); view.innerHTML = `<p class="empty">${t('common.appFailed')}</p>`; });

  return {
    navigate(hash) { location.hash = hash; },
    getSettings: () => settings,
    destroy() { destroyed = true; window.removeEventListener('hashchange', route); window.removeEventListener('vite:preloadError', offerReload); if (teardown) teardown(); voice.cancel(); rootEl.innerHTML = ''; },
  };
}
