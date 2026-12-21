// Human-review ledger for safety-relevant text: { locale: { key: sourceHash } }.
// A key is reviewed when its recorded hash equals the hash of the CURRENT English source text,
// so changing the English text invalidates earlier reviews. An empty ledger keeps es, de and sr in beta.
// Keys are the ones returned by safetyEntries() in index.js (safety notice, cuff lines, per-exercise safety).
export const REVIEWED = {
  // es: { 'content.safety.notice': '1a2b3c4d' },
};

/** Small stable text hash (FNV-1a, 32 bit, hex). */
export function hashText(s) {
  let h = 0x811c9dc5;
  const str = String(s);
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
