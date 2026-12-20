// Builds the compact CC0 body assets (public/models/body/{body.json,body.bin}) from MakeHuman data.
//
//   node scripts/build-body.mjs          fetch the pinned files into .cache/makehuman/ (once), then build
//   node scripts/build-body.mjs --fetch  only fetch
//
// Source: github.com/makehumancommunity/makehuman at the pinned commit below, `makehuman/data/**` (CC0 1.0).
// The build is deterministic: the same cache gives byte-identical output.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const MH_COMMIT = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'makehuman');
const OUT = path.join(ROOT, 'public', 'models', 'body');
const RAW = `https://raw.githubusercontent.com/makehumancommunity/makehuman/${MH_COMMIT}/`;

// ---------------------------------------------------------------------------------------------
// 1. File list (adult subset; ethnicity, baby and child targets are not needed)
// ---------------------------------------------------------------------------------------------
const GENDERS = ['female', 'male'];
const AGES = ['young', 'old'];
const MUSCLES = ['minmuscle', 'averagemuscle', 'maxmuscle'];
const WEIGHTS = ['minweight', 'averageweight', 'maxweight'];
const RACES = ['african', 'asian', 'caucasian'];
export const MEASURES = [
  'ankle-circ', 'bust-circ', 'calf-circ', 'frontchest-dist', 'hips-circ', 'knee-circ', 'lowerarm-length', 'lowerleg-height',
  'napetowaist-dist', 'neck-circ', 'neck-height', 'shoulder-dist', 'thigh-circ', 'underbust-circ', 'upperarm-circ',
  'upperarm-length', 'upperleg-height', 'waist-circ', 'waisttohip-dist', 'wrist-circ',
];

const D = 'makehuman/data/';
const T = D + 'targets/';
function macroFiles() {
  const f = [];
  for (const g of GENDERS) for (const a of AGES) for (const r of RACES) f.push(`macrodetails/${r}-${g}-${a}`);
  for (const g of GENDERS) for (const a of AGES) for (const m of MUSCLES) for (const w of WEIGHTS) {
    f.push(`macrodetails/universal-${g}-${a}-${m}-${w}`);
    for (const h of ['minheight', 'maxheight']) f.push(`macrodetails/height/${g}-${a}-${m}-${w}-${h}`);
    for (const p of ['idealproportions', 'uncommonproportions']) f.push(`macrodetails/proportions/${g}-${a}-${m}-${w}-${p}`);
  }
  return f;
}
const MEASURE_FILES = MEASURES.flatMap((m) => [`measure/measure-${m}-decr`, `measure/measure-${m}-incr`]);
const FILES = [
  ['LICENSE.ASSETS.md', 'LICENSE.ASSETS.md'],
  [D + '3dobjs/base.obj', '3dobjs/base.obj'],
  [D + 'rigs/default.mhskel', 'rigs/default.mhskel'],
  [D + 'rigs/default_weights.mhw', 'rigs/default_weights.mhw'],
  ...[...macroFiles(), ...MEASURE_FILES].map((n) => [T + n + '.target', 'targets/' + n + '.target']),
];

async function fetchOne(remote, local) {
  const dest = path.join(CACHE, local);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return false;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(RAW + remote);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest + '.part', Buffer.from(await res.arrayBuffer()));
      fs.renameSync(dest + '.part', dest);
      return true;
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); }
  }
  throw new Error(`fetch ${remote}: ${lastErr}`);
}

export async function fetchSources() {
  const todo = FILES.filter(([, l]) => !fs.existsSync(path.join(CACHE, l)));
  let n = 0;
  const queue = todo.slice();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) { if (await fetchOne(...job)) n++; }
  }));
  if (n) console.log(`fetched ${n} files into ${path.relative(ROOT, CACHE)}`);
}


// ---------------------------------------------------------------------------------------------
// 2. Parsing
// ---------------------------------------------------------------------------------------------
const rd = (rel) => fs.readFileSync(path.join(CACHE, rel), 'utf8');
const DM = 0.1; // MakeHuman works in decimetres
const TARGET_UNIT = 1e-4; // quantisation step of the stored target deltas: 0.1 mm
const N_BODY = 13380; // vertices 0..13379 are the 'body' group; the rest of base.obj is helper geometry

function parseObj(text) {
  const v = [], vt = [], faces = [];
  let group = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) { const p = line.split(/\s+/); v.push(+p[1] * DM, +p[2] * DM, +p[3] * DM); }
    else if (line.startsWith('vt ')) { const p = line.split(/\s+/); vt.push(+p[1], +p[2]); }
    else if (line.startsWith('g ')) group = line.slice(2).trim();
    else if (line.startsWith('f ') && group === 'body') {
      faces.push(line.slice(2).trim().split(/\s+/).map((t) => { const [a, b] = t.split('/'); return [+a - 1, +b - 1]; }));
    }
  }
  return { v, vt, faces };
}

