/**
 * Wardrobe items on the body: every outfit and accessory builds on every body variant, never counts for floor contact,
 * does not let skin or hair through, and the wrist cuffs hide the sweatbands.
 * Needs: the body assets in public/models/body (pure Node). Run: node --test tests/cosmetics-body.test.js
 */
import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rig } from '../src/rig/rig.js';
import { loadBodyAssets } from '../src/body/assets.js';
import { buildBody } from '../src/body/build.js';
import { presetShell } from '../src/body/presets.js';
import { defaultParams } from '../src/body/params.js';
import { OUTFITS, CAP_HAIR_STYLES, normalizeLook } from '../src/body/preset-catalog.js';
import { ANIMS, getAnimation } from '../src/anim/index.js';
import { createCuffs } from '../src/scene/cuffs.js';

const assets = await loadBodyAssets(new URL('../public/', import.meta.url));
const VARIANTS = {
  Self: {}, 'Self-F': { gender: 0, height: 165 }, 'Self-155': { gender: 0, height: 155 }, 'Self-200': { gender: 1, height: 200 },
};
const MM = 0.001;
const NEW = ['longsleeve-joggers', 'tank-bike-shorts', 'tee-joggers'];
const make = (params, look) => {
  const model = buildBody(assets, { ...defaultParams(), ...params }, { look: normalizeLook(look) });
  new THREE.Group().add(model);
  model.updateMatrixWorld(true);
  return model;
};
const named = (model, name) => { const out = []; model.traverse((o) => { if (o.name === name) out.push(o); }); return out; };
const DRESSED = (outfit, hair = 'short', head = 'cap') => ({ hair: { style: hair }, outfit: { style: outfit }, acc: { head, wrists: 'sweatbands' } });

test('every outfit and accessory builds on every body variant with finite, param-independent geometry', () => {
  const counts = new Map();
  for (const [variant, params] of Object.entries(VARIANTS)) {
    for (const o of OUTFITS) {
      for (const head of ['headband', 'cap']) {
        const m = make(params, DRESSED(o.id, 'short', head));
        const parts = ['SelfTop', 'SelfBottom', head === 'cap' ? 'SelfCap' : 'SelfHeadband', 'SelfSweatband'].flatMap((n) => named(m, n));
        assert.equal(parts.length, 5, `${variant} ${o.id} ${head}`);
        const sig = parts.map((p) => p.geometry.attributes.position.count).join();
        const key = `${o.id}/${head}`;
        if (counts.has(key)) assert.equal(sig, counts.get(key), `${variant} ${key}`); else counts.set(key, sig);
        for (const p of parts) {
          assert.ok([...p.geometry.attributes.position.array].every(Number.isFinite), `${variant} ${p.name}`);
          if (!p.isSkinnedMesh) assert.ok(p.userData.noContact, `${p.name} must not count for contact`);
        }
        const rig = new Rig(m.parent, []);
        assert.deepEqual(rig.meshes.map((x) => x.name), ['SelfBody', 'SelfTop', 'SelfBottom']);
      }
    }
  }
});

test('the cap is only drawn over flat hair', () => {
  for (const style of ['none', 'buzz', 'short', 'bob', 'topknot']) {
    const m = make({}, DRESSED('tank-shorts', style, 'cap'));
    assert.equal(named(m, 'SelfCap').length, CAP_HAIR_STYLES.includes(style) ? 1 : 0, style);
  }
});

test('new garment shells are sized as intended (pinned on the shipped body)', () => {
  const sizes = Object.fromEntries(['longsleeve', 'bike-shorts', 'joggers'].map((k) => [k, presetShell(assets, k).ids.length]));
  const n = (k) => presetShell(assets, k).ids.length;
  assert.ok(sizes.longsleeve > n('tee') && sizes['bike-shorts'] > n('shorts') && sizes.joggers > n('leggings'), JSON.stringify(sizes));
});

test('new garments: 0.5-8 mm outside the skin, waistband over the top hem', () => {
  const renderOf = new Map();
  assets.posIndex.forEach((p, r) => { if (!renderOf.has(p)) renderOf.set(p, r); });
  for (const [variant, params] of Object.entries(VARIANTS)) {
    for (const style of NEW) {
      const m = make(params, { outfit: { style } });
      const body = m.getObjectByName('SelfBody').geometry.attributes.position;
      for (const name of ['SelfTop', 'SelfBottom']) {
        const g = m.getObjectByName(name), p = g.geometry.attributes.position, nrm = g.geometry.attributes.normal;
        for (let i = 0; i < p.count; i++) {
          const r = renderOf.get(g.userData.srcPositions[i]);
          const d = (p.getX(i) - body.getX(r)) * nrm.getX(i) + (p.getY(i) - body.getY(r)) * nrm.getY(i) + (p.getZ(i) - body.getZ(r)) * nrm.getZ(i);
          assert.ok(d >= 0.5 * MM - 1e-6 && d <= 8 * MM + 1e-6, `${variant} ${style} ${name}: ${(d / MM).toFixed(2)} mm`);
        }
      }
    }
  }
});

