// Hair and clothing generator for the self coach (phase 5). Everything is generated in code from the CC0 base mesh:
// no third-party assets.
//
// Clothing: offset shells of fixed body-vertex regions (4-5 mm along the smooth normals, tapering to 1 mm at hems). The
// regions are chosen once per asset set on the unmorphed base positions, so topology never depends on the sliders. A
// garment is a SkinnedMesh with the body's own skin weights; buildBody binds it to the body's skeleton before the T-pose.
// Hair: one rigid Mesh in Head-local space (a child of the Head bone, like the eyes). It is not a SkinnedMesh, so the
// Rig (which only collects SkinnedMesh) ignores it for ground contact.
import * as THREE from 'three';
import { CAP_HAIR_STYLES } from './preset-catalog.js';

const MM = 0.001;
const HEM_OFFSET = 1 * MM; // garment offset at a hem
const HEM_RINGS = 2; // rings over which the offset rises from the hem value to the full value

// ---- shared (cached) GPU resources -----------------------------------------------------------------------------------------
// The live creator preview rebuilds the avatar about every 80 ms; a rebuild must not allocate fresh materials / geometries
// that never change. Shared resources live for the whole session. src/scene/dispose.js frees the geometry and materials of a
// replaced avatar, which would free a shared resource that the next avatar (and the one still on screen) uses. markShared()
// makes dispose() a no-op on that one instance (and flags userData.shared), so disposeObject stays unchanged and never
// double-frees: the cached resource is simply never released (a few small objects per session).
export function markShared(res) {
  res.userData = res.userData || {};
  res.userData.shared = true;
  res.dispose = () => {};
  return res;
}
const POOL_MAX = 32; // colours come from the catalogue (a handful); a stored arbitrary hex must not grow the pool unbounded
const materialPool = new Map();
function pooledMaterial(key, make) {
  let m = materialPool.get(key);
  if (!m) {
    if (materialPool.size >= POOL_MAX) materialPool.clear(); // old entries stay valid for avatars that still hold them
    m = markShared(make());
    materialPool.set(key, m);
  }
  return m;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function piecewise(knots, x) { // knots: [[x, y], ...] ascending
  if (x <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    if (x <= knots[i][0]) { const [x0, y0] = knots[i - 1], [x1, y1] = knots[i]; return lerp(y0, y1, (x - x0) / (x1 - x0)); }
  }
  return knots[knots.length - 1][1];
}

// ---- shared topology helpers -----------------------------------------------------------------------------------------
/** Per-asset-set cache: dominant bone per position, joint centroids of the base mesh, shell topologies. */
function cacheOf(assets) {
  if (assets._presetMasks) return assets._presetMasks;
  const n = assets.meta.counts.body;
  const bi = {};
  assets.meta.bones.forEach((b, i) => { bi[b.name] = i; });
  const dom = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = assets.skinWeight[v * 4 + k]; if (w > bw) { bw = w; best = assets.skinIndex[v * 4 + k]; } }
    dom[v] = best;
  }
  const P = assets.basePos;
  const J = (name) => {
    const l = assets.meta.joints[name];
    let x = 0, y = 0, z = 0;
    for (const i of l) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; }
    return new THREE.Vector3(x / l.length, y / l.length, z / l.length);
  };
  assets._presetMasks = { n, bi, dom, J, shells: new Map(), hair: new Map(), acc: new Map() };
  return assets._presetMasks;
}

/** Test accessor: the cached shell topology of a garment kind (see GARMENT_OFFSET); same object on every call. */
export function presetShell(assets, kind) { return garmentShell(assets, kind); }
/** Test accessor: the cached hair topology of a style ('buzz' | 'short' | 'bob' | 'topknot'); same object on every call. */
export function presetHairTopology(assets, style) { return hairTopology(assets, style); }


/**
 * Removes the boundary vertices selected by `pick(positionId)` and re-triangulates the hole as a fan, so the cut runs straight
 * past them. Used for the vertices of the cleft at the back of the pelvis: the body mesh folds 1.4 cm deep there over a few
 * mm, so a cut through that vertex is a V no relaxation can flatten. Decided on base-mesh ids, so independent of the params.
 */
function dropCleftVertices(tris, pick) {
  const edgeCount = () => {
    const count = new Map();
    for (let t = 0; t < tris.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = tris[t + k], b = tris[t + (k + 1) % 3], key = a < b ? a * 65536 + b : b * 65536 + a;
        count.set(key, (count.get(key) || 0) + 1);
      }
    }
    return count;
  };
  const cands = new Map(); // vertex -> priority; the outer ones go first so each fan is still a simple path
  for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { const w = pick(tris[t + k]); if (w) cands.set(tris[t + k], w); }
  for (const [c] of [...cands].sort((x, y) => y[1] - x[1] || x[0] - y[0])) {
    const count = edgeCount(), isBoundary = (a, b) => count.get(a < b ? a * 65536 + b : b * 65536 + a) === 1;
    const link = new Map(), fanIdx = [];
    for (let t = 0; t < tris.length; t += 3) {
      const k = [0, 1, 2].find((j) => tris[t + j] === c);
      if (k === undefined) continue;
      fanIdx.push(t);
      link.set(tris[t + (k + 1) % 3], tris[t + (k + 2) % 3]);
    }
    const ends = [...link.keys()].filter((p) => ![...link.values()].includes(p));
    if (ends.length !== 1 || !fanIdx.length) continue; // interior vertex (link is a cycle) or not a simple fan
    const path = [ends[0]];
    while (link.has(path[path.length - 1])) path.push(link.get(path[path.length - 1]));
    if (path.length !== fanIdx.length + 1 || !isBoundary(c, path[0]) || !isBoundary(c, path[path.length - 1])) continue;
    const fill = [];
    for (let k = 1; k + 1 < path.length; k++) fill.push(path[0], path[k], path[k + 1]);
    const drop = new Set(fanIdx);
    const kept = [];
    for (let t = 0; t < tris.length; t += 3) if (!drop.has(t)) kept.push(tris[t], tris[t + 1], tris[t + 2]);
    tris.length = 0;
    tris.push(...kept, ...fill);
  }
}

