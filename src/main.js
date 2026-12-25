import './styles.css';
import { SECTIONS } from './gallery-data.js';
import { initMenu } from './menu.js';
import { initLightbox } from './lightbox.js';
import { initTapFallback } from './tap-fallback.js';
import {
  SECTION_PAINT,
  applyPaint,
  bandOrder,
  bandPosition,
  fillBand,
  initBands,
  paintOf,
  paintPhotos,
  photo,
  slugOf,
  wave,
} from './paint.js';
import { fileFor, srcsetOf, thumbOf } from './photo-sizes.js';

/* ============================================================
   Home page behaviour
   ============================================================ */

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// A real in-page section fragment, e.g. "#products" (not "#" or "#!x").
const sectionHash = () => /^#[A-Za-z][\w-]*$/.test(location.hash) && location.hash;

/* ---------- Hash scroll on load (nav-height aware) ---------- */
function initHashScroll() {
  const hash = sectionHash();
  if (!hash) return;
  let userMoved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) =>
    window.addEventListener(ev, () => { userMoved = true; }, { once: true, passive: true })
  );
  const doScroll = () => {
    const target = document.getElementById(hash.slice(1));
    if (!target || userMoved) return;
    const navH = $('#nav')?.getBoundingClientRect().height || 0;
    const y = target.getBoundingClientRect().top + window.scrollY - navH;
    // `instant` — the retry cascade must not fight the global smooth scroll-behavior.
    window.scrollTo({ top: Math.max(y, 0), behavior: 'instant' });
  };
  requestAnimationFrame(doScroll);
  [50, 200, 500, 1000].forEach((ms) => setTimeout(doScroll, ms));
  window.addEventListener('load', doScroll, { once: true });
}

/* ---------- Brand name → smooth scroll to top ---------- */
function initScrollTop() {
  $$('[data-scrolltop]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'instant' : 'smooth' });
    })
  );
}

/* ---------- "See all" counts (kept in sync with the data) ---------- */
function initSeeAllCounts() {
  $$('[data-count-for]').forEach((el) => {
    const n = SECTIONS[el.dataset.countFor]?.items.length;
    if (n) el.textContent = `${n} photos`;
  });
}

/* ---------- Hero: the colour band ----------
   One strip per horizontal photo, in paint order. Sliding along it repaints the
   frame in that photo's colour at once and the photo follows; the Leica is home. */
const HERO_SLUG = 'product-8'; // the gallery's copy of the hero photo
const REST_MS = 2200; // mouse away this long → back to the Leica

function initHero(viewer) {
  const band = $('#heroBand');
  const frame = $('#heroFrame');
  const shot = $('#heroShot');
  const line = $('#heroLine');
  const hint = $('#heroHint');
  if (!band || !frame || !shot) return;

  // Horizontal photos suit the wide frame, and fewer strips are easier to hit.
  // The Leica stays, though it is upright: the band starts and rests there.
  const slugs = bandOrder().filter((slug) => slug === HERO_SLUG || photo(slug).w > photo(slug).h);
  const strips = fillBand(band, slugs);
  const home = slugs.indexOf(HERO_SLUG);
  const homeLine = line.textContent;
  let index = -1;
  let restTimer = 0;
  let sharpTimer = 0;

  band.setAttribute('aria-valuemax', String(slugs.length));
  if (hint) hint.textContent = `Slide along the colours to look through ${slugs.length} photos`;

  const viewerShots = () =>
    slugs.map((slug) => {
      const p = photo(slug);
      return { full: p.full, alt: p.alt, caption: p.caption || p.alt, ratio: p.w / p.h };
    });

  const show = (i, at = i) => {
    wave(strips, at);
    if (i === index) return;
    index = i;
    const p = photo(slugs[i]);
    applyPaint(frame, p.slug);
    band.setAttribute('aria-valuenow', String(i + 1));
    band.setAttribute('aria-valuetext', `${p.alt}, ${p.sectionTitle}`);
    frame.setAttribute('aria-label', `Open photo: ${p.alt}`);
    clearTimeout(sharpTimer);

    if (i === home) {
      frame.dataset.state = 'lead';
      line.textContent = homeLine;
      return;
    }
    frame.dataset.state = 'loading';
    line.textContent = p.alt;
    const place = (src) => {
      const next = new Image();
      next.onload = () => {
        if (slugs[index] !== p.slug) return; // moved on already
        shot.src = src;
        frame.dataset.state = 'shot';
      };
      next.src = src;
    };
    place(thumbOf(p.slug));
    // Stopped here? Swap the preview for a sharp one.
    const width = Math.min(frame.clientWidth, (frame.clientHeight * p.w) / p.h);
    sharpTimer = setTimeout(() => place(fileFor(p, width)), 260);
  };

  const rest = () => {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => show(home), REST_MS);
  };
  const stay = () => clearTimeout(restTimer);
  // Closing leaves the band at the photo last looked at.
  const openHere = () => viewer.openShots(viewerShots(), index, (i) => show(i));

  const follow = (e) => {
    const at = bandPosition(band, slugs.length, e.clientX);
    show(Math.floor(at), at - 0.5);
  };

  band.addEventListener('pointerdown', (e) => {
    stay();
    if (e.pointerType !== 'mouse') band.setPointerCapture?.(e.pointerId);
    follow(e);
  });
  band.addEventListener('pointermove', (e) => {
    stay();
    follow(e);
  });
  band.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') rest();
  });
  band.addEventListener('click', (e) => {
    // With a mouse you already see the photo, so a click opens it. A finger is
    // still choosing: there, tap the photo itself.
    if (e.pointerType === 'mouse') openHere();
  });
  frame.addEventListener('pointerenter', stay);
  frame.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') rest();
  });
  frame.addEventListener('click', openHere);

  band.addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    let next = null;
    if (move) next = Math.min(slugs.length - 1, Math.max(0, index + move));
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = slugs.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openHere();
      return;
    }
    if (next == null) return;
    e.preventDefault();
    stay();
    show(next);
  });

  show(home);
}