/** Mixamo skeleton: [name, parent, position spec]. Position = mean of the centroids of the named MH joints (per axis override). */
const SIDES = [['Left', 'L'], ['Right', 'R']];
function skeletonSpec() {
  const bones = [];
  const add = (name, parent, spec) => bones.push({ name, parent, spec });
  add('Hips', null, { c: ['spine05____head'] });
  add('Spine', 'Hips', { c: ['spine04____head'] });
  add('Spine1', 'Spine', { c: ['spine02____head'] });
  add('Spine2', 'Spine1', { c: ['spine01____head'] });
  add('Neck', 'Spine2', { c: ['neck01____head'] });
  add('Head', 'Neck', { c: ['head____head'] });
  add('HeadTop_End', 'Head', { c: ['head____tail'] });
  const FING = [['Thumb', 1], ['Index', 2], ['Middle', 3], ['Ring', 4], ['Pinky', 5]];
  for (const [S, s] of SIDES) {
    add(S + 'Shoulder', 'Spine2', { c: [`clavicle.${s}____head`] });
    add(S + 'Arm', S + 'Shoulder', { c: [`upperarm01.${s}____head`] });
    add(S + 'ForeArm', S + 'Arm', { c: [`lowerarm01.${s}____head`] });
    add(S + 'Hand', S + 'ForeArm', { c: [`wrist.${s}____head`] });
    for (const [F, n] of FING) {
      let parent = S + 'Hand';
      for (let k = 1; k <= 3; k++) { add(`${S}Hand${F}${k}`, parent, { c: [`finger${n}-${k}.${s}____head`] }); parent = `${S}Hand${F}${k}`; }
      add(`${S}Hand${F}4`, parent, { c: [`finger${n}-3.${s}____tail`] });
    }
  }
  for (const [S, s] of SIDES) {
    add(S + 'UpLeg', 'Hips', { c: [`upperleg01.${s}____head`] });
    add(S + 'Leg', S + 'UpLeg', { c: [`lowerleg01.${s}____head`] });
    // the ankle axis sits about 29% of the foot length from the heel: nudge the joint slightly forward of MakeHuman's
    add(S + 'Foot', S + 'Leg', { c: [`foot.${s}____head`], z: [[`foot.${s}____head`, 0.9], ...[1, 2, 3, 4, 5].map((n) => [`toe${n}-1.${s}____head`, 0.02])] });
    // ball of the foot / toe tip, kept straight ahead of the ankle
    add(S + 'ToeBase', S + 'Foot', { c: [1, 2, 3, 4, 5].map((n) => `toe${n}-1.${s}____head`), x: [`foot.${s}____head`] });
    add(S + 'Toe_End', S + 'ToeBase', { c: [`toe1-2.${s}____tail`, ...[2, 3, 4, 5].map((n) => `toe${n}-3.${s}____tail`)], x: [`foot.${s}____head`] });
  }
  return bones;
}

/** MakeHuman bone -> Mixamo bone (twist, metacarpal, toe, face and breast bones are collapsed into their Mixamo owner). */
function mixamoOf(mh) {
  const m = /^(.*?)(?:\.([LR]))?$/.exec(mh);
  const base = m[1], side = m[2] ? (m[2] === 'L' ? 'Left' : 'Right') : '';
  const fixed = {
    root: 'Hips', spine05: 'Hips', spine04: 'Spine', spine03: 'Spine', spine02: 'Spine1', spine01: 'Spine2',
    neck01: 'Neck', neck02: 'Neck', neck03: 'Neck', head: 'Head',
  };
  if (fixed[base]) return fixed[base];
  if (base === 'pelvis') return 'Hips';
  if (base === 'breast') return 'Spine2';
  if (side) {
    if (base === 'clavicle' || base === 'shoulder01') return side + 'Shoulder';
    if (/^upperarm0[12]$/.test(base)) return side + 'Arm';
    if (/^lowerarm0[12]$/.test(base)) return side + 'ForeArm';
    if (base === 'wrist' || /^metacarpal\d$/.test(base)) return side + 'Hand';
    let f = /^finger(\d)-(\d)$/.exec(base);
    if (f) return `${side}Hand${['', 'Thumb', 'Index', 'Middle', 'Ring', 'Pinky'][+f[1]]}${f[2]}`;
    if (/^upperleg0[12]$/.test(base)) return side + 'UpLeg';
    if (/^lowerleg0[12]$/.test(base)) return side + 'Leg';
    if (base === 'foot') return side + 'Foot';
    if (/^toe\d-\d$/.test(base)) return side + 'ToeBase';
  }
  // face rig: eyes, jaw, tongue, lips, lids, levators, temporalis ...
  if (/^(jaw|eye|tongue\d+|oris\d+|levator\d+|special\d+|orbicularis\d+|temporalis\d+|oculi\d+|risorius\d+)$/.test(base)) return 'Head';
  throw new Error('unmapped MakeHuman bone ' + mh);
}

