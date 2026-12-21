import './styles.css';
import { SECTIONS, SECTION_ORDER } from './gallery-data.js';
import { initMenu } from './menu.js';
import { initLightbox, makeOpenable } from './lightbox.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const grid = $('#galleryGrid');
const titleEl = $('#galleryTitle');
const countEl = $('#galleryCount');
const backTop = $('#backTop');
const backBottom = $('#backBottom');
const navLinks = $$('#navLinks .nav__link');

function sectionFromUrl() {
  const key = new URLSearchParams(location.search).get('section');
  return SECTIONS[key] ? key : SECTION_ORDER[0];
}

function buildItem(item) {
  const fig = document.createElement('figure');
  fig.className = 'g-item';

  const img = document.createElement('img');
  img.src = item.src;
  if (item.full) img.dataset.full = item.full;
  img.alt = item.alt || '';
  if (item.w) img.width = item.w;
  if (item.h) img.height = item.h;
  img.loading = 'lazy';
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

function render(key) {
  const section = SECTIONS[key];
  document.title = `${section.title} — Łukasz Matysiak Photography`;
  titleEl.textContent = section.title;
  countEl.textContent = `${section.items.length} photos`;

  grid.replaceChildren(...section.items.map(buildItem));

  const back = `index.html#${key}`;
  if (backTop) backTop.href = back;
  if (backBottom) backBottom.href = back;

  navLinks.forEach((a) =>
    a.classList.toggle('nav__link--active', a.dataset.target === key)
  );
}

function go(key, { push = true } = {}) {
  if (push) history.replaceState(null, '', `gallery.html?section=${key}`);
  window.scrollTo({ top: 0, behavior: 'instant' });
  render(key);
}

// Intercept in-page section links (nav + drawer) for instant switching;
// they keep working as plain links if this script fails to load.
$$('a[href*="gallery.html?section="]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const key = new URL(a.href).searchParams.get('section');
    if (!SECTIONS[key]) return;
    e.preventDefault();
    go(key);
  });
});

window.addEventListener('popstate', () => go(sectionFromUrl(), { push: false }));

initMenu();
initLightbox({ getGroup: () => $$('#galleryGrid img') });

render(sectionFromUrl());
