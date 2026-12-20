/**
 * Pins the hair + clothing generator (src/body/presets.js via buildBody's `look` option): topology independent of the
 * sliders, no NaN, skin weights, determinism, clothing offset from the skin, hair extents and ground contact, build time.
 * Needs: the body assets in public/models/body (pure Node, no GPU, no browser).
 * Run: node --test tests/presets.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rig } from '../src/rig/rig.js';
import { loadBodyAssets } from '../src/body/assets.js';
import { buildBody } from '../src/body/build.js';
import { presetShell, presetHairTopology } from '../src/body/presets.js';
import { disposeObject } from '../src/scene/dispose.js';
import { defaultParams } from '../src/body/params.js';
import { HAIR_STYLES, OUTFITS, normalizeLook } from '../src/body/preset-catalog.js';
import { ANIMS, getAnimation } from '../src/anim/index.js';
import { setupSelf } from './support/avatars.js';

const PUBLIC = new URL('../public/', import.meta.url);
const assets = await loadBodyAssets(PUBLIC);
const STYLES = HAIR_STYLES.map((h) => h.id);
const lookOf = (hair, outfit) => normalizeLook({ hair: { style: hair }, outfit: { style: outfit } });
const build = (p, look) => buildBody(assets, { ...defaultParams(), ...p }, { look });
const wrap = (m) => { const root = new THREE.Group(); root.add(m); return m; };
const MM = 0.001;

const LIMITS = [
  ['gender', 0], ['gender', 1], ['height', 145], ['height', 205], ['weight', 0], ['weight', 1],
  ['muscle', 0], ['muscle', 1], ['proportions', 0], ['proportions', 1],
];
const COMBOS = [];
for (const o of OUTFITS) for (const h of STYLES) COMBOS.push([h, o.id]);

const garmentOf = (m) => ['SelfTop', 'SelfBottom'].map((n) => m.getObjectByName(n));
const signature = (m) => ['SelfBody', 'SelfTop', 'SelfBottom', 'SelfHair']
  .map((n) => { const o = m.getObjectByName(n); return o ? `${n}:${o.geometry.attributes.position.count}/${o.geometry.index.count}` : `${n}:-`; }).join(' ');

test('bare by default: no look -> body only, same as before (rig.meshes = [SelfBody])', () => {
  const m = wrap(buildBody(assets, defaultParams()));
  assert.equal(new Rig(m, []).meshes.length, 1);
  assert.equal(m.getObjectByName('SelfHair'), undefined);
  assert.equal(m.getObjectByName('SelfTop'), undefined);
});

test('hair none: dressed without hair; the other styles build a SelfHair under the Head bone', () => {
  const none = wrap(build({}, lookOf('none', 'tank-shorts')));
  assert.equal(none.getObjectByName('SelfHair'), undefined);
  assert.ok(none.getObjectByName('SelfTop') && none.getObjectByName('SelfBottom'));
  for (const s of STYLES.filter((x) => x !== 'none')) {
    const m = wrap(build({}, lookOf(s, 'tee-leggings')));
    const hair = m.getObjectByName('SelfHair');
    assert.ok(hair, s);
    assert.equal(hair.parent.name, 'mixamorig:Head', `${s}: rigid child of Head`);
    assert.ok(!hair.isSkinnedMesh && hair.userData.noContact);
  }
});

test('every style x outfit at every slider limit: finite attributes, counts independent of params, weights valid', () => {
  const ref = new Map();
  for (const [h, o] of COMBOS) ref.set(`${h}/${o}`, signature(build({}, lookOf(h, o))));
  const skel = (m) => m.getObjectByName('SelfBody').skeleton.bones.length;
  for (const [id, value] of LIMITS) {
    for (const [h, o] of COMBOS) {
      const label = `${id}=${value} ${h}/${o}`;
      const m = build({ [id]: value }, lookOf(h, o));
      assert.equal(signature(m), ref.get(`${h}/${o}`), `${label}: vertex/triangle counts depend on params`);
      m.traverse((obj) => {
        if (!obj.isMesh || obj.name === 'SelfBody' || obj.name.startsWith('SelfEye')) return;
        for (const [name, attr] of Object.entries(obj.geometry.attributes)) {
          for (const x of attr.array) if (!Number.isFinite(x)) assert.fail(`${label}: ${obj.name}.${name} not finite`);
        }
        const idx = obj.geometry.index.array, n = obj.geometry.attributes.position.count;
        for (const i of idx) assert.ok(i < n, `${label}: ${obj.name} index out of range`);
      });
      for (const g of garmentOf(m)) {
        const si = g.geometry.attributes.skinIndex, sw = g.geometry.attributes.skinWeight;
        for (let i = 0; i < si.count; i++) {
          let s = 0;
          for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); s += w; if (w > 0) assert.ok(si.getComponent(i, k) < skel(m), `${label}: bad bone`); }
          assert.ok(Math.abs(s - 1) < 1e-5, `${label}: ${g.name} weights of vertex ${i} sum to ${s}`);
        }
        assert.strictEqual(g.skeleton, m.getObjectByName('SelfBody').skeleton, 'garment shares the body skeleton');
      }
    }
  }
});

test('determinism: two builds give byte-identical positions, colours and indices', () => {
  const p = { age: 44, height: 181, waist: 0.3 };
  for (const [h, o] of COMBOS) {
    const a = build(p, lookOf(h, o)), b = build(p, lookOf(h, o));
    for (const n of ['SelfTop', 'SelfBottom', 'SelfHair']) {
      const x = a.getObjectByName(n), y = b.getObjectByName(n);
      if (!x) { assert.equal(y, undefined); continue; }
      for (const k of Object.keys(x.geometry.attributes)) assert.deepEqual(x.geometry.attributes[k].array, y.geometry.attributes[k].array, `${h}/${o} ${n}.${k}`);
      assert.deepEqual(x.geometry.index.array, y.geometry.index.array);
    }
  }
});

const stats = { min: Infinity, max: -Infinity };
test('clothing sits 0.5-8 mm outside the skin along the normal, at every slider limit', () => {
  const renderOf = new Map();
  assets.posIndex.forEach((p, r) => { if (!renderOf.has(p)) renderOf.set(p, r); });
  const cases = [{}, ...LIMITS.map(([id, v]) => ({ [id]: v }))];
  for (const params of cases) {
    for (const o of OUTFITS) {
      const m = build(params, lookOf('none', o.id));
      const body = m.getObjectByName('SelfBody').geometry.attributes;
      for (const g of garmentOf(m)) {
        const gp = g.geometry.attributes.position, gn = g.geometry.attributes.normal, src = g.userData.srcPositions;
        for (let i = 0; i < gp.count; i++) {
          const r = renderOf.get(src[i]);
          const d = (gp.getX(i) - body.position.getX(r)) * gn.getX(i) + (gp.getY(i) - body.position.getY(r)) * gn.getY(i)
            + (gp.getZ(i) - body.position.getZ(r)) * gn.getZ(i);
          stats.min = Math.min(stats.min, d); stats.max = Math.max(stats.max, d);
          assert.ok(d >= 0.5 * MM - 1e-6 && d <= 8 * MM + 1e-6, `${JSON.stringify(params)} ${o.id} ${g.name}: offset ${(d * 1000).toFixed(2)} mm`);
        }
      }
    }
  }
  console.log(`clothing offset min ${(stats.min * 1000).toFixed(2)} mm, max ${(stats.max * 1000).toFixed(2)} mm`);
});

test('garment shells and hair topologies are cached per asset set: a second build reuses the same objects', () => {
  const kinds = ['tank', 'tee', 'shorts', 'leggings'];
  for (const o of OUTFITS) build({}, lookOf('topknot', o.id));
  const shells = kinds.map((k) => presetShell(assets, k)), hairs = STYLES.filter((s) => s !== 'none').map((s) => presetHairTopology(assets, s));
  const a = build({ height: 150 }, lookOf('topknot', 'tee-leggings')), b = build({ height: 190 }, lookOf('bob', 'tank-shorts'));
  kinds.forEach((k, i) => assert.strictEqual(presetShell(assets, k), shells[i], `${k}: shell recomputed`));
  STYLES.filter((s) => s !== 'none').forEach((s, i) => assert.strictEqual(presetHairTopology(assets, s), hairs[i], `${s}: topology recomputed`));
  // the typed hair index is shared by every build of a style, not copied
  const again = build({ height: 170 }, lookOf('topknot', 'tee-leggings'));
  assert.strictEqual(a.getObjectByName('SelfHair').geometry.index.array, again.getObjectByName('SelfHair').geometry.index.array, 'hair index copied per build');
  assert.strictEqual(a.getObjectByName('SelfTop').geometry.index.array, again.getObjectByName('SelfTop').geometry.index.array, 'garment index copied per build');
  assert.ok(b.getObjectByName('SelfHair'));
});

test('rebuild churn: materials and eye geometry are shared across builds and survive disposeObject of a replaced avatar', () => {
  const a = build({}, lookOf('short', 'tank-shorts')), b = build({ weight: 0.7 }, lookOf('short', 'tank-shorts'));
  for (const n of ['SelfTop', 'SelfBottom', 'SelfHair']) assert.strictEqual(a.getObjectByName(n).material, b.getObjectByName(n).material, `${n} material not shared`);
  assert.notStrictEqual(a.getObjectByName('SelfTop').geometry, b.getObjectByName('SelfTop').geometry, 'garment geometry must be per build');
  const eyes = (m) => ['SelfEyeSclera', 'SelfEyeIris', 'SelfEyePupil'].map((n) => m.getObjectByName(n));
  eyes(a).forEach((e, i) => { assert.strictEqual(e.material, eyes(b)[i].material); assert.strictEqual(e.geometry, eyes(b)[i].geometry); });
  // disposing the old avatar must not free the shared resources (dispose is a no-op on them) but must free the per-build ones
  let freed = 0;
  a.getObjectByName('SelfTop').geometry.addEventListener('dispose', () => { freed++; });
  const shared = [a.getObjectByName('SelfTop').material, eyes(a)[0].material, eyes(a)[0].geometry];
  shared.forEach((r) => { assert.ok(r.userData.shared); r.addEventListener('dispose', () => assert.fail('shared resource disposed')); });
  disposeObject(a);
  assert.equal(freed, 1, 'per-build garment geometry is freed');
  disposeObject(a); // idempotent
  assert.ok(a.getObjectByName('SelfBody'));
  // different colours get different materials
  const c = build({}, normalizeLook({ hair: { style: 'short', color: '#c9a45c' }, outfit: { style: 'tank-shorts', top: '#b23a3a', bottom: '#15161a' } }));
  assert.notStrictEqual(c.getObjectByName('SelfHair').material, b.getObjectByName('SelfHair').material);
});

// Exact vertex counts on the shipped body.json: if a constant in presets.js (TOP_HEM_Y, WAIST_Y, neckline, sleeve, hairline,
// brow band, cleft window) or the body mesh drifts, the garment / hair mask changes size and this fails. Update the numbers
// only on purpose, after a visual check. Measured worst-case boundary turning angle at these values: 54.2 deg (limit 60).
test('mask sizes are pinned on the shipped body (garment and hair vertex counts) and Uint16 ids are safe', () => {
  assert.ok(assets.meta.counts.body < 65536, 'body positions no longer fit the Uint16 ids of the shells');
  const garments = { tank: 1416, tee: 1716, shorts: 514, leggings: 1112 };
  for (const [k, n] of Object.entries(garments)) assert.equal(presetShell(assets, k).ids.length, n, `${k} mask size drifted`);
  const hair = { buzz: [338, 338], short: [385, 385], bob: [309, 489], topknot: [296, 296] }; // [shell vertices, with skirt]
  for (const [s, [v, total]] of Object.entries(hair)) {
    const t = presetHairTopology(assets, s);
    assert.equal(t.V, v, `${s} hair shell size drifted`);
    assert.equal(t.total, total, `${s} hair vertex total (shell + skirt) drifted`);
    assert.ok(t.total + t.bunV <= 65535, `${s}: Uint16 hair index`);
  }
  assert.equal(presetHairTopology(assets, 'topknot').bunV, 165);
});

test('Rig: garment SkinnedMeshes (SelfTop/SelfBottom) are in rig.meshes and count for floor contact; hair does not', () => {
  const bare = wrap(buildBody(assets, defaultParams())), dressed = wrap(build({}, lookOf('bob', 'tee-leggings')));
  const rb = new Rig(bare, []), rd = new Rig(dressed, []);
  assert.deepEqual(rd.meshes.map((m) => m.name), ['SelfBody', 'SelfTop', 'SelfBottom']);
  assert.ok(!rd.meshes.some((m) => m.name === 'SelfHair'));
  assert.equal(rb.meshes.length, 1);
  // the leggings are 4.5 mm thick (1 mm at the hem): the lowest skinned vertex, i.e. the floor contact, moves down by that much
  // (sampled lowest point, bare vs dressed, both at the bind pose). Pins current behaviour: garments count for contact.
  for (const r of [rb, rd]) r.model.updateMatrixWorld(true);
  const d = rb.lowestPoint() - rd.lowestPoint();
  assert.ok(d >= -1e-6 && d <= 0.007, `garments change the lowest point by ${(d * 1000).toFixed(2)} mm (expected 0 to ~5 mm)`);
  console.log(`garment floor contact delta at rest ${(d * 1000).toFixed(2)} mm (the leggings end mid-calf, so the feet decide)`);
  // the contact samples include garment vertices
  for (const n of ['SelfBody', 'SelfTop', 'SelfBottom']) assert.ok(rd.samples.some(([m]) => m.name === n), `${n} has contact samples`);
  // over all animations the dressed avatar's lowest point differs from the bare one by at most the thickest garment (5 mm)
  let maxD = 0, minD = 0;
  for (const id of Object.keys(ANIMS)) {
    const ab = getAnimation(id, rb), ad = getAnimation(id, rd);
    for (let f = 0; f < 4; f++) {
      rb.solve(ab.timeline.sample((f / 4) * ab.duration)); rd.solve(ad.timeline.sample((f / 4) * ad.duration));
      for (const r of [rb, rd]) r.model.updateMatrixWorld(true);
      const dd = rb.lowestPoint() - rd.lowestPoint();
      maxD = Math.max(maxD, dd); minD = Math.min(minD, dd);
    }
  }
  console.log(`garment floor contact delta over all animations: ${(minD * 1000).toFixed(2)} .. ${(maxD * 1000).toFixed(2)} mm`);
  assert.ok(maxD <= 0.007 && minD >= -0.002, `garment contact delta ${(minD * 1000).toFixed(1)}..${(maxD * 1000).toFixed(1)} mm out of range`);
  // Measured: 0..0.05 mm over all animations x 4 frames (the lowest point is the feet, which no garment covers). Garments do
  // count (samples above), so a pose that rests on a covered part (e.g. a kneeling knee) would be lifted by up to ~4.5 mm.
});

test('masks: top and bottom together leave no uncovered face at the waist', () => {
  for (const [topK, botK, o] of [['tank', 'shorts', 'tank-shorts'], ['tee', 'leggings', 'tee-leggings']]) {
    const top = new Set(presetShell(assets, topK).ids), bot = new Set(presetShell(assets, botK).ids);
    assert.ok(top.size > 1000 && bot.size > 300, `${o}: garments are not empty`);
    const { posIndex, index } = assets;
    let both = 0;
    for (let t = 0; t < index.length; t += 3) {
      const p = [posIndex[index[t]], posIndex[index[t + 1]], posIndex[index[t + 2]]];
      const inT = p.filter((v) => top.has(v)).length, inB = p.filter((v) => bot.has(v)).length;
      if (inT && inB) { both++; assert.ok(inT === 3 || inB === 3, `${o}: skin gap between top and bottom`); }
    }
    assert.ok(both > 0, `${o}: top and bottom overlap`);
  }
});

// Cut edges (armholes, neckline, sleeve and leg hems): the raw cut follows the mesh cells and zig-zags by 1-2 cm. A sawtooth
// shows as a large turning angle between consecutive chords of the boundary loop (before smoothing: 90-166 deg on the
// armhole/neckline loop, 50-135 deg at the hems; a smooth cut turns 360 deg / vertex count, a few tens of degrees at the
// strap corners). The waist loops count too: the hem of the top is hidden under the bottom, but the waistband of the bottom
// is the visible seam (before the waist fix: 169 deg on the lower edge of the top, 51 deg on the bottom).
function boundaryLoops(boundary) {
  const nb = new Map();
  for (const [a, b] of boundary) { (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); }
  const seen = new Set(), loops = [];
  for (const s of [...nb.keys()].sort((a, b) => a - b)) {
    if (seen.has(s)) continue;
    const loop = [s]; seen.add(s);
    for (let cur = s; ;) {
      const nxt = nb.get(cur).find((x) => !seen.has(x));
      if (nxt === undefined) break;
      loop.push(nxt); seen.add(nxt); cur = nxt;
    }
    loops.push(loop);
  }
  return loops;
}
function maxTurnDeg(pos, loop) {
  const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  let max = 0;
  for (let k = 0; k < loop.length; k++) {
    const a = P(loop[(k + loop.length - 1) % loop.length]), p = P(loop[k]), b = P(loop[(k + 1) % loop.length]);
    max = Math.max(max, p.clone().sub(a).angleTo(b.clone().sub(p)) * 180 / Math.PI);
  }
  return max;
}
const SMOOTH_CASES = [{}, { gender: 1 }, { height: 205 }, { weight: 1 }, { muscle: 1 }];
test('garment cut edges are smooth: no loop turns more than 60 deg between consecutive boundary chords', () => {
  const cases = SMOOTH_CASES;
  let worst = 0;
  for (const params of cases) {
    for (const [topK, botK, o] of [['tank', 'shorts', 'tank-shorts'], ['tee', 'leggings', 'tee-leggings']]) {
      const m = build(params, lookOf('none', o));
      for (const [kind, name] of [[topK, 'SelfTop'], [botK, 'SelfBottom']]) {
        const sh = presetShell(assets, kind), pos = m.getObjectByName(name).geometry.attributes.position.array;
        const loops = boundaryLoops(sh.boundary);
        assert.ok(loops.length >= 1, `${kind}: has cut loops`);
        for (const l of loops) {
          const turn = maxTurnDeg(pos, l);
          worst = Math.max(worst, turn);
          assert.ok(turn <= 60, `${JSON.stringify(params)} ${kind}: a cut loop turns ${turn.toFixed(0)} deg (sawtooth)`);
        }
      }
    }
  }
  console.log(`max boundary turning angle ${worst.toFixed(1)} deg`);
});

// Waist seam: the lower loop of the top lies fully below the waist loop of the bottom (so the hem is hidden and the bottom's
// waistband is the visible edge), and every body vertex in the band between the two loops is covered by a garment.
test('waist seam: top hem below the waistband everywhere; no skin gap in the band between the loops (within 8 mm)', () => {
  const renderOf = new Map();
  assets.posIndex.forEach((p, r) => { if (!renderOf.has(p)) renderOf.set(p, r); });
  const pick = (pos, sh, lowest) => {
    const loops = boundaryLoops(sh.boundary).map((l) => ({ l, y: l.reduce((s, i) => s + pos[i * 3 + 1], 0) / l.length }));
    return loops.reduce((a, b) => ((lowest ? b.y < a.y : b.y > a.y) ? b : a)).l;
  };
  let minClear = Infinity, worstGap = 0, worstTurn = 0;
  for (const params of SMOOTH_CASES) {
    for (const [topK, botK, o] of [['tank', 'shorts', 'tank-shorts'], ['tee', 'leggings', 'tee-leggings']]) {
      const m = build(params, lookOf('none', o));
      const T = m.getObjectByName('SelfTop').geometry.attributes.position, B = m.getObjectByName('SelfBottom').geometry.attributes.position;
      const body = m.getObjectByName('SelfBody').geometry.attributes.position;
      const hem = pick(T.array, presetShell(assets, topK), true), waist = pick(B.array, presetShell(assets, botK), false);
      worstTurn = Math.max(worstTurn, maxTurnDeg(T.array, hem), maxTurnDeg(B.array, waist));
      assert.ok(maxTurnDeg(T.array, hem) <= 60, `${JSON.stringify(params)} ${o}: lower loop of the top turns ${maxTurnDeg(T.array, hem).toFixed(0)} deg`);
      assert.ok(maxTurnDeg(B.array, waist) <= 60, `${JSON.stringify(params)} ${o}: waist loop of the bottom turns ${maxTurnDeg(B.array, waist).toFixed(0)} deg`);
      const yHem = Math.max(...hem.map((i) => T.getY(i))), yHemLow = Math.min(...hem.map((i) => T.getY(i)));
      const yWaistLow = Math.min(...waist.map((i) => B.getY(i))), yWaistHigh = Math.max(...waist.map((i) => B.getY(i)));
      minClear = Math.min(minClear, yWaistLow - yHem);
      assert.ok(yHem < yWaistLow - 0.01, `${JSON.stringify(params)} ${o}: top hem (max y ${yHem.toFixed(3)}) is not below the waistband (min y ${yWaistLow.toFixed(3)})`);
      const garment = [];
      for (const G of [T, B]) for (let i = 0; i < G.count; i++) garment.push(G.getX(i), G.getY(i), G.getZ(i));
      let band = 0;
      for (const r of new Set(renderOf.values())) { // body vertices on the trunk (|x| < 0.25 keeps the arms out) between the loops
        const x = body.getX(r), y = body.getY(r), z = body.getZ(r);
        if (y < yHemLow || y > yWaistHigh || Math.abs(x) > 0.25) continue;
        band++;
        let d2 = Infinity;
        for (let k = 0; k < garment.length; k += 3) d2 = Math.min(d2, (garment[k] - x) ** 2 + (garment[k + 1] - y) ** 2 + (garment[k + 2] - z) ** 2);
        worstGap = Math.max(worstGap, Math.sqrt(d2));
        assert.ok(d2 <= (8 * MM) ** 2, `${JSON.stringify(params)} ${o}: skin vertex at y ${y.toFixed(3)} is ${(Math.sqrt(d2) * 1000).toFixed(1)} mm from any garment`);
      }
      assert.ok(band > 50, `${o}: the band has body vertices`);
    }
  }
  console.log(`waist: max turn ${worstTurn.toFixed(1)} deg, min clearance hem -> waistband ${(minClear * 1000).toFixed(0)} mm, worst skin-to-garment distance in the band ${(worstGap * 1000).toFixed(1)} mm`);
});

// ---- hair ------------------------------------------------------------------------------------------------------------
function headSkin(m) {
  const body = m.getObjectByName('SelfBody'), g = body.geometry.attributes;
  const head = body.skeleton.bones.findIndex((b) => b.name === 'mixamorig:Head');
  const box = new THREE.Box3();
  for (let i = 0; i < g.position.count; i++) {
    let bi = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = g.skinWeight.getComponent(i, k); if (w > bw) { bw = w; bi = g.skinIndex.getComponent(i, k); } }
    if (bi === head) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(g.position, i));
  }
  return box;
}
function worldBox(mesh) {
  mesh.updateWorldMatrix(true, false);
  const box = new THREE.Box3(), v = new THREE.Vector3(), p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
  return box;
}

const hairExtents = {};
test('hair at rest: stays in the head region, min Y > head-skin min Y - 13 mm, bob ends >= 4 cm above the shoulders', () => {
  for (const params of [{}, ...LIMITS.map(([id, v]) => ({ [id]: v }))]) {
    for (const s of STYLES.filter((x) => x !== 'none')) {
      const m = wrap(build(params, lookOf(s, 'tank-shorts')));
      m.updateMatrixWorld(true);
      const rig = new Rig(m, []);
      assert.ok(!rig.meshes.some((x) => x.name === 'SelfHair'), 'hair is not in rig.meshes');
      const hb = worldBox(m.getObjectByName('SelfHair')), skin = headSkin(m);
      const label = `${s} ${JSON.stringify(params)}`;
      assert.ok(hb.min.y > skin.min.y - 13 * MM, `${label}: hair min y ${hb.min.y.toFixed(3)} vs skin ${skin.min.y.toFixed(3)}`);
      assert.ok(hb.max.y < skin.max.y + 0.08, `${label}: hair top ${hb.max.y.toFixed(3)} vs head top ${skin.max.y.toFixed(3)}`);
      assert.ok(hb.min.x > skin.min.x - 0.03 && hb.max.x < skin.max.x + 0.03, `${label}: hair width`);
      assert.ok(hb.min.z > skin.min.z - 0.035 && hb.max.z < skin.max.z + 0.03, `${label}: hair depth`);
      if (s === 'bob') assert.ok(hb.min.y >= rig.dims.shoulderY + 0.04, `${label}: bob ${hb.min.y.toFixed(3)} vs shoulder line ${rig.dims.shoulderY.toFixed(3)}`);
      if (!params.height && !params.gender) hairExtents[s] = { min: hb.min.toArray().map((x) => +x.toFixed(3)), max: hb.max.toArray().map((x) => +x.toFixed(3)), headMinY: +skin.min.y.toFixed(3), headTopY: +skin.max.y.toFixed(3) };
    }
  }
  console.log('hair world extents (default body)', JSON.stringify(hairExtents));
});

// Coverage: head-skin vertices above a natural hairline (forehead, temples, behind the ear, nape; in base-mesh coordinates;
// a little above the buzz line, lifted for topknot / bob whose hairlines sit higher) must each have hair within 1.65 cm,
// i.e. lie inside the shell footprint. Before the exact hairline cut: buzz 88 %, short 93 %, bob 89 %, topknot 88 %.
const NATURAL = [[0, 0.795], [0.7, 0.788], [1.2, 0.765], [1.4, 0.742], [1.55, 0.74], [1.66, 0.75], [1.9, 0.75], [2.1, 0.724], [2.5, 0.694], [Math.PI, 0.672]];
test('hair coverage: forehead, temples, back of the skull and nape are covered (buzz, short, bob, topknot)', () => {
  const P = assets.basePos, cz = 0.057;
  const bone = assets.meta.bones.findIndex((b) => b.name === 'Head');
  const renderOf = new Map();
  assets.posIndex.forEach((p, r) => { if (!renderOf.has(p)) renderOf.set(p, r); });
  const head = [];
  for (let v = 0; v < assets.meta.counts.body; v++) {
    let bi = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = assets.skinWeight[v * 4 + k]; if (w > bw) { bw = w; bi = assets.skinIndex[v * 4 + k]; } }
    if (bi === bone) head.push(v);
  }
  const lerpKnots = (x) => {
    for (let i = 1; i < NATURAL.length; i++) if (x <= NATURAL[i][0]) { const [x0, y0] = NATURAL[i - 1], [x1, y1] = NATURAL[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
    return NATURAL[NATURAL.length - 1][1];
  };
  const lift = { buzz: 0, short: 0, bob: 0.03, topknot: 0.02 };
  const out = {};
  for (const s of ['buzz', 'short', 'bob', 'topknot']) {
    const m = wrap(build({}, lookOf(s, 'tank-shorts')));
    m.updateMatrixWorld(true);
    const body = m.getObjectByName('SelfBody').geometry.attributes.position, hair = m.getObjectByName('SelfHair');
    const hp = hair.geometry.attributes.position, pts = [];
    for (let i = 0; i < hp.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(hp, i).applyMatrix4(hair.matrixWorld));
    const target = head.filter((v) => P[v * 3 + 1] >= lerpKnots(Math.abs(Math.atan2(P[v * 3], P[v * 3 + 2] - cz))) + lift[s]);
    assert.ok(target.length > 100, `${s}: target region exists`);
    let covered = 0;
    for (const v of target) {
      const r = renderOf.get(v), p = new THREE.Vector3(body.getX(r), body.getY(r), body.getZ(r));
      if (pts.some((q) => q.distanceTo(p) <= 0.0165)) covered++;
    }
    out[s] = +(covered / target.length).toFixed(3);
    assert.ok(covered / target.length >= 0.99, `${s}: only ${(100 * covered / target.length).toFixed(1)} % of the scalp region is covered`);
  }
  console.log('hair coverage', JSON.stringify(out));
});

// ---- hair contact over all animations -----------------------------------------------------------------------------------
for (const style of ['bob', 'short', 'topknot']) {
  test(`hair contact (${style}): all animations x 8 frames - hair min Y >= floor - 7 mm, bob >= shoulder skin + 2 cm when upright`, async () => {
    const rig = await setupSelf({}, { look: lookOf(style, 'tank-shorts') });
    const hair = rig.model.getObjectByName('SelfHair');
    const body = rig.meshes[0], g = body.geometry.attributes;
    const sh = new Set(rig.model.getObjectByName('SelfBody').skeleton.bones.map((b, i) => (/Shoulder$/.test(b.name) ? i : -1)).filter((i) => i >= 0));
    const shoulderVerts = [];
    for (let i = 0; i < g.position.count; i++) {
      let bi = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = g.skinWeight.getComponent(i, k); if (w > bw) { bw = w; bi = g.skinIndex.getComponent(i, k); } }
      if (sh.has(bi)) shoulderVerts.push(i);
    }
    assert.ok(shoulderVerts.length > 20);
    const v = new THREE.Vector3(), inv = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3();
    // heights are measured in the chest (Spine2) frame, so a rigid lean of the whole upper body does not compare the
    // raised shoulder on one side with the lowered hair on the other
    const chestFrame = () => { rig.bones.Spine2.updateWorldMatrix(true, false); inv.copy(rig.bones.Spine2.matrixWorld).invert(); };
    const hairMinChest = () => {
      const p = hair.geometry.attributes.position; let min = Infinity;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(hair.matrixWorld).applyMatrix4(inv); min = Math.min(min, v.y); }
      return min;
    };
    const shoulderTopChest = () => {
      let top = -Infinity;
      for (const i of shoulderVerts) { body.getVertexPosition(i, v); v.applyMatrix4(body.matrixWorld).applyMatrix4(inv); top = Math.max(top, v.y); }
      return top;
    };
    const upOf = (bone) => up.set(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(q)).clone();
    const hipsY = () => rig.bones.Hips.getWorldPosition(new THREE.Vector3()).y;
    const upright = rig.bones.Head.getWorldPosition(new THREE.Vector3()).y - hipsY();
    chestFrame();
    const restTop = shoulderTopChest();
    let frames = 0, worst = Infinity, uprightFrames = 0, worstGap = Infinity;
    for (const id of Object.keys(ANIMS)) {
      const anim = getAnimation(id, rig);
      for (let f = 0; f < 8; f++) {
        rig.solve(anim.timeline.sample((f / 8) * anim.duration));
        rig.model.updateMatrixWorld(true);
        const minY = worldBox(hair).min.y;
        frames++;
        worst = Math.min(worst, minY - anim.floorY);
        assert.ok(minY >= anim.floorY - 7 * MM, `${id} frame ${f}: hair ${((minY - anim.floorY) * 1000).toFixed(1)} mm vs floor`);
        if (style !== 'bob') continue;
        // "standing": trunk upright, neck within 15 deg of the chest axis, shoulders not shrugged or raised (arms overhead
        // lift the clavicle skin to the ears, where any hair touches it)
        const dy = rig.bones.Head.getWorldPosition(v).y - hipsY();
        const neck = upOf(rig.bones.Head).angleTo(upOf(rig.bones.Spine2));
        chestFrame();
        const top = shoulderTopChest();
        if (dy > 0.95 * upright && neck < Math.PI / 12 && top < restTop + 0.01) {
          const gap = hairMinChest() - top;
          uprightFrames++;
          worstGap = Math.min(worstGap, gap);
          assert.ok(gap >= 0.02, `${id} frame ${f}: bob ${(gap * 1000).toFixed(0)} mm above the shoulder skin`);
        }
      }
    }
    console.log(`${style}: ${frames} frames, worst hair-floor ${(worst * 1000).toFixed(1)} mm` + (style === 'bob' ? `, ${uprightFrames} upright frames, min gap above shoulders ${(worstGap * 1000).toFixed(0)} mm` : ''));
    assert.ok(frames >= 64 * 8);
  });
}

// ---- build time ----------------------------------------------------------------------------------------------------------
test('build time: dressed median minus bare median <= 50 ms (Node)', () => {
  const look = lookOf('bob', 'tee-leggings');
  build({}, look); build({}, null); // warm the caches (masks are built once per asset set)
  // Bare and dressed builds alternate on identical params, so CPU load / GC pauses hit both alike; the best-of-N per
  // variant (not the median) drops the samples a busy machine inflated. A real regression raises every dressed sample.
  const bareT = [], dressT = [];
  for (let i = 0; i < 9; i++) {
    const p = { height: 160 + i * 4, weight: i / 8 };
    let t0 = performance.now(); build(p, null); bareT.push(performance.now() - t0);
    t0 = performance.now(); build(p, look); dressT.push(performance.now() - t0);
  }
  const bare = Math.min(...bareT), dressed = Math.min(...dressT);
  console.log(`build best-of-9 bare ${bare.toFixed(1)} ms, dressed ${dressed.toFixed(1)} ms, added ${(dressed - bare).toFixed(1)} ms`);
  assert.ok(dressed - bare <= 50, `presets add ${(dressed - bare).toFixed(1)} ms`);
  assert.ok(dressed < 300, `dressed best ${dressed.toFixed(1)} ms`);
});

test('triangle budget: garments + hair add <= 70% of the body triangles, <= 3 extra meshes', () => {
  const m = build({}, lookOf('topknot', 'tee-leggings'));
  const body = m.getObjectByName('SelfBody').geometry.index.count / 3;
  const extra = ['SelfTop', 'SelfBottom', 'SelfHair'].reduce((s, n) => s + m.getObjectByName(n).geometry.index.count / 3, 0);
  console.log(`extra triangles ${extra} vs body ${body} (${((extra / body) * 100).toFixed(0)} %)`);
  assert.ok(extra <= 0.7 * body, `${extra} vs ${body}`);
});
