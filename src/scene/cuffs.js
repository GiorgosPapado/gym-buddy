// Ankle / wrist cuff weights: one black soft velcro cuff on each shin (just above the ankle) or each forearm (just above
// the wrist). Built from simple three.js geometry (a padded Lathe band, a velcro strap and a small tab).
//
// Rendering rules:
//  - The cuff is a plain Mesh group parented to the limb BONE (Leg / ForeArm), so it follows the animation with no per-frame
//    update. It is never a SkinnedMesh, so Rig (which only collects SkinnedMesh) does not count it for floor contact.
//  - Size comes from the avatar itself: the cuff's inner radius is the largest radial distance (from the cross-section
//    centroid) of every skinned vertex in the cuff band that is weighted to the segment bone. That includes garments
//    (Self's outfit, an uploaded avatar's clothing), so the cuff always sits OUTSIDE clothing and skin. Measured once, in the bone frame,
//    so it does not depend on the pose and nothing pops when it is attached.
//  - Resources are per instance (never markShared), so disposeObject() really frees them.
//
// Usage (for the props manager, which calls scene.add(obj) and scene.remove(obj)):
//   const h = createCuffs(rig, rig.model, { on: 'ankles' });
//   scene.add(h);   // 'added' event attaches the cuffs to the bones (or call h.attach())
//   scene.remove(h); // 'removed' event disposes them (or call h.dispose()); both are idempotent
import * as THREE from 'three';
import { disposeObject } from './dispose.js';
import { CUFF } from '../data/cuffs.js';

/** Fixed look: one 2 kg cuff, black matte fabric (from CUFF.color of src/data/cuffs.js). */
export const CUFF_COLOR = CUFF.color;
/** Default placement along the segment, measured from the proximal joint (knee / elbow) toward the distal one (ankle / wrist). */
export const CUFF_FRACTION = 0.8;
export const CUFF_HEIGHT = 0.09; // m, band height (capped to 38% of the segment on very small avatars)
export const CUFF_WALL = 0.018; // m, padded wall thickness
export const CUFF_FIT_MARGIN = 0.006; // m, air gap between the skin/clothing and the inner wall (covers ~3 mm of skinning drift across poses)
export const CUFF_POSITIONS = ['ankles', 'wrists'];

const SEGMENTS = {
  ankles: { bone: 'Leg', child: 'Foot', limb: 'leg', radiusPerLen: 0.085, outward: (s) => new THREE.Vector3(s, 0, 0) },
  wrists: { bone: 'ForeArm', child: 'Hand', limb: 'arm', radiusPerLen: 0.11, outward: () => new THREE.Vector3(0, 1, 0) },
};
const SIDES = [['L', 'Left', 1], ['R', 'Right', -1]];

/** Padded band: closed rounded-rectangle profile revolved around Y. */
function bandGeometry(inner, wall, height) {
  const rc = Math.min(wall * 0.45, height * 0.2); // corner radius
  const o = inner + wall, h = height / 2;
  // inner wall bottom -> up, around the top, outer wall down, around the bottom back to the start
  const pts = [new THREE.Vector2(inner, -h + rc), new THREE.Vector2(inner, h - rc)];
  const arc = (cx, cy, a0, a1) => { for (let i = 1; i <= 5; i++) { const a = a0 + ((a1 - a0) * i) / 5; pts.push(new THREE.Vector2(cx + Math.cos(a) * rc, cy + Math.sin(a) * rc)); } };
  arc(inner + rc, h - rc, Math.PI, Math.PI / 2); // inner top corner -> top
  arc(o - rc, h - rc, Math.PI / 2, 0); // top -> outer top corner
  arc(o - rc, -h + rc, 0, -Math.PI / 2); // outer bottom corner
  arc(inner + rc, -h + rc, -Math.PI / 2, -Math.PI); // inner bottom corner back to the start
  return new THREE.LatheGeometry(pts.reverse(), 40); // reversed: Lathe wants the loop in this winding for outward normals
}