/* ---------- Automotive: a random photo paints the wall ---------- */
function initAutomotive() {
  const heroImg = $('#autoHeroImg');
  const heroExif = $('#autoHeroExif');
  const wrap = $('#autoWrap');
  const grid = $('#autoGrid');
  if (!heroImg || !grid) return;

  // The random pool is the original 13 shots: the first 14 gallery items minus
  // index 4. Later additions only appear in the gallery.
  const pool = SECTIONS.automotive.items.slice(0, 14).filter((_, i) => i !== 4);
  if (pool.length < 5) return;

  const heroIdx = Math.floor(Math.random() * pool.length);
  const hero = pool[heroIdx];
  const rest = pool.filter((_, i) => i !== heroIdx).slice(0, 4);

  heroImg.srcset = srcsetOf(photo(slugOf(hero.src)));
  heroImg.src = hero.src;
  heroImg.dataset.full = hero.full;
  heroImg.alt = hero.alt;
  applyPaint(wrap, slugOf(hero.src));
  if (heroExif && hero.camera) {
    heroExif.replaceChildren(hero.camera, document.createElement('br'), hero.settings || '');
  }

  $$('figure', grid).forEach((fig, i) => {
    const item = rest[i];
    if (!item) return;
    const img = $('img', fig);
    img.srcset = srcsetOf(photo(slugOf(item.src)));
    img.src = item.src;
    img.dataset.full = item.full;
    img.alt = item.alt;
    const cap = $('.cap', fig);
    if (cap) cap.textContent = item.camera || '';
  });
}

/* ---------- Painted walls take their colour from a named photo ---------- */
function initFields() {
  $$('[data-field]').forEach((el) => {
    if (el.dataset.field) applyPaint(el, el.dataset.field);
  });
}

/* ---------- Portraits: arrows for the sideways row ---------- */
function initReel() {
  const reel = $('#reel');
  if (!reel) return;
  const buttons = $$('[data-reel]');
  buttons.forEach((b) =>
    b.addEventListener('click', () =>
      reel.scrollBy({
        left: Number(b.dataset.reel) * reel.clientWidth * 0.7,
        behavior: prefersReducedMotion ? 'instant' : 'smooth',
      })
    )
  );
  const sync = () => {
    const max = reel.scrollWidth - reel.clientWidth;
    buttons.forEach((b) => {
      b.disabled = Number(b.dataset.reel) < 0 ? reel.scrollLeft < 4 : reel.scrollLeft > max - 4;
    });
  };
  reel.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  sync();
}

/* ---------- Photos emerge from their paint ----------
   A photo further down the page starts as a block of its own colour, and the
   photo wipes across it once it is on screen and loaded. Without JS, or with
   reduced motion, photos are simply there. */
function initEmerge() {
  if (prefersReducedMotion || !('IntersectionObserver' in window)) return;
  const figures = $$('.work figure').filter(
    (f) => f.getBoundingClientRect().top > window.innerHeight
  );
  const waiting = new Set(figures);

  const uncover = (fig) => {
    if (!waiting.delete(fig)) return;
    io.unobserve(fig);
    const img = $('img', fig);
    const go = () => fig.classList.remove('is-covered');
    if (!img || img.complete) return go();
    img.addEventListener('load', go, { once: true });
    img.addEventListener('error', go, { once: true });
    setTimeout(go, 1200); // slow network: never leave a photo covered
  };

  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      // The sideways row uncovers together, so nothing waits off-screen.
      const reel = e.target.closest('.reel');
      if (reel) $$('figure', reel).forEach(uncover);
      else uncover(e.target);
    }),
    { threshold: 0.12 }
  );
  figures.forEach((f) => {
    f.classList.add('is-covered');
    io.observe(f);
  });

  // Jumping down the page (nav link, End key) passes photos the observer never
  // reports; anything above the fold line is uncovered here.
  const passed = () => {
    waiting.forEach((f) => {
      if (f.getBoundingClientRect().top < window.innerHeight * 0.4) uncover(f);
    });
    if (!waiting.size) window.removeEventListener('scroll', passed);
  };
  window.addEventListener('scroll', passed, { passive: true });
}

