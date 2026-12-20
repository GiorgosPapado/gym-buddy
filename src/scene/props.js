// Procedural props: dumbbells, resistance bands, mat, chair, step, door anchor.
// Units: meters, Y up. Node-safe (canvas textures only when `document` exists).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createCuffs } from './cuffs.js';

export const MAT_THICKNESS = 0.006;
export const CHAIR_SEAT_HEIGHT = 0.46;

const HAS_DOM = typeof document !== 'undefined';

function shadow(o, cast = true, receive = true) {
  o.castShadow = cast;
  o.receiveShadow = receive;
  return o;
}

function noiseTexture(size = 128, base = 200, spread = 55, repeat = 1) {
  if (!HAS_DOM) return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, base + (Math.random() - 0.5) * spread));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

/* ------------------------------------------------------------------ dumbbell */

export function createDumbbell({ weightKg = 5, style = 'hex' } = {}) {
  const g = new THREE.Group();
  g.name = 'dumbbell';
  g.userData.style = style;
  const s = Math.cbrt(Math.min(20, Math.max(2, weightKg)) / 5);
  const flats = 0.09 * s;
  const thick = 0.07 * Math.pow(s, 0.9);
  const grip = 0.13;
  const collarT = 0.012;
  const handleR = 0.016;

  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.28 });
  const rubber = new THREE.MeshPhysicalMaterial({
    color: 0x151618, metalness: 0, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.6,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, metalness: 1, roughness: 0.12 });

  // Handle with diamond knurl displaced into the geometry.
  const half = grip / 2 + collarT + thick + 0.01;
  const hg = new THREE.CylinderGeometry(handleR, handleR, half * 2, 64, 120, false);
  const p = hg.attributes.position;
  const kz = grip / 2 - 0.006;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(y) < kz) {
      const th = Math.atan2(z, x);
      const k = Math.sin(th * 24 + y * 900) * Math.sin(th * 24 - y * 900);
      const r = Math.hypot(x, z) + 0.00035 * k;
      p.setXYZ(i, Math.cos(th) * r, y, Math.sin(th) * r);
    }
  }
  hg.computeVertexNormals();
  hg.rotateZ(-Math.PI / 2); // axis Y -> X
  const handle = shadow(new THREE.Mesh(hg, steel));
  handle.name = 'handle';
  g.add(handle);

  // Hex head: extrude along Z with bevel, then turn to X.
  const R = flats / Math.sqrt(3);
  const bevel = Math.min(0.006, thick * 0.12);
  const shape = new THREE.Shape();
  const Rin = R - bevel * 1.15;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const px = Math.cos(a) * Rin, py = Math.sin(a) * Rin;
    if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
  }
  shape.closePath();
  const depth = thick - bevel * 2;
  const hexGeo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 1,
  });
  hexGeo.translate(0, 0, -depth / 2);
  hexGeo.rotateY(Math.PI / 2);

  const collarGeo = new THREE.CylinderGeometry(handleR * 1.35, handleR * 1.35, collarT, 32);
  collarGeo.rotateZ(Math.PI / 2);

  for (const sg of [-1, 1]) {
    const cx = sg * (grip / 2 + collarT / 2);
    const col = shadow(new THREE.Mesh(collarGeo, chrome));
    col.position.x = cx;
    g.add(col);
    const head = shadow(new THREE.Mesh(hexGeo, rubber));
    head.position.x = sg * (grip / 2 + collarT + thick / 2);
    head.name = sg < 0 ? 'headL' : 'headR';
    g.add(head);
  }
  g.userData.length = half * 2;
  return g;
}

/**
 * Returns update(): aligns dumbbell handle (+X) to gripFrame.axis, center to gripFrame.pos.
 * The dumbbell must be a child of an identity-transform parent (e.g. the scene).
 */
