// Helpers for the locale completeness tests: flatten a bundle into key -> leaf and compare two bundles.
export function flatten(value, prefix = '', out = {}) {
  if (Array.isArray(value)) {
    out[`${prefix}#length`] = value.length;
    value.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out[prefix] = value;
  }
  return out;
}

const placeholders = (s) => (typeof s === 'string' ? [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',') : '');

/** Problems of `bundle` against the reference bundle: missing, extra, empty, array length, placeholder mismatches. */
export function compareBundles(reference, bundle) {
  const ref = flatten(reference);
  const got = flatten(bundle);
  const problems = [];
  for (const k of Object.keys(ref)) {
    if (!(k in got)) problems.push(`missing ${k}`);
    else if (k.endsWith('#length') && ref[k] !== got[k]) problems.push(`length ${k}: ${ref[k]} vs ${got[k]}`);
    else if (placeholders(ref[k]) !== placeholders(got[k])) problems.push(`placeholders ${k}`);
  }
  for (const k of Object.keys(got)) if (!(k in ref)) problems.push(`extra ${k}`);
  for (const [k, v] of Object.entries(got)) if (typeof v === 'string' && v.trim() === '') problems.push(`empty ${k}`);
  return problems;
}