/** Triangles (position ids) whose three positions are all in `mask`; returns compact vertex list + index + boundary + rings. */
function makeShell(assets, mask, taperSource, triOk, dropBoundary) {
  const { posIndex, index } = assets;
  const ids = [], map = new Map();
  const tris = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = posIndex[index[t]], b = posIndex[index[t + 1]], c = posIndex[index[t + 2]];
    if (mask[a] && mask[b] && mask[c] && a !== b && b !== c && a !== c && (!triOk || triOk(a, b, c))) tris.push(a, b, c);
  }
  if (dropBoundary) dropCleftVertices(tris, dropBoundary);
  const used = new Uint8Array(mask.length);
  for (const p of tris) used[p] = 1;
  for (let p = 0; p < used.length; p++) if (used[p]) { map.set(p, ids.length); ids.push(p); }
  const V = ids.length;
  const idx = new Uint16Array(tris.length);
  for (let i = 0; i < tris.length; i++) idx[i] = map.get(tris[i]);
  // edges: key -> [count, from, to] (from -> to as seen in the one face that owns a boundary edge)
  const edges = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + (k + 1) % 3];
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      const e = edges.get(key);
      if (e) e[0]++; else edges.set(key, [1, a, b]);
    }
  }
  const boundary = [];
  for (const e of edges.values()) if (e[0] === 1) boundary.push([e[1], e[2]]);
  const adj = Array.from({ length: V }, () => []);
  for (const e of edges.values()) { adj[e[1]].push(e[2]); adj[e[2]].push(e[1]); }
  // ring distance from the (selected) hem vertices
  const ringsFrom = (isSource) => {
    const ring = new Uint8Array(V).fill(255);
    let frontier = [];
    for (const [a, b] of boundary) for (const v of [a, b]) if (ring[v] === 255 && isSource(v, ids[v])) { ring[v] = 0; frontier.push(v); }
    for (let r = 1; frontier.length && r <= HEM_RINGS; r++) {
      const next = [];
      for (const v of frontier) for (const u of adj[v]) if (ring[u] === 255) { ring[u] = r; next.push(u); }
      frontier = next;
    }
    return ring;
  };
  // ring: distance from the hem vertices (drives the offset taper); allRing: distance from any cut vertex (drives relaxation)
  const ring = ringsFrom(taperSource || (() => true));
  const allRing = taperSource ? ringsFrom(() => true) : ring;
  return { ids: Uint16Array.from(ids), index: idx, boundary, ring, allRing, adj };
}

// ---- boundary relaxation -------------------------------------------------------------------------------------------------
// The regions are chosen vertex by vertex, so the raw cut follows the mesh edges and zig-zags by up to a cell (1-2 cm).
// Relaxation fixes that without touching the topology: a Taubin (lambda | mu) smoothing of the boundary loops, restricted
// to each vertex's tangent plane, so the offset along the normal (and hence the 0.5-8 mm skin clearance) is untouched.
// Boundary vertices average with their two loop neighbours only (they slide along the cut); the first rings inward follow
// with their full neighbourhood and a smaller weight, which keeps the triangles next to the cut from folding.
const RELAX_WEIGHT = [1, 0.6, 0.3]; // by ring (0 = on the cut)
const RELAX_PAIRS = 8;
const TAUBIN = [0.5, -0.53];

function relaxPlan(shell, allCuts) {
  const V = shell.ids.length, loop = Array.from({ length: V }, () => []);
  for (const [a, b] of shell.boundary) { loop[a].push(b); loop[b].push(a); }
  const verts = [], weight = [], nbr = [];
  const rings = allCuts ? shell.allRing : shell.ring;
  for (let i = 0; i < V; i++) {
    const r = rings[i];
    if (r >= RELAX_WEIGHT.length) continue;
    const list = r === 0 ? loop[i] : shell.adj[i];
    if (!list.length) continue;
    verts.push(i); weight.push(RELAX_WEIGHT[r]); nbr.push(Uint16Array.from(list));
  }
  return { verts: Uint16Array.from(verts), weight: Float32Array.from(weight), nbr };
}

function relaxBoundary(plan, position, normal) {
  const { verts, weight, nbr } = plan, M = verts.length;
  const out = new Float32Array(M * 3);
  for (let pair = 0; pair < RELAX_PAIRS; pair++) {
    for (const lam of TAUBIN) {
      for (let m = 0; m < M; m++) {
        const i = verts[m], list = nbr[m];
        let ax = 0, ay = 0, az = 0;
        for (let k = 0; k < list.length; k++) { const j = list[k] * 3; ax += position[j]; ay += position[j + 1]; az += position[j + 2]; }
        const inv = 1 / list.length, i3 = i * 3;
        let dx = ax * inv - position[i3], dy = ay * inv - position[i3 + 1], dz = az * inv - position[i3 + 2];
        const dn = dx * normal[i3] + dy * normal[i3 + 1] + dz * normal[i3 + 2]; // keep only the tangential part
        dx -= dn * normal[i3]; dy -= dn * normal[i3 + 1]; dz -= dn * normal[i3 + 2];
        const s = lam * weight[m];
        out[m * 3] = dx * s; out[m * 3 + 1] = dy * s; out[m * 3 + 2] = dz * s;
      }
      for (let m = 0; m < M; m++) { const i3 = verts[m] * 3; position[i3] += out[m * 3]; position[i3 + 1] += out[m * 3 + 1]; position[i3 + 2] += out[m * 3 + 2]; }
    }
  }
}

// ---- clothing ----------------------------------------------------------------------------------------------------------
// All clothing constants below are in metres, in the unmorphed base-mesh frame (y up; the base mesh is the MakeHuman CC0
// default). They were tuned by eye on the base mesh and are pinned by the mask-size and seam tests in tests/presets.test.js,
// so a drift fails loudly.
const NECK_AXIS_Z = 0.007; // z of the neck's vertical axis (x = 0): the centre of the neckline circle