/** One cuff (meters, axis +Y, strap on +X) around a cross-section of inner radius `inner`. */
function buildCuffMesh(inner, height, materials) {
  const g = new THREE.Group();
  g.name = 'cuff';
  const pad = new THREE.Mesh(bandGeometry(inner, CUFF_WALL, height), materials.pad);
  pad.name = 'cuff-pad';
  g.add(pad);
  // velcro strap: an open shell slightly outside the pad, centred on +X (Cylinder theta 0 is +Z, so +X is pi/2)
  const rs = inner + CUFF_WALL + 0.0015;
  const sweep = Math.PI * 0.62, sh = height * 0.58;
  const strap = new THREE.Mesh(new THREE.CylinderGeometry(rs, rs, sh, 28, 1, true, Math.PI / 2 - sweep / 2, sweep), materials.strap);
  strap.name = 'cuff-strap';
  g.add(strap);
  // small pull tab at one end of the strap
  const tabAngle = Math.PI / 2 + sweep / 2; // angle (Cylinder convention) of the strap end
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.02, sh * 0.8, 0.004), materials.strap);
  tab.name = 'cuff-tab';
  tab.position.set(Math.sin(tabAngle) * (rs + 0.003), 0, Math.cos(tabAngle) * (rs + 0.003));
  tab.rotation.y = tabAngle;
  g.add(tab);
  return g;
}

function dominantIs(si, sw, i, boneIdx) {
  let best = 0, bw = -1;
  for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
  return best === boneIdx;
}

// Indices of the vertices whose dominant bone is `bi`, per mesh. Skin weights are static, so this is cached (pose-free);
// the pose-dependent vertex positions are still evaluated fresh on every fit, so results are unchanged.
const dominantCache = new WeakMap(); // mesh -> Map(boneIndex -> Uint32Array)
function dominantVertices(mesh, bi, si, sw) {
  let byBone = dominantCache.get(mesh);
  if (!byBone) dominantCache.set(mesh, (byBone = new Map()));
  let list = byBone.get(bi);
  if (!list) {
    const out = [];
    const n = mesh.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) if (dominantIs(si, sw, i, bi)) out.push(i);
    byBone.set(bi, (list = Uint32Array.from(out)));
  }
  return list;
}

/**
 * Fit a cuff to one limb segment. Everything is measured in the bone frame, in metres.
 * @returns {{ axis: THREE.Vector3, center: THREE.Vector3, inner: number, height: number, length: number, scale: number, count: number }}
 *  center/axis are in the bone's local space (center in local units), `inner` is the metric inner radius.
 */
export function fitCuff(rig, bone, child, est, fraction = CUFF_FRACTION) {
  const model = rig.model;
  model.updateMatrixWorld(true);
  const sc = bone.getWorldScale(new THREE.Vector3()).x || 1;
  const axis = child.position.clone().normalize();
  const length = child.position.length() * sc;
  const height = Math.min(CUFF_HEIGHT, length * 0.38);
  const tc = fraction * length;
  const inv = bone.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const rad = [];
  for (const m of rig.meshes) {
    const bi = m.skeleton ? m.skeleton.bones.indexOf(bone) : -1;
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    if (bi < 0 || !si || !sw) continue;
    for (const i of dominantVertices(m, bi, si, sw)) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld).applyMatrix4(inv).multiplyScalar(sc);
      const t = v.dot(axis);
      if (Math.abs(t - tc) > height / 2 + 0.004) continue;
      rad.push(v.clone().addScaledVector(axis, -t));
    }
  }
  const centroid = (list) => { const c = new THREE.Vector3(); for (const r of list) c.add(r); return list.length ? c.multiplyScalar(1 / list.length) : c; };
  let c = centroid(rad);
  let use = rad.filter((r) => r.distanceTo(c) < est * 3);
  if (use.length) c = centroid(use); else use = [];
  let inner;
  if (use.length < 8) { inner = est * 1.15; c.set(0, 0, 0); } else {
    let maxd = 0;
    for (const r of use) maxd = Math.max(maxd, r.distanceTo(c));
    inner = Math.max(maxd + CUFF_FIT_MARGIN, est * 0.6);
  }
  const center = axis.clone().multiplyScalar(tc).add(c).multiplyScalar(1 / sc); // local units
  return { axis, center, inner, height, length, scale: sc, count: use.length };
}

