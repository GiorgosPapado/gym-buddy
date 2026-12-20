import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  createDumbbell, attachToHand, createBand, createMat, createChair, createStep,
  createDoorAnchor, createPropManager, MAT_THICKNESS,
} from '../src/scene/props.js';
import { setupAvatar } from './support/avatars.js';

const box = (o) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };

test('dumbbell size and orientation', () => {
  const b = box(createDumbbell({ weightKg: 5 }));
  const s = b.getSize(new THREE.Vector3());
  assert.ok(s.x > 0.3 && s.x < 0.4, `length ${s.x}`);
  assert.ok(s.y > 0.08 && s.y < 0.12 && s.z > 0.08 && s.z < 0.12);
  const big = box(createDumbbell({ weightKg: 20 })).getSize(new THREE.Vector3());
  assert.ok(big.y > s.y);
});

test('attachToHand aligns axis and position', () => {
  const axis = new THREE.Vector3(1, 2, -0.5).normalize();
  const fwd = new THREE.Vector3(0.3, -1, 0.4).normalize();
  const pos = new THREE.Vector3(0.2, 1.1, 0.3);
  const rig = { gripFrame: () => ({ pos, axis, fwd, quat: new THREE.Quaternion() }) };
  const db = createDumbbell({});
  attachToHand(db, rig, 'L')();
  const x = new THREE.Vector3(1, 0, 0).applyQuaternion(db.quaternion);
  assert.ok(x.dot(axis) > 0.999);
  assert.ok(db.position.distanceTo(pos) < 1e-9);
});

test('band updates reuse geometry and thin when stretched', () => {
  const band = createBand({ restLength: 1 });
  const geo = band.mesh.geometry;
  const arr = geo.attributes.position.array;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  band.update([V(0, 1, 0), V(0.8, 1, 0)]);
  const rSlack = band.radius;
  band.update([V(0, 1, 0), V(0.5, 1.2, 0), V(1, 1, 0)]);
  for (let i = 0; i < 20; i++) band.update([V(0, 1, 0), V(1 + i * 0.01, 1, 0)]);
  assert.equal(band.mesh.geometry, geo);
  assert.equal(geo.attributes.position.array, arr);
  band.update([V(0, 1, 0), V(2, 1, 0)]);
  assert.ok(band.radius < rSlack);
  assert.ok(arr.every(Number.isFinite));
});

test('mat, chair, step, anchor heights', () => {
  const mat = box(createMat({}));
  assert.ok(Math.abs(mat.max.y - MAT_THICKNESS) < 1e-6);
  const chair = createChair();
  const seat = box(chair.getObjectByName('seat'));
  assert.ok(Math.abs(seat.max.y - 0.46) < 0.005);
  const step = box(createStep({ height: 0.2 }));
  assert.ok(Math.abs(step.max.y - 0.2) < 1e-4 && step.min.y >= -1e-6);
  assert.ok(createDoorAnchor().children.length > 0);
});

test('prop manager set/update/clear', () => {
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const rig = {
    gripFrame: (s) => ({ pos: v(s === 'L' ? 0.3 : -0.3, 1, 0.2), axis: v(1, 0, 0), fwd: v(0, 0, 1), quat: new THREE.Quaternion() }),
    bonePos: () => v(0, 0.08, 0),
  };
  const scene = new THREE.Scene();
  const pm = createPropManager(scene, rig);
  pm.set({ dumbbells: { L: true, R: true, kg: 8 }, band: { from: [0, 1.2, -1], to: ['handL', 'handR'] }, mat: true,
    chair: { pos: [1, 0, 0], yaw: 1 }, step: { pos: [0, 0, 1], height: 0.15 }, anchor: { pos: [0, 1.2, -1] } });
  pm.update();
  assert.equal(scene.children.length, 8);
  pm.set({ band: { from: 'footL', to: 'handL' } });
  pm.update();
  assert.equal(scene.children.length, 1);
  pm.clear();
  assert.equal(scene.children.length, 0);
});

test('prop manager chair.scale: uniform scale, defaults to 1, reset by clear()', () => {
  const rig = { gripFrame: () => ({ pos: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), fwd: new THREE.Vector3(0, 0, 1) }), bonePos: () => new THREE.Vector3() };
  const scene = new THREE.Scene();
  const pm = createPropManager(scene, rig);
  const chair = () => scene.children.find((c) => c.name === 'chair');
  pm.set({ chair: { scale: 1.25 } });
  assert.deepEqual(chair().scale.toArray(), [1.25, 1.25, 1.25], 'uniform scale applied');
  pm.set({ chair: {} });
  assert.deepEqual(chair().scale.toArray(), [1, 1, 1], 'defaults to 1 on a fresh set');
  pm.set({ chair: { scale: 1.4 } });
  pm.clear();
  assert.equal(chair(), undefined, 'clear() removes the scaled chair');
  pm.set({ chair: { pos: [0, 0, 1] } });
  assert.deepEqual(chair().scale.toArray(), [1, 1, 1], 'no scale carried over after clear()');
});

// Cuffs wiring (props manager key `cuffs`), on real rigs. Needs the body assets in public/ (Self variants).
for (const name of ['Self', 'Self-F']) {
  test(`prop manager cuffs on ${name}: set adds, switching/clear removes and disposes, no leak`, async () => {
    const rig = await setupAvatar(name);
    const scene = new THREE.Scene();
    scene.add(rig.model);
    const pm = createPropManager(scene, rig);
    const worn = (bone) => rig.bones[bone].children.filter((c) => /^cuff-[LR]$/.test(c.name)).length;

    pm.set({ cuffs: { on: 'ankles' } });
    pm.update();
    const h = scene.children.find((c) => c.name === 'cuffs');
    assert.ok(h, 'cuffs handle in scene');
    assert.equal(h.cuffs.length, 2);
    const mats = [];
    for (const c of h.cuffs) c.group.traverse((o) => { if (o.material) mats.push(o.material); }); // groups live on the bones
    assert.ok(mats.length >= 2 && mats.every((m) => m.color.getHexString() === '16171a'), 'cuff colour');
    assert.equal(worn('LeftLeg') + worn('RightLeg'), 2);
    assert.equal(worn('LeftForeArm') + worn('RightForeArm'), 0);
    let disposed = 0;
    for (const m of mats) m.addEventListener('dispose', () => disposed++);

    pm.set({ cuffs: { on: 'wrists' } }); // switch position: ankles removed and disposed
    assert.equal(worn('LeftLeg') + worn('RightLeg'), 0);
    assert.equal(worn('LeftForeArm') + worn('RightForeArm'), 2);
    assert.equal(disposed, mats.length, 'previous cuffs disposed');

    pm.set({}); // another exercise without cuffs
    assert.equal(worn('LeftForeArm') + worn('RightForeArm'), 0);
    assert.ok(!scene.children.some((c) => c.name === 'cuffs'));

    pm.set({ cuffs: { on: 'ankles' } });
    pm.clear();
    assert.equal(worn('LeftLeg') + worn('RightLeg'), 0);
    assert.deepEqual(scene.children, [rig.model]);
  });
}

test('prop manager: no cuffs key or cuffs without `on` adds nothing', () => {
  const rig = { gripFrame: () => ({ pos: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), fwd: new THREE.Vector3(0, 0, 1) }), bonePos: () => new THREE.Vector3() };
  const scene = new THREE.Scene();
  const pm = createPropManager(scene, rig);
  pm.set({ cuffs: {} });
  pm.set({ cuffs: false });
  assert.equal(scene.children.length, 0);
});
