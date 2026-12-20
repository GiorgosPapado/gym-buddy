// Pins the generated graphics: sizes, safe zones, determinism, that the committed files match
// scripts/make-icons.mjs and that no template art is left. Pure (Node built-ins only).
// Run: node --test tests/icons.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  rasterSpecs, render, encodePng, iconSvg, inMark, SVG_PATH,
} from '../scripts/make-icons.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(root + path);
const text = (path) => read(path).toString('utf8').replace(/\r\n/g, '\n');
const RES = 'android/app/src/main/res';
const specs = rasterSpecs();
const spec = (path) => specs.find((s) => s.path === path);

/** Decodes the RGBA, filter-0 PNGs that the generator writes. */
function decode(path) {
  const file = read(path);
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
  const idat = [];
  for (let o = 8; o < file.length; o += file.readUInt32BE(o) + 12) {
    if (file.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(file.subarray(o + 8, o + 8 + file.readUInt32BE(o)));
  }
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    assert.equal(raw[row], 0, `${path}: filter type of row ${y}`);
    raw.copy(pixels, y * width * 4, row + 1, row + 1 + width * 4);
  }
  return { width, height, pixels };
}

/** Largest distance from the centre of a pixel that shows any of the mark. */
function markReach({ width, height, pixels }) {
  let reach = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const teal = pixels[o + 3] > 0 && pixels[o + 1] > 100;
      if (teal) reach = Math.max(reach, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2));
    }
  }
  return reach;
}

test('every raster has its expected size', () => {
  const expected = {
    'public/icons/icon-192.png': [192, 192],
    'public/icons/icon-512.png': [512, 512],
    'public/icons/maskable-512.png': [512, 512],
  };
  const densities = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
  for (const [d, [legacy, adaptive]] of Object.entries(densities)) {
    expected[`${RES}/mipmap-${d}/ic_launcher.png`] = [legacy, legacy];
    expected[`${RES}/mipmap-${d}/ic_launcher_round.png`] = [legacy, legacy];
    expected[`${RES}/mipmap-${d}/ic_launcher_foreground.png`] = [adaptive, adaptive];
  }
  const splash = { mdpi: [480, 320], hdpi: [800, 480], xhdpi: [1280, 720], xxhdpi: [1600, 960], xxxhdpi: [1920, 1280] };
  expected[`${RES}/drawable/splash.png`] = [480, 320];
  for (const [d, [long, short]] of Object.entries(splash)) {
    expected[`${RES}/drawable-land-${d}/splash.png`] = [long, short];
    expected[`${RES}/drawable-port-${d}/splash.png`] = d === 'mdpi' ? [320, 480] : [short, long];
  }
  assert.deepEqual(specs.map((s) => s.path).sort(), Object.keys(expected).sort());
  for (const [path, size] of Object.entries(expected)) {
    const { width, height } = decode(path);
    assert.deepEqual([width, height], size, path);
  }
});

test('committed graphics match what the generator draws', () => {
  for (const s of specs) assert.ok(decode(s.path).pixels.equals(render(s)), `${s.path} is stale: run scripts/make-icons.mjs`);
  assert.equal(text(SVG_PATH), iconSvg());
});

test('rendering is byte-identical from run to run', () => {
  const s = spec('public/icons/icon-192.png');
  const once = () => encodePng(s.width, s.height, render(s));
  assert.ok(once().equals(once()));
});

test('the mark stays inside the maskable and adaptive safe zones', () => {
  assert.ok(markReach(decode('public/icons/maskable-512.png')) <= 512 * 0.4);
  for (const s of specs.filter((x) => x.path.endsWith('_foreground.png'))) {
    const reach = markReach(decode(s.path));
    assert.ok(reach <= (s.width * 33) / 108, `${s.path}: ${reach}`);
    assert.ok(reach > s.width * 0.25, `${s.path}: mark missing`);
  }
});

test('the figure does not touch the ring', () => {
  // Sample the gap just inside the ring's inner edge (0.86): it must be empty all round.
  for (let deg = 0; deg < 360; deg++) {
    const a = (deg * Math.PI) / 180;
    assert.equal(inMark(0.83 * Math.cos(a), 0.83 * Math.sin(a)), false, `figure reaches the ring at ${deg} degrees`);
  }
});

test('Android resources hold no template art', () => {
  const found = readdirSync(root + RES, { recursive: true })
    .map((p) => `${RES}/${p.replaceAll('\\', '/')}`)
    .filter((p) => p.endsWith('.png'));
  assert.deepEqual(found.sort(), specs.map((s) => s.path).filter((p) => p.startsWith(RES)).sort());
  assert.equal(existsSync(`${root}${RES}/drawable-v24/ic_launcher_foreground.xml`), false);
  assert.equal(existsSync(`${root}${RES}/drawable/ic_launcher_background.xml`), false);
});

test('adaptive icon and page wiring', () => {
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    const xml = text(`${RES}/mipmap-anydpi-v26/${name}.xml`);
    assert.match(xml, /<monochrome android:drawable="@mipmap\/ic_launcher_foreground"\/>/);
  }
  assert.match(text(`${RES}/values/ic_launcher_background.xml`), /#0B1116/i);
  assert.match(text('index.html'), /<link rel="icon" href="\.\/icons\/icon\.svg"/);
});
