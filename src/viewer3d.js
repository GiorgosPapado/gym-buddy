// Real 3D viewer implementing the viewer contract (src/ui/viewer-contract.md).
// createViewer3D({ modelBase }) -> viewer. Extra events are dispatched on the mounted container:
//   'gb:avatar-error' (detail { message, error, avatar, fallback })  Greek message; `avatar` could not be loaded and
//                     `fallback` ('self', the default coach; null when there is none left) is shown instead
//   'gb:avatar-loaded' (detail { avatar })  the avatar now shown (also after a fallback)
//   'gb:status'       (detail { status, busy })  status 'loading' | 'ready' | 'failed' (no coach to show, so no
//                     cycle events either; also on viewer.status). busy = a model is downloading
//   'gb:media-error'  (detail { message })  clip/video failed, fell back to procedural
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createStage } from './scene/stage.js';
import { disposeObject } from './scene/dispose.js';
import { normalizePose, buildPresets, lerpPose } from './rig/pose.js';
import { applyLife } from './rig/timeline.js';
import { getAnimation, hasAnimation } from './anim/index.js';
import { createPropManager } from './scene/props.js';
import { DEFAULT_SETTINGS } from './store.js';
import { loadBodyModule } from './body-modules.js';
import { normalizeLook } from './body/preset-catalog.js';

const DEFAULT_AVATAR = DEFAULT_SETTINGS.avatar;

export const TRANSITION_S = 0.6;
export const FADE_MS = 150;
export const MSG_AVATAR_ERROR = 'Το μοντέλο δεν είναι συμβατό (απαιτείται σκελετός Mixamo). Χρησιμοποιείται ο βασικός προπονητής.';
export const MSG_AVATAR_NONE = 'Ο προπονητής δεν φορτώθηκε. Η προπόνηση συνεχίζει χωρίς αυτόν. Άνοιξε ξανά την εφαρμογή με σύνδεση.';
export const MSG_SELF_ERROR = 'Δεν ήταν δυνατή η δημιουργία του προπονητή σου. Χρησιμοποιείται ο βασικός προπονητής.';
export const MSG_MEDIA_ERROR = 'Δεν ήταν δυνατή η φόρτωση του πολυμέσου.';

/**
 * Coach to try after `kind` failed to load: 'self' (the default coach, loaded without data) or null when the default
 * coach itself failed. A custom file and a saved self avatar (`detail.self`) both have the default coach behind them.
 */
export function avatarFallback(kind, detail = {}) {
  return kind !== 'self' || detail.self ? 'self' : null;
}

/** Message for a coach that could not be shown. */
export function avatarErrorMessage(kind, detail = {}) {
  if (!avatarFallback(kind, detail)) return MSG_AVATAR_NONE;
  return kind === 'self' ? MSG_SELF_ERROR : MSG_AVATAR_ERROR;
}

/** Normalized cycle clock that reports phase crossings and cycle wraps. Pure, testable. */
export function createCycleClock() {
  const c = {
    u: 0, cycle: 0, next: 0, phases: [],
    setPhases(list) { c.phases = (list || []).map((p, i) => ({ at: p.at || 0, i })).sort((a, b) => a.at - b.at); c.reset(); },
    reset() { c.u = 0; c.cycle = 0; c.next = 0; },
    _fire(ev) {
      while (c.next < c.phases.length && c.phases[c.next].at <= c.u) ev.phases.push(c.phases[c.next++].i);
    },
    /** advance by du (fraction of a cycle). Returns { phases:[indices], cycles:n } */
    advance(du) {
      const ev = { phases: [], cycles: 0 };
      c.u += du;
      while (c.u >= 1) {
        const end = c.u; c.u = 1; c._fire(ev); c.u = end - 1;
        c.cycle++; ev.cycles++; c.next = 0;
      }
      c._fire(ev);
      return ev;
    },
    /** absolute position (external clock such as a video). Wrap is detected when u jumps backwards. */
    setU(u) {
      if (u < c.u - 0.5) {
        const ev = { phases: [], cycles: 1 };
        const end = c.u; c.u = 1; c._fire(ev); c.u = end;
        c.cycle++; c.next = 0; c.u = u; c._fire(ev); return ev;
      }
      c.u = u; const ev = { phases: [], cycles: 0 }; c._fire(ev); return ev;
    },
  };
  return c;
}