export function attachToHand(obj, rig, side) {
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const m = new THREE.Matrix4();
  return function update() {
    const gf = rig.gripFrame(side);
    x.copy(gf.axis).normalize();
    z.copy(gf.fwd).addScaledVector(x, -gf.fwd.dot(x));
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(x, -x.z);
    if (z.lengthSq() < 1e-8) z.set(0, 1, 0);
    z.normalize();
    y.crossVectors(z, x);
    m.makeBasis(x, y, z);
    obj.quaternion.setFromRotationMatrix(m);
    obj.position.copy(gf.pos);
    obj.updateMatrixWorld(true);
  };
}

/* ---------------------------------------------------------------------- band */

export function createBandHandle() {
  const g = new THREE.Group();
  const foam = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.9 });
  const geo = new THREE.CapsuleGeometry(0.017, 0.1, 4, 16);
  geo.rotateZ(Math.PI / 2);
  g.add(shadow(new THREE.Mesh(geo, foam)));
  return g;
}

const BAND_SEG = 48;
const BAND_RAD = 10;

export function createBand({ color = '#e2483d', restLength = 1.0 } = {}) {
  const nV = (BAND_SEG + 1) * (BAND_RAD + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nV * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nV * 3), 3));
  const idx = [];
  for (let i = 0; i < BAND_SEG; i++) {
    for (let j = 0; j < BAND_RAD; j++) {
      const a = i * (BAND_RAD + 1) + j, b = a + BAND_RAD + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  geo.setIndex(idx);
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.45, metalness: 0, sheen: 0.6, sheenRoughness: 0.5,
    clearcoat: 0.25, clearcoatRoughness: 0.4, side: THREE.DoubleSide,
  });
  const mesh = shadow(new THREE.Mesh(geo, mat));
  mesh.frustumCulled = false;
  mesh.name = 'band';

  const pts = [];
  const samples = Array.from({ length: BAND_SEG + 1 }, () => new THREE.Vector3());
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  const baseR = 0.0085;
  const band = {
    mesh, restLength, radius: baseR, stretch: 1, length: 0,
    update(points, tension) {
      if (!points || points.length < 2) { mesh.visible = false; return; }
      mesh.visible = true;
      let L = 0;
      for (let i = 1; i < points.length; i++) L += points[i].distanceTo(points[i - 1]);
      band.length = L;
      const stretch = tension != null ? Math.max(0, tension) : L / band.restLength;
      band.stretch = stretch;
      const slack = band.restLength - L;
      pts.length = 0;
      pts.push(points[0]);
      const drop = slack > 0 && tension == null ? Math.min(0.6, Math.sqrt(0.375 * L * slack)) : 0;
      for (let i = 1; i < points.length; i++) {
        if (drop > 0) {
          const seg = points[i].distanceTo(points[i - 1]);
          const mid = points[i].clone().add(points[i - 1]).multiplyScalar(0.5);
          mid.y -= drop * (seg / (L || 1));
          pts.push(mid);
        }
        pts.push(points[i]);
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      for (let i = 0; i <= BAND_SEG; i++) curve.getPoint(i / BAND_SEG, samples[i]);

      const r = baseR / Math.sqrt(Math.max(1, stretch));
      band.radius = r;
      const ea = r * 1.8, eb = r * 0.6; // flat ribbon cross-section
      const pos = geo.attributes.position.array;
      for (let i = 0; i <= BAND_SEG; i++) {
        const a = samples[Math.max(0, i - 1)], b = samples[Math.min(BAND_SEG, i + 1)];
        T.subVectors(b, a);
        if (T.lengthSq() < 1e-12) T.set(1, 0, 0);
        T.normalize();
        if (i === 0) {
          N.set(0, 1, 0);
          if (Math.abs(T.y) > 0.95) N.set(1, 0, 0);
        }
        N.addScaledVector(T, -N.dot(T)).normalize();
        B.crossVectors(T, N);
        for (let j = 0; j <= BAND_RAD; j++) {
          const th = (j / BAND_RAD) * Math.PI * 2;
          const c = Math.cos(th) * ea, s = Math.sin(th) * eb;
          const k = (i * (BAND_RAD + 1) + j) * 3;
          pos[k] = samples[i].x + B.x * c + N.x * s;
          pos[k + 1] = samples[i].y + B.y * c + N.y * s;
          pos[k + 2] = samples[i].z + B.z * c + N.z * s;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
  return band;
}

/* ----------------------------------------------------------------------- mat */

function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

export function createMat({ length = 1.83, width = 0.61, thickness = MAT_THICKNESS, color = '#3f7f74' } = {}) {
  const geo = new THREE.ExtrudeGeometry(roundedRect(width, length, 0.03), {
    depth: thickness, bevelEnabled: false, curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2); // length along Z, top at y = thickness
  // ExtrudeGeometry UVs are in meters; scale up so the noise tiles finely.
  const tex = noiseTexture(128, 190, 70, 1);
  if (tex) tex.repeat.set(40, 40);
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.88, metalness: 0, roughnessMap: tex || null, bumpMap: tex || null, bumpScale: 0.4,
  });
  const mesh = shadow(new THREE.Mesh(geo, mat));
  mesh.name = 'mat';
  const g = new THREE.Group();
  g.name = 'matGroup';
  g.add(mesh);
  g.userData.top = thickness;
  return g;
}

/* --------------------------------------------------------------------- chair */

export function createChair() {
  const g = new THREE.Group();
  g.name = 'chair';
  const wood = new THREE.MeshStandardMaterial({ color: 0xb98a5a, roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.9, roughness: 0.35 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.95 });
  const sw = 0.44, sd = 0.42;

  const seat = new THREE.Group();
  seat.name = 'seat';
  const board = shadow(new THREE.Mesh(new RoundedBoxGeometry(sw, 0.04, sd, 3, 0.012), wood));
  board.position.y = 0.42;
  const cushion = shadow(new THREE.Mesh(new RoundedBoxGeometry(sw - 0.02, 0.02, sd - 0.02, 3, 0.009), fabric));
  cushion.position.y = 0.45;
  seat.add(board, cushion);
  g.add(seat);

  const legGeo = new THREE.CylinderGeometry(0.016, 0.011, 0.40, 14);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = shadow(new THREE.Mesh(legGeo, metal));
    leg.position.set(sx * (sw / 2 - 0.035), 0.2, sz * (sd / 2 - 0.035));
    g.add(leg);
  }
  // Backrest at -Z, seat front faces +Z.
  const postGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.42, 12);
  for (const sx of [-1, 1]) {
    const post = shadow(new THREE.Mesh(postGeo, metal));
    post.position.set(sx * (sw / 2 - 0.035), 0.46 + 0.19, -(sd / 2 - 0.035));
    g.add(post);
  }
  const back = shadow(new THREE.Mesh(new RoundedBoxGeometry(sw - 0.02, 0.16, 0.025, 3, 0.01), wood));
  back.position.set(0, 0.78, -(sd / 2 - 0.035));
  g.add(back);
  g.userData.seatHeight = CHAIR_SEAT_HEIGHT;
  return g;
}

/* ---------------------------------------------------------------------- step */

export function createStep({ height = 0.2 } = {}) {
  const g = new THREE.Group();
  g.name = 'step';
  const topT = Math.min(0.014, height * 0.3);
  const w = 0.68, d = 0.28;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.55 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.9 });
  const body = shadow(new THREE.Mesh(new RoundedBoxGeometry(w - 0.02, height - topT, d - 0.02, 4, Math.min(0.02, (height - topT) / 2 - 0.001)), bodyMat));
  body.position.y = (height - topT) / 2;
  const top = shadow(new THREE.Mesh(new RoundedBoxGeometry(w, topT, d, 3, Math.min(0.006, topT / 2 - 0.0005)), rubber));
  top.position.y = height - topT / 2;
  g.add(body, top);
  g.userData.height = height;
  return g;
}

