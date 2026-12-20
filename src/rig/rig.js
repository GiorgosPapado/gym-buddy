// Anatomical pose solver for Mixamo-style skeletons.
//
// Poses are described in coach/physio terms (shoulder elevation, knee flexion,
// spine flexion, IK targets for planted hands/feet) and solved onto the bones.
// Everything is derived from the rest skeleton's world-space geometry, so any
// Mixamo-compatible avatar works regardless of its bones' local axis conventions.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s = new THREE.Vector3();

export const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

function qAxis(axis, rad) {
  return new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), rad);
}
function eulerQ(deg, order = 'YXZ') {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(deg[0] * DEG, deg[1] * DEG, deg[2] * DEG, order));
}
/** Quaternion of the orthonormal basis (a, b⊥a, a×b). */
function basisQ(a, b) {
  const x = a.clone().normalize();
  const y = b.clone().addScaledVector(x, -b.dot(x));
  if (y.lengthSq() < 1e-10) y.copy(Math.abs(x.y) < 0.9 ? Y : Z).addScaledVector(x, -x.dot(Math.abs(x.y) < 0.9 ? Y : Z));
  y.normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
/** Rotation taking frame (a0,b0) onto frame (a1,b1). */
function frameMap(a0, b0, a1, b1) {
  return basisQ(a1, b1).multiply(basisQ(a0, b0).invert());
}
function rotate(v, axis, rad) {
  return v.clone().applyQuaternion(qAxis(axis, rad));
}
function perp(v, n) {
  // component of v perpendicular to unit n, normalized (may be zero length)
  const r = v.clone().addScaledVector(n, -v.dot(n));
  const l = r.length();
  return l > 1e-6 ? r.multiplyScalar(1 / l) : r;
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];

export class Rig {
  /**
   * @param {THREE.Object3D} model gltf.scene (must be parented to an identity transform)
   * @param {THREE.AnimationClip[]} clips
   */
  constructor(model, clips = []) {
    this.model = model;
    this.bones = {};
    this.meshes = [];
    model.traverse((o) => {
      if (o.isBone) {
        const key = o.name.replace(/^.*mixamorig\d*[:_]?/i, '');
        if (!this.bones[key]) this.bones[key] = o;
      }
      if (o.isSkinnedMesh) this.meshes.push(o);
    });
    const need = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot'];
    for (const n of need) if (!this.bones[n]) throw new Error('Avatar is missing bone ' + n + ' (needs a Mixamo-compatible skeleton)');

    // Bring into a clean T-pose if the file ships one.
    const tpose = clips.find((c) => /t-?pose/i.test(c.name));
    if (tpose) {
      const mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(tpose).play();
      mixer.update(0);
      mixer.stopAllAction();
    }
    model.updateMatrixWorld(true);

    this.order = []; // bones in hierarchy order
    model.traverse((o) => { if (o.isBone) this.order.push(o); });
    this.rest = new Map();
    for (const b of this.order) {
      this.rest.set(b, {
        q: b.quaternion.clone(),
        p: b.position.clone(),
        wq: b.getWorldQuaternion(new THREE.Quaternion()),
        wp: b.getWorldPosition(new THREE.Vector3()),
      });
    }
    this._calibrate();
  }

  wp(name) { return this.rest.get(this.bones[name]).wp.clone(); }

  _calibrate() {
    const B = this.bones;
    const hipsY = this.wp('Hips').y;
    const footY = this.wp('LeftFoot').y;
    this.dims = {
      hipsY,
      ankleY: footY,
      shoulderY: this.wp('LeftArm').y,
      headTopY: B.HeadTop_End ? this.wp('HeadTop_End').y : this.wp('Head').y + 0.2,
      hipHalf: Math.abs(this.wp('LeftUpLeg').x),
      shoulderHalf: Math.abs(this.wp('LeftArm').x),
    };
    this.limbs = {};
    for (const [side, S, s] of [['L', 'Left', 1], ['R', 'Right', -1]]) {
      for (const kind of ['arm', 'leg']) {
        const up = B[S + (kind === 'arm' ? 'Arm' : 'UpLeg')];
        const lo = B[S + (kind === 'arm' ? 'ForeArm' : 'Leg')];
        const end = B[S + (kind === 'arm' ? 'Hand' : 'Foot')];
        const P0 = this.rest.get(up).wp, P1 = this.rest.get(lo).wp, P2 = this.rest.get(end).wp;
        const u0 = P1.clone().sub(P0).normalize();
        const l0 = P2.clone().sub(P1).normalize();
        const limb = {
          kind, side, s, up, lo, end,
          a: P1.distanceTo(P0), b: P2.distanceTo(P1),
          u0, l0, A0u: perp(Z, u0), A0l: perp(Z, l0),
        };
        if (kind === 'arm') {
          limb.clav = B[S + 'Shoulder'];
          const mid = B[S + 'HandMiddle1'], idx = B[S + 'HandIndex1'], pin = B[S + 'HandPinky1'];
          const pw = this.rest.get(end).wp;
          limb.f0 = mid ? this.rest.get(mid).wp.clone().sub(pw).normalize() : l0.clone();
          // palm normal: T-pose palms face down; derive sign-robustly from finger spread when available
          let n0 = new THREE.Vector3(0, -1, 0);
          if (idx && pin) {
            const across = this.rest.get(pin).wp.clone().sub(this.rest.get(idx).wp);
            const c = new THREE.Vector3().crossVectors(limb.f0, across).normalize();
            n0 = c.y < 0 ? c : c.negate();
          }
          limb.n0 = perp(n0, limb.f0);
          limb.fingers = this._fingerChains(S, limb);
        } else {
          limb.toe = B[S + 'ToeBase'];
          const toePos = limb.toe ? this.rest.get(limb.toe).wp : P2.clone().add(Z);
          limb.f0 = toePos.clone().sub(P2).normalize();
        }
        this.limbs[side + kind] = limb;
      }
    }
    this._buildSamples();
    const restMinY = this._lowestOf(this.allVerts());
    const toeW = this.limbs.Lleg.toe ? this.rest.get(this.limbs.Lleg.toe).wp : null;
    const fw = this.limbs.Lleg.f0;
    const hipsW = this.wp('Hips');
    const legMid = this.wp('LeftUpLeg').add(this.wp('RightUpLeg')).multiplyScalar(0.5);
    const shMid = this.wp('LeftArm').add(this.wp('RightArm')).multiplyScalar(0.5);
    Object.assign(this.dims, {
      restMinY,
      ankleH: footY - restMinY,
      kneeH: this.wp('LeftLeg').y - restMinY,
      toeH: toeW ? toeW.y - restMinY : 0.03,
      footLen: toeW ? toeW.distanceTo(this.wp('LeftFoot')) : 0.15,
      footPitch: Math.asin(THREE.MathUtils.clamp(-fw.y, -1, 1)) / DEG, // deg the foot->toe vector points below horizontal at rest
      wristH: 0.04,
      rest: { hips: hipsW, legMid, shoulderMid: shMid, shoulderL: this.wp('LeftArm'), shoulderR: this.wp('RightArm'),
        hipOffset: hipsW.clone().sub(legMid), chestOffset: shMid.clone().sub(hipsW) },
    });
    this._sv = new THREE.Vector3();
  }

  /** Ground-contact vertex set: per-bone-cluster extremes in 26 directions + a coarse stride sample. */
  _buildSamples() {
    this.samples = [];
    const dirs = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push(new THREE.Vector3(x, y, z).normalize());
    const p = new THREE.Vector3();
    for (const m of this.meshes) {
      const pos = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      const n = pos.count;
      const best = new Map(); // bone idx -> per-direction [score, vertex]
      const keep = new Set();
      for (let i = 0; i < n; i++) {
        if (i % Math.max(1, Math.floor(n / 600)) === 0) keep.add(i);
        if (!si) continue;
        let bi = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
        p.fromBufferAttribute(pos, i);
        let arr = best.get(bi);
        if (!arr) { arr = dirs.map(() => [-Infinity, -1, -Infinity, -1]); best.set(bi, arr); }
        dirs.forEach((d, j) => {
          const sc = p.dot(d), e = arr[j];
          if (sc > e[0]) { e[2] = e[0]; e[3] = e[1]; e[0] = sc; e[1] = i; } else if (sc > e[2]) { e[2] = sc; e[3] = i; }
        });
      }
      for (const arr of best.values()) for (const e of arr) { if (e[1] >= 0) keep.add(e[1]); if (e[3] >= 0) keep.add(e[3]); }
      for (const i of keep) this.samples.push([m, i]);
    }
  }
  allVerts() {
    const out = [];
    for (const m of this.meshes) for (let i = 0; i < m.geometry.attributes.position.count; i++) out.push([m, i]);
    return out;
  }
  _lowestOf(list) {
    let min = Infinity;
    const v = this._sv || (this._sv = new THREE.Vector3());
    for (const [m, i] of list) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld);
      if (v.y < min) min = v.y;
    }
    return min;
  }

  _fingerChains(S, limb) {
    const chains = [];
    for (const f of ['Thumb', ...FINGERS]) {
      const segs = [1, 2, 3].map((i) => this.bones[S + 'Hand' + f + i]).filter(Boolean);
      if (!segs.length) continue;
      const tipB = this.bones[S + 'Hand' + f + '4'];
      const segAxes = segs.map((bone, i) => {
        const p = this.rest.get(bone).wp;
        const next = segs[i + 1] || tipB;
        const dir = next ? this.rest.get(next).wp.clone().sub(p).normalize() : limb.f0.clone();
        // curl rotates the finger toward the palm side
        let n = limb.n0.clone();
        if (f === 'Thumb') {
          // thumb curls across the palm, toward the pinky side and palm
          const across = this.bones[S + 'HandPinky1']
            ? this.rest.get(this.bones[S + 'HandPinky1']).wp.clone().sub(this.rest.get(this.bones[S + 'HandIndex1']).wp).normalize()
            : limb.n0.clone();
          n = limb.n0.clone().multiplyScalar(0.55).add(across.multiplyScalar(0.45)).normalize();
        }
        return new THREE.Vector3().crossVectors(dir, n).normalize();
      });
      chains.push({ name: f, segs, segAxes });
    }
    return chains;
  }

  // ---- low-level helpers ------------------------------------------------
  _upd(b) {
    b.updateMatrix();
    b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
  }
  _worldQ(o, out = new THREE.Quaternion()) {
    o.matrixWorld.decompose(_v, out, _s);
    return out;
  }
  _worldP(o, out = new THREE.Vector3()) {
    return out.setFromMatrixPosition(o.matrixWorld);
  }
  /** Set a bone's world rotation. Parent must be up to date. */
  _setWorldQ(b, qw) {
    const pq = this._worldQ(b.parent, _q2);
    b.quaternion.copy(pq.invert().multiply(qw));
    this._upd(b);
  }
  /** Rotate a bone by D expressed in its rest world frame (carried by its parents). */
  _delta(b, D) {
    const r = this.rest.get(b);
    b.quaternion.copy(r.q).multiply(r.wq.clone().invert().multiply(D).multiply(r.wq));
    this._upd(b);
  }
  _deltaChildrenUpd(b) {
    // refresh descendants' world matrices after a parent changed
    b.updateMatrixWorld(true);
  }

  /** Apply a fully normalized pose (see pose.js). */
  solve(P) {
    const B = this.bones;
    for (const b of this.order) {
      const r = this.rest.get(b);
      b.quaternion.copy(r.q);
      b.position.copy(r.p);
    }
    this.model.updateMatrixWorld(true);

    // --- pelvis / root
    const Qroot = eulerQ(P.root.rot);
    const hips = B.Hips;
    const rh = this.rest.get(hips);
    this._setWorldQ(hips, Qroot.clone().multiply(rh.wq));
    const target = v3(P.root.pos);
    hips.parent.worldToLocal(target);
    hips.position.copy(target);
    this._upd(hips);
    hips.updateMatrixWorld(true);

    // --- spine: flexion(+fwd), side bend(+left), rotation(+left)
    const sp = P.spine;
    const sw = [0.3, 0.33, 0.37];
    ['Spine', 'Spine1', 'Spine2'].forEach((n, i) => {
      if (!B[n]) return;
      this._delta(B[n], eulerQ([sp[0] * sw[i], sp[2] * sw[i], -sp[1] * sw[i]]));
    });
    const hd = P.head;
    this._delta(B.Neck, eulerQ([hd[0] * 0.45, hd[2] * 0.45, -hd[1] * 0.45]));
    this._delta(B.Head, eulerQ([hd[0] * 0.55, hd[2] * 0.55, -hd[1] * 0.55]));
    B.Spine.updateMatrixWorld(true);

    const pelvisQ = this._worldQ(hips).multiply(rh.wq.clone().invert());
    const chestQ = this._worldQ(B.Spine2).multiply(this.rest.get(B.Spine2).wq.clone().invert());

    for (const side of ['L', 'R']) {
      this._solveArm(this.limbs[side + 'arm'], P['arm' + side], chestQ, P);
      this._solveLeg(this.limbs[side + 'leg'], P['leg' + side], pelvisQ, Qroot, P);
    }
    this.model.updateMatrixWorld(true);

    if (P.ground !== false) {
      const minY = this.lowestPoint();
      const lift = (P.lift || 0) + (P.floorY || 0) - minY;
      const wpos = this._worldP(hips).add(new THREE.Vector3(0, lift, 0));
      hips.parent.worldToLocal(wpos);
      hips.position.copy(wpos);
      hips.updateMatrixWorld(true);
    }
  }

  /** Lowest skinned-vertex world Y (sampled on cluster extremes; exact enough for contact). */
  lowestPoint() { return this._lowestOf(this.samples); }

  /** Compute upper/lower limb directions from FK angles or IK target. Returns world-space vectors. */
  _limbDirs(L, S, frameQ) {
    const s = L.s;
    const isArm = L.kind === 'arm';
    let u, A, l, Al;
    if (S.ik) {
      const P0 = this._worldP(L.up);
      const T = v3(S.ik);
      const d = T.clone().sub(P0);
      const len = d.length();
      const t = d.multiplyScalar(1 / Math.max(len, 1e-6));
      const dist = THREE.MathUtils.clamp(len, Math.abs(L.a - L.b) + 1e-3, (L.a + L.b) * 0.99995);
      let p = perp(v3(S.pole), t);
      if (p.lengthSq() < 0.5) p = perp(isArm ? new THREE.Vector3(0, -1, -1) : Z, t);
      const cosA = THREE.MathUtils.clamp((L.a * L.a + dist * dist - L.b * L.b) / (2 * L.a * dist), -1, 1);
      const sinA = Math.sqrt(1 - cosA * cosA);
      const K = P0.clone().addScaledVector(t, L.a * cosA).addScaledVector(p, L.a * sinA);
      u = K.clone().sub(P0).normalize();
      l = P0.clone().addScaledVector(t, dist).sub(K).normalize();
      const bend = perp(l, u);
      if (isArm) A = bend.lengthSq() > 1e-6 ? bend : perp(p.clone().negate(), u);
      else A = bend.lengthSq() > 1e-6 ? bend.negate() : perp(p, u);
      // A is anterior of the upper segment; derive anterior of lower segment
      Al = isArm ? perp(u.clone().negate(), l) : perp(u, l);
      if (Al.lengthSq() < 1e-6) Al = A.clone();
      // optional twist of the whole limb plane is implied by the pole
      return { u, A, l, Al };
    }
    // FK: elevation within a plane (0 = forward, 90 = to the side, 180 = backward)
    const D = new THREE.Vector3(0, -1, 0);
    const Lat = new THREE.Vector3(s, 0, 0);
    const pl = S.plane * DEG;
    const Pd = Z.clone().multiplyScalar(Math.cos(pl)).addScaledVector(Lat, Math.sin(pl));
    let axis = new THREE.Vector3().crossVectors(D, Pd);
    if (axis.lengthSq() < 1e-8) axis = X.clone();
    u = rotate(D, axis, S.elev * DEG);
    A = rotate(Z, axis, S.elev * DEG);
    A = rotate(A, u, -s * S.rot * DEG); // +rot = external rotation
    const e = S.bend * DEG;
    if (isArm) {
      l = u.clone().multiplyScalar(Math.cos(e)).addScaledVector(A, Math.sin(e));
      Al = A.clone().multiplyScalar(Math.cos(e)).addScaledVector(u, -Math.sin(e));
    } else {
      l = u.clone().multiplyScalar(Math.cos(e)).addScaledVector(A, -Math.sin(e));
      Al = A.clone().multiplyScalar(Math.cos(e)).addScaledVector(u, Math.sin(e));
    }
    const F = S.frame === 'world' ? new THREE.Quaternion() : frameQ;
    return { u: u.applyQuaternion(F), A: A.applyQuaternion(F), l: l.applyQuaternion(F), Al: Al.applyQuaternion(F) };
  }

  _applyLimb(L, dirs) {
    const ru = this.rest.get(L.up), rl = this.rest.get(L.lo);
    const Rup = frameMap(L.u0, L.A0u, dirs.u, dirs.A);
    this._setWorldQ(L.up, Rup.multiply(ru.wq.clone()));
    const Rlo = frameMap(L.l0, L.A0l, dirs.l, dirs.Al);
    return Rlo;
  }

  _solveArm(L, S, chestQ, P) {
    const s = L.s;
    // clavicle: auto-elevate when the arm goes overhead
    let elevEst = S.elev;
    if (S.ik) {
      const sh = this._worldP(L.up);
      const dn = new THREE.Vector3(0, -1, 0).applyQuaternion(chestQ);
      elevEst = Math.acos(THREE.MathUtils.clamp(v3(S.ik).sub(sh).normalize().dot(dn), -1, 1)) / DEG;
    }
    if (L.clav) {
      const auto = THREE.MathUtils.clamp((elevEst - 75) / 105, 0, 1) * 16;
      const shrug = (S.shrug || 0) + auto;
      const D = qAxis(Z, s * shrug * DEG).multiply(qAxis(Y, -s * (S.prot || 0) * DEG));
      this._delta(L.clav, D);
      L.clav.updateMatrixWorld(true);
    }
    const dirs = this._limbDirs(L, S, chestQ);
    const Rlo = this._applyLimb(L, dirs);
    const rl = this.rest.get(L.lo), rh = this.rest.get(L.end);
    // forearm pronation/supination: + supinates (palm turns toward the elbow crease side)
    const palmN = L.n0.clone().applyQuaternion(Rlo);
    const supAxis = new THREE.Vector3().crossVectors(palmN, dirs.Al);
    if (supAxis.lengthSq() < 1e-8) supAxis.copy(dirs.l);
    supAxis.normalize();
    const sup = (S.sup || 0) * DEG;
    const qForeTwist = qAxis(supAxis, sup * 0.5);
    this._setWorldQ(L.lo, qForeTwist.clone().multiply(Rlo).multiply(rl.wq.clone()));
    L.lo.updateMatrixWorld(true);

    let handQ;
    if (S.handWorld) {
      const [fwd, palm] = S.handWorld;
      handQ = frameMap(L.f0, L.n0, v3(fwd), v3(palm)).multiply(rh.wq.clone());
    } else {
      handQ = qAxis(supAxis, sup).multiply(Rlo).multiply(rh.wq.clone());
      const n = L.n0.clone().applyQuaternion(qAxis(supAxis, sup)).applyQuaternion(Rlo);
      // wrist flexion: fingers toward the palm (+) / back of hand (−)
      if (S.wflex) handQ = qAxis(new THREE.Vector3().crossVectors(dirs.l, n), S.wflex * DEG).multiply(handQ);
      if (S.wdev) handQ = qAxis(n, s * S.wdev * DEG).multiply(handQ);
      if (S.level) {
        // Auto-level: roll the hand about the forearm so the grip axis (dumbbell bar) is as horizontal as the joint
        // allows (clamped), whatever the avatar's rest hand roll. level 0..1 scales the correction.
        const a = this._gripLocal(L).axis.clone().applyQuaternion(handQ);
        const l = dirs.l;
        const al = a.dot(l);
        const C0 = al * l.y, A1 = a.y - C0, B1 = new THREE.Vector3().crossVectors(l, a).y;
        const R = Math.hypot(A1, B1);
        let th = 0;
        if (R > 1e-6) {
          const ph = Math.atan2(B1, A1);
          // A1 cos(th) + B1 sin(th) = R cos(th - ph) = -C0
          const k = THREE.MathUtils.clamp(-C0 / R, -1, 1);
          const t1 = ph + Math.acos(k), t2 = ph - Math.acos(k);
          const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
          th = Math.abs(wrap(t1)) < Math.abs(wrap(t2)) ? wrap(t1) : wrap(t2);
        }
        th = THREE.MathUtils.clamp(th, -35 * DEG, 35 * DEG);
        handQ = qAxis(l, th * S.level).multiply(handQ);
        // residual (forearm near vertical: rolling about it cannot level the bar): small wrist tilt, same clamp
        const a2 = this._gripLocal(L).axis.clone().applyQuaternion(handQ);
        const ah = new THREE.Vector3(a2.x, 0, a2.z);
        if (ah.lengthSq() > 1e-6) {
          ah.normalize();
          const resid = new THREE.Quaternion().setFromUnitVectors(a2, ah);
          const ang = 2 * Math.acos(THREE.MathUtils.clamp(resid.w, -1, 1));
          if (ang > 1e-4 && ang < 35 * DEG) handQ = new THREE.Quaternion().slerp(resid, S.level).multiply(handQ);
        }
      }
    }
    this._setWorldQ(L.end, handQ);
    L.end.updateMatrixWorld(true);
    this._fingers(L, S.grip ?? 0.25, S.spread ?? 0);
  }

  _fingers(L, curl, spread) {
    const F = { Thumb: [0.35, 0.45, 0.5], Index: [0.9, 1.25, 0.8], Middle: [0.95, 1.3, 0.8], Ring: [1.0, 1.3, 0.8], Pinky: [1.05, 1.3, 0.8] };
    const fist = Math.max(0, curl);
    for (const ch of L.fingers) {
      const k = F[ch.name];
      ch.segs.forEach((bone, i) => {
        let ang = fist * k[i] * 65 * DEG;
        if (ch.name === 'Thumb' && i === 0) ang = fist * 25 * DEG;
        let D = qAxis(ch.segAxes[i], ang);
        if (i === 0 && spread && ch.name !== 'Thumb') {
          const order = { Index: -1, Middle: -0.3, Ring: 0.4, Pinky: 1 }[ch.name];
          D = qAxis(L.n0, L.s * order * spread * 12 * DEG).multiply(D);
        }
        this._delta(bone, D);
      });
    }
    L.end.updateMatrixWorld(true);
  }

  _solveLeg(L, S, pelvisQ, Qroot, P) {
    const dirs = this._limbDirs(L, S, pelvisQ);
    const Rlo = this._applyLimb(L, dirs);
    const rl = this.rest.get(L.lo), rf = this.rest.get(L.end);
    // shin twist follows the hinge; no extra twist
    this._setWorldQ(L.lo, Rlo.clone().multiply(rl.wq.clone()));
    L.lo.updateMatrixWorld(true);

    let footQ;
    const yaw = (S.footYaw ?? 0) * L.s;
    if (S.flat) {
      // foot sole parallel to floor, heel raised by `heel` degrees (toes stay down)
      const rootYaw = P.root.rot[1];
      footQ = eulerQ([S.heel || 0, rootYaw + yaw, 0]).multiply(rf.wq.clone());
    } else if (S.footWorld) {
      footQ = eulerQ(S.footWorld).multiply(rf.wq.clone());
    } else {
      footQ = Rlo.clone().multiply(rf.wq.clone());
      // ankle: + dorsiflexion (toes toward shin)
      const fwd = L.f0.clone().applyQuaternion(Rlo);
      const ax = new THREE.Vector3().crossVectors(fwd, dirs.l.clone().negate());
      if (ax.lengthSq() > 1e-8 && S.ankle) footQ = qAxis(ax, S.ankle * DEG).multiply(footQ);
    }
    this._setWorldQ(L.end, footQ);
    L.end.updateMatrixWorld(true);
    if (L.toe) {
      const rt = this.rest.get(L.toe);
      if (S.flat || S.toeFlat) {
        this._setWorldQ(L.toe, eulerQ([0, P.root.rot[1] + yaw, 0]).multiply(rt.wq.clone()));
      } else if (S.toe) {
        // + = toe extension (toes bend up), hinge about the rest lateral axis, carried by the foot
        this._delta(L.toe, qAxis(X, -S.toe * DEG));
      }
      L.toe.updateMatrixWorld(true);
    }
  }

  /** Hand-local grip point / bar axis / finger direction, measured once from the rest pose. */
  _gripLocal(L) {
    if (!L._grip) {
      const side = L.side;
      const rh = this.rest.get(L.end);
      const B = this.bones, S = side === 'L' ? 'Left' : 'Right';
      const mid = B[S + 'HandMiddle1'], idx = B[S + 'HandIndex1'], pin = B[S + 'HandPinky1'];
      const pHand = rh.wp;
      const pMid = mid ? this.rest.get(mid).wp : pHand.clone().addScaledVector(L.f0, 0.09);
      const grip = pHand.clone().lerp(pMid, 0.62).addScaledVector(L.n0, 0.03);
      let across = Z.clone();
      if (idx && pin) {
        // The index->pinky root line is splayed differently on every avatar (about 3-25 degrees off perpendicular to the
        // hand's long axis). Use the idealised bar axis (perpendicular to the finger direction, in the palm plane), with
        // the sign taken from the measured line, so a neutral wrist holds a dumbbell the same way on every avatar.
        const meas = this.rest.get(pin).wp.clone().sub(this.rest.get(idx).wp);
        across = new THREE.Vector3().crossVectors(L.n0, L.f0).normalize();
        if (across.dot(meas) < 0) across.negate();
      }
      const inv = rh.wq.clone().invert();
      L._grip = {
        pos: grip.sub(pHand).applyQuaternion(inv),
        axis: across.applyQuaternion(inv),
        fwd: L.f0.clone().applyQuaternion(inv),
      };
    }
    return L._grip;
  }

  /** World transform of a grip point in a hand (for dumbbells / bands). */
  gripFrame(side) {
    const L = this.limbs[side + 'arm'];
    this._gripLocal(L);
    const hq = this._worldQ(L.end);
    const hp = this._worldP(L.end);
    return {
      pos: L._grip.pos.clone().applyQuaternion(hq).add(hp),
      axis: L._grip.axis.clone().applyQuaternion(hq),
      fwd: L._grip.fwd.clone().applyQuaternion(hq),
      quat: hq,
    };
  }

  bonePos(name) {
    return this._worldP(this.bones[name]);
  }
}
