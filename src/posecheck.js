// Dev viewer for reviewing poses. Query: ?model=Self|Self-F|Self-155|Self-200 (&self={"height":165,"gender":0} overrides body params, &look={...}|none overrides hair/outfit) &pose=<PRESET> &view=front|side|threeQuarter|top|back &anim=0|1 &grid=1
// Console API: window.__gb = { stage, rig, setPose, setView, setModel, presets, ready, grid }
import { createStage, VIEWS } from './scene/stage.js';
import { normalizePose, buildPresets, PRESET_NAMES } from './rig/pose.js';
import { applyLife } from './rig/timeline.js';
import { ANIMS, getAnimation } from './anim/index.js';
import { createPropManager } from './scene/props.js';
import { loadBodyAssets } from './body/assets.js';
import { buildBody } from './body/build.js';
import { normalizeLook, DEFAULT_LOOK } from './body/preset-catalog.js';
import { defaultParams, clampParams } from './body/params.js';

const q = new URLSearchParams(location.search);
// body params per model name; the same variants as tests/support/avatars.js
const VARIANTS = { Self: {}, 'Self-F': { height: 165, gender: 0 }, 'Self-155': { height: 155, gender: 0 }, 'Self-200': { height: 200, gender: 1 } };
const MODELS = Object.keys(VARIANTS);
const state = { model: MODELS.includes(q.get('model')) ? q.get('model') : 'Self', poseName: null, pose: null, anim: q.get('anim') === '1', view: q.get('view') || 'threeQuarter' };

const container = document.getElementById('viewer');
const ui = document.getElementById('ui');
const info = document.getElementById('info');
const stage = createStage(container, { preserveDrawingBuffer: true });
const gb = { stage, rig: null, presets: {}, PRESET_NAMES, VIEWS, state };
window.__gb = gb;

function solveNow(t = 0) {
  if (!gb.rig || !state.pose) return;
  gb.rig.solve(state.anim ? applyLife(state.pose, t) : state.pose);
}

/** nameOrSpec: preset name, or a (partial) pose spec object. `reframe` re-centres the camera focus on the solved pose. */
gb.setPose = (nameOrSpec, reframe = true) => {
  if (!gb.rig) throw new Error('avatar not loaded yet; await __gb.ready');
  let spec = nameOrSpec;
  if (typeof nameOrSpec === 'string') {
    spec = gb.presets[nameOrSpec];
    if (!spec) throw new Error('unknown preset ' + nameOrSpec + ' (have ' + PRESET_NAMES.join(', ') + ')');
    state.poseName = nameOrSpec;
  } else state.poseName = null;
  state.pose = normalizePose(spec, gb.rig);
  solveNow(0);
  if (reframe) { stage.frameRig(gb.rig); stage.setView(state.view, false); }
  refreshUI();
  return state.pose;
};
gb.setView = (v, animate = true) => { state.view = v; stage.setView(v, animate); refreshUI(); };
gb.setAnim = (on) => { state.anim = !!on; if (!on) solveNow(0); refreshUI(); };

gb.setModel = async (name) => {
  state.model = name;
  // the parametric body (src/body); optional overrides: ?self={"height":165,"gender":0}
  const assets = await loadBodyAssets(import.meta.env.BASE_URL);
  const params = clampParams({ ...defaultParams(), ...VARIANTS[name], ...JSON.parse(q.get('self') || '{}') });
  // dressed by default; ?look={"hair":{"style":"bob"},"outfit":{"style":"tee-leggings"}} overrides, ?look=none gives the bare body
  const lq = q.get('look');
  let lookOverride = {};
  if (lq && lq !== 'none') { try { lookOverride = JSON.parse(lq) || {}; } catch (e) { console.warn('bad ?look JSON, using the default look', e); } }
  const look = lq === 'none' ? null : normalizeLook({ ...DEFAULT_LOOK, ...lookOverride });
  const av = stage.setAvatarObject(buildBody(assets, params, { look }));
  gb.rig = av.rig;
  gb.presets = buildPresets(av.rig);
  gb.avatar = av;
  const keep = state.poseName || q.get('pose') || 'STAND';
  gb.setPose(gb.presets[keep] ? keep : 'STAND');
  return av;
};