/** Map a Mixamo clip's track names onto the avatar's bone names (prefix differences stripped). */
export function retargetClip(clip, rig) {
  const keyOf = (n) => n.replace(/^.*mixamorig\d*[:_]?/i, '');
  const tracks = [];
  let hipsScale = 1;
  for (const tr of clip.tracks) {
    const dot = tr.name.lastIndexOf('.');
    const node = tr.name.slice(0, dot), prop = tr.name.slice(dot + 1);
    const key = keyOf(node);
    const bone = rig.bones[key];
    if (!bone) continue;
    if (prop === 'scale') continue;
    if (prop === 'position') {
      if (key !== 'Hips') continue;
      const v = tr.values;
      const y0 = v[1] || 0;
      if (y0 > 0) hipsScale = rig.dims.hipsY / y0;
      const out = tr.clone();
      out.name = bone.name + '.position';
      for (let i = 0; i < out.values.length; i++) out.values[i] *= hipsScale;
      tracks.push(out);
      continue;
    }
    const out = tr.clone();
    out.name = bone.name + '.' + prop;
    tracks.push(out);
  }
  return new THREE.AnimationClip(clip.name || 'clip', clip.duration, tracks);
}

function pickQuality() {
  const small = Math.min(window.screen.width, window.screen.height) < 700 || window.innerWidth < 700;
  const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
  const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 4;
  const lowCpu = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
  return mobile || small || lowMem || lowCpu ? 'low' : 'high';
}

const easeInOut = (s) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(s, 0), 1));
const exDuration = (ex) => (ex && ex.tempo ? (ex.tempo.down || 0) + (ex.tempo.hold || 0) + (ex.tempo.up || 0) : 0) || 3;

