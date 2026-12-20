// Phase 3: runs MediaPipe pose detection in the page. Everything is served from our own origin
// (public/vendor/mediapipe/), nothing is fetched from a CDN, and the photo never leaves the device.
// Browser only; loaded lazily from the creator screen.
import { ratiosFromLandmarks, MeasureError } from './measure.js';

/** The longest image side is scaled down to this before detection (landmarks are normalised, so ratios are unaffected). */
export const MAX_SIDE = 1280;
const NUM_POSES = 3;

// Resolved against the page URL, so both relative ('./') and absolute ('/app/') BASE_URL values work.
const root = () => new URL('vendor/mediapipe/', new URL(import.meta.env?.BASE_URL ?? './', location.href)).href;
let landmarkerPromise = null;

/** Creates (once) the pose landmarker. Rejects with MeasureError('unsupported') when wasm/GPU init fails. */
export function getLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const base = root();
      const { FilesetResolver, PoseLandmarker } = await import(/* @vite-ignore */ `${base}vision_bundle.mjs`);
      const fileset = await FilesetResolver.forVisionTasks(`${base}wasm`);
      return PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}pose_landmarker_full.task`, delegate: 'CPU' },
        runningMode: 'IMAGE', numPoses: NUM_POSES,
      });
    })().catch((e) => { landmarkerPromise = null; throw new MeasureError('unsupported', String(e && e.message || e)); });
  }
  return landmarkerPromise;
}

/** Area of the landmark bounding box (normalised units); used to pick the main person. */
export function poseArea(lm) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of lm) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  return x1 >= x0 && y1 >= y0 ? (x1 - x0) * (y1 - y0) : 0;
}

/** Index of the pose with the largest landmark bounding box, or -1 when there is none. */
export function pickMainPose(poses) {
  let best = -1, area = -1;
  (poses || []).forEach((lm, i) => { const a = poseArea(lm); if (a > area) { area = a; best = i; } });
  return best;
}

/**
 * @param {File|Blob} file photo chosen by the user.
 * @param {{view?: 'front'|'side'}} [opts]
 * Returns ratios (see measure.js) plus `people` (number of poses found). The bitmap is closed afterwards.
 */
export async function measurePhoto(file, { view = 'front' } = {}) {
  const lander = await getLandmarker();
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (e) {
    throw new MeasureError('decode', String(e && e.message || e)); // e.g. a format the browser cannot decode (HEIC)
  }
  try {
    let src = bmp, size = { w: bmp.width, h: bmp.height };
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale < 1) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      src = c; size = { w: c.width, h: c.height };
    }
    const res = lander.detect(src);
    const poses = res.landmarks || [];
    const i = pickMainPose(poses);
    if (i < 0) throw new MeasureError('no-person', 'no person found');
    const ratios = ratiosFromLandmarks(poses[i], size, { world: res.worldLandmarks?.[i], view });
    return { ...ratios, people: poses.length };
  } finally { bmp.close(); }
}
