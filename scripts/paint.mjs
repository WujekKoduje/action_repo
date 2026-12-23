/**
 * Paint: measures one colour from every published photo.
 *
 * The site's only colours come from here. For each photo it finds the paint
 * your eye goes to (the yellow of the Ferrari, not the grey of the road) and
 * writes:
 *   - `src/paint-data.js`   paint + readable ink per photo, and the band order
 *   - `public/thumbs/`      small previews for the colour band and small grid
 *   - `public/small/`       phone-sized copies (sizes in src/photo-sizes.js)
 *   - `public/marks/`       single-ink versions of the client logos
 *   - `public/share/`       landscape crops for link previews (WhatsApp, Messenger)
 *   - `public/apple-touch-icon.png`  the icon on an iPhone's home screen
 *
 * It reads the committed images in `public/images/`, so it needs no originals.
 * Re-run after `npm run optimize:images`:
 *
 *   npm run paint
 */
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { SMALL_BOX } from '../src/photo-sizes.js';
import { SHARE_BOX, SHARE_PHOTOS } from './site.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IMAGES = join(ROOT, 'public', 'images');
const THUMBS = join(ROOT, 'public', 'thumbs');
const SMALL = join(ROOT, 'public', 'small');
const MARKS = join(ROOT, 'public', 'marks');
const SHARE = join(ROOT, 'public', 'share');
const INK = '#131213'; // measured from the hero photo (the Leica)

const { SECTIONS, SECTION_ORDER } = await import(
  pathToFileURL(join(ROOT, 'src', 'gallery-data.js')).href
);

/* ---------- colour maths (OKLab) ---------- */
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) =>
  Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));

function toLab(r, g, b) {
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return (
    '#' +
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
      .map((v) => gam(v).toString(16).padStart(2, '0'))
      .join('')
  );
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/* ---------- the measurement ---------- */
const HUE_BIN = 10; // degrees
const CHROMA_FLOOR = 0.05; // below this a pixel counts as grey
const VIVID = 0.00016; // how much colour a photo needs before it counts as coloured

async function measure(file) {
  const { data, info } = await sharp(file)
    .resize(150, 150, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const px = [];
  for (let i = 0; i < data.length; i += 3) {
    const p = i / 3;
    const x = (p % info.width) / info.width - 0.5;
    const y = Math.floor(p / info.width) / info.height - 0.5;
    const [L, a, b] = toLab(data[i], data[i + 1], data[i + 2]);
    px.push({
      L, a, b,
      C: Math.hypot(a, b),
      h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
      w: Math.exp(-(x * x + y * y) * 4.5), // subjects sit near the middle
    });
  }

  // Chroma cubed: a small saturated car beats a large washed-out sky.
  const bins = new Float64Array(360 / HUE_BIN);
  for (const p of px) {
    if (p.C > CHROMA_FLOOR && p.L > 0.18) bins[Math.floor(p.h / HUE_BIN)] += p.w * p.C ** 3 * 8;
  }
  const n = bins.length;
  let best = 0;
  let hue = 0;
  for (let i = 0; i < n; i++) {
    const v = bins[(i + n - 1) % n] * 0.6 + bins[i] + bins[(i + 1) % n] * 0.6;
    if (v > best) { best = v; hue = i * HUE_BIN + HUE_BIN / 2; }
  }
  const strength = best / px.reduce((s, p) => s + p.w, 0);

  let sel;
  if (strength > VIVID) {
    sel = px
      .filter((p) => p.C > CHROMA_FLOOR && Math.abs(((p.h - hue + 540) % 360) - 180) < 16)
      .sort((p, q) => q.C * q.w - p.C * p.w);
    sel = sel.slice(0, Math.max(14, Math.floor(sel.length * 0.1)));
  } else {
    // No strong colour: take the photo's own mid-tone.
    sel = [...px].sort((p, q) => p.L - q.L);
    sel = sel.slice(Math.floor(sel.length * 0.45), Math.floor(sel.length * 0.7));
  }
  const W = sel.reduce((s, p) => s + p.w, 0);
  const lab = ['L', 'a', 'b'].map((k) => sel.reduce((s, p) => s + p[k] * p.w, 0) / W);

  // Text sits directly on these, so nudge the few mid-tones where neither ink
  // nor white would reach 4.5:1.
  let paint = toHex(lab);
  while (Math.max(contrast(paint, INK), contrast(paint, '#ffffff')) < 4.6) {
    lab[0] += contrast(paint, INK) >= contrast(paint, '#ffffff') ? 0.01 : -0.01;
    paint = toHex(lab);
  }
  const ink = contrast(paint, INK) >= contrast(paint, '#ffffff') ? INK : '#ffffff';
  const [L, a, b] = toLab(...rgb(paint));
  return { paint, ink, L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/* ---------- run ---------- */
await mkdir(THUMBS, { recursive: true });
await mkdir(SMALL, { recursive: true });
await mkdir(MARKS, { recursive: true });
await mkdir(SHARE, { recursive: true });

const slugs = SECTION_ORDER.flatMap((key) =>
  SECTIONS[key].items.map((item) => item.src.replace(/^.*\/|\.webp$/g, ''))
);
const all = new Array(slugs.length);

async function prepare(slug) {
  const m = await measure(join(IMAGES, `${slug}.webp`));
  await sharp(join(IMAGES, `${slug}.webp`))
    .resize({ width: 640, height: 640, fit: 'inside' })
    .webp({ quality: 66 })
    .toFile(join(THUMBS, `${slug}.webp`));
  // From the largest file, so it is scaled down only once.
  await sharp(join(IMAGES, `${slug}-full.webp`))
    .resize({ ...SMALL_BOX, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78 })
    .toFile(join(SMALL, `${slug}.webp`));
  return { slug, ...m };
}

// Four photos at a time.
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let i = next++; i < slugs.length; i = next++) all[i] = await prepare(slugs[i]);
  })
);

