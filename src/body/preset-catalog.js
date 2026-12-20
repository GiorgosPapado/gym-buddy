// Pure catalogue of hair / outfit presets for the self coach (phase 5).
// No DOM, no three.js. UI labels are Greek; identifiers and comments are English.

export const HAIR_STYLES = [
  { id: 'none', label: 'Χωρίς μαλλιά' },
  { id: 'buzz', label: 'Πολύ κοντά' },
  { id: 'short', label: 'Κοντά' },
  { id: 'bob', label: 'Καρέ' },
  { id: 'topknot', label: 'Κότσος' },
];

export const HAIR_COLORS = [
  { id: 'black', label: 'Μαύρο', color: '#1a1614' },
  { id: 'dark-brown', label: 'Σκούρο καστανό', color: '#3b2a20' },
  { id: 'brown', label: 'Καστανό', color: '#6a4630' },
  { id: 'blond', label: 'Ξανθό', color: '#c9a45c' },
  { id: 'auburn', label: 'Κοκκινωπό', color: '#8a3d22' },
  { id: 'grey', label: 'Γκρι', color: '#9a9a9a' },
];

export const OUTFITS = [
  { id: 'tank-shorts', label: 'Αμάνικο + σορτς' },
  { id: 'tee-leggings', label: 'Κοντομάνικο + κολάν 3/4' },
];

export const OUTFIT_COLORS = [
  { id: 'grey-black', label: 'Γκρι / μαύρο', top: '#3d4046', bottom: '#15161a' },
  { id: 'white-navy', label: 'Λευκό / μπλε', top: '#e8e8e8', bottom: '#1f2d4d' },
  { id: 'blue-grey', label: 'Μπλε / γκρι', top: '#2f6fb0', bottom: '#4a4d54' },
  { id: 'red-black', label: 'Κόκκινο / μαύρο', top: '#b23a3a', bottom: '#15161a' },
  { id: 'green-charcoal', label: 'Πράσινο / ανθρακί', top: '#3f8a5a', bottom: '#2a2c30' },
  { id: 'purple-grey', label: 'Μωβ / γκρι', top: '#7a4fa3', bottom: '#5a5d63' },
];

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
