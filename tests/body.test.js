import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Rig } from '../src/rig/rig.js';
import { buildRig } from '../src/rig/avatar.js';
import { loadBodyAssets } from '../src/body/assets.js';
import { buildBody } from '../src/body/build.js';
import { PARAMS, defaultParams, clampParams } from '../src/body/params.js';
import { baseTargetWeights } from '../src/body/morph.js';
import { setupSelf } from './support/avatars.js';

const PUBLIC = new URL('../public/', import.meta.url);
const assets = await loadBodyAssets(PUBLIC);
const build = (p = {}, o) => buildBody(assets, { ...defaultParams(), ...p }, o);
const wrap = (m) => { const root = new THREE.Group(); root.add(m); return m; };

// ---- params ---------------------------------------------------------------------------------------------------
test('params: schema is complete, Greek, and defaults sit inside the range', () => {
  const ids = PARAMS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'unique ids');
  for (const id of ['gender', 'age', 'muscle', 'weight', 'height', 'proportions']) assert.ok(ids.includes(id), id);
  for (const p of PARAMS) {
    assert.match(p.label, /[Α-Ωα-ωά-ώ]/, `${p.id}: label must be Greek`);
    assert.ok(p.min < p.max && p.step > 0, p.id);
    assert.ok(p.default >= p.min && p.default <= p.max, p.id);
    assert.ok(p.group === 'body' || p.group === 'proportions', p.id);
  }
  const d = defaultParams();
  assert.equal(d.gender, 1, 'default is a male');
  assert.deepEqual(Object.keys(d), ids);
});

test('params: clampParams fills, clamps and drops unknown keys', () => {
  const c = clampParams({ height: 999, age: -5, gender: 'x', bogus: 1, waist: 7 });
  assert.deepEqual(Object.keys(c), PARAMS.map((p) => p.id));
  assert.equal(c.height, PARAMS.find((p) => p.id === 'height').max);
  assert.equal(c.age, PARAMS.find((p) => p.id === 'age').min);
  assert.equal(c.gender, 1, 'non-numeric -> default');
  assert.equal(c.waist, 1);
  assert.equal(c.bogus, undefined);
  assert.deepEqual(clampParams(), defaultParams());
  assert.deepEqual(clampParams(null), defaultParams());
});

test('morph: macro weights form a partition of unity per family', () => {
  const w = baseTargetWeights({ ...defaultParams(), gender: 0.3, age: 50, muscle: 0.8, weight: 0.2 });
  const sum = (re) => w.filter(([n]) => re.test(n)).reduce((s, [, k]) => s + k, 0);
  assert.ok(Math.abs(sum(/^eth-/) - 1) < 1e-9);
  assert.ok(Math.abs(sum(/^uni-/) - 1) < 1e-9);
});

// ---- assets ---------------------------------------------------------------------------------------------------
test('assets: body.json + body.bin stay within the 6 MB budget and the license is shipped', () => {
  const dir = fileURLToPath(new URL('models/body/', PUBLIC));
  const size = ['body.json', 'body.bin'].reduce((s, f) => s + fs.statSync(dir + f).size, 0);
  assert.ok(size <= 6 * 1024 * 1024, `${size} bytes`);
  const lic = fs.readFileSync(dir + 'LICENSE.md', 'utf8');
  assert.match(lic, /CC0/);
  assert.match(lic, new RegExp(assets.meta.source.commit.slice(0, 7)));
});

test('assets: loadBodyAssets caches per base URL and indices stay in range', async () => {
  assert.strictEqual(await loadBodyAssets(PUBLIC), assets);
  const { counts } = assets.meta;
  assert.ok(counts.compact > counts.body);
  for (const v of assets.posIndex) assert.ok(v < counts.body);
  for (const i of assets.index) assert.ok(i < counts.render);
  for (const b of assets.skinIndex) assert.ok(b < assets.meta.bones.length);
});

// ---- skeleton / mesh ------------------------------------------------------------------------------------------
const REQUIRED = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'LeftToe_End',
];

test('build: every bone Rig requires exists, with Mixamo names and hierarchy', () => {
  const model = wrap(build());
  const rig = new Rig(model, []);
  for (const side of ['Left', 'Right']) {
    for (const n of REQUIRED.filter((x) => x.startsWith('Left')).map((x) => side + x.slice(4))) assert.ok(rig.bones[n], n);
    for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i <= 4; i++) assert.ok(rig.bones[`${side}Hand${f}${i}`], `${side}Hand${f}${i}`);
  }
  for (const n of REQUIRED) assert.ok(rig.bones[n], n);
  assert.equal(rig.bones.LeftForeArm.parent, rig.bones.LeftArm);
  assert.equal(rig.bones.LeftArm.parent, rig.bones.LeftShoulder);
  assert.equal(rig.bones.LeftShoulder.parent, rig.bones.Spine2);
  assert.equal(rig.bones.LeftUpLeg.parent, rig.bones.Hips);
  assert.equal(rig.bones.HeadTop_End.parent, rig.bones.Head);
  assert.equal(rig.bones.LeftHandIndex2.parent, rig.bones.LeftHandIndex1);
  assert.equal(rig.meshes.length, 1);
  assert.equal(rig.meshes[0].name, 'SelfBody');
  assert.ok(rig.meshes[0].isSkinnedMesh);
  assert.ok(model.getObjectByName('SelfEyeLeft') && model.getObjectByName('SelfEyeRight'));
  assert.equal(model.getObjectByName('SelfEyeLeft').parent, rig.bones.Head, 'eyes follow the head');
});

