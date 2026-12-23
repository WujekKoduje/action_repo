/* Paint: every colour on the site is measured from a photo (see scripts/paint.mjs).
   Shared helpers for the pages: look up a photo's paint, colour an element with
   it, and draw / drive the colour bands. */
import { SECTIONS, SECTION_ORDER } from './gallery-data.js';
import { BAND, PAINT } from './paint-data.js';

// The photo each section takes its colour from (nav underline, contact page).
export const SECTION_PAINT = {
  automotive: 'automotive-8',
  portraits: 'portrait-30',
  'automotive-portraits': 'cars-5',
  products: 'product-1',
  pets: 'pets-3',
  'camera-experience': 'automotive-8',
  contact: 'automotive-13',
};

export const slugOf = (src) => (src || '').replace(/^.*\//, '').replace(/(-full)?\.webp.*$/, '');
export const paintOf = (slug) => PAINT[slug] || ['#e3e3e4', '#131213'];
export const thumbOf = (slug) => `./thumbs/${slug}.webp`;

// Sets --paint / --ink on an element from a photo's slug.
export function applyPaint(el, slug) {
  if (!el) return;
  const [paint, ink] = paintOf(slug);
  el.style.setProperty('--paint', paint);
  el.style.setProperty('--ink', ink);
}

// Every photo as a plain record, keyed by slug.
const records = new Map();
SECTION_ORDER.forEach((key) =>
  SECTIONS[key].items.forEach((item) => {
    const slug = slugOf(item.src);
    records.set(slug, { slug, section: key, sectionTitle: SECTIONS[key].title, ...item });
  })
);
export const photo = (slug) => records.get(slug);

// Slugs in band order, for one section or (no key) for the whole portfolio.
export const bandOrder = (key) =>
  key && SECTIONS[key] ? BAND.filter((slug) => records.get(slug)?.section === key) : BAND;

/* ---------- bands ---------- */
export function fillBand(el, slugs) {
  el.replaceChildren(
    ...slugs.map((slug, i) => {
      const s = document.createElement('span');
      s.className = 'band__strip';
      s.style.setProperty('--c', paintOf(slug)[0]);
      s.style.setProperty('--i', i);
      return s;
    })
  );
  return [...el.children];
}

const REACH = 70; // px either side of the pointer that the strips rise over

// Raises the strips around position `at` (a fractional index); null rests them.
export function wave(strips, at) {
  if (!strips.length) return;
  const width = strips[0].parentElement.clientWidth / strips.length || 1;
  const reach = Math.max(0.75, REACH / width);
  strips.forEach((s, i) => {
    const d = at == null ? 9 : (i - at) / reach;
    const v = Math.exp(-d * d * 2.4);
    if (v < 0.01) s.style.removeProperty('--rise');
    else s.style.setProperty('--rise', v.toFixed(3));
  });
}

// Fractional strip index under a pointer event.
export function bandPosition(el, count, clientX) {
  const r = el.getBoundingClientRect();
  const x = Math.min(0.9999, Math.max(0, (clientX - r.left) / r.width));
  return x * count;
}

// Decorative bands in the page: <span data-band="portraits">, or data-band=""
// for all photos. With a mouse, the strips rise under the pointer.
export function initBands(root = document) {
  root.querySelectorAll('[data-band]').forEach((el) => {
    const slugs = bandOrder(el.dataset.band);
    const strips = fillBand(el, slugs);
    const host = el.closest('a, button') || el;
    host.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') wave(strips, bandPosition(el, slugs.length, e.clientX) - 0.5);
    });
    host.addEventListener('pointerleave', () => wave(strips, null));
  });
}

/* ---------- photos ---------- */
// A photo's frame shows its own paint until the file has arrived, and its
// caption carries a small chip of the same colour.
export function paintPhotos(root = document) {
  root.querySelectorAll('figure').forEach((fig) => {
    const img = fig.querySelector('img');
    if (img) applyPaint(fig, slugOf(img.getAttribute('src')));
  });
}