/* ---------- "Every frame matters" slides together ----------
   One glide, started when the line comes into view, and not tied to the scroll
   position: a flick on a phone passes this line in a few frames, iOS runs
   scripts at half the rate it scrolls at, and its folding address bar changes
   the window height halfway through. */
function initKinetic() {
  const line = $('#kinetic');
  if (!line || prefersReducedMotion || !('IntersectionObserver' in window)) return;
  if (line.getBoundingClientRect().top < window.innerHeight) return; // already on screen

  line.classList.add('is-apart');
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      line.classList.remove('is-apart');
    },
    { rootMargin: '0px 0px -12% 0px' }
  );
  io.observe(line);
}

/* ---------- Scroll-driven: nav colour, active link, parallax ---------- */
// Sections tracked to build the Contact link's "?from=" — includes the bottom
// #contact teaser itself, which has no nav link of its own.
const CONTACT_FROM_SECTIONS = [
  'automotive',
  'portraits',
  'automotive-portraits',
  'products',
  'pets',
  'camera-experience',
  'contact',
];

// The section currently under the top 40% of the viewport (or null above the first).
function activeSection() {
  const vh = window.innerHeight;
  let active = null;
  CONTACT_FROM_SECTIONS.forEach((id) => {
    const sec = document.getElementById(id);
    if (sec && sec.getBoundingClientRect().top <= vh * 0.4) active = id;
  });
  return active;
}

// Contact links carry "?from=<section>" so the form's back link returns the
// visitor to where they were. Resolved when the link is approached or used,
// not on every scroll frame, so nothing mutates these links while scrolling.
function initContactLinks() {
  $$('#navContact, #menuContact').forEach((a) => {
    const stamp = () => {
      a.href = `contact.html?from=${activeSection() || 'automotive'}`;
    };
    ['pointerenter', 'pointerdown', 'focus', 'contextmenu', 'click'].forEach((ev) =>
      a.addEventListener(ev, stamp)
    );
  });
}

function initScrollFx() {
  const nav = $('#nav');
  const hero = $('#hero');
  const navLinks = $$('#navLinks .nav__link');
  const fields = $$('[data-field]');
  const parallaxEls = $$('[data-parallax]');

  navLinks.forEach((a) =>
    a.style.setProperty('--mark', paintOf(SECTION_PAINT[a.dataset.target])[0])
  );

  let ticking = false;
  const update = () => {
    ticking = false;
    const vh = window.innerHeight;

    if (nav) {
      const edge = nav.offsetHeight + 1;
      nav.classList.toggle('nav--scrolled', !hero || hero.getBoundingClientRect().bottom < vh * 0.55);
      // The bar is part of whatever wall it is passing over.
      const under = fields.find((f) => {
        const r = f.getBoundingClientRect();
        return r.top <= edge && r.bottom > edge;
      });
      nav.classList.toggle('nav--painted', !!under);
      ['--paint', '--ink'].forEach((v) =>
        under
          ? nav.style.setProperty(v, under.style.getPropertyValue(v))
          : nav.style.removeProperty(v)
      );
    }

    const active = activeSection();
    navLinks.forEach((a) => {
      const on = a.dataset.target === active;
      a.classList.toggle('nav__link--active', on);
      if (on) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });

    if (prefersReducedMotion) return;

    parallaxEls.forEach((el) => {
      const rect = el.parentElement.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > vh) return;
      const off = (rect.top + rect.height / 2 - vh / 2) * parseFloat(el.dataset.parallax) * 0.4;
      el.style.transform = `translateY(${Math.max(-60, Math.min(60, off)).toFixed(1)}px)`;
    });
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
}

/* ---------- Boot ---------- */
function boot() {
  initHashScroll();
  initScrollTop();
  initSeeAllCounts();
  initAutomotive();
  initFields();
  paintPhotos();
  initBands();
  initMenu();
  initReel();
  initContactLinks();
  initScrollFx();
  initKinetic();
  initTapFallback();
  const viewer = initLightbox({
    getGroup: (img) => $$('img', img.closest('[data-lightbox]') || document),
  });
  initHero(viewer);
  initEmerge();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