/**
 * Create the cuff pair. Nothing is added to the avatar until attach() (also run when the handle is added to a parent).
 * @param {import('../rig/rig.js').Rig} rig
 * @param {THREE.Object3D} [avatarObject] avatar root (defaults to rig.model); its world matrices are refreshed before fitting
 * @param {{ on: 'ankles'|'wrists', fraction?: number }} opts
 * @returns {THREE.Group & { attach(): void, detach(): void, dispose(): void, cuffs: Array, on: string }}
 */
export function createCuffs(rig, avatarObject, { on, fraction = CUFF_FRACTION } = {}) {
  const seg = SEGMENTS[on];
  if (!seg) throw new Error(`createCuffs: "on" must be one of ${CUFF_POSITIONS.join(', ')} (got ${on})`);
  if (avatarObject) avatarObject.updateMatrixWorld(true);
  const root = new THREE.Group();
  root.name = 'cuffs';
  const cuffs = [];
  for (const [side, S, s] of SIDES) {
    const bone = rig.bones[S + seg.bone], child = rig.bones[S + seg.child];
    const est = rig.limbs[side + seg.limb].b * seg.radiusPerLen;
    const fit = fitCuff(rig, bone, child, est, fraction);
    const materials = { // per cuff, so disposeObject(cuff group) frees everything it uses exactly once
      pad: new THREE.MeshStandardMaterial({ color: CUFF_COLOR, roughness: 0.92, metalness: 0, name: 'cuff-fabric' }),
      strap: new THREE.MeshStandardMaterial({ color: CUFF_COLOR, roughness: 0.8, metalness: 0, name: 'cuff-strap-fabric' }),
    };
    const group = buildCuffMesh(fit.inner, fit.height, materials);
    // orientation: +Y -> segment axis, then roll the strap (+X) toward the outside of the limb (rest pose, so pose-free)
    const q0 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), fit.axis);
    const out = seg.outward(s).applyQuaternion(rig.rest.get(bone).wq.clone().invert());
    out.addScaledVector(fit.axis, -out.dot(fit.axis));
    if (out.lengthSq() < 1e-8) out.set(0, 0, 1).addScaledVector(fit.axis, -fit.axis.z);
    out.normalize();
    const x0 = new THREE.Vector3(1, 0, 0).applyQuaternion(q0);
    const phi = Math.atan2(new THREE.Vector3().crossVectors(x0, out).dot(fit.axis), x0.dot(out));
    group.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(fit.axis, phi).multiply(q0));
    group.position.copy(fit.center);
    group.scale.setScalar(1 / fit.scale);
    group.name = `cuff-${side}`;
    cuffs.push({ side, bone, group, inner: fit.inner, outer: fit.inner + CUFF_WALL, height: fit.height, fit });
  }
  root.userData.cuffs = cuffs;
  root.userData.on = on;
  root.cuffs = cuffs;
  root.on = on;
  let disposed = false;
  // the coach's sweatbands sit where the wrist cuffs go: hidden while the cuffs are on
  const showSweatbands = (visible) => {
    if (on !== 'wrists') return;
    for (const c of cuffs) for (const o of c.bone.children) if (o.name === 'SelfSweatband') o.visible = visible;
  };
  root.attach = () => {
    if (disposed) return;
    for (const c of cuffs) if (c.group.parent !== c.bone) c.bone.add(c.group);
    showSweatbands(false);
  };
  root.detach = () => { for (const c of cuffs) c.group.removeFromParent(); showSweatbands(true); };
  root.dispose = () => {
    if (disposed) return;
    disposed = true;
    showSweatbands(true);
    for (const c of cuffs) { c.group.removeFromParent(); disposeObject(c.group); }
    root.clear();
    root.removeFromParent();
  };
  root.addEventListener('added', root.attach);
  root.addEventListener('removed', root.dispose);
  return root;
}
