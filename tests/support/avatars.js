// Shared avatar setup for the Node tests: the built-at-runtime 'Self' body at several builds. Pure Node, no GPU.
import * as THREE from 'three';
import { buildRig } from '../../src/rig/avatar.js';
import { loadBodyAssets } from '../../src/body/assets.js';
import { buildBody } from '../../src/body/build.js';
import { defaultParams } from '../../src/body/params.js';
import { DEFAULT_LOOK, normalizeLook } from '../../src/body/preset-catalog.js';

const PUBLIC = new URL('../../public/', import.meta.url);

/** Avatars every animation test runs on. 'Self' is the parametric body with default params. */
export const AVATARS = ['Self', 'Self-F', 'Self-155', 'Self-200'];

/** Self at other builds: average female, small female and tall male. */
export const SELF_VARIANTS = {
  'Self-F': { height: 165, gender: 0 },
  'Self-155': { height: 155, gender: 0 },
  'Self-200': { height: 200, gender: 1 },
};

/** Build the Self body (default params unless given) wrapped like the stage does, and return its Rig. */
export async function setupSelf(params = {}, opts = {}) {
  const assets = await loadBodyAssets(PUBLIC);
  // dressed by default (DEFAULT_LOOK); pass { look: null } for the bare body
  const o = { look: normalizeLook(DEFAULT_LOOK), ...opts };
  const model = buildBody(assets, { ...defaultParams(), ...params }, o);
  const root = new THREE.Group();
  root.add(model);
  return buildRig(model, []);
}

/** @returns {Promise<import('../../src/rig/rig.js').Rig>} */
export async function setupAvatar(name) {
  if (name === 'Self') return setupSelf();
  if (SELF_VARIANTS[name]) return setupSelf(SELF_VARIANTS[name]);
  throw new Error(`unknown test avatar ${name}`);
}
