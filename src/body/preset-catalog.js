// Pure catalogue of hair / outfit presets for the self coach (phase 5).
// No DOM, no three.js. `label` is a getter that reads the active language (creator.<kind>.<id>).
import { t } from '../i18n/index.js';

const labelled = (kind, list) => list.map((x) => Object.defineProperty({ ...x }, 'label', { get: () => t(`creator.${kind}.${x.id}`), enumerable: true }));

export const HAIR_STYLES = labelled('hairStyle', [
  { id: 'none' },
  { id: 'buzz' },
  { id: 'short' },
  { id: 'bob' },
  { id: 'topknot' },
]);

export const HAIR_COLORS = labelled('hairColor', [
  { id: 'black', color: '#1a1614' },
  { id: 'dark-brown', color: '#3b2a20' },
  { id: 'brown', color: '#6a4630' },
  { id: 'blond', color: '#c9a45c' },
  { id: 'auburn', color: '#8a3d22' },
  { id: 'grey', color: '#9a9a9a' },
]);

export const OUTFITS = labelled('outfit', [
  { id: 'tank-shorts' },
  { id: 'tee-leggings' },
]);

export const OUTFIT_COLORS = labelled('outfitColor', [
  { id: 'grey-black', top: '#3d4046', bottom: '#15161a' },
  { id: 'white-navy', top: '#e8e8e8', bottom: '#1f2d4d' },
  { id: 'blue-grey', top: '#2f6fb0', bottom: '#4a4d54' },
  { id: 'red-black', top: '#b23a3a', bottom: '#15161a' },
  { id: 'green-charcoal', top: '#3f8a5a', bottom: '#2a2c30' },
  { id: 'purple-grey', top: '#7a4fa3', bottom: '#5a5d63' },
]);

export const DEFAULT_HAIR_STYLE = 'short';
export const DEFAULT_OUTFIT_STYLE = 'tank-shorts';

export const DEFAULT_LOOK = Object.freeze({
  hair: Object.freeze({ style: DEFAULT_HAIR_STYLE, color: HAIR_COLORS[1].color }),
  outfit: Object.freeze({
    style: DEFAULT_OUTFIT_STYLE,
    top: OUTFIT_COLORS[0].top,
    bottom: OUTFIT_COLORS[0].bottom,
  }),
});

const HEX = /^#[0-9a-f]{6}$/i;

/** True for a 6-digit '#rrggbb' hex colour string. */
export function isHexColor(v) {
  return typeof v === 'string' && HEX.test(v);
}

const hexOr = (v, fallback) => (isHexColor(v) ? v.toLowerCase() : fallback);
const idOr = (list, id, fallback) => (typeof id === 'string' && list.some((x) => x.id === id) ? id : fallback);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * Returns a complete, valid, fresh look `{ hair:{style,color}, outfit:{style,top,bottom} }`
 * from any input (partial, null, wrong types). Unknown ids and non-hex colours fall
 * back to DEFAULT_LOOK per field. Extra fields (params, skin, v ...) are dropped.
 */
export function normalizeLook(input) {
  const src = obj(input);
  const hair = obj(src.hair);
  const outfit = obj(src.outfit);
  return {
    hair: {
      style: idOr(HAIR_STYLES, hair.style, DEFAULT_LOOK.hair.style),
      color: hexOr(hair.color, DEFAULT_LOOK.hair.color),
    },
    outfit: {
      style: idOr(OUTFITS, outfit.style, DEFAULT_LOOK.outfit.style),
      top: hexOr(outfit.top, DEFAULT_LOOK.outfit.top),
      bottom: hexOr(outfit.bottom, DEFAULT_LOOK.outfit.bottom),
    },
  };
}