// Lower hem of the tops: a horizontal plane, 10 cm below the waistband of the bottoms (WAIST_Y), so the hem is always hidden
// under the bottom and the waistband is the only visible seam (the waist-seam test requires >= 10 mm of clearance).
const TOP_HEM_Y = 0.0;
// Width of the pelvis centre-line (|x| < 7 mm, about half a mesh cell) inside which the vertices of the cleft count as a
// fold and are dropped from the cut (dropCleftVertices); the vertical window is the hem / waist band given by the caller.
const CLEFT_HALF_WIDTH = 0.007;
function isCleft(C, assets, p, yLo, yHi) { // the centre-line vertices of the pelvis, at the lower hem of a top or the waist of a bottom
  const b = C.dom[p], y = assets.basePos[p * 3 + 1], x = Math.abs(assets.basePos[p * 3]);
  const pelvis = b === C.bi.Hips || b === C.bi.Spine || b === C.bi.LeftUpLeg || b === C.bi.RightUpLeg;
  return x < CLEFT_HALF_WIDTH && pelvis && y > yLo && y < yHi ? 1 + x : 0;
}

// Neckline (top mask). Within NECK_RADIUS of the neck axis (the collar region, 12.5 cm) vertices above `limit` are cut away:
//   NECK_BASE_Y 0.582: base height of the crew cut (just above the shoulder line at the nape / trapezius);
//   NECK_SCOOP 0.05: the front is lowered by up to 5 cm (a scoop), blended in over the radius 0.125 -> 0.04 (NECK_SCOOP_R*);
//   NECK_BACK_DROP 0.012: the back sits 1.2 cm lower than the base, a shallow crew that is still above the shoulder blades.
const NECK_RADIUS = 0.125, NECK_BASE_Y = 0.582, NECK_SCOOP = 0.05, NECK_SCOOP_R0 = 0.125, NECK_SCOOP_R1 = 0.04, NECK_BACK_DROP = 0.012;
// Sleeve length of the tee: the sleeve ends at 40 % of the upper-arm length (shoulder joint -> elbow joint), i.e. a short sleeve
// that stops well above the elbow.
const SLEEVE_T = 0.4;
// The long sleeve covers the whole upper arm and ends at 92 % of the forearm, just short of the wrist.
const LONG_SLEEVE_T = 0.92;

/** sleeves: false (tank) | 'short' (tee) | 'long' */
function topMask(assets, sleeves) {
  const C = cacheOf(assets), { bi, dom, n } = C, P = assets.basePos;
  const torso = new Set(['Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder']);
  const mask = new Uint8Array(n);
  const armAxis = {};
  for (const [S, s] of [['Left', 'L'], ['Right', 'R']]) {
    const a = C.J(`upperarm01.${s}____head`), e = C.J(`lowerarm01.${s}____head`);
    const len = a.distanceTo(e);
    armAxis[bi[S + 'Arm']] = { a, u: e.clone().sub(a).normalize(), len, max: sleeves === 'long' ? Infinity : SLEEVE_T };
    if (sleeves === 'long') {
      const w = C.J(`wrist.${s}____head`);
      armAxis[bi[S + 'ForeArm']] = { a: e, u: w.clone().sub(e).normalize(), len: e.distanceTo(w), max: LONG_SLEEVE_T };
    }
  }
  for (let v = 0; v < n; v++) {
    const name = assets.meta.bones[dom[v]].name;
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    let inside = false;
    if (torso.has(name)) inside = true;
    else if (name === 'Hips' || name === 'LeftUpLeg' || name === 'RightUpLeg') inside = y > TOP_HEM_Y;
    else if (sleeves && armAxis[dom[v]]) {
      const A = armAxis[dom[v]];
      const t = ((x - A.a.x) * A.u.x + (y - A.a.y) * A.u.y + (z - A.a.z) * A.u.z) / A.len;
      inside = t <= A.max;
    }
    if (inside) { // neckline: a scoop at the front, a shallow crew at the back
      const dz = z - NECK_AXIS_Z, r = Math.hypot(x, dz);
      if (r < NECK_RADIUS) {
        const front = Math.max(0, dz / (r || 1));
        const limit = NECK_BASE_Y - NECK_SCOOP * front * smooth(NECK_SCOOP_R0, NECK_SCOOP_R1, r) - NECK_BACK_DROP * (1 - front);
        if (y > limit) inside = false;
      }
    }
    mask[v] = inside ? 1 : 0;
  }
  return mask;
}

// Waistband of the bottoms: a horizontal plane in the base-mesh frame (the bone boundary between Hips and Spine is ragged and
// not level). The tops reach below it (TOP_HEM_Y), so the waistband always lies over the top. 0.1 was tuned by eye to sit at the
// waist; the 10 cm to TOP_HEM_Y is what keeps the top hem hidden (pinned by the waist-seam test).
const WAIST_Y = 0.1;

function bottomMask(assets, legCut) { // legCut(thighLen, calfLen): cut distance in metres along the hip -> knee -> ankle axis
  const C = cacheOf(assets), { bi, dom, n } = C, P = assets.basePos;
  const mask = new Uint8Array(n);
  const sides = {};
  for (const [S, s] of [['Left', 'L'], ['Right', 'R']]) {
    const hip = C.J(`upperleg01.${s}____head`), knee = C.J(`lowerleg01.${s}____head`), foot = C.J(`foot.${s}____head`);
    const L1 = hip.distanceTo(knee), L2 = knee.distanceTo(foot);
    sides[bi[S + 'UpLeg']] = { kind: 'up', hip, u: knee.clone().sub(hip).normalize(), L1, L2 };
    sides[bi[S + 'Leg']] = { kind: 'lo', knee, u: foot.clone().sub(knee).normalize(), L1, L2 };
  }
  const hips = bi.Hips, spine = bi.Spine;
  for (let v = 0; v < n; v++) {
    const b = dom[v];
    if (b === hips || b === spine) { mask[v] = P[v * 3 + 1] <= WAIST_Y ? 1 : 0; continue; } // waistband on a plane
    const S = sides[b];
    if (!S) continue;
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const s = S.kind === 'up'
      ? (x - S.hip.x) * S.u.x + (y - S.hip.y) * S.u.y + (z - S.hip.z) * S.u.z
      : S.L1 + (x - S.knee.x) * S.u.x + (y - S.knee.y) * S.u.y + (z - S.knee.z) * S.u.z;
    if (s <= legCut(S.L1, S.L2)) mask[v] = 1;
  }
  return mask;
}

