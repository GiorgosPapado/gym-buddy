// Avatar preparation shared by the browser stage and the Node tests.
import { Rig } from './rig.js';

/** Reference rest hips height (T-pose, metres). All avatars are scaled to match so IK coordinates are portable. */
export const REF_HIPS_Y = 1.0262525;

/**
 * Scale `model` so its rest hips height equals REF_HIPS_Y, then build the Rig.
 * `model` must already be (or will be) under an identity-transform parent.
 */
export function buildRig(model, animations = []) {
  const probe = new Rig(model, animations);
  // Procedural bodies (Self) are built at true metric size so the height param is meaningful against absolute props.
  if (model.userData && model.userData.trueScale) return probe;
  const k = REF_HIPS_Y / probe.dims.hipsY;
  if (Math.abs(k - 1) > 1e-4) {
    model.scale.multiplyScalar(k);
    model.updateMatrixWorld(true);
    // Rebuild so all cached rest data is in the scaled space.
    return new Rig(model, animations);
  }
  return probe;
}