export function createViewer3D({ modelBase = './models/' } = {}) {
  let container = null, stage = null, canvas = null;
  let rig = null, props = null, presets = null;
  let ex = null, anim = null, stand = null, cuffs = false; // cuffs: false | { on: 'ankles'|'wrists' }
  let playing = false, speed = 1, viewName = null; // null = exercise's own view
  let cycleCb = null, phaseCb = null;
  let loadToken = 0, avatarKind = DEFAULT_AVATAR, avatarUrl = null;
  let lastPose = null, trans = null, hold = null;
  const onVisibility = () => { if (!stage) return; if (document.hidden) stage.stop(); else stage.start(); };
  let mixer = null, clipDur = 0, media = { type: 'procedural' }, video = null, mediaToken = 0;
  const clock = createCycleClock();
  const bases = () => (modelBase.endsWith('/') ? modelBase : modelBase + '/');

  const viewer = {
    hasMotion: null, // null until the avatar is loaded; false = no animation authored yet
    get avatar() { return avatarKind; },
    get status() { return status; },
  };
  let status = 'loading';
  function setStatus(next, busy) { status = next; emit('gb:status', { status, busy }); }

  const emit = (name, detail) => container && container.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));

  function duration1x() {
    if (media.type === 'clip' && mixer) return clipDur;
    if (media.type === 'video' && video && isFinite(video.duration) && video.duration > 0) return video.duration;
    return anim ? anim.duration : exDuration(ex);
  }

  // ---- framing: union of bone positions over several samples of the cycle
  function frameCycle() {
    if (!rig || !stage) return;
    if (!anim) { rig.solve(stand); stage.frameRig(rig); return; }
    const box = new THREE.Box3(), p = new THREE.Vector3();
    for (const u of [0.5, 0, 0.25, 0.75]) {
      rig.solve(anim.timeline.sample(u * anim.duration));
      for (const b of rig.order) box.expandByPoint(rig._worldP(b, p));
    }
    box.expandByScalar(0.14);
    stage.setFocus(box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()).length() * 0.5);
    rig.solve(anim.timeline.sample(0.5 * anim.duration));
  }

  function applyView(animate) {
    const own = (anim && anim.view) || (ex && ex.view) || 'threeQuarter';
    stage.setView(viewName && viewName !== 'auto' ? viewName : own, animate);
    stage.setAutoRotate(viewName === 'auto', 1.0);
  }

  /** Visual part of switching exercise (props, framing, camera). */
  function commitVisual(first, keepView) {
    if (!rig || !stage) return;
    props.set((anim && anim.props) || {});
    const r0 = stage.focus.radius;
    frameCycle();
    if (keepView) stage.refit(r0); else applyView(!first);
    lastPose = null; // lerp source is captured before commit by showExercise
  }

  function targetPose(t) {
    if (anim) {
      const secs = clock.u * anim.duration;
      return anim.timeline.sample(secs);
    }
    return stand;
  }

  function frame(dt, t) {
    if (!rig) return;
    const now = performance.now();
    if (hold) {
      if (now < hold.until) return; // old pose frozen while the canvas fades out
      const h = hold; hold = null;
      commitVisual(false);
      canvas.style.opacity = '1';
      if (h.after) h.after();
    }
    // clock
    const dur1 = duration1x();
    if (media.type === 'video' && video) {
      if (isFinite(video.duration) && video.duration > 0) fire(clock.setU(video.currentTime / video.duration));
      return; // canvas hidden behind the video; skip rendering work
    }
    if (playing && ex) fire(clock.advance((dt * speed) / dur1));
    // pose
    if (media.type === 'clip' && mixer) {
      mixer.setTime(clock.u * clipDur);
      props.update();
      return;
    }
    let pose = targetPose();
    if (trans) {
      trans.t += dt / TRANSITION_S;
      const e = easeInOut(trans.t);
      try { pose = lerpPose(trans.from, pose, e); } catch { trans = null; }
      if (trans && trans.t >= 1) trans = null;
    }
    lastPose = pose;
    rig.solve(applyLife(pose, t, anim ? anim.life || {} : {}));
    props.update();
  }

  function fire(ev) {
    if (ev.phases.length && phaseCb && ex) for (const i of ev.phases) phaseCb(i, (ex.phases || [])[i]);
    if (ev.cycles && cycleCb) cycleCb(clock.cycle);
  }

  // ---- avatar
  async function loadGltf(url) { const g = await stage.loadModel(url); return { model: g.scene, animations: g.animations, gltf: g }; }
  /** Build the parametric coach (src/body) from the saved self avatar; without one, the default coach. */
  async function buildSelf(self) {
    if (self && !self.params) throw new Error('no self avatar data');
    const [{ loadBodyAssets }, { buildBody }, { defaultParams, clampParams }] = await Promise.all([loadBodyModule('assets'), loadBodyModule('build'), loadBodyModule('params')]);
    const appBase = bases().replace(/models\/$/, ''); // body assets live under <app base>/models/body/
    const assets = await loadBodyAssets(appBase);
    const skinColor = new THREE.Color(self?.skin || '#d9a47a').getHex();
    return { model: buildBody(assets, clampParams(self ? self.params : defaultParams()), { skinColor, look: normalizeLook(self) }), animations: [], gltf: null };
  }

  /**
   * Resolves { ok:true } when `kind` is shown, { ok:false, fellBack:true } when the default coach was shown instead
   * (an 'gb:avatar-error' was emitted), { ok:false, stale:true } when a newer load superseded this one.
   * kind: 'self' | 'custom'. detail: { blob (custom), self? (saved self avatar), keepView? (live creator preview) }
   */
  async function loadAvatar(kind, detail = {}) {
    const token = ++loadToken;
    const isSelf = kind === 'self';
    const url = isSelf ? null : URL.createObjectURL(detail.blob);
    const keepView = !!detail.keepView && isSelf && avatarKind === 'self';
    const before = new Set(stage.scene.children);
    let built, av;
    if (!detail.keepView) setStatus(rig ? 'ready' : 'loading', true);
    try {
      built = isSelf ? await buildSelf(detail.self) : await loadGltf(url);
      if (token !== loadToken) { disposeObject(built.model); if (url && url.startsWith('blob:')) URL.revokeObjectURL(url); return { ok: false, stale: true }; }
      av = stage.setAvatarObject(built.model, built.animations, built.gltf); // throws on an unsupported skeleton
    } catch (err) {
      if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
      // a superseded load must not touch the scene: what appeared since `before` belongs to the newer one
      if (token !== loadToken) return { ok: false, stale: true };
      for (const c of [...stage.scene.children]) if (!before.has(c)) stage.scene.remove(c);
      console.error('avatar load failed', kind, err);
      const fallback = avatarFallback(kind, detail);
      emit('gb:avatar-error', { message: avatarErrorMessage(kind, detail), error: String(err && err.message || err), avatar: kind, fallback });
      if (fallback) {
        const r = await loadAvatar(fallback);
        return r.ok ? { ok: false, fellBack: true } : r;
      }
      setStatus(rig ? 'ready' : 'failed', false); // a coach already on screen stays
      return { ok: false };
    }
    if (avatarUrl && avatarUrl.startsWith('blob:')) URL.revokeObjectURL(avatarUrl);
    avatarUrl = url; avatarKind = kind;
    rig = av.rig;
    if (props) props.clear();
    props = createPropManager(stage.scene, rig);
    presets = buildPresets(rig);
    stand = normalizePose(presets.STAND, rig);
    mixer = null;
    emit('gb:avatar-loaded', { avatar: kind });
    reshow(true, keepView);
    setStatus('ready', false);
    return { ok: true };
  }

  function reshow(first, keepView) {
    if (!rig) return;
    anim = ex ? getAnimation(ex.id, rig, { cuffs }) : null;
    viewer.hasMotion = ex ? !!anim : null; emit('gb:motion', { hasMotion: viewer.hasMotion });
    clock.setPhases(ex && ex.phases);
    trans = null; hold = null;
    if (canvas) canvas.style.opacity = '1';
    commitVisual(first, keepView);
    if (media.type !== 'procedural') setMedia(media);
  }

  // ---- public API
  viewer.mount = (el) => {
    container = el;
    // Only anchor overlays when the host did not position the container itself (the app's .stage is absolute and
    // sized by its box; forcing 'relative' made the canvas size its own parent).
    if (!container.style.position && getComputedStyle(container).position === 'static') container.style.position = 'relative';
    const quality = pickQuality();
    stage = createStage(el, { quality });
    canvas = stage.renderer.domElement;
    canvas.style.transition = `opacity ${FADE_MS}ms ease`;
    stage.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1.5 : 2));
    stage.onFrame = frame;
    document.addEventListener('visibilitychange', onVisibility);
    loadAvatar(DEFAULT_AVATAR).catch((e) => console.error('avatar load failed', e));
  };

  viewer.showExercise = (e, opts = {}) => {
    const prevAnim = anim, hadRig = !!rig;
    ex = e;
    cuffs = (opts && opts.cuffs) || false;
    clock.reset();
    if (!rig) return; // applied by loadAvatar -> reshow
    const nextAnim = getAnimation(e.id, rig, { cuffs });
    const from = lastPose;
    anim = nextAnim;
    viewer.hasMotion = !!anim; emit('gb:motion', { hasMotion: viewer.hasMotion });
    clock.setPhases(e.phases);
    if (media.type !== 'procedural') { reshow(false); return; }
    let compatible = false;
    if (hadRig && from) {
      try { lerpPose(from, anim ? anim.timeline.sample(0) : stand, 0.5); compatible = true; } catch { compatible = false; }
    }
    void prevAnim;
    if (compatible) {
      trans = { from, t: 0 };
      props.set((anim && anim.props) || {});
      frameCycle();
      applyView(true);
    } else if (from) {
      trans = null;
      canvas.style.opacity = '0';
      hold = { until: performance.now() + FADE_MS };
    } else {
      commitVisual(true);
    }
  };

  viewer.play = () => { playing = true; if (video && media.type === 'video') video.play().catch(() => {}); };
  viewer.pause = () => { playing = false; if (video) video.pause(); };
  viewer.restart = () => { clock.reset(); if (video) video.currentTime = 0; };
  viewer.setSpeed = (s) => { speed = s; if (video) video.playbackRate = s; };
  viewer.setView = (v) => {
    viewName = v;
    if (!stage) return;
    applyView(true);
  };
  viewer.onCycle = (cb) => { cycleCb = cb; };
  viewer.onPhase = (cb) => { phaseCb = cb; };
  viewer.getCycleDuration = () => duration1x() / speed;

  function clearMedia() {
    mediaToken++;
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); video = null; }
    if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(mixer.getRoot()); mixer = null; }
    if (canvas) canvas.style.visibility = '';
  }

  async function setMedia(m) {
    clearMedia();
    media = m && m.type && m.src ? { type: m.type, src: m.src } : { type: 'procedural' };
    if (!stage) return;
    const token = mediaToken;
    clock.reset();
    if (media.type === 'video') {
      video = document.createElement('video');
      video.src = media.src; video.loop = true; video.muted = true; video.playsInline = true;
      video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
      video.playbackRate = speed;
      video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#0e1015;z-index:2';
      video.addEventListener('error', () => { emit('gb:media-error', { message: MSG_MEDIA_ERROR }); setMedia({ type: 'procedural' }); });
      container.appendChild(video);
      canvas.style.visibility = 'hidden';
      if (playing) video.play().catch(() => {});
    } else if (media.type === 'clip') {
      try {
        if (!rig) throw new Error('no avatar');
        const gltf = await new GLTFLoader().loadAsync(media.src);
        if (token !== mediaToken) return;
        if (!gltf.animations.length) throw new Error('no animations in clip');
        const clip = retargetClip(gltf.animations[0], rig);
        if (!clip.tracks.length) throw new Error('no matching tracks');
        const root = stage.avatar.model;
        mixer = new THREE.AnimationMixer(root);
        mixer.clipAction(clip).play();
        clipDur = clip.duration || 1;
      } catch (err) {
        if (token !== mediaToken) return;
        console.warn('clip failed', err);
        emit('gb:media-error', { message: MSG_MEDIA_ERROR });
        media = { type: 'procedural' };
      }
    }
  }
  viewer.setMedia = (m) => setMedia(m);

  /** Neutral standing pose with no exercise (used by the coach creator preview). */
  viewer.showIdle = () => {
    clearMedia(); media = { type: 'procedural' };
    ex = null; anim = null; clock.reset();
    viewer.hasMotion = null; emit('gb:motion', { hasMotion: null });
    if (rig) reshow(false);
  };

  /** Resolves { ok, fellBack?, stale? } (see loadAvatar); never rejects. */
  viewer.setAvatar = (detail = {}) => {
    if (!stage) return Promise.resolve({ ok: false });
    const kind = detail.avatar === 'custom' && detail.blob ? 'custom' : DEFAULT_AVATAR;
    return loadAvatar(kind, { blob: detail.blob, self: detail.self, keepView: detail.preview }).catch((e) => { console.error('avatar load failed', e); return { ok: false }; });
  };

  viewer.dispose = () => {
    document.removeEventListener('visibilitychange', onVisibility);
    clearMedia();
    if (props) props.clear();
    if (stage) stage.dispose();
    stage = null;
  };
  viewer._debug = () => ({ stage, get rig() { return rig; }, clock });
  return viewer;
}
