// Params -> THREE.Group with a SkinnedMesh and a Mixamo-named skeleton, posed in a T-pose.
// The result is the analogue of `gltf.scene`: `buildRig(model, [])` works on it directly.
//
// Skeleton: bones are world-aligned (identity orientation) at the MakeHuman rest pose; the mesh is bound there, then the arms
// are rotated into a T-pose by bone rotation only (the same mechanism as a Mixamo T-pose clip). Joint positions are
// vertex-list centroids, so they follow every morph.
import * as THREE from 'three';
import { clampParams } from './params.js';
import { morphPositions } from './morph.js';
import { getRenderSkin } from './assets.js';
import { buildAccessories, buildGarments, buildHair, markShared } from './presets.js';
import { normalizeLook } from './preset-catalog.js';

export const DEFAULT_SKIN = 0xd9a98a;
const PREFIX = 'mixamorig:';
const FINGER_SPLAY = 0.3; // share of MakeHuman's natural finger splay kept in the flat T-pose hand
const ROLL_FOREARM = 0.5; // share of the hand roll (palm down) taken by the forearm, to spread the twist

const _v = new THREE.Vector3();

function centroid(pos, list, out) {
  let x = 0, y = 0, z = 0;
  for (const i of list) { x += pos[i * 3]; y += pos[i * 3 + 1]; z += pos[i * 3 + 2]; }
  const n = list.length;
  return out.set(x / n, y / n, z / n);
}

/** World position of each skeleton bone from the morphed vertices. */
function jointPositions(assets, pos) {
  const { joints, bones } = assets.meta;
  const meta = assets.meta;
  const C = {};
  const get = (name) => C[name] || (C[name] = centroid(pos, joints[name], new THREE.Vector3()));
  // a position component is the weighted mean of joint centroids; entries are 'joint' or ['joint', weight]
  const mean = (list, axis) => {
    let s = 0, t = 0;
    for (const it of list) { const [n, w] = typeof it === 'string' ? [it, 1] : it; s += get(n)[axis] * w; t += w; }
    return s / t;
  };
  const out = bones.map((b) => {
    const spec = b.pos, p = new THREE.Vector3();
    for (const axis of ['x', 'y', 'z']) p[axis] = mean(spec[axis] || spec.c, axis);
    return p;
  });
  // MakeHuman's spine follows the natural curves (head and neck far forward of the chest joints). Twisting exercises need a
  // plumb axis, so the listed bones keep their height but move onto the straight Hips -> Head line in z.
  const st = meta.straighten;
  if (st) {
    const at = (n) => out[bones.findIndex((b) => b.name === n)];
    const a = at(st.from), c = at(st.to);
    for (const n of st.bones) {
      const p = at(n);
      const f = (p.y - a.y) / (c.y - a.y);
      p.z = a.z + (c.z - a.z) * f;
      p.x = a.x + (c.x - a.x) * f;
    }
  }
  return out;
}

/**
 * Smooth unit normals per body position (not per render vertex, so UV seams do not show as lighting cracks).
 * @returns {Float32Array} 3 floats per body position
 */
export function positionNormals(assets, pos) {
  const { posIndex, index } = assets;
  const nBody = assets.meta.counts.body;
  const nrm = new Float32Array(nBody * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = posIndex[index[t]] * 3, b = posIndex[index[t + 1]] * 3, c = posIndex[index[t + 2]] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { nrm[o] += nx; nrm[o + 1] += ny; nrm[o + 2] += nz; }
  }
  for (let v = 0; v < nBody; v++) {
    const o = v * 3, l = Math.hypot(nrm[o], nrm[o + 1], nrm[o + 2]) || 1;
    nrm[o] /= l; nrm[o + 1] /= l; nrm[o + 2] /= l;
  }
  return nrm;
}