/* -------------------------------------------------------------- door anchor */

export function createDoorAnchor() {
  const g = new THREE.Group();
  g.name = 'doorAnchor';
  const strap = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.85 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 1, roughness: 0.25 });
  const plate = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.12, 0.012, 3, 0.005), strap));
  plate.position.z = -0.012;
  const ring = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 12, 28), metal));
  ring.position.z = 0.0;
  const frame = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.4, 0.02, 2, 0.006),
    new THREE.MeshStandardMaterial({ color: 0xd9d3c8, roughness: 0.7 })));
  frame.position.z = -0.03;
  g.add(frame, plate, ring);
  return g;
}

/* ------------------------------------------------------------------- manager */

function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    const m = c.material;
    if (m) {
      for (const mm of Array.isArray(m) ? m : [m]) {
        for (const k of Object.keys(mm)) if (mm[k] && mm[k].isTexture) mm[k].dispose();
        mm.dispose();
      }
    }
  });
}

export function createPropManager(scene, rig) {
  let items = []; // { obj, dispose root }
  let updaters = [];
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

  function resolve(ref, out) {
    if (Array.isArray(ref)) return out.set(ref[0], ref[1], ref[2]);
    if (ref && ref.isVector3) return out.copy(ref);
    if (ref === 'handL' || ref === 'handR') return out.copy(rig.gripFrame(ref === 'handL' ? 'L' : 'R').pos);
    if (ref === 'footL' || ref === 'footR') {
      const s = ref === 'footL' ? 'Left' : 'Right';
      tmpA.copy(rig.bonePos(s + 'Foot'));
      tmpB.copy(rig.bonePos(s + 'ToeBase'));
      out.copy(tmpA).add(tmpB).multiplyScalar(0.5);
      out.y = Math.max(0.01, out.y - 0.03);
      return out;
    }
    return out.set(0, 1, 0);
  }

  function add(obj) { scene.add(obj); items.push(obj); return obj; }

  const api = {
    set(spec = {}) {
      api.clear();
      if (spec.dumbbells) {
        const kg = spec.dumbbells.kg ?? 5;
        for (const side of ['L', 'R']) {
          if (!spec.dumbbells[side]) continue;
          const db = add(createDumbbell({ weightKg: kg }));
          updaters.push(attachToHand(db, rig, side));
        }
      }
      if (spec.band) {
        const { from, to } = spec.band;
        const targets = Array.isArray(to) && typeof to[0] === 'string' ? to : [to];
        for (const t of targets) {
          const band = createBand({ color: spec.band.color, restLength: spec.band.restLength });
          add(band.mesh);
          updaters.push(() => {
            const pts = [resolve(from, new THREE.Vector3()), resolve(t, new THREE.Vector3())];
            if (spec.band.via) pts.splice(1, 0, resolve(spec.band.via, new THREE.Vector3()));
            band.update(pts);
          });
        }
      }
      if (spec.mat) add(createMat(typeof spec.mat === 'object' ? spec.mat : {}));
      if (spec.chair) {
        const c = add(createChair());
        const p = spec.chair.pos || [0, 0, 0];
        c.position.set(p[0], p[1], p[2]);
        c.rotation.y = spec.chair.yaw || 0;
        if (spec.chair.scale) c.scale.setScalar(spec.chair.scale); // uniform; taller chair back for tall avatars
      }
      if (spec.step) {
        const s = add(createStep({ height: spec.step.height ?? 0.2 }));
        const p = spec.step.pos || [0, 0, 0];
        s.position.set(p[0], p[1], p[2]);
        s.rotation.y = spec.step.yaw || 0;
      }
      if (spec.anchor) {
        const a = add(createDoorAnchor());
        const p = spec.anchor.pos || [0, 1.2, -1];
        a.position.set(p[0], p[1], p[2]);
        a.rotation.y = spec.anchor.yaw || 0;
      }
      // spec.cuffs = { on: 'ankles'|'wrists' }: worn on the rig's bones; added via add() so clear() disposes them.
      if (spec.cuffs && spec.cuffs.on) add(createCuffs(rig, rig.model, { on: spec.cuffs.on }));
      api.update();
    },
    update() { for (const u of updaters) u(); },
    clear() {
      for (const o of items) { scene.remove(o); disposeTree(o); }
      items = [];
      updaters = [];
    },
  };
  return api;
}
