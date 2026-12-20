// Generates every web and Android graphic from one mark, with Node built-ins only:
//   node scripts/make-icons.mjs
// The mark is our own work (MIT, like the code). Output is deterministic.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BG = '#0b1116';
export const FG = '#2dd4bf';

// ---------- The mark: units with the origin at the centre and the ring's outer radius = 1, y down ----------

const bone = (a, b, ra, rb = ra) => ({ a, b, ra, rb });
const dot = (c, r) => bone(c, c, r);
const chain = (points, radii) => points.slice(1).map((p, i) => bone(points[i], p, radii[i], radii[i + 1]));

// A coach in a side lunge, arms out with a dumbbell in each hand, inside a ring.
export const MARK = {
  ring: { r: 0.93, w: 0.14 },
  shapes: [
    // head and torso
    dot([-0.035, -0.475], 0.14),
    bone([-0.035, -0.17], [-0.035, 0.12], 0.14, 0.11),
    bone([-0.05, 0.13], [0.0, 0.13], 0.11),
    // arms
    ...chain([[-0.085, -0.22], [-0.36, -0.21], [-0.62, -0.21]], [0.095, 0.075, 0.06]),
    ...chain([[0.015, -0.22], [0.29, -0.21], [0.55, -0.21]], [0.095, 0.075, 0.06]),
    // dumbbells
    bone([-0.635, -0.315], [-0.635, -0.105], 0.065),
    bone([0.565, -0.315], [0.565, -0.105], 0.065),
    // bent leg and foot
    ...chain([[0.0, 0.14], [0.33, 0.23], [0.34, 0.57]], [0.13, 0.095, 0.068]),
    bone([0.34, 0.585], [0.46, 0.585], 0.064),
    // straight leg and foot
    ...chain([[-0.055, 0.15], [-0.24, 0.35], [-0.41, 0.545]], [0.112, 0.09, 0.066]),
    bone([-0.41, 0.551], [-0.49, 0.559], 0.066, 0.056),
  ],
};

// ---------- Rasteriser ----------

/** Signed distance to a capsule whose two ends may have different radii. */
function distance(px, py, { a, b, ra, rb }) {
  const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.sqrt(dx * dx + dy * dy);
  const qx = px - a[0], qy = py - a[1];
  if (h === 0) return length(qx, qy) - ra;
  const along = (qx * dx + qy * dy) / h, side = Math.abs(qx * dy - qy * dx) / h;
  const s = (ra - rb) / h, c = Math.sqrt(1 - s * s);
  const k = along * c - side * s;
  if (k < 0) return length(side, along) - ra;
  if (k > c * h) return length(side, along - h) - rb;
  return side * c + along * s - ra;
}

const length = (x, y) => Math.sqrt(x * x + y * y); // much faster than Math.hypot

/** Signed distance to the whole mark: negative inside. */
function markDistance(x, y, mark) {
  let d = mark.ring ? Math.abs(length(x, y) - mark.ring.r) - mark.ring.w / 2 : Infinity;
  for (const s of mark.shapes) d = Math.min(d, distance(x, y, s));
  return d;
}

export const inMark = (x, y, mark = MARK) => markDistance(x, y, mark) <= 0;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const SS = 4;

/** Is (x, y) inside the background plate? Coordinates are pixels. */
function onPlate(x, y, width, height, plate) {
  if (plate.shape === 'none') return false;
  if (plate.shape === 'full') return true;
  const half = width * (0.5 - plate.inset);
  const dx = Math.abs(x - width / 2), dy = Math.abs(y - height / 2);
  if (plate.shape === 'circle') return Math.hypot(dx, dy) <= half;
  const r = half * 2 * plate.corner;
  const ex = Math.max(dx - (half - r), 0), ey = Math.max(dy - (half - r), 0);
  return dx <= half && dy <= half && Math.hypot(ex, ey) <= r;
}

/** RGBA pixels of one image. `radius` is the mark's outer radius as a share of the shorter side. */
export function render({ width, height, plate, radius, mark = MARK }) {
  const out = Buffer.alloc(width * height * 4);
  const bg = rgb(BG), fg = rgb(FG);
  const scale = Math.min(width, height) * radius;
  const reach = scale * 1.05 + 1;
  const halfDiagonal = Math.SQRT1_2 / scale; // of one pixel, in mark units
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nearMark = Math.abs(x + 0.5 - width / 2) < reach && Math.abs(y + 0.5 - height / 2) < reach;
      const d = nearMark ? markDistance((x + 0.5 - width / 2) / scale, (y + 0.5 - height / 2) / scale, mark) : Infinity;
      // Only pixels on an edge of the mark or of the (convex) plate need supersampling.
      const corners = onPlate(x, y, width, height, plate) + onPlate(x + 1, y, width, height, plate)
        + onPlate(x, y + 1, width, height, plate) + onPlate(x + 1, y + 1, width, height, plate);
      let plated = 0, inked = 0;
      if (d < -halfDiagonal) inked = SS * SS;
      else if (d > halfDiagonal && (corners === 4 || plate.shape === 'none')) plated = corners === 4 ? SS * SS : 0;
      else {
        for (let j = 0; j < SS; j++) {
          for (let i = 0; i < SS; i++) {
            const sx = x + (i + 0.5) / SS, sy = y + (j + 0.5) / SS;
            if (d <= halfDiagonal && inMark((sx - width / 2) / scale, (sy - height / 2) / scale, mark)) inked++;
            else if (onPlate(sx, sy, width, height, plate)) plated++;
          }
        }
      }
      const n = plated + inked;
      if (!n) continue;
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = Math.round((bg[k] * plated + fg[k] * inked) / n);
      out[o + 3] = Math.round((255 * n) / (SS * SS));
    }
  }
  return out;
}

