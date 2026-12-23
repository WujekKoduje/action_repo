import './styles.css';
import { SECTIONS, SECTION_ORDER } from './gallery-data.js';
import { initMenu } from './menu.js';
import { initLightbox, makeOpenable } from './lightbox.js';
import { SECTION_PAINT, applyPaint, bandOrder, bandPosition, fillBand, initBands, paintOf, slugOf, wave } from './paint.js';
import { sizesFor, srcsetOf } from './photo-sizes.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const grid = $('#galleryGrid');
const titleEl = $('#galleryTitle');
const countEl = $('#galleryCount');
const band = $('#galleryBand');
const tools = $('#galleryTools');
const backTop = $('#backTop');
const backBottom = $('#backBottom');
const next = $('#galleryNext');
const nextTitle = $('#galleryNextTitle');
const navLinks = $$('#navLinks .nav__link');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = window.matchMedia('(max-width: 760px), (min-width: 561px) and (max-height: 520px)').matches;

// The size a visitor chose is kept for next time. Storage can be switched off.
const SIZE_KEY = 'gallery-size';
function savedSize() {
  try {
    const size = localStorage.getItem(SIZE_KEY);
    return ['s', 'm', 'l'].includes(size) ? size : null;
  } catch {
    return null;
  }
}
function saveSize(size) {
  try { localStorage.setItem(SIZE_KEY, size); } catch { /* not kept, then */ }
}

const view = { order: 'set', size: savedSize() || (phone ? 'l' : 'm') };
let current = SECTION_ORDER[0];
let strips = [];

// The gallery an address leads to: portraits.html (GitHub Pages also answers to
// /portraits), or gallery.html?section=portraits as it was before.
function sectionOf({ pathname, search }) {
  const page = pathname.split('/').pop().replace(/\.html$/, '');
  return [page, new URLSearchParams(search).get('section')].find((key) => SECTION_ORDER.includes(key));
}
const sectionFromUrl = () => sectionOf(location) || SECTION_ORDER[0];

function buildItem(item) {
  const slug = slugOf(item.src);
  const fig = document.createElement('figure');
  fig.className = 'g-item';
  fig.dataset.slug = slug;
  applyPaint(fig, slug);
  fig.style.setProperty('--ar', ((item.w || 3) / (item.h || 2)).toFixed(4));
  fig.style.viewTransitionName = `photo-${slug}`;

  const img = document.createElement('img');
  img.loading = 'lazy';
  if (item.w && item.h) img.srcset = srcsetOf({ slug, ...item });
  img.src = item.src;
  if (item.full) img.dataset.full = item.full;
  img.alt = item.alt || '';
  if (item.w) img.width = item.w;
  if (item.h) img.height = item.h;
  img.decoding = 'async';
  makeOpenable(img);
  fig.appendChild(img);

  // Shot details (camera + lens) or the portrait caption: one quiet caption style.
  const text = item.chip || item.caption;
  if (text) {
    const cap = document.createElement('figcaption');
    cap.className = 'cap';
    cap.textContent = text;
    fig.appendChild(cap);
  }
  return fig;
}

// Tells the browser how wide each photo is now, so it can pick the right file.
// Only ever upwards: a sharper file that is already here stays.
const fitted = new WeakMap();
function fitFiles() {
  const images = $$('.g-item img', grid);
  const widths = images.map((img) => img.clientWidth); // read first, then write
  images.forEach((img, i) => {
    if (widths[i] <= (fitted.get(img) || 0)) return;
    fitted.set(img, widths[i]);
    img.sizes = sizesFor(widths[i]);
  });
}
let fitTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(fitFiles, 200);
});

// Applies order + size to the photos already on the page. Browsers with View
// Transitions move each photo to its new place; the others just switch.
function arrange({ animate = true } = {}) {
  const apply = () => {
    grid.dataset.size = view.size;
    const order =
      view.order === 'colour'
        ? bandOrder(current)
        : SECTIONS[current].items.map((item) => slugOf(item.src));
    const figures = new Map($$('.g-item', grid).map((f) => [f.dataset.slug, f]));
    grid.append(...order.map((slug) => figures.get(slug)).filter(Boolean));
    fitFiles();
  };
  if (animate && !reducedMotion && document.startViewTransition) document.startViewTransition(apply);
  else apply();
}

function render(key) {
  current = key;
  const section = SECTIONS[key];
  document.title = `${section.title} — Łukasz Matysiak Photography`;
  // Some phones share this address rather than the one in the address bar.
  const canonical = $('link[rel="canonical"]', document.head);
  if (canonical) canonical.href = new URL(`${key}.html`, canonical.href).href;
  titleEl.textContent = section.title;
  countEl.textContent = `${section.items.length} photos`;

  grid.replaceChildren(...section.items.map(buildItem));
  arrange({ animate: false });
  strips = fillBand(band, bandOrder(key));

  const back = `index.html#${key}`;
  if (backTop) backTop.href = back;
  if (backBottom) backBottom.href = back;

  const following = SECTION_ORDER[(SECTION_ORDER.indexOf(key) + 1) % SECTION_ORDER.length];
  if (next) {
    next.href = `${following}.html`;
    next.style.setProperty('--mark', paintOf(SECTION_PAINT[following])[0]);
    nextTitle.textContent = SECTIONS[following].title;
  }
  tools?.style.setProperty('--mark', paintOf(SECTION_PAINT[key])[0]);

  navLinks.forEach((a) => {
    const on = a.dataset.target === key;
    a.classList.toggle('nav__link--active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
    if (a.dataset.target) a.style.setProperty('--mark', paintOf(SECTION_PAINT[a.dataset.target])[0]);
  });
}

function go(key) {
  if (key !== current) {
    history.pushState(null, '', `${key}.html`);
    render(key);
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// Intercept links to the other galleries (nav, menu, next gallery) for instant
// switching; they keep working as plain links if this script fails to load.
$$('a[href]').filter((a) => sectionOf(a)).forEach((a) => {
  a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab / window
    e.preventDefault();
    go(sectionOf(a));
  });
});

// Back / Forward between galleries. The browser returns to the old place on the
// page by itself. (The photo viewer adds steps too; those stay in one gallery.)
// Chrome doesn't, though, while the page has smooth scrolling switched on.
document.documentElement.style.scrollBehavior = 'auto';
window.addEventListener('popstate', () => {
  const key = sectionFromUrl();
  if (key !== current) render(key);
});

if (tools) {
  tools.hidden = false;
  // Also undoes a choice the browser may have restored on reload.
  $$('input', tools).forEach((input) => {
    input.checked = view[input.name] === input.value;
  });
  tools.addEventListener('change', (e) => {
    view[e.target.name] = e.target.value;
    if (e.target.name === 'size') saveSize(view.size);
    arrange();
  });
}

initMenu();
initBands();
initLightbox({ getGroup: () => $$('#galleryGrid img') });

// The band is a colour index of the page below: click a strip to open its photo.
const stripAt = (e) => bandPosition(band, strips.length, e.clientX);
band.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') wave(strips, stripAt(e) - 0.5);
});
band.addEventListener('pointerleave', () => wave(strips, null));
band.addEventListener('click', (e) => {
  const slug = bandOrder(current)[Math.floor(stripAt(e))];
  $(`.g-item[data-slug="${slug}"] img`, grid)?.click();
});

const first = sectionFromUrl();
history.replaceState(history.state, '', `${first}.html`);
render(first);