const TOP_SLEEVES = { tank: false, tee: 'short', longsleeve: 'long' };
// cut distance along the hip -> knee -> ankle axis, from (thigh length, calf length)
const LEG_CUTS = {
  shorts: (L1) => 0.55 * L1,
  'bike-shorts': (L1) => 0.8 * L1,
  leggings: (L1, L2) => L1 + 0.5 * L2,
  joggers: (L1, L2) => L1 + 0.93 * L2,
};

/** kind: a key of TOP_SLEEVES or LEG_CUTS */
function garmentShell(assets, kind) {
  const C = cacheOf(assets);
  let s = C.shells.get(kind);
  if (s) return s;
  const waistband = kind in LEG_CUTS;
  const mask = waistband ? bottomMask(assets, LEG_CUTS[kind]) : topMask(assets, TOP_SLEEVES[kind]);
  // The waist cut of the bottoms (where the Hips bone meets the spine) is a waistband: it keeps the full offset, so it sits
  // proud of the top and is the one visible seam. Only the leg hems taper.
  s = makeShell(assets, mask, waistband ? (i, v) => C.dom[v] !== C.bi.Hips && C.dom[v] !== C.bi.Spine : undefined, null,
    waistband ? (p) => isCleft(C, assets, p, WAIST_Y - 0.04, WAIST_Y + 0.01) : (p) => isCleft(C, assets, p, -1, TOP_HEM_Y + 0.03));
  // per-vertex skin weights (normalised per position, like getRenderSkin)
  const V = s.ids.length;
  const si = new Uint16Array(V * 4), sw = new Float32Array(V * 4);
  for (let i = 0; i < V; i++) {
    const v = s.ids[i];
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += assets.skinWeight[v * 4 + k];
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = assets.skinIndex[v * 4 + k]; sw[i * 4 + k] = sum > 0 ? assets.skinWeight[v * 4 + k] / sum : 0; }
  }
  s.skinIndex = si; s.skinWeight = sw;
  s.relax = relaxPlan(s, true);
  C.shells.set(kind, s);
  return s;
}

const OUTFIT_KINDS = {
  'tank-shorts': { top: 'tank', bottom: 'shorts' },
  'tee-leggings': { top: 'tee', bottom: 'leggings' },
  'longsleeve-joggers': { top: 'longsleeve', bottom: 'joggers' },
  'tank-bike-shorts': { top: 'tank', bottom: 'bike-shorts' },
  'tee-joggers': { top: 'tee', bottom: 'joggers' },
};
const GARMENT_OFFSET = {
  tank: 4 * MM, tee: 4 * MM, longsleeve: 4 * MM, shorts: 5 * MM, 'bike-shorts': 4.5 * MM, leggings: 4.5 * MM, joggers: 6 * MM,
};

