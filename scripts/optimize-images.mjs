/**
 * Asset pipeline for the Wujek Baca portfolio.
 *
 * Reads the original full-resolution photos from the Claude Design handoff
 * bundle (4000-8000 px, up to 17 MB each) and writes:
 *   - web-sized WebP derivatives into `public/images/`
 *   - `src/gallery-data.js` (the data the portfolio + gallery pages import)
 *
 * The optimized outputs and `gallery-data.js` are committed; the ~500 MB of
 * originals are not.
 *
 * Usage:
 *   node scripts/optimize-images.mjs [path-to-uploads-dir]
 *     --new        encode only the photos that have no files yet
 *     --data-only  encode nothing, just rewrite gallery-data.js
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile, copyFile, readdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { SECTIONS, SECTION_ORDER, HERO, LOGOS, CAMERA_SHOTS } from './photo-manifest.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const OUT_DIR = join(REPO_ROOT, 'public', 'images');
const DATA_FILE = join(REPO_ROOT, 'src', 'gallery-data.js');

const DATA_ONLY = process.argv.includes('--data-only');
const NEW_ONLY = process.argv.includes('--new');
// Neither touches the hero, the logos and the camera frames.
const PARTIAL = DATA_ONLY || NEW_ONLY;

const SRC_DIR =
  process.argv.find((a) => !a.startsWith('-') && a !== process.argv[0] && a !== process.argv[1]) ||
  process.env.WB_UPLOADS ||
  'C:/Users/LukaszMatysiak/Downloads/Wujek Baca portfolio website-handoff (5)/wujek-baca-portfolio-website/project/uploads';

// The camera LCD is a fixed 3:2 canvas.
const LCD = { w: 1536, h: 1024, q: 80 };

// Per-role output sizing. `display` feeds the on-page grids; `full` feeds the
// lightbox. Automotive shots double as the full-bleed portfolio hero, so they
// get a larger display size; upright ones never do.
const SIZING = {
  automotive: { display: 1800, displayQ: 78, full: 2200, fullQ: 80 },
  default: { display: 1200, displayQ: 76, full: 2000, fullQ: 78 },
};

async function makeWebp(srcPath, outPath, width, quality) {
  const info = await sharp(srcPath)
    .rotate() // bake in EXIF orientation
    .resize({ width, withoutEnlargement: true, fit: 'inside' })
    .webp({ quality })
    .toFile(outPath);
  return { w: info.width, h: info.height };
}

function chipText(item) {
  return item.camera && item.settings ? `${item.camera} · ${item.settings}` : undefined;
}

/**
 * Rebuild a logo that was baked onto an opaque dark background as a real
 * transparent PNG: key the (dark) background out on luminance, brighten the
 * mark, trim, resize. Two passes so the geometry ops run on a normal pipeline.
 */
