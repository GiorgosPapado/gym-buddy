// Loads the compact body assets (public/models/body/body.json + body.bin) in the browser (fetch) and in Node (fs).
// body.bin is a zlib-deflated blob; section offsets and the target index live in body.json (see scripts/build-body.mjs).

const cache = new Map();

const isNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof window === 'undefined';

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Response(stream).arrayBuffer();
}

/** Node: baseUrl is a file path, a file: URL (string or URL) or an http(s) URL; it points at the `public/` folder. */
async function readNode(baseUrl, rel) {
  const s = String(baseUrl);
  if (/^https?:/i.test(s)) {
    const res = await fetch(new URL(`models/body/${rel}`, s.endsWith('/') ? s : s + '/'));
    if (!res.ok) throw new Error(`body asset ${rel}: HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
  const modName = 'node:fs/promises', urlName = 'node:url';
  const fs = await import(/* @vite-ignore */ modName);
  const { fileURLToPath } = await import(/* @vite-ignore */ urlName);
  const dir = s.startsWith('file:') ? fileURLToPath(new URL(s.endsWith('/') ? s : s + '/')) : s;
  const sep = /[\\/]$/.test(dir) ? '' : '/';
  return new Uint8Array(await fs.readFile(`${dir}${sep}models/body/${rel}`));
}

async function readBrowser(baseUrl, rel, json) {
  const res = await fetch(`${baseUrl}models/body/${rel}`);
  if (!res.ok) throw new Error(`body asset ${rel}: HTTP ${res.status}`);
  return json ? res.json() : new Uint8Array(await res.arrayBuffer());
}

function decode(meta, raw) {
  const buf = raw.buffer;
  const view = (Type, name) => {
    const [off, n] = meta.sections[name];
    return new Type(buf, off, n);
  };
  const assets = {
    meta,
    basePos: view(Float32Array, 'basePos'),
    posIndex: view(Uint16Array, 'posIndex'),
    uv: view(Float32Array, 'uv'),
    index: view(Uint16Array, 'index'),
    skinIndex: view(Uint8Array, 'skinIndex'),
    skinWeight: view(Uint16Array, 'skinWeight'),
    boneNames: meta.bones.map((b) => b.name),
    _raw: raw,
    _targets: new Map(),
    _render: null,
  };
  return assets;
}

/** Decoded sparse target `{ idx: Uint16Array, dx, dy, dz: Int16Array }` (indices into the compact vertex set), cached. */
export function getTarget(assets, name) {
  const id = assets.meta.targets[name];
  if (id === undefined) return null;
  let t = assets._targets.get(id);
  if (!t) {
    const [gapOff, n, xOff, yOff, zOff] = assets.meta.targetData[id];
    const buf = assets._raw.buffer;
    const gap = new Uint16Array(buf, gapOff, n);
    const idx = new Uint16Array(n);
    let i = -1;
    for (let k = 0; k < n; k++) { i += gap[k]; idx[k] = i; }
    t = { idx, dx: new Int16Array(buf, xOff, n), dy: new Int16Array(buf, yOff, n), dz: new Int16Array(buf, zOff, n) };
    assets._targets.set(id, t);
  }
  return t;
}

/** Per-render-vertex skinning arrays, expanded once from the per-position data. */
export function getRenderSkin(assets) {
  if (!assets._render) {
    const { posIndex, skinIndex, skinWeight } = assets;
    const n = posIndex.length;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let r = 0; r < n; r++) {
      const v = posIndex[r];
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += skinWeight[v * 4 + k];
      for (let k = 0; k < 4; k++) {
        si[r * 4 + k] = skinIndex[v * 4 + k];
        sw[r * 4 + k] = sum > 0 ? skinWeight[v * 4 + k] / sum : 0;
      }
    }
    assets._render = { skinIndex: si, skinWeight: sw };
  }
  return assets._render;
}

/**
 * @param {string|URL} baseUrl browser: the app base (e.g. import.meta.env.BASE_URL, ends with '/'); Node: path or file URL of `public/`
 * @returns {Promise<object>} cached per baseUrl
 */
export function loadBodyAssets(baseUrl = './') {
  const key = String(baseUrl);
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      let meta, bytes;
      if (isNode) {
        meta = JSON.parse(new TextDecoder().decode(await readNode(baseUrl, 'body.json')));
        bytes = await readNode(baseUrl, 'body.bin');
      } else {
        [meta, bytes] = await Promise.all([readBrowser(key, 'body.json', true), readBrowser(key, 'body.bin', false)]);
      }
      const raw = new Uint8Array(await inflate(bytes));
      return decode(meta, raw);
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