function makeGarment(assets, pos, nrm, kind, color, name) {
  const shell = garmentShell(assets, kind);
  const V = shell.ids.length, full = GARMENT_OFFSET[kind];
  const position = new Float32Array(V * 3), normal = new Float32Array(V * 3);
  for (let i = 0; i < V; i++) {
    const v = shell.ids[i] * 3;
    const off = lerp(HEM_OFFSET, full, Math.min(1, shell.ring[i] / HEM_RINGS));
    for (let k = 0; k < 3; k++) { normal[i * 3 + k] = nrm[v + k]; position[i * 3 + k] = pos[v + k] + nrm[v + k] * off; }
  }
  relaxBoundary(shell.relax, position, normal);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(shell.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(shell.skinWeight, 4));
  g.setIndex(new THREE.BufferAttribute(shell.index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const material = pooledMaterial(`garment:${color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: 0.75, metalness: 0, envMapIntensity: 0.5,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.userData.srcPositions = shell.ids; // body position id of each garment vertex
  return mesh;
}

/**
 * @returns {THREE.SkinnedMesh[]} [SelfTop, SelfBottom], not yet bound (buildBody binds them to the body skeleton)
 */
export function buildGarments(assets, pos, nrm, outfit) {
  const k = OUTFIT_KINDS[outfit.style] || OUTFIT_KINDS['tank-shorts'];
  return [
    makeGarment(assets, pos, nrm, k.top, outfit.top, 'SelfTop'),
    makeGarment(assets, pos, nrm, k.bottom, outfit.bottom, 'SelfBottom'),
  ];
}

// ---- accessories -----------------------------------------------------------------------------------------------------------
// Headband, cap and sweatbands: rigid meshes in bone-local space (like the hair), so the Rig never counts them for ground
// contact. Each vertex is defined by a ray cast once on the unmorphed base mesh (triangle + barycentric weights); on a
// morphed body the same surface point is re-evaluated and pushed out along the skin normal. So they fit every body variant
// and their topology never depends on the sliders.

/** Farthest hit of the ray o + d*t (t > 0) on `tris`: [a, b, c, wa, wb, wc, y] or null. */
function raycast(P, tris, o, d) {
  let best = -1, hit = null;
  const [dx, dy, dz] = d;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
    const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = o[0] - P[a], sy = o[1] - P[a + 1], sz = o[2] - P[a + 2];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (dist > best) { best = dist; hit = [tris[t], tris[t + 1], tris[t + 2], 1 - u - v, u, v, o[1] + dy * dist]; }
  }
  return hit;
}

function trianglesOf(assets, boneNames) {
  const C = cacheOf(assets), { posIndex, index } = assets;
  const ok = new Set(boneNames.map((n) => C.bi[n]));
  const out = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = posIndex[index[t]], b = posIndex[index[t + 1]], c = posIndex[index[t + 2]];
    if (ok.has(C.dom[a]) && ok.has(C.dom[b]) && ok.has(C.dom[c])) out.push(a, b, c);
  }
  return out;
}

/** Morphed surface point of a hit, plus its interpolated unit normal. */
function surfacePoint(hit, pos, nrm) {
  const [a, b, c, wa, wb, wc] = hit;
  const mix = (arr, k) => arr[a * 3 + k] * wa + arr[b * 3 + k] * wb + arr[c * 3 + k] * wc;
  const p = [mix(pos, 0), mix(pos, 1), mix(pos, 2)], n = [mix(nrm, 0), mix(nrm, 1), mix(nrm, 2)];
  const l = Math.hypot(...n) || 1;
  return { p, n: n.map((x) => x / l) };
}

function gridIndex(tris, base, cols, rows) { // closed in azimuth (cols wraps), open in rows
  for (let r = 0; r + 1 < rows; r++) {
    for (let i = 0; i < cols; i++) {
      const a = base + r * cols + i, b = base + r * cols + ((i + 1) % cols), c = a + cols, d = b + cols;
      tris.push(a, b, c, b, d, c);
    }
  }
}

const HEAD_SEG = 40; // azimuth samples around the head
const HEAD_CENTRE_Y = 0.74; // the head rays start on the skull axis at this base-mesh height
// lower edge of the headband / cap, base-mesh height by |azimuth| (0 = forehead); both stay above the ears (y <= 0.735)
const BAND_LINE = [[0, 0.793], [0.7, 0.786], [1.2, 0.768], [1.66, 0.753], [2.3, 0.728], [Math.PI, 0.714]];
const CAP_LINE = [[0, 0.806], [0.7, 0.799], [1.2, 0.772], [1.66, 0.755], [2.3, 0.742], [Math.PI, 0.736]];
const BAND_ROWS = [[0, 0], [0.008, 1.5], [0.019, 1.5], [0.027, 0]]; // [height above the line, extra offset mm]
const CAP_ROWS = 10;
// The brim is flipped up (cycling-cap style): a flat peak reaches 4 cm into the mat in face-down exercises.
const BRIM_AZIMUTH = 0.95, BRIM_LENGTH = 0.042, BRIM_FORWARD = 0.35, BRIM_UP = 0.85, BRIM_ROWS = 3;

/** Head rays of an accessory ('headband' | 'cap'), cached per asset set: rows of HEAD_SEG hits. */
function headRays(assets, kind) {
  const C = cacheOf(assets);
  let r = C.acc.get(kind);
  if (r) return r;
  const P = assets.basePos, tris = trianglesOf(assets, ['Head']), cz = skullAxisZ(assets);
  const o = [0, HEAD_CENTRE_Y, cz];
  const cast = (az, el) => raycast(P, tris, o, [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]);
  const elevationAt = (az, y) => { // the hit height rises with the elevation: bisection
    let lo = -0.6, hi = 1.45;
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2, h = cast(az, mid); if (h && h[6] < y) lo = mid; else hi = mid; }
    return hi;
  };
  const azimuths = Array.from({ length: HEAD_SEG }, (_, i) => (i / HEAD_SEG) * Math.PI * 2 - Math.PI);
  const rows = [];
  if (kind === 'headband') {
    for (const [dy] of BAND_ROWS) rows.push(azimuths.map((az) => cast(az, elevationAt(az, piecewise(BAND_LINE, Math.abs(az)) + dy))));
  } else {
    const rim = azimuths.map((az) => elevationAt(az, piecewise(CAP_LINE, Math.abs(az))));
    for (let j = 0; j < CAP_ROWS; j++) {
      const f = j / CAP_ROWS;
      rows.push(azimuths.map((az, i) => cast(az, lerp(rim[i], Math.PI / 2, f))));
    }
    rows.apex = cast(0, Math.PI / 2);
  }
  r = { rows, azimuths };
  C.acc.set(kind, r);
  return r;
}

function accessoryMesh(name, position, tris, color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(position), 3));
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from(tris), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const material = pooledMaterial(`acc:${color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: 0.82, metalness: 0, envMapIntensity: 0.5, side: THREE.DoubleSide,
  }));
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.userData.noContact = true;
  return mesh;
}

/** Offset of the hair shell of `style` at a normal height ny (0 without hair). */
function hairThickness(style, ny) {
  const t = THICKNESS[style];
  return t ? lerp(t[0], t[1], smooth(0.4, 0.95, ny)) : 0;
}

function headband(assets, pos, nrm, origin, hairStyle, color) {
  const { rows } = headRays(assets, 'headband');
  const position = [], tris = [];
  rows.forEach((row, j) => {
    for (const hit of row) {
      const { p, n } = surfacePoint(hit, pos, nrm);
      const off = (hairThickness(hairStyle, n[1]) + 2.5 + BAND_ROWS[j][1]) * MM;
      position.push(p[0] + n[0] * off - origin.x, p[1] + n[1] * off - origin.y, p[2] + n[2] * off - origin.z);
    }
  });
  gridIndex(tris, 0, HEAD_SEG, rows.length);
  return accessoryMesh('SelfHeadband', position, tris, color);
}

function cap(assets, pos, nrm, origin, hairStyle, color) {
  const { rows, azimuths } = headRays(assets, 'cap');
  const position = [], tris = [];
  const put = (hit) => {
    const { p, n } = surfacePoint(hit, pos, nrm);
    // 4.5 mm over the hair: the cap's flat facets sag between samples, and less than that lets the hair speckle through
    const off = (hairThickness(hairStyle, n[1]) + 4.5 + 2 * smooth(0.3, 0.9, n[1])) * MM;
    position.push(p[0] + n[0] * off - origin.x, p[1] + n[1] * off - origin.y, p[2] + n[2] * off - origin.z);
  };
  for (const row of rows) row.forEach(put);
  gridIndex(tris, 0, HEAD_SEG, rows.length);
  const apex = position.length / 3;
  put(rows.apex);
  const last = (rows.length - 1) * HEAD_SEG;
  for (let i = 0; i < HEAD_SEG; i++) tris.push(last + i, last + ((i + 1) % HEAD_SEG), apex);
  // brim: strips running up and forward from the front part of the rim, longest in the middle
  const front = azimuths.map((az, i) => i).filter((i) => Math.abs(azimuths[i]) <= BRIM_AZIMUTH);
  const base = position.length / 3;
  for (let j = 1; j <= BRIM_ROWS; j++) {
    const f = j / BRIM_ROWS;
    for (const i of front) {
      const az = azimuths[i], len = BRIM_LENGTH * Math.sqrt(Math.max(0, Math.cos((az / BRIM_AZIMUTH) * (Math.PI / 2))));
      position.push(position[i * 3] + Math.sin(az) * len * BRIM_FORWARD * f, position[i * 3 + 1] + len * BRIM_UP * f, position[i * 3 + 2] + len * BRIM_FORWARD * f);
    }
  }
  const M = front.length, at = (j, k) => (j === 0 ? front[k] : base + (j - 1) * M + k);
  for (let j = 0; j < BRIM_ROWS; j++) {
    for (let k = 0; k + 1 < M; k++) tris.push(at(j, k), at(j + 1, k), at(j, k + 1), at(j, k + 1), at(j + 1, k), at(j + 1, k + 1));
  }
  return accessoryMesh('SelfCap', position, tris, color);
}

const WRIST_SEG = 24;
const SWEATBAND_ROWS = [[0.8, 5], [0.825, 7], [0.905, 7], [0.93, 5]]; // [fraction elbow -> wrist, offset mm]; above the sleeve
const SWEATBAND_ROUND = 0.8; // each ring is at least this share of its widest radius: the wrist twists more than the band

function wristRays(assets, S, s) {
  const C = cacheOf(assets), key = `wrist:${S}`;
  let r = C.acc.get(key);
  if (r) return r;
  const tris = trianglesOf(assets, [`${S}ForeArm`, `${S}Hand`]);
  const e = C.J(`lowerarm01.${s}____head`), w = C.J(`wrist.${s}____head`);
  const u = w.clone().sub(e).normalize();
  const e1 = new THREE.Vector3(0, 0, 1).addScaledVector(u, -u.z).normalize(), e2 = new THREE.Vector3().crossVectors(u, e1);
  r = SWEATBAND_ROWS.map(([f]) => Array.from({ length: WRIST_SEG }, (_, i) => {
    const a = (i / WRIST_SEG) * Math.PI * 2;
    const d = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
    return raycast(assets.basePos, tris, e.clone().lerp(w, f).toArray(), d.toArray());
  }));
  C.acc.set(key, r);
  return r;
}

function sweatband(assets, pos, nrm, origin, S, s, color) {
  const rings = wristRays(assets, S, s);
  const position = [], tris = [];
  rings.forEach((ring, j) => {
    const pts = ring.map((hit) => new THREE.Vector3(...surfacePoint(hit, pos, nrm).p));
    const c = pts.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const rMax = Math.max(...pts.map((p) => p.distanceTo(c)));
    for (const p of pts) {
      const d = p.sub(c), len = d.length();
      d.setLength(Math.max(len, rMax * SWEATBAND_ROUND) + SWEATBAND_ROWS[j][1] * MM).add(c).sub(origin);
      position.push(d.x, d.y, d.z);
    }
  });
  gridIndex(tris, 0, WRIST_SEG, rings.length);
  return accessoryMesh('SelfSweatband', position, tris, color);
}

/**
 * @param {object} look normalizeLook() output
 * @param {Record<string, THREE.Vector3>} origins bind-pose world positions of the bones Head, LeftForeArm, RightForeArm
 * @returns {Array<{ bone: string, mesh: THREE.Mesh }>} meshes in bone-local space, to be added to the named bones
 */
export function buildAccessories(assets, pos, nrm, look, origins) {
  const out = [];
  const { head, wrists } = look.acc;
  if (head === 'headband') out.push({ bone: 'Head', mesh: headband(assets, pos, nrm, origins.Head, look.hair.style, look.outfit.top) });
  if (head === 'cap' && CAP_HAIR_STYLES.includes(look.hair.style)) {
    out.push({ bone: 'Head', mesh: cap(assets, pos, nrm, origins.Head, look.hair.style, look.outfit.bottom) });
  }
  if (wrists === 'sweatbands') {
    for (const [S, s] of [['Left', 'L'], ['Right', 'R']]) {
      out.push({ bone: `${S}ForeArm`, mesh: sweatband(assets, pos, nrm, origins[`${S}ForeArm`], S, s, look.outfit.top) });
    }
  }
  return out;
}

// ---- hair ----------------------------------------------------------------------------------------------------------------
// Hairline: base-mesh height as a function of |azimuth| around the head axis (0 = forehead, PI/2 = temple, ~1.7-1.85 = ear,
// PI = nape). The ears sit at y 0.707-0.735, azimuth 1.67-1.83, so the curve stays above 0.745 there; in front of the ear it
// dips to a short sideburn, behind the ear it runs down to the nape. The cut is exact: see clipToHairline.
const HAIRLINE = {
  buzz: [[0, 0.795], [0.7, 0.788], [1.2, 0.765], [1.4, 0.74], [1.55, 0.738], [1.66, 0.748], [1.9, 0.748], [2.1, 0.72], [2.5, 0.69], [Math.PI, 0.668]],
  short: [[0, 0.79], [0.7, 0.782], [1.2, 0.758], [1.4, 0.73], [1.55, 0.728], [1.66, 0.745], [1.9, 0.745], [2.1, 0.715], [2.5, 0.685], [Math.PI, 0.665]],
  bob: [[0, 0.79], [0.7, 0.782], [1.2, 0.765], [Math.PI / 2, 0.75], [2.3, 0.715], [Math.PI, 0.70]],
  topknot: [[0, 0.797], [0.7, 0.79], [1.2, 0.775], [1.4, 0.755], [1.66, 0.755], [1.9, 0.752], [2.1, 0.73], [2.5, 0.70], [Math.PI, 0.68]],
};
// Height band (base-mesh y 0.76-0.80, the brow-to-forehead level) whose head vertices give the front-to-back extent of the
// cranium; the middle of that extent is the skull axis (cz) that the hairline azimuth is measured around. Chosen by eye as a
// band that crosses the whole skull depth at the level of the forehead point of the hairlines (0.79-0.797).
const BROW_Y0 = 0.76, BROW_Y1 = 0.8;
function skullAxisZ(assets) {
  const C = cacheOf(assets), P = assets.basePos;
  let zLo = Infinity, zHi = -Infinity;
  for (let v = 0; v < C.n; v++) {
    const y = P[v * 3 + 1];
    if (C.dom[v] === C.bi.Head && y > BROW_Y0 && y < BROW_Y1) { zLo = Math.min(zLo, P[v * 3 + 2]); zHi = Math.max(zHi, P[v * 3 + 2]); }
  }
  return (zLo + zHi) / 2;
}
// (HAIRLINE knots above were tuned by eye per style: each curve stays above 0.745 in the ear region, as its comment says,
// and the hair-coverage test (>= 99 % of a slightly lifted natural hairline) pins them.)
// thickness [mm] on the sides/back (normal not pointing up) and on top; the occiput stays <= 6 mm
const THICKNESS = { buzz: [2.5, 4], short: [5, 12], bob: [6, 12], topknot: [4, 8] };
const SKIRT_RINGS = 4;
const BOB_FLARE = 8 * MM;
const HEAD_SCALE_REF = 0.233; // head height (chin to top) of the default body, m
const BUN = { rx: 0.032, ry: 0.027, rz: 0.032, lift: 0.01, segU: 14, segV: 10 };

function hairTopology(assets, style) {
  const C = cacheOf(assets);
  let t = C.hair.get(style);
  if (t) return t;
  const { dom, bi, n } = C, P = assets.basePos;
  const head = bi.Head;
  const headIds = [];
  for (let v = 0; v < n; v++) if (dom[v] === head) headIds.push(v);
  const cz = skullAxisZ(assets); // skull axis: centre of the cranium in z, at the height of the brow
  const phi = new Float32Array(n);
  const f = new Float32Array(n).fill(-1); // signed height above the hairline (head positions only)
  const isHead = new Uint8Array(n);
  const knots = HAIRLINE[style];
  for (const v of headIds) {
    const a = Math.abs(Math.atan2(P[v * 3], P[v * 3 + 2] - cz));
    phi[v] = a;
    f[v] = P[v * 3 + 1] - piecewise(knots, a);
    isHead[v] = 1;
  }
  // Exact cut along the (smooth) hairline: a triangle is kept when at least one corner is above it, and every corner below
  // it slides along its best edge to the crossing point (decided on the base mesh, so the topology is param independent).
  // The raw "all three corners above" cut would follow the 1.5 cm mesh cells and leave a bare, ragged margin.
  const { posIndex, index } = assets;
  const mask = new Uint8Array(n), clampTo = new Int32Array(n).fill(-1);
  const anyAbove = (a, b, c) => f[a] >= 0 || f[b] >= 0 || f[c] >= 0;
  for (let t = 0; t < index.length; t += 3) {
    const tri = [posIndex[index[t]], posIndex[index[t + 1]], posIndex[index[t + 2]]];
    if (!tri.every((v) => isHead[v]) || tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2] || !anyAbove(...tri)) continue;
    for (const w of tri) {
      mask[w] = 1;
      if (f[w] >= 0) continue;
      for (const u of tri) if (f[u] >= 0 && (clampTo[w] < 0 || f[u] > f[clampTo[w]] || (f[u] === f[clampTo[w]] && u < clampTo[w]))) clampTo[w] = u;
    }
  }
  const skirt = style === 'bob';
  const weightOf = (v) => (skirt ? smooth(1.2, 1.7, phi[v]) : 0);
  const shell = makeShell(assets, mask, (i, v) => weightOf(v) < 0.5, anyAbove);
  const V = shell.ids.length;
  const w = new Float32Array(V);
  const clampU = new Int32Array(V).fill(-1), clampS = new Float32Array(V);
  for (let i = 0; i < V; i++) {
    const v = shell.ids[i];
    w[i] = weightOf(v);
    if (f[v] < 0 && clampTo[v] >= 0) { clampU[i] = clampTo[v]; clampS[i] = -f[v] / (f[clampTo[v]] - f[v]); }
  }
  // skirt: strips hanging from the boundary edges whose two ends are on the skirt side
  const skirtVerts = [], skirtOf = new Int32Array(V).fill(-1), strips = [];
  if (skirt) {
    for (const [a, b] of shell.boundary) {
      if (w[a] < 0.02 || w[b] < 0.02) continue;
      for (const v of [a, b]) if (skirtOf[v] < 0) { skirtOf[v] = skirtVerts.length; skirtVerts.push(v); }
      strips.push([a, b]);
    }
  }
  const tris = Array.from(shell.index);
  const ringVert = (v, k) => (k === 0 ? v : V + skirtOf[v] * SKIRT_RINGS + (k - 1));
  for (const [a, b] of strips) {
    for (let k = 0; k < SKIRT_RINGS; k++) {
      tris.push(ringVert(b, k), ringVert(a, k), ringVert(a, k + 1));
      tris.push(ringVert(b, k), ringVert(a, k + 1), ringVert(b, k + 1));
    }
  }
  const total = V + skirtVerts.length * SKIRT_RINGS;
  // the bun of the topknot is a fixed UV sphere appended after the shell, so its triangles are part of the cached index too
  const bunV = style === 'topknot' ? (BUN.segU + 1) * (BUN.segV + 1) : 0;
  for (let j = 0; j < (bunV ? BUN.segV : 0); j++) {
    for (let i = 0; i < BUN.segU; i++) {
      const a = total + j * (BUN.segU + 1) + i, b = a + 1, c = a + BUN.segU + 1, d = c + 1;
      tris.push(a, b, c, b, d, c);
    }
  }
  t = {
    style, headIds: Uint16Array.from(headIds), ids: shell.ids, ring: shell.ring, w, skirtVerts, V, total, clampU, clampS,
    relax: relaxPlan(shell), bunV,
    // typed index of the whole hair mesh (shell + skirt + bun), built once per style: topology never depends on the params
    index: total + bunV > 65535 ? Uint32Array.from(tris) : Uint16Array.from(tris),
  };
  C.hair.set(style, t);
  return t;
}