test('build: faces +Z, left is +X, T-pose arms along X, skin weights valid', () => {
  const model = wrap(build());
  const rig = new Rig(model, []);
  const p = (n) => rig.wp(n);
  assert.ok(p('LeftArm').x > 0.05 && p('RightArm').x < -0.05, 'left = +X');
  assert.ok(p('LeftToeBase').z > p('LeftFoot').z + 0.08, 'feet point +Z');
  assert.ok(p('LeftHand').x > p('LeftForeArm').x && p('LeftForeArm').x > p('LeftArm').x, 'arm extends outwards');
  assert.ok(Math.abs(p('LeftHand').y - p('LeftArm').y) < 0.01 && Math.abs(p('LeftForeArm').y - p('LeftArm').y) < 0.01, 'level arms');
  assert.ok(Math.abs(p('LeftHand').z - p('LeftArm').z) < 0.02, 'straight arm in the frontal plane');
  assert.ok(Math.abs(p('Hips').x) < 1e-5 && Math.abs(p('Head').x) < 1e-5, 'symmetric spine');
  // mesh front: the nose-side of the head is more forward than the back of it
  const m = rig.meshes[0], pos = m.geometry.attributes.position, v = new THREE.Vector3();
  const headY = p('Head').y;
  let zMax = -Infinity, zMin = Infinity;
  for (let i = 0; i < pos.count; i++) { m.getVertexPosition(i, v); if (v.y > headY) { zMax = Math.max(zMax, v.z); zMin = Math.min(zMin, v.z); } }
  assert.ok(zMax > p('Head').z + 0.04 && zMin < p('Head').z - 0.05, 'face towards +Z');
  const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
  for (let i = 0; i < pos.count; i += 7) {
    let s = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); s += w; if (w > 0) assert.ok(si.getComponent(i, k) < m.skeleton.bones.length); }
    assert.ok(Math.abs(s - 1) < 1e-4, `weights of vertex ${i} sum to ${s}`);
  }
});

test('build: triangles wind outwards (positive enclosed volume)', () => {
  const g = wrap(build()).getObjectByName('SelfBody').geometry;
  const pos = g.attributes.position, idx = g.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    a.fromBufferAttribute(pos, idx[t]); b.fromBufferAttribute(pos, idx[t + 1]); c.fromBufferAttribute(pos, idx[t + 2]);
    vol += a.dot(b.cross(c)) / 6;
  }
  assert.ok(vol > 0.02 && vol < 0.2, `enclosed volume ${vol.toFixed(3)} m3 (negative = inside-out)`);
});

test('build: skinColor sets the material colour', () => {
  const mat = build({}, { skinColor: 0x884422 }).getObjectByName('SelfBody').material;
  assert.equal(mat.color.getHex(), 0x884422);
  assert.ok(mat.isMeshStandardMaterial && mat.roughness > 0.4);
});

test('build: deterministic', () => {
  const a = build({ age: 44, height: 181, waist: 0.3 }), b = build({ age: 44, height: 181, waist: 0.3 });
  const pa = a.getObjectByName('SelfBody').geometry.attributes.position.array;
  const pb = b.getObjectByName('SelfBody').geometry.attributes.position.array;
  assert.deepEqual(pa, pb);
});

// ---- extreme params -------------------------------------------------------------------------------------------
function assertFinite(model, label) {
  const g = model.getObjectByName('SelfBody').geometry;
  for (const name of ['position', 'normal']) for (const x of g.attributes[name].array) if (!Number.isFinite(x)) assert.fail(`${label}: NaN in ${name}`);
  model.traverse((o) => { if (o.isBone) for (const x of o.position.toArray().concat(o.quaternion.toArray())) assert.ok(Number.isFinite(x), `${label}: ${o.name} not finite`); });
}