test('head accessories cover the hair they sit on (no hair poking through)', () => {
  const centre = new THREE.Vector3();
  for (const [variant, params] of Object.entries(VARIANTS)) {
    for (const [head, name] of [['cap', 'SelfCap'], ['headband', 'SelfHeadband']]) {
      for (const hair of CAP_HAIR_STYLES.filter((s) => s !== 'none')) {
        const m = make(params, DRESSED('tank-shorts', hair, head));
        const acc = m.getObjectByName(name), h = m.getObjectByName('SelfHair');
        const box = new THREE.Box3().setFromBufferAttribute(acc.geometry.attributes.position);
        centre.set(0, box.min.y, (box.min.z + box.max.z) / 2 - (head === 'cap' ? 0.03 : 0)); // Head-local, like the hair
        const ray = new THREE.Raycaster();
        const local = new THREE.Mesh(acc.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        const p = h.geometry.attributes.position, v = new THREE.Vector3();
        let through = 0, checked = 0;
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).sub(centre);
          ray.set(centre, v.clone().normalize());
          const hits = ray.intersectObject(local);
          if (!hits.length) continue; // below the rim, or outside the band
          checked++;
          if (v.length() > hits[hits.length - 1].distance + 0.5 * MM) through++;
        }
        assert.ok(checked > (head === 'cap' ? 50 : 10), `${variant} ${head} ${hair}: only ${checked} hair vertices checked`);
        assert.equal(through, 0, `${variant} ${head} ${hair}: ${through}/${checked} hair vertices through`);
      }
    }
  }
});

test('over every animation: skin stays inside the sweatbands, head accessories stay near the floor line', () => {
  for (const [variant, params] of Object.entries(VARIANTS)) {
    const m = make(params, DRESSED('tank-shorts', 'short', 'cap'));
    const rig = new Rig(m.parent, []);
    const body = rig.meshes[0], si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight;
    const bands = ['Left', 'Right'].map((S) => {
      const bone = rig.bones[`${S}ForeArm`], band = bone.children.find((c) => c.name === 'SelfSweatband');
      const axis = rig.bones[`${S}Hand`].position.clone().normalize();
      const pos = band.geometry.attributes.position, pts = [];
      for (let i = 0; i < pos.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i));
      const ts = pts.map((p) => p.dot(axis)), lo = Math.min(...ts), hi = Math.max(...ts);
      const centre = pts.reduce((s, p) => s.add(p.clone().addScaledVector(axis, -p.dot(axis))), new THREE.Vector3()).divideScalar(pts.length);
      const radius = Math.max(...pts.map((p) => p.clone().addScaledVector(axis, -p.dot(axis)).distanceTo(centre)));
      const ids = [body.skeleton.bones.indexOf(bone)]; // forearm skin only: a bent hand folds over the band naturally
      const verts = [];
      for (let i = 0; i < si.count; i++) {
        let best = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
        if (ids.includes(best)) verts.push(i);
      }
      return { bone, axis, lo, hi, centre, radius, verts };
    });
    const cap = m.getObjectByName('SelfCap'), v = new THREE.Vector3(), inv = new THREE.Matrix4();
    let worstSkin = -Infinity, worstCap = Infinity;
    for (const id of Object.keys(ANIMS)) {
      const anim = getAnimation(id, rig);
      for (let f = 0; f < 6; f++) {
        rig.solve(anim.timeline.sample((f / 6) * anim.duration));
        m.updateMatrixWorld(true);
        for (const b of bands) {
          inv.copy(b.bone.matrixWorld).invert();
          for (const i of b.verts) {
            body.getVertexPosition(i, v);
            v.applyMatrix4(body.matrixWorld).applyMatrix4(inv);
            const t = v.dot(b.axis);
            if (t < b.lo || t > b.hi) continue;
            worstSkin = Math.max(worstSkin, v.addScaledVector(b.axis, -t).distanceTo(b.centre) - b.radius);
          }
        }
        const p = cap.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) worstCap = Math.min(worstCap, v.fromBufferAttribute(p, i).applyMatrix4(cap.matrixWorld).y - anim.floorY);
      }
    }
    console.log(`${variant}: skin past the sweatband ${(worstSkin / MM).toFixed(1)} mm, cap lowest ${(worstCap / MM).toFixed(1)} mm vs floor`);
    assert.ok(worstSkin <= 4 * MM, `${variant}: skin ${(worstSkin / MM).toFixed(1)} mm outside the sweatband`);
    assert.ok(worstCap >= -20 * MM, `${variant}: cap ${(worstCap / MM).toFixed(1)} mm below the floor`);
  }
});

test('wrist cuffs hide the sweatbands while worn; ankle cuffs do not', () => {
  const m = make({}, DRESSED('tank-shorts'));
  const rig = new Rig(m.parent, []);
  const visible = () => named(m, 'SelfSweatband').map((o) => o.visible);
  const wrists = createCuffs(rig, rig.model, { on: 'wrists' });
  wrists.attach();
  assert.deepEqual(visible(), [false, false]);
  wrists.dispose();
  assert.deepEqual(visible(), [true, true]);
  const ankles = createCuffs(rig, rig.model, { on: 'ankles' });
  ankles.attach();
  assert.deepEqual(visible(), [true, true]);
  ankles.dispose();
});