function buildGeometry(assets, pos, nrm) {
  const { posIndex, index } = assets;
  const nR = posIndex.length;
  const position = new Float32Array(nR * 3);
  for (let r = 0; r < nR; r++) {
    const v = posIndex[r] * 3;
    position[r * 3] = pos[v]; position[r * 3 + 1] = pos[v + 1]; position[r * 3 + 2] = pos[v + 2];
  }
  const normal = new Float32Array(nR * 3);
  for (let r = 0; r < nR; r++) {
    const v = posIndex[r] * 3;
    normal[r * 3] = nrm[v]; normal[r * 3 + 1] = nrm[v + 1]; normal[r * 3 + 2] = nrm[v + 2];
  }
  const skin = getRenderSkin(assets);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(assets.uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skin.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skin.skinWeight, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * Rotate the arms from MakeHuman's A-pose into a T-pose: upper arm and forearm along +/-X, hand flat with the palm down.
 * `W` = bind-pose world positions by bone name; all bones have identity world orientation at bind.
 */
function poseT(bones, W) {
  const wq = new Map(); // world quaternion of every bone that was rotated (others stay identity)
  const qOf = (b) => wq.get(b) || new THREE.Quaternion();
  const setWorld = (name, q) => {
    const b = bones[name];
    wq.set(b, q.clone());
    b.quaternion.copy(qOf(b.parent).invert().multiply(q));
  };
  for (const [S, s] of [['Left', 1], ['Right', -1]]) {
    const X = new THREE.Vector3(s, 0, 0);
    const dir = (a, b) => W[b].clone().sub(W[a]).normalize();
    const qA = new THREE.Quaternion().setFromUnitVectors(dir(S + 'Arm', S + 'ForeArm'), X);
    const l1 = dir(S + 'ForeArm', S + 'Hand').applyQuaternion(qA);
    const qF = new THREE.Quaternion().setFromUnitVectors(l1, X).multiply(qA);
    const f1 = dir(S + 'Hand', S + 'HandMiddle1').applyQuaternion(qF);
    let qH = new THREE.Quaternion().setFromUnitVectors(f1, X).multiply(qF);
    // roll the hand about the arm axis until the knuckle line (index -> pinky) points backwards, i.e. palm down
    const across = dir(S + 'HandIndex1', S + 'HandPinky1').applyQuaternion(qH);
    const cur = Math.atan2(across.y, -across.z); // angle of the across vector in the YZ plane, 0 = pointing to -Z
    const roll = (a) => new THREE.Quaternion().setFromAxisAngle(X, a);
    // rotation about +X by theta takes (y, z) -> (y cos - z sin, y sin + z cos); we need to cancel `cur`
    const theta = s > 0 ? -cur : cur;
    const fix = (t) => roll(t);
    qH = fix(theta).multiply(qH);
    const across2 = dir(S + 'HandIndex1', S + 'HandPinky1').applyQuaternion(qH);
    if (across2.z > 0) qH = fix(Math.PI).multiply(qH); // guard against the wrong half-turn
    setWorld(S + 'Arm', qA);
    setWorld(S + 'ForeArm', fix(theta * ROLL_FOREARM).multiply(qF));
    setWorld(S + 'Hand', qH);

    // flat open hand: MakeHuman's fingers curve downwards, a T-pose hand lies in the horizontal plane
    for (const F of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const chain = [1, 2, 3].map((k) => `${S}Hand${F}${k}`);
      chain.forEach((name, k) => {
        const next = k < 2 ? chain[k + 1] : `${S}Hand${F}4`;
        const d = dir(name, next).applyQuaternion(qH);
        // keep a little of the natural finger splay
        const flat = new THREE.Vector3(d.x, 0, d.z).normalize().multiplyScalar(FINGER_SPLAY).add(X.clone().multiplyScalar(1 - FINGER_SPLAY)).normalize();
        setWorld(name, new THREE.Quaternion().setFromUnitVectors(d, flat).multiply(qH));
      });
    }
  }
}

// The three eye layers are static: unit-radius geometries and the materials are created once and shared by every rebuild and
// both eyes (markShared makes their dispose() a no-op, so disposeObject of a replaced avatar cannot free them); only the
// mesh scale carries the radius.
let eyeParts = null;
function eyeResources() {
  if (eyeParts) return eyeParts;
  const geo = (theta) => { const s = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, theta); s.rotateX(Math.PI / 2); return markShared(s); };
  const mat = (color, roughness) => markShared(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }));
  eyeParts = [
    ['SelfEyeSclera', 1, geo(Math.PI), mat(0xece7e1, 0.35)],
    ['SelfEyeIris', 1.004, geo(0.62), mat(0x4b3424, 0.3)],
    ['SelfEyePupil', 1.008, geo(0.26), mat(0x0a0a0a, 0.2)],
  ];
  return eyeParts;
}
function makeEye(radius) {
  const g = new THREE.Group();
  for (const [name, k, geometry, material] of eyeResources()) {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.scale.setScalar(radius * k);
    g.add(m);
  }
  g.name = 'SelfEye';
  return g;
}