test('params: every slider at min and at max builds without NaN and buildRig succeeds', () => {
  const cases = [['default', {}]];
  for (const p of PARAMS) cases.push([`${p.id}=min`, { [p.id]: p.min }], [`${p.id}=max`, { [p.id]: p.max }]);
  cases.push(['all min', Object.fromEntries(PARAMS.map((p) => [p.id, p.min]))], ['all max', Object.fromEntries(PARAMS.map((p) => [p.id, p.max]))]);
  for (const [label, params] of cases) {
    const model = build(params);
    assertFinite(model, label);
    const rig = buildRig(wrap(model), []);
    for (const v of Object.values(rig.dims)) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${label}: dims`);
    assert.ok(rig.dims.hipsY > 0.6 && rig.dims.hipsY < 1.3, `${label}: true-scale hips ${rig.dims.hipsY}`);
    assert.ok(rig.dims.restMinY > -0.01 && rig.dims.restMinY < 0.01, `${label}: stands on the floor (${rig.dims.restMinY})`);
  }
});

// ---- morph behaviour ------------------------------------------------------------------------------------------
test('morph: the height slider moves the joints (hipsY before scaling) and sets the head-top height', () => {
  const hips = [], tops = [];
  for (const h of [145, 160, 176, 190, 205]) {
    const model = wrap(build({ height: h }));
    const rig = new Rig(model, []); // not normalised: raw metres
    hips.push(rig.dims.hipsY);
    const m = rig.meshes[0], pos = m.geometry.attributes.position, v = new THREE.Vector3();
    let top = -Infinity;
    for (let i = 0; i < pos.count; i++) { m.getVertexPosition(i, v); top = Math.max(top, v.y); }
    tops.push(top);
    assert.ok(Math.abs(top - h / 100) < 0.004, `height ${h}: head top ${top.toFixed(3)} m`);
  }
  for (let i = 1; i < hips.length; i++) assert.ok(hips[i] > hips[i - 1] + 0.02, `hipsY must grow with height: ${hips.join(', ')}`);
});

test('morph: gender, weight and measure sliders change the shape in the expected direction', () => {
  const dims = (p) => new Rig(wrap(build(p)), []).dims;
  const depth = (p) => { // front-to-back thickness of the belly at a fixed height
    const pos = wrap(build(p)).getObjectByName('SelfBody').geometry.attributes.position;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y > 1.1 && y < 1.2 && Math.abs(pos.getX(i)) < 0.25) { lo = Math.min(lo, pos.getZ(i)); hi = Math.max(hi, pos.getZ(i)); } }
    return hi - lo;
  };
  assert.ok(depth({ weight: 1 }) > depth({ weight: 0 }) + 0.02, 'weight thickens the trunk');
  assert.ok(depth({ waist: 1 }) > depth({ waist: -1 }) + 0.03, 'waist slider');
  assert.ok(dims({ shoulders: 1 }).shoulderHalf > dims({ shoulders: -1 }).shoulderHalf + 0.01, 'shoulders slider');
  assert.ok(dims({ gender: 1 }).shoulderHalf > dims({ gender: 0 }).shoulderHalf, 'male shoulders are wider');
  const leg = (p) => { const r = new Rig(wrap(build({ height: 176, ...p })), []); return r.limbs.Lleg.a + r.limbs.Lleg.b; };
  assert.ok(leg({ legLength: 1 }) > leg({ legLength: -1 }) + 0.03, 'leg length slider');
  const arm = (p) => { const r = new Rig(wrap(build(p)), []); return r.limbs.Larm.a + r.limbs.Larm.b; };
  assert.ok(arm({ armLength: 1 }) > arm({ armLength: -1 }) + 0.03, 'arm length slider');
});

// ---- performance ----------------------------------------------------------------------------------------------
test('build time is under 300 ms in Node (warm median, and the cold first build)', async () => {
  const t0 = performance.now();
  build({ age: 33 });
  const cold = performance.now() - t0;
  const times = [];
  for (let i = 0; i < 7; i++) { const t = performance.now(); build({ height: 160 + i * 5, weight: i / 6 }); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  assert.ok(times[3] < 300, `median ${times[3].toFixed(1)} ms`);
  assert.ok(cold < 300, `cold ${cold.toFixed(1)} ms`);
});

test('Self rig: stands on the floor at rest', async () => {
  const rig = await setupSelf();
  assert.ok(Math.abs(rig.dims.restMinY) < 0.005);
});

test('Self rig: true scale after buildRig (head top = height param) and taller means taller', async () => {
  const tops = [];
  for (const h of [150, 176, 205]) {
    const rig = await setupSelf({ height: h });
    const m = rig.meshes[0], pos = m.geometry.attributes.position, v = new THREE.Vector3();
    let top = -Infinity;
    for (let i = 0; i < pos.count; i++) { m.getVertexPosition(i, v); top = Math.max(top, v.y); }
    console.log(`world head top for ${h} cm: ${top.toFixed(3)} m`);
    assert.ok(Math.abs(top - h / 100) < 0.015, `height ${h}: world head top ${top.toFixed(3)} m`);
    tops.push(top);
  }
  assert.ok(tops[0] < tops[1] && tops[1] < tops[2]);
});