async function keyLogo(srcPath, outPath, k) {
  let base = sharp(srcPath).removeAlpha();
  if (k.extract) base = base.extract(k.extract);

  const rgbPng = await base.clone().linear(...(k.rgbLin || [1, 0])).png().toBuffer();
  let mp = base.clone().greyscale();
  mp = k.threshold != null ? mp.threshold(k.threshold) : mp.linear(...(k.maskLin || [1, 0]));
  if (k.blur) mp = mp.blur(k.blur);
  const maskPng = await mp.png().toBuffer();

  const rgba = await sharp(rgbPng).joinChannel(maskPng).png().toBuffer();
  await sharp(rgba)
    .trim({ threshold: 18 })
    .resize({ width: k.width || 360, withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function run() {
  if (!existsSync(SRC_DIR)) {
    console.error(`\nSource uploads dir not found:\n  ${SRC_DIR}\n`);
    console.error('Pass it explicitly:  node scripts/optimize-images.mjs "<path-to>/uploads"');
    process.exit(1);
  }

  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Source : ${DATA_ONLY ? '(data-only — reading existing outputs)' : SRC_DIR}`);
  console.log(`Output : ${OUT_DIR}\n`);

  // Track every file we (re)generate so stale outputs can be pruned.
  const produced = new Set();
  const missing = [];
  // Originals that weren't found but whose committed outputs were left alone.
  // (The originals aren't in the repo, so a run against a folder that lacks
  // some of them must not prune or drop photos that are already published.)
  const kept = [];

  // ---- Hero -------------------------------------------------------------
  if (NEW_ONLY) produced.add('hero.webp');
  if (!PARTIAL) {
    const src = join(SRC_DIR, HERO.file);
    if (existsSync(src)) {
      await makeWebp(src, join(OUT_DIR, 'hero.webp'), 2560, 82);
      produced.add('hero.webp');
      console.log('  ok    hero.webp');
    } else if (existsSync(join(OUT_DIR, 'hero.webp'))) {
      produced.add('hero.webp');
      kept.push(HERO.file);
    } else missing.push(HERO.file);
  }

  // ---- Section photos -------------------------------------------------
  const data = {};
  for (const key of SECTION_ORDER) {
    const section = SECTIONS[key];
    const items = [];
    for (const item of section.items) {
      const display = `${item.slug}.webp`;
      const full = `${item.slug}-full.webp`;
      let dim;
      // `item.dir` lets a photo come from a folder other than the handoff's
      // uploads (e.g. a later WeTransfer whose names would collide).
      const src = join(item.dir || SRC_DIR, item.file);
      const done = existsSync(join(OUT_DIR, display)) && existsSync(join(OUT_DIR, full));
      if (DATA_ONLY || (NEW_ONLY && done) || !existsSync(src)) {
        if (!done) {
          missing.push(DATA_ONLY ? display : item.file);
          continue;
        }
        if (!PARTIAL) kept.push(item.file);
        const m = await sharp(join(OUT_DIR, display)).metadata();
        dim = { w: m.width, h: m.height };
      } else {
        const { autoOrient } = await sharp(src).metadata();
        const upright = autoOrient.height > autoOrient.width;
        const sizing = (!upright && SIZING[key]) || SIZING.default;
        dim = await makeWebp(src, join(OUT_DIR, display), sizing.display, item.quality ?? sizing.displayQ);
        await makeWebp(src, join(OUT_DIR, full), sizing.full, item.quality ?? sizing.fullQ);
      }
      produced.add(display);
      produced.add(full);
      items.push({
        src: `./images/${display}`,
        full: `./images/${full}`,
        w: dim.w,
        h: dim.h,
        alt: item.alt,
        ...(chipText(item) ? { chip: chipText(item) } : {}),
        ...(item.camera ? { camera: item.camera } : {}),
        ...(item.settings ? { settings: item.settings } : {}),
        ...(item.caption ? { caption: item.caption } : {}),
      });
    }
    data[key] = { title: section.title, items };
    console.log(`  ok    ${key}  (${items.length} photos)`);
  }

  // ---- Camera Experience LCD frames -------------------------------
  const cameraShots = [];
  for (const shot of CAMERA_SHOTS) {
    const out = `${shot.slug}.webp`;
    const shotSrc = join(SRC_DIR, shot.file);
    if (PARTIAL || !existsSync(shotSrc)) {
      if (!existsSync(join(OUT_DIR, out))) { missing.push(DATA_ONLY ? out : shot.file); continue; }
      if (!PARTIAL) kept.push(shot.file);
    } else {
      const src = shotSrc;
      await sharp(src)
        .rotate()
        .resize(LCD.w, LCD.h, { fit: 'cover' })
        .webp({ quality: LCD.q })
        .toFile(join(OUT_DIR, out));
    }
    produced.add(out);
    cameraShots.push({ src: `./images/${out}`, label: shot.label, ex: shot.ex });
  }
  console.log(`  ok    camera LCD frames  (${cameraShots.length})`);

  // ---- Logos --------------------------------------------------------
  for (const logo of LOGOS) {
    if (PARTIAL) { produced.add(logo.out); continue; }
    const src = join(SRC_DIR, logo.file);
    if (!existsSync(src)) {
      if (existsSync(join(OUT_DIR, logo.out))) {
        produced.add(logo.out);
        kept.push(logo.file);
      } else missing.push(logo.file);
      continue;
    }
    const dst = join(OUT_DIR, logo.out);
    if (logo.out.endsWith('.svg')) {
      await copyFile(src, dst);
    } else if (logo.mode === 'key') {
      await keyLogo(src, dst, logo.key);
    } else {
      await sharp(src)
        .resize({ width: logo.width, withoutEnlargement: true, fit: 'inside' })
        .png({ compressionLevel: 9, palette: true })
        .toFile(dst);
    }
    produced.add(logo.out);
    console.log(`  ok    ${logo.out}`);
  }

  // ---- Favicon -----------------------------------------------------
  // The colour band in small: six strips in the paint of six photos.
  const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="#fff"/>
  <path fill="#141d24" d="M2 20h5v10h-5z"/>
  <path fill="#c41b20" d="M7 14h5v16h-5z"/>
  <path fill="#dde82d" d="M12 4h5v26h-5z"/>
  <path fill="#1887b9" d="M17 9h5v21h-5z"/>
  <path fill="#e233aa" d="M22 15h5v15h-5z"/>
  <path fill="#bf8b68" d="M27 21h3v9h-3z"/>
</svg>\n`;
  if (!PARTIAL) {
    await writeFile(join(REPO_ROOT, 'public', 'favicon.svg'), favicon, 'utf8');
    produced.add('favicon.svg');
    console.log('  ok    favicon.svg');
  }

  // ---- Prune stale outputs ---------------------------------------
  // Hand-made assets live in the same folder but are not generated from the
  // manifest — never prune them. (camera-still.webp is the render of the 3D
  // camera shown on the home page card; it was once deleted by this very loop.)
  const HAND_MADE = new Set(['camera-still.webp']);
  if (!DATA_ONLY) {
    for (const f of await readdir(OUT_DIR)) {
      if (!produced.has(f) && !HAND_MADE.has(f)) {
        await rm(join(OUT_DIR, f));
        console.log(`  rm    ${f}  (stale)`);
      }
    }
  }

  // ---- Emit gallery-data.js ------------------------------------
  const banner =
    '// GENERATED by scripts/optimize-images.mjs from scripts/photo-manifest.mjs — do not edit.\n';
  const body = `export const SECTIONS = ${JSON.stringify(data, null, 2)};\n\n` +
    `export const SECTION_ORDER = ${JSON.stringify(SECTION_ORDER)};\n\n` +
    `export const CAMERA_SHOTS = ${JSON.stringify(cameraShots, null, 2)};\n\n` +
    'export default SECTIONS;\n';
  await writeFile(DATA_FILE, banner + '\n' + body, 'utf8');
  console.log(`\n  ok    ${DATA_FILE}`);

  if (kept.length) {
    console.warn(`\n  NOTE: ${kept.length} original(s) not found — kept their existing outputs untouched:`);
    kept.forEach((f) => console.warn(`    - ${f}`));
  }
  if (missing.length) {
    console.warn(`\n  WARNING: ${missing.length} source file(s) not found and no existing output either:`);
    missing.forEach((f) => console.warn(`    - ${f}`));
  }
  console.log('\nDone.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