// ---- exercise animation preview: ?ex=<id> [&t=0..1 freeze] [&cuffs=ankles|wrists] [&strip=0,0.25,0.5,0.75] [&views=side,front]
let props = null;
gb.exerciseIds = () => Object.keys(ANIMS);
// &cuffs=ankles|wrists puts the 2 kg cuffs on that limb pair (passed to getAnimation as { cuffs: { on } }); anything else = off
const cuffsOpt = () => (['ankles', 'wrists'].includes(q.get('cuffs')) ? { on: q.get('cuffs') } : false);
/** Show an exercise animation. opts.t (0..1) freezes at that normalized time; otherwise it plays. */
gb.setExercise = (id, { t = null } = {}) => {
  const anim = getAnimation(id, gb.rig, { cuffs: cuffsOpt() });
  if (!anim) throw new Error('no animation for ' + id + ' (have ' + gb.exerciseIds().join(', ') + ')');
  state.ex = { id, anim, t, start: performance.now() / 1000 };
  if (!props) props = createPropManager(stage.scene, gb.rig);
  props.set(anim.props || {});
  gb.exFrame(t ?? 0);
  stage.frameRig(gb.rig);
  if (anim.view && !q.get('view')) state.view = anim.view;
  stage.setView(state.view, false);
  info.textContent = `${state.model} - ${id} - ${state.view}`;
  return anim;
};
/** Solve exercise at normalized time u. */
gb.exFrame = (u, life = false) => {
  const { anim } = state.ex;
  const secs = u * anim.duration;
  let pose = anim.timeline.sample(secs);
  if (life) pose = applyLife(pose, secs, anim.life || {});
  gb.rig.solve(pose);
  props && props.update();
};
/** Contact strip of an exercise at several normalized times (rows = views). Returns a data URL. */
gb.strip = (id, { ts = [0, 0.25, 0.5, 0.75], views = ['side'], cw = 320, ch = 400 } = {}) => {
  gb.setExercise(id, { t: 0 });
  // frame on the union of all sampled poses
  const lab = 18;
  const sheet = document.createElement('canvas');
  sheet.width = cw * ts.length; sheet.height = (ch + lab) * views.length;
  const g = sheet.getContext('2d');
  g.fillStyle = '#0e1015'; g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = '13px system-ui, sans-serif'; g.textBaseline = 'top';
  gb.exFrame(ts[Math.floor(ts.length / 2)]); stage.frameRig(gb.rig, 0.3);
  for (let c = 0; c < ts.length; c++) {
    gb.exFrame(ts[c]);
    for (let r = 0; r < views.length; r++) {
      g.drawImage(stage.snapshot({ width: cw, height: ch, view: views[r] }), c * cw, r * (ch + lab) + lab);
      g.fillStyle = '#9fb0cc';
      g.fillText(`${id}  t=${ts[c]}  ${views[r]}`, c * cw + 6, r * (ch + lab) + 2);
    }
  }
  const url = sheet.toDataURL('image/png');
  const holder = document.getElementById('grid');
  holder.innerHTML = ''; holder.appendChild(sheet); holder.style.display = 'block';
  stage.stop();
  return url;
};

stage.onFrame = (dt, t) => {
  if (state.ex) {
    if (state.ex.t == null) gb.exFrame(((performance.now() / 1000 - state.ex.start) / state.ex.anim.duration) % 1, state.anim);
    return;
  }
  if (state.anim) solveNow(t);
};

/** Contact sheet: rows = views (front, side by default), columns = poses (all presets by default). Returns the canvas. */
gb.grid = async ({ poses = PRESET_NAMES, views = ['front', 'side'], cw = 300, ch = 380, show = true } = {}) => {
  await gb.ready;
  stage.stop();
  const label = 16;
  const sheet = document.createElement('canvas');
  sheet.width = cw * poses.length; sheet.height = (ch + label) * views.length;
  const g = sheet.getContext('2d');
  g.fillStyle = '#0e1015'; g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = '13px system-ui, sans-serif'; g.textBaseline = 'top';
  const prevAnim = state.anim; state.anim = false;
  for (let c = 0; c < poses.length; c++) {
    const spec = typeof poses[c] === 'string' ? gb.presets[poses[c]] : poses[c];
    gb.rig.solve(normalizePose(spec, gb.rig));
    stage.frameRig(gb.rig);
    for (let r = 0; r < views.length; r++) {
      const img = stage.snapshot({ width: cw, height: ch, view: views[r] });
      g.drawImage(img, c * cw, r * (ch + label) + label);
      g.fillStyle = '#9fb0cc';
      g.fillText(`${typeof poses[c] === 'string' ? poses[c] : 'custom'} / ${views[r]} / ${state.model}`, c * cw + 6, r * (ch + label) + 1);
    }
  }
  state.anim = prevAnim;
  const holder = document.getElementById('grid');
  if (show) { holder.innerHTML = ''; holder.appendChild(sheet); holder.style.display = 'block'; }
  gb.gridCanvas = sheet;
  gb.gridDone = true;
  return sheet;
};
gb.closeGrid = () => { document.getElementById('grid').style.display = 'none'; stage.start(); };

// ---- on-screen picker
function btn(label, on, fn) {
  const b = document.createElement('button');
  b.textContent = label; b.className = on ? 'on' : ''; b.onclick = fn; return b;
}
function refreshUI() {
  ui.innerHTML = '';
  for (const n of PRESET_NAMES) ui.append(btn(n, state.poseName === n, () => gb.setPose(n)));
  ui.append(Object.assign(document.createElement('span'), { className: 'sep' }));
  for (const v of VIEWS) ui.append(btn(v, state.view === v, () => gb.setView(v)));
  ui.append(Object.assign(document.createElement('span'), { className: 'sep' }));
  for (const m of MODELS) ui.append(btn(m, state.model === m, () => gb.setModel(m)));
  ui.append(btn('life', state.anim, () => gb.setAnim(!state.anim)));
  ui.append(btn('grid', false, () => gb.grid()));
  info.textContent = `${state.model} - ${state.poseName || 'custom'} - ${state.view}${state.anim ? ' - life' : ''}`;
}

gb.ready = (async () => {
  await gb.setModel(state.model);
  if (q.get('ex')) {
    if (q.get('strip')) {
      gb.strip(q.get('ex'), { ts: q.get('strip').split(',').map(Number), views: (q.get('views') || 'side').split(',') });
    } else gb.setExercise(q.get('ex'), { t: q.get('t') != null ? Number(q.get('t')) : null });
  } else if (q.get('grid') === '1') {
    const views = (q.get('views') || 'front,side').split(',');
    await gb.grid({ views });
  } else {
    stage.setView(state.view, false);
  }
  document.documentElement.dataset.ready = '1';
  return gb;
})();
refreshUI();