/**
 * @param {object} assets from loadBodyAssets()
 * @param {object} params body parameters (see params.js); clamped, so any object is accepted
 * @param {{ skinColor?: number, look?: object|null }} opts `look` = normalizeLook() output (hair + outfit); omitted =
 *   bare body (no hair, no clothing; keeps `rig.meshes` = [SelfBody])
 * @returns {THREE.Group} model root: SkinnedMesh 'SelfBody' + garments 'SelfTop'/'SelfBottom' (same skeleton) + the Mixamo
 *   bone hierarchy (T-posed) + eyes and hair 'SelfHair' under the Head
 */
export function buildBody(assets, params, opts = {}) {
  const p = clampParams(params);
  const { pos, height, scale } = morphPositions(assets, p);
  const meta = assets.meta;
  const world = jointPositions(assets, pos);

  const model = new THREE.Group();
  model.name = 'SelfAvatar';
  const bones = meta.bones.map((b, i) => {
    const bone = new THREE.Bone();
    bone.name = PREFIX + b.name;
    bone.position.copy(world[i]);
    if (b.parent >= 0) bone.position.sub(world[b.parent]);
    return bone;
  });
  meta.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  const byName = {}, W = {};
  meta.bones.forEach((b, i) => { byName[b.name] = bones[i]; W[b.name] = world[i]; });

  const material = new THREE.MeshStandardMaterial({
    color: opts.skinColor ?? DEFAULT_SKIN, roughness: 0.62, metalness: 0, envMapIntensity: 0.7,
  });
  const nrm = positionNormals(assets, pos);
  const mesh = new THREE.SkinnedMesh(buildGeometry(assets, pos, nrm), material);
  mesh.name = 'SelfBody';
  mesh.frustumCulled = false;
  model.add(mesh);
  // clothing shares the body's skeleton and skin weights, so it follows every slider and animation; the body stays
  // the first SkinnedMesh (rig.meshes[0])
  const look = opts.look ? normalizeLook(opts.look) : null; // no look = bare body (backward compatible)
  const garments = look ? buildGarments(assets, pos, nrm, look.outfit) : [];
  for (const g of garments) model.add(g);
  model.add(bones[0]);
  model.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton, mesh.matrixWorld);
  for (const g of garments) g.bind(skeleton, g.matrixWorld);

  poseT(byName, W);

  // eyes: simple spheres on the Head bone (the MakeHuman eyeballs are helper geometry we do not ship)
  const radius = 0.0118 * scale * (height / 1.75);
  for (const [s, S] of [['L', 'Left'], ['R', 'Right']]) {
    const c = centroid(pos, meta.joints[`eye.${s}____head`], new THREE.Vector3());
    const eye = makeEye(radius);
    eye.name = `SelfEye${S}`;
    eye.position.copy(c).sub(W.Head);
    byName.Head.add(eye);
  }

  // hair: rigid mesh under the Head bone (not a SkinnedMesh, so it never counts for ground contact)
  const hairMesh = look ? buildHair(assets, pos, nrm, look.hair, W.Head) : null;
  if (hairMesh) byName.Head.add(hairMesh);
  // accessories: rigid meshes too; the wrist cuffs hide the sweatbands while worn (src/scene/cuffs.js)
  if (look) for (const { bone, mesh: acc } of buildAccessories(assets, pos, nrm, look, W)) byName[bone].add(acc);

  model.updateMatrixWorld(true);
  model.userData.self = { params: p, height };
  model.userData.trueScale = true; // buildRig must not renormalise to the reference hips height
  return model;
}