// ---------------------------------------------------------------------------------------------
// 3. Build
// ---------------------------------------------------------------------------------------------
class Packer {
  constructor() { this.parts = []; this.size = 0; }
  push(typed, align = 4) {
    const pad = (align - (this.size % align)) % align;
    if (pad) { this.parts.push(Buffer.alloc(pad)); this.size += pad; }
    const off = this.size;
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    this.parts.push(buf); this.size += buf.length;
    return [off, typed.length];
  }
  concat() { return Buffer.concat(this.parts); }
}

function readTarget(rel) {
  const out = new Map();
  for (const line of rd(rel).split('\n')) {
    if (!line || line[0] === '#') continue;
    const p = line.split(/\s+/);
    out.set(+p[0], [+p[1], +p[2], +p[3]]);
  }
  return out;
}

export async function buildBody() {
  await fetchSources();
  const obj = parseObj(rd('3dobjs/base.obj'));
  const skel = JSON.parse(rd('rigs/default.mhskel'));
  const mhw = JSON.parse(rd('rigs/default_weights.mhw')).weights;
  const bones = skeletonSpec();

  // ---- compact vertex set: body vertices first, then helper vertices that skeleton joints are measured from
  const needJoints = new Set();
  for (const b of bones) for (const k of ['c', 'x', 'y', 'z']) for (const j of b.spec[k] || []) needJoints.add(Array.isArray(j) ? j[0] : j);
  for (const j of ['eye.L____head', 'eye.R____head', 'eye.L____tail', 'eye.R____tail']) needJoints.add(j);
  for (const j of needJoints) if (!skel.joints[j]) throw new Error('missing MH joint ' + j);
  const jointNames = [...needJoints].sort();
  const extra = [...new Set(jointNames.flatMap((j) => skel.joints[j]))].filter((i) => i >= N_BODY).sort((a, b) => a - b);
  const compact = new Map(extra.map((o, k) => [o, N_BODY + k]));
  const nCompact = N_BODY + extra.length;
  const cidx = (o) => (o < N_BODY ? o : compact.get(o));
  const basePos = new Float32Array(nCompact * 3);
  for (let i = 0; i < N_BODY; i++) for (let k = 0; k < 3; k++) basePos[i * 3 + k] = obj.v[i * 3 + k];
  for (const [o, c] of compact) for (let k = 0; k < 3; k++) basePos[c * 3 + k] = obj.v[o * 3 + k];

  // ---- render topology: one render vertex per (position, uv) pair
  const key = new Map(), posIndex = [], uv = [], tris = [];
  const rv = (v, t) => {
    const k = v * 100000 + t;
    let r = key.get(k);
    if (r === undefined) { r = posIndex.length; key.set(k, r); posIndex.push(v); uv.push(obj.vt[t * 2], obj.vt[t * 2 + 1]); }
    return r;
  };
  for (const f of obj.faces) {
    if (f.length !== 4) throw new Error('expected quads in body group');
    const [a, b, c, d] = f.map(([v, t]) => rv(v, t));
    tris.push(a, b, c, a, c, d);
  }

  // ---- skin weights, collapsed onto the Mixamo bones (max 4 influences)
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));
  const acc = Array.from({ length: N_BODY }, () => new Map());
  for (const [mh, list] of Object.entries(mhw)) {
    const mb = boneIndex.get(mixamoOf(mh));
    if (mb === undefined) throw new Error('no Mixamo bone for ' + mh);
    for (const [v, w] of list) if (v < N_BODY) acc[v].set(mb, (acc[v].get(mb) || 0) + w);
  }
  const skinIndex = new Uint8Array(N_BODY * 4), skinWeight = new Uint16Array(N_BODY * 4);
  let unweighted = 0;
  for (let v = 0; v < N_BODY; v++) {
    const top = [...acc[v]].filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0);
    if (!(sum > 0)) { unweighted++; top.push([0, 1]); }
    const norm = sum > 0 ? sum : 1;
    top.forEach(([b, w], k) => { skinIndex[v * 4 + k] = b; skinWeight[v * 4 + k] = Math.round((w / norm) * 65535); });
  }
  if (unweighted) console.warn(`warning: ${unweighted} body vertices without weights (bound to Hips)`);

  // ---- targets: quantise, merge ethnicity, de-duplicate identical deltas
  const unique = new Map(); // content hash -> index
  const blobs = []; // {gap, dx, dy, dz}
  const names = {};
  const addTarget = (name, entries /* Map orig vertex -> [x,y,z] in dm (may be float) */) => {
    const rows = [];
    for (const [o, d] of entries) {
      const c = cidx(o);
      if (c === undefined) continue;
      const q = d.map((x) => Math.round(x * DM / TARGET_UNIT));
      if (q[0] || q[1] || q[2]) rows.push([c, ...q]);
    }
    if (!rows.length) return;
    rows.sort((a, b) => a[0] - b[0]);
    const k = rows.map((r) => r.join(',')).join(';');
    let id = unique.get(k);
    if (id === undefined) {
      id = blobs.length; unique.set(k, id);
      const n = rows.length, gap = new Uint16Array(n), dx = new Int16Array(n), dy = new Int16Array(n), dz = new Int16Array(n);
      let prev = -1;
      rows.forEach((r, i) => { gap[i] = r[0] - prev; prev = r[0]; dx[i] = r[1]; dy[i] = r[2]; dz[i] = r[3]; });
      blobs.push({ gap, dx, dy, dz });
    }
    names[name] = id;
  };
  // Ethnicity is not exposed: average the three races (MakeHuman's default 1/3 each) per gender and age.
  for (const g of GENDERS) for (const a of AGES) {
    const sum = new Map();
    for (const r of RACES) for (const [i, d] of readTarget(`targets/macrodetails/${r}-${g}-${a}.target`)) {
      const s = sum.get(i) || [0, 0, 0];
      sum.set(i, [s[0] + d[0] / 3, s[1] + d[1] / 3, s[2] + d[2] / 3]);
    }
    addTarget(`eth-${g}-${a}`, sum);
  }
  for (const g of GENDERS) for (const a of AGES) for (const m of MUSCLES) for (const w of WEIGHTS) {
    addTarget(`uni-${g}-${a}-${m}-${w}`, readTarget(`targets/macrodetails/universal-${g}-${a}-${m}-${w}.target`));
    for (const h of ['minheight', 'maxheight']) addTarget(`hgt-${g}-${a}-${m}-${w}-${h}`, readTarget(`targets/macrodetails/height/${g}-${a}-${m}-${w}-${h}.target`));
    for (const p of ['idealproportions', 'uncommonproportions']) addTarget(`prp-${g}-${a}-${m}-${w}-${p}`, readTarget(`targets/macrodetails/proportions/${g}-${a}-${m}-${w}-${p}.target`));
  }
  for (const m of MEASURES) for (const s of ['decr', 'incr']) addTarget(`msr-${m}-${s}`, readTarget(`targets/measure/measure-${m}-${s}.target`));

  // ---- pack
  const blob = new Packer();
  const sections = {};
  sections.basePos = blob.push(basePos);
  sections.posIndex = blob.push(Uint16Array.from(posIndex), 2);
  sections.uv = blob.push(Float32Array.from(uv));
  sections.index = blob.push(Uint16Array.from(tris), 2);
  sections.skinIndex = blob.push(skinIndex, 1);
  sections.skinWeight = blob.push(skinWeight, 2);
  const targetOffsets = blobs.map((t) => {
    const gap = blob.push(t.gap, 2), dx = blob.push(t.dx, 2), dy = blob.push(t.dy, 2), dz = blob.push(t.dz, 2);
    return [gap[0], gap[1], dx[0], dy[0], dz[0]];
  });
  const bin = zlib.deflateSync(blob.concat(), { level: 9 });

  const json = {
    version: 1,
    source: { repo: 'https://github.com/makehumancommunity/makehuman', commit: MH_COMMIT, license: 'CC0-1.0' },
    unit: 'metre',
    targetUnit: TARGET_UNIT,
    counts: { compact: nCompact, body: N_BODY, render: posIndex.length, tris: tris.length / 3 },
    sections,
    bones: bones.map((b) => ({ name: b.name, parent: b.parent === null ? -1 : boneIndex.get(b.parent), pos: b.spec })),
    // the spine chain is placed on a straight line (in z) from Hips to Head so twists pivot about a plumb axis
    straighten: { from: 'Hips', to: 'Head', bones: ['Spine', 'Spine1', 'Spine2', 'Neck'] },
    joints: Object.fromEntries(jointNames.map((j) => [j, skel.joints[j].map(cidx)])),
    targets: names,
    targetData: targetOffsets,
  };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'body.json'), JSON.stringify(json));
  fs.writeFileSync(path.join(OUT, 'body.bin'), bin);
  return { json, binBytes: bin.length, rawBytes: blob.size, uniqueTargets: blobs.length, namedTargets: Object.keys(names).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--fetch')) await fetchSources();
  else {
    const t0 = Date.now();
    const r = await buildBody();
    const jsonBytes = fs.statSync(path.join(OUT, 'body.json')).size;
    console.log(`body.json ${jsonBytes} B, body.bin ${r.binBytes} B (raw ${r.rawBytes}), ${r.uniqueTargets} unique targets for ${r.namedTargets} names, ${Date.now() - t0} ms`);
  }
}
