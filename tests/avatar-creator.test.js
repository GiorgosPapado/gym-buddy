import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOOK } from '../src/body/preset-catalog.js';
import { SKIN_TONES, DEFAULT_SKIN, decimals, formatParam, groupParams, makeDraft, toSelfObject, createRebuilder } from '../src/ui/avatar-creator.js';

// Stand-in for src/body/params.js (phase 1 owns the real one).
const PARAMS = [
  { id: 'height', label: 'Ύψος', min: 0, max: 1, step: 0.05, default: 0.5, group: 'body' },
  { id: 'weight', label: 'Βάρος', min: 0, max: 1, step: 0.1, default: 0.5, group: 'body' },
  { id: 'legs', label: 'Πόδια', min: -1, max: 1, step: 1, default: 0, group: 'proportions' },
];
const mod = {
  PARAMS,
  defaultParams: () => Object.fromEntries(PARAMS.map((p) => [p.id, p.default])),
  clampParams: (o) => Object.fromEntries(PARAMS.map((p) => [p.id, Math.min(p.max, Math.max(p.min, Number.isFinite(+o[p.id]) ? +o[p.id] : p.default))])),
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('skin palette: 6 distinct hex tones, default is one of them', () => {
  assert.equal(SKIN_TONES.length, 6);
  assert.equal(new Set(SKIN_TONES.map((t) => t.color)).size, 6);
  assert.ok(SKIN_TONES.every((t) => /^#[0-9a-f]{6}$/.test(t.color) && t.label));
  assert.ok(SKIN_TONES.some((t) => t.color === DEFAULT_SKIN));
});

test('formatParam uses the step precision; groupParams keeps order and groups', () => {
  assert.equal(decimals(0.05), 2); assert.equal(decimals(1), 0);
  assert.equal(formatParam(PARAMS[0], 0.5), '0.50');
  assert.equal(formatParam(PARAMS[2], 1), '1');
  const g = groupParams(PARAMS);
  assert.deepEqual(g.map(([id, l]) => [id, l.map((p) => p.id)]), [['body', ['height', 'weight']], ['proportions', ['legs']]]);
});

test('makeDraft starts from defaults or the clamped saved avatar; toSelfObject has the stored shape', () => {
  assert.deepEqual(makeDraft(null, mod), { params: mod.defaultParams(), skin: DEFAULT_SKIN, hair: { ...DEFAULT_LOOK.hair }, outfit: { ...DEFAULT_LOOK.outfit }, acc: { ...DEFAULT_LOOK.acc } });
  const d = makeDraft({ params: { height: 7, legs: -1 }, skin: SKIN_TONES[4].color }, mod);
  assert.equal(d.params.height, 1); assert.equal(d.params.legs, -1); assert.equal(d.params.weight, 0.5);
  assert.equal(d.skin, SKIN_TONES[4].color);
  const o = toSelfObject({ params: { height: 99 }, skin: '#abcdef' }, mod);
  assert.deepEqual(Object.keys(o).sort(), ['acc', 'hair', 'outfit', 'params', 'skin', 'v']);
  assert.equal(o.v, 3); assert.deepEqual(o.hair, DEFAULT_LOOK.hair); assert.deepEqual(o.outfit, DEFAULT_LOOK.outfit); assert.equal(o.params.height, 1);
});

test('makeDraft / toSelfObject carry the look and sanitise bad values', () => {
  const look = { hair: { style: 'bob', color: '#C9A45C' }, outfit: { style: 'tee-leggings', top: '#b23a3a', bottom: '#15161a' } };
  const d = makeDraft({ params: {}, skin: '#abcdef', ...look }, mod);
  assert.deepEqual(d.hair, { style: 'bob', color: '#c9a45c' });
  assert.deepEqual(toSelfObject(d, mod).outfit, look.outfit);
  const bad = makeDraft({ params: {}, hair: { style: 'mohawk', color: 'red' }, outfit: 'x' }, mod);
  assert.deepEqual(bad.hair, DEFAULT_LOOK.hair); assert.deepEqual(bad.outfit, DEFAULT_LOOK.outfit);
  assert.deepEqual(makeDraft({ params: {}, hair: null, outfit: null }, mod).hair, DEFAULT_LOOK.hair); // v1 record
});

test('rebuilder coalesces bursts into one run and never overlaps runs', async () => {
  // Virtual clock: no real time, so machine load cannot change the outcome.
  let now = 0, seq = 0; const pending = new Map();
  const clock = {
    setTimeout: (fn, ms) => { const id = ++seq; pending.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: (id) => { pending.delete(id); },
  };
  const flush = () => new Promise((r) => setImmediate(r)); // let awaited promises settle
  const advance = async (ms) => {
    const end = now + ms;
    for (;;) {
      const due = [...pending].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      pending.delete(due[0]); now = due[1].at; due[1].fn(); await flush();
    }
    now = end;
  };
  let runs = 0, active = 0, overlap = false;
  const r = createRebuilder(async () => { runs++; active++; if (active > 1) overlap = true; await new Promise((res) => clock.setTimeout(res, 30)); active--; }, 10, clock);
  for (let i = 0; i < 20; i++) r.trigger();
  await advance(5);
  assert.equal(runs, 0, 'debounce: nothing runs before the delay');
  await advance(20); // t=25: run 1 started at 10, busy until 40
  assert.equal(runs, 1);
  r.trigger(); r.trigger(); // arrives while run 1 is still busy -> exactly one follow-up run
  await advance(120);
  assert.equal(runs, 2);
  assert.equal(overlap, false);
  r.cancel(); r.trigger(); await advance(40);
  assert.equal(runs, 2);
});

test('rebuilder.now() runs immediately and survives a failing run', async () => {
  let runs = 0;
  const r = createRebuilder(async () => { runs++; throw new Error('boom'); }, 50);
  const log = console.error; console.error = () => {};
  r.now(); await wait(10);
  console.error = log;
  assert.equal(runs, 1);
  r.cancel();
});

test('creator and store write the same record version', async () => {
  const { CREATOR_SELF_VERSION } = await import('../src/ui/avatar-creator.js');
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const { SELF_AVATAR_VERSION } = await import('../src/store.js');
  assert.equal(CREATOR_SELF_VERSION, SELF_AVATAR_VERSION, 'avatar-creator.js and store.js disagree on the self-avatar version');
  const mod = { clampParams: (p) => p };
  assert.equal(toSelfObject({ params: {}, skin: '#fff' }, mod).v, SELF_AVATAR_VERSION);
});

test('radiogroup keys: arrows wrap, Home/End jump, other keys are ignored', async () => {
  const { radioTarget } = await import('../src/ui/avatar-creator.js');
  const cases = [['ArrowRight', 0, 4, 1], ['ArrowDown', 3, 4, 0], ['ArrowLeft', 0, 4, 3], ['ArrowUp', 2, 4, 1],
    ['Home', 3, 4, 0], ['End', 0, 4, 3], ['Tab', 1, 4, -1], ['a', 1, 4, -1], ['ArrowRight', 0, 0, -1], ['ArrowRight', 0, 1, 0]];
  for (const [key, i, n, want] of cases) assert.equal(radioTarget(key, i, n), want, `${key} from ${i} of ${n}`);
});

test('roving tabindex: exactly one tab stop; none checked (colour outside the palette) -> the first radio', async () => {
  const { tabStopIndex, rovingTabindex } = await import('../src/ui/avatar-creator.js');
  assert.equal(tabStopIndex(2, 5), 2);
  assert.equal(tabStopIndex(-1, 5), 0);
  assert.equal(tabStopIndex(9, 5), 0);
  assert.equal(tabStopIndex(-1, 0), -1);
  const mk = () => { const el = { v: null, setAttribute(k, v) { if (k === 'tabindex') this.v = v; } }; return el; };
  for (const checked of [[false, true, false], [false, false, false], [true, true, false]]) {
    const radios = checked.map(mk);
    rovingTabindex(radios, checked);
    assert.equal(radios.filter((r) => r.v === '0').length, 1, `one tab stop for ${JSON.stringify(checked)}`);
    assert.equal(radios.filter((r) => r.v === '-1').length, radios.length - 1);
  }
});
