/* The files every photo exists in, smallest first:

     thumbs/<slug>.webp        ~15 KB   preview while a larger one arrives
     small/<slug>.webp         ~45 KB   phones, and grids on laptops
     images/<slug>.webp        ~85 KB   large on the page
     images/<slug>-full.webp  ~180 KB   the viewer

   Also read by scripts/paint.mjs, which makes the thumbs and the small ones. */

// The box a small photo is fitted into: a landscape fills a phone's width at
// 3 pixels per point, a portrait half of it with room to spare.
export const SMALL_BOX = { width: 1080, height: 1200 };

export const smallWidth = (w, h) =>
  Math.round(Math.min(SMALL_BOX.width, w, (SMALL_BOX.height * w) / h));

export const thumbOf = (slug) => `./thumbs/${slug}.webp`;
export const smallOf = (slug) => `./small/${slug}.webp`;

// More than this many pixels per point can't be told apart on a phone.
const DENSITY = 2.5;
const density = () => Math.min(DENSITY, window.devicePixelRatio || 1);

// For a photo shown `cssWidth` wide: the `sizes` value that makes the browser
// choose by DENSITY rather than by the full resolution of the screen.
export const sizesFor = (cssWidth) =>
  `${Math.ceil((cssWidth * density()) / (window.devicePixelRatio || 1))}px`;

export const srcsetOf = ({ slug, src, w, h }) =>
  `${smallOf(slug)} ${smallWidth(w, h)}w, ${src} ${w}w`;

// The smaller of the two page files that is still sharp at `cssWidth`.
export const fileFor = ({ slug, src, w, h }, cssWidth) =>
  cssWidth * density() <= smallWidth(w, h) * 1.05 ? smallOf(slug) : src;