function headMetrics(top, pos) {
  let yTop = -Infinity, yChin = Infinity;
  for (const v of top.headIds) { const y = pos[v * 3 + 1]; if (y > yTop) yTop = y; if (y < yChin) yChin = y; }
  return { yTop, yChin };
}

function sheen(ny, id) { // vertex-colour multiplier: lighter on top, darker at the sides, plus a deterministic strand-like jitter
  const h = Math.sin(id * 12.9898) * 43758.5453;
  return 0.8 + 0.2 * smooth(-0.2, 0.9, ny) + 0.05 * (h - Math.floor(h));
}

/**
 * @param {THREE.Vector3} origin world position of the Head bone at bind (the mesh is expressed in Head-local space)
 * @returns {THREE.Mesh|null} 'SelfHair', or null for the style 'none'
 */
export function buildHair(assets, pos, nrm, hair, origin) {
  if (!hair || !HAIRLINE[hair.style]) return null;
  const T = hairTopology(assets, hair.style);
  const [tBase, tTop] = THICKNESS[hair.style];
  const { yTop, yChin } = headMetrics(T, pos);
  const hs = (yTop - yChin) / HEAD_SCALE_REF;
  const bun = hair.style === 'topknot';
  const bunV = T.bunV;
  const total = T.total + bunV;
  const position = new Float32Array(total * 3), color = new Float32Array(total * 3);
  const ox = origin.x, oy = origin.y, oz = origin.z;
  const put = (i, x, y, z) => { position[i * 3] = x - ox; position[i * 3 + 1] = y - oy; position[i * 3 + 2] = z - oz; };
  const yJaw = yChin + 0.035; // bob length: just above the jaw line, well clear of the shoulders
  let crownZ = 0, crownN = 0;
  // shell vertices below the hairline slide along their edge to the cut (clampU/clampS), then the shell is offset
  const hp = new Float32Array(T.V * 3), hn = new Float32Array(T.V * 3);
  for (let i = 0; i < T.V; i++) {
    const v = T.ids[i] * 3, u = T.clampU[i] * 3, s = T.clampS[i];
    let nx = nrm[v], ny = nrm[v + 1], nz = nrm[v + 2];
    if (T.clampU[i] >= 0) {
      for (let k = 0; k < 3; k++) hp[i * 3 + k] = lerp(pos[v + k], pos[u + k], s);
      nx = lerp(nx, nrm[u], s); ny = lerp(ny, nrm[u + 1], s); nz = lerp(nz, nrm[u + 2], s);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    } else for (let k = 0; k < 3; k++) hp[i * 3 + k] = pos[v + k];
    hn[i * 3] = nx; hn[i * 3 + 1] = ny; hn[i * 3 + 2] = nz;
  }
  relaxBoundary(T.relax, hp, hn); // the cut itself lies on the smooth hairline; this evens out the vertex spacing along it
  for (let i = 0; i < T.V; i++) {
    const ny = hn[i * 3 + 1];
    const thick = lerp(tBase, tTop, smooth(0.4, 0.95, ny)) * MM;
    const th = lerp(1.5 * MM, thick, Math.min(1, T.ring[i] / HEM_RINGS));
    const x = hp[i * 3] + hn[i * 3] * th, y = hp[i * 3 + 1] + ny * th, z = hp[i * 3 + 2] + hn[i * 3 + 2] * th;
    put(i, x, y, z);
    const c = sheen(ny, T.ids[i]);
    color[i * 3] = c; color[i * 3 + 1] = c; color[i * 3 + 2] = c;
    if (ny > 0.95) { crownZ += z; crownN++; }
  }
  // skirt rings (bob): drop to the jaw and flare outwards
  T.skirtVerts.forEach((i, sIdx) => {
    const v = T.ids[i] * 3;
    const bx = position[i * 3] + ox, by = position[i * 3 + 1] + oy, bz = position[i * 3 + 2] + oz;
    const drop = Math.max(0, by - yJaw) * T.w[i];
    const hl = Math.hypot(nrm[v], nrm[v + 2]) || 1;
    const dx = nrm[v] / hl, dz = nrm[v + 2] / hl;
    for (let k = 1; k <= SKIRT_RINGS; k++) {
      const f = k / SKIRT_RINGS, o = T.V + sIdx * SKIRT_RINGS + (k - 1);
      put(o, bx + dx * BOB_FLARE * f * T.w[i], by - drop * f, bz + dz * BOB_FLARE * f * T.w[i]);
      const c = sheen(0, T.ids[i]) * (1 - 0.1 * f);
      color[o * 3] = c; color[o * 3 + 1] = c; color[o * 3 + 2] = c;
    }
  });
  if (bun) {
    const cx = 0, cy = yTop + BUN.lift * hs, cz = (crownN ? crownZ / crownN : 0) - 0.004 * hs;
    const base = T.total;
    for (let j = 0; j <= BUN.segV; j++) {
      const th = (j / BUN.segV) * Math.PI;
      for (let i = 0; i <= BUN.segU; i++) {
        const ph = (i / BUN.segU) * Math.PI * 2;
        const ux = Math.sin(th) * Math.cos(ph), uy = Math.cos(th), uz = Math.sin(th) * Math.sin(ph);
        const o = base + j * (BUN.segU + 1) + i;
        put(o, cx + ux * BUN.rx * hs, cy + uy * BUN.ry * hs, cz + uz * BUN.rz * hs);
        const c = sheen(uy, o);
        color[o * 3] = c; color[o * 3 + 1] = c; color[o * 3 + 2] = c;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setIndex(new THREE.BufferAttribute(T.index, 1)); // the cached typed array is shared, never mutated
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const material = pooledMaterial(`hair:${hair.color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(hair.color), vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'SelfHair';
  mesh.userData.noContact = true; // rigid child of Head: Rig only collects SkinnedMesh, so hair never touches the floor
  return mesh;
}