// ---------- PNG ----------

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes) => {
  let c = ~0;
  for (const x of bytes) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
  return ~c >>> 0;
};

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
}

export function encodePng(width, height, pixels) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height); // each row starts with filter type 0
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- SVG ----------

// 5 decimals: near-half-circle arcs amplify rounding errors.
const num = (v) => String(Math.round(v * 100000) / 100000);

function svgShape({ a, b, ra, rb }) {
  const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.hypot(dx, dy);
  if (h === 0) return `<circle cx="${num(a[0])}" cy="${num(a[1])}" r="${num(ra)}"/>`;
  const ux = dx / h, uy = dy / h, s = (ra - rb) / h, c = Math.sqrt(1 - s * s);
  const point = (p, r, sign) => `${num(p[0] + r * (ux * s - sign * uy * c))} ${num(p[1] + r * (uy * s + sign * ux * c))}`;
  const arc = (r, large, to) => `A${num(r)} ${num(r)} 0 ${large} 0 ${to}`;
  return `<path d="M${point(a, ra, 1)}L${point(b, rb, 1)}${arc(rb, s < 0 ? 1 : 0, point(b, rb, -1))}`
    + `L${point(a, ra, -1)}${arc(ra, s > 0 ? 1 : 0, point(a, ra, 1))}Z"/>`;
}

export function svg(radius, plate) {
  const size = 512, scale = size * radius;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">`,
    `  <rect width="${size}" height="${size}" rx="${num(size * plate.corner)}" fill="${BG}"/>`,
    `  <g transform="translate(${size / 2} ${size / 2}) scale(${num(scale)})" fill="${FG}">`,
    `    <circle r="${num(MARK.ring.r)}" fill="none" stroke="${FG}" stroke-width="${num(MARK.ring.w)}"/>`,
    ...MARK.shapes.map((s) => `    ${svgShape(s)}`),
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}

// ---------- Outputs ----------

const WEB_ICONS = 'public/icons';
const RES = 'android/app/src/main/res';

const ROUNDED = { shape: 'rounded', inset: 0, corner: 0.22 };
const FULL = { shape: 'full' };
const NONE = { shape: 'none' };

/** Legacy launcher px and adaptive foreground px (108 dp) per density. */
const DENSITIES = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };

/** Splash sizes as [width, height], by resource folder. */
const SPLASHES = {
  drawable: [480, 320],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [800, 480],
  'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960],
  'drawable-land-xxxhdpi': [1920, 1280],
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600],
  'drawable-port-xxxhdpi': [1280, 1920],
};

const square = (path, size, plate, radius) => ({ path, width: size, height: size, plate, radius });

/** Every raster file. Maskable keeps the mark within 40 % of the size, adaptive within 33/108. */
export function rasterSpecs() {
  const specs = [
    square(`${WEB_ICONS}/icon-192.png`, 192, ROUNDED, 0.41),
    square(`${WEB_ICONS}/icon-512.png`, 512, ROUNDED, 0.41),
    square(`${WEB_ICONS}/maskable-512.png`, 512, FULL, 0.37),
  ];
  for (const [density, [legacy, adaptive]] of Object.entries(DENSITIES)) {
    const dir = `${RES}/mipmap-${density}`;
    specs.push(
      square(`${dir}/ic_launcher.png`, legacy, { shape: 'rounded', inset: 1 / 24, corner: 0.18 }, 0.39),
      square(`${dir}/ic_launcher_round.png`, legacy, { shape: 'circle', inset: 1 / 48 }, 0.41),
      square(`${dir}/ic_launcher_foreground.png`, adaptive, NONE, 0.30),
    );
  }
  for (const [folder, [width, height]] of Object.entries(SPLASHES)) {
    specs.push({ path: `${RES}/${folder}/splash.png`, width, height, plate: FULL, radius: 0.22 });
  }
  return specs;
}

export const SVG_PATH = `${WEB_ICONS}/icon.svg`;
export const iconSvg = () => svg(0.41, ROUNDED);

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const write = (path, data) => {
    const file = resolve(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  };
  const specs = rasterSpecs();
  for (const spec of specs) write(spec.path, encodePng(spec.width, spec.height, render(spec)));
  write(SVG_PATH, iconSvg());
  console.log(`wrote ${specs.length} PNG files and ${SVG_PATH}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