const PAINT = Object.fromEntries(all.map((m) => [m.slug, [m.paint, m.ink]]));
const thumbs = new Set(slugs.map((slug) => `${slug}.webp`));
for (const dir of [THUMBS, SMALL])
  for (const f of await readdir(dir)) if (!thumbs.has(f)) await rm(join(dir, f));

// The photo the site opens with, for phones.
await sharp(join(IMAGES, 'hero.webp'))
  .resize({ width: 1200 })
  .webp({ quality: 80 })
  .toFile(join(SMALL, 'hero.webp'));

// Link previews are landscape; apps crop anything else as they like. JPEG,
// because not every app opens WebP.
await Promise.all(
  Object.entries(SHARE_PHOTOS).map(async ([name, { file, y }]) => {
    const source = sharp(join(IMAGES, file));
    const { width, height } = await source.metadata();
    const w = Math.min(width, Math.round((height * SHARE_BOX.width) / SHARE_BOX.height));
    const h = Math.round((w * SHARE_BOX.height) / SHARE_BOX.width);
    await source
      .extract({
        left: Math.round((width - w) / 2),
        top: Math.round(Math.min(height - h, Math.max(0, y * height - h / 2))),
        width: w,
        height: h,
      })
      .resize(SHARE_BOX)
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(join(SHARE, `${name}.jpg`));
  })
);

await sharp(join(ROOT, 'public', 'favicon.svg'), { density: 72 * (180 / 32) * 2 })
  .resize(180, 180)
  .flatten({ background: '#fff' })
  .png({ compressionLevel: 9 })
  .toFile(join(ROOT, 'public', 'apple-touch-icon.png'));

// The band reads like a paint fan: greys from black to white, then once round
// the colour wheel starting at the reds.
const isGrey = (p) => p.C < 0.04;
const wheel = (h) => (h - 5 + 360) % 360;
const greys = all.filter(isGrey).sort((p, q) => p.L - q.L);
const hues = all.filter((p) => !isGrey(p)).sort((p, q) => wheel(p.h) - wheel(q.h));
const BAND = [...greys, ...hues].map((p) => p.slug);

await writeFile(
  join(ROOT, 'src', 'paint-data.js'),
  '// GENERATED by scripts/paint.mjs (npm run paint) — do not edit.\n\n' +
    '// slug: [paint measured from the photo, ink that reads on it]\n' +
    `export const PAINT = ${JSON.stringify(PAINT, null, 1).replace(/\[\n\s+/g, '[').replace(/,\n\s+"(#\w+)"\n\s+\]/g, ', "$1"]')};\n\n` +
    '// Every photo, greys first and then round the colour wheel.\n' +
    `export const BAND = ${JSON.stringify(BAND)};\n`,
  'utf8'
);

/* ---------- client logos in one ink ---------- */
for (const f of (await readdir(IMAGES)).filter((x) => x.startsWith('logo-'))) {
  const { data, info } = await sharp(join(IMAGES, f), { density: 220 })
    .resize({ width: 420, height: 180, fit: 'inside' })
    .ensureAlpha()
    .extractChannel(3)
    .linear(1.35, -60) // drop the faint haze some of the files carry
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const out = Buffer.alloc(width * height * 4);
  const [r, g, b] = rgb(INK);
  // Crop to what is visible. (sharp's trim() takes the top-left pixel for the
  // background, and cut the stem off the P of PXN, which fills that corner.)
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let i = 0; i < width * height; i++) {
    const alpha = data[i * info.channels];
    out.set([r, g, b, alpha], i * 4);
    if (alpha <= 4) continue;
    const x = i % width;
    const y = (i - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  await sharp(out, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .png({ palette: true, compressionLevel: 9 })
    .toFile(join(MARKS, f.replace(/^logo-|\.\w+$/g, '') + '.png'));
}

console.log(`${all.length} photos measured (${greys.length} grey, ${hues.length} coloured)`);
