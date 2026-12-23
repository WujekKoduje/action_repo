/* Fullscreen photo viewer with prev / next / esc / swipe, shared by the pages.

   `getGroup(clickedImg)` returns the ordered list of <img> the arrows should
   cycle through for that click (e.g. just the current section, or the grid).
   Shows a "3 / 35" counter and the photo's caption (its <figcaption>, else alt).

   The viewer's walls are painted in the colour measured from the photo, so the
   space a photo can't fill still belongs to it.

   A small preview is there at once and the sharp file replaces it. The photos
   next to it are only fetched after that, so they never slow this one down.

   An open photo is a step in the browser's history: Back closes it. */
import { isSlow } from './connection.js';
import { paintOf, photo, slugOf } from './paint.js';
import { fileFor, thumbOf } from './photo-sizes.js';

const SWIPE_MIN = 50; // px of horizontal travel that counts as a swipe
const SIDE_SPACE = 230; // px beside the photo needed to move the bar next to it
// A phone held sideways: too short for a bar under the photo (as in styles.css).
const SIDEWAYS = window.matchMedia('(min-width: 561px) and (max-height: 520px)');
const FOCUSABLE = 'button:not([hidden]):not([disabled])';

// Photos open the viewer on click; this makes them reachable and operable from
// the keyboard too (Tab to focus, Enter or Space to open). They stay <img>
// elements — the alt text is their accessible name — so layouts are untouched.
export function makeOpenable(img) {
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.setAttribute('aria-haspopup', 'dialog');
}

// The shot's own caption if it has one (portrait titles, camera + lens for
// automotive), otherwise its alt text. <br> in a caption becomes " · ".
function captionFor(img) {
  const fc = img.closest('figure')?.querySelector('figcaption');
  if (fc) {
    const clone = fc.cloneNode(true);
    clone.querySelectorAll('br').forEach((br) => br.replaceWith(' · '));
    const text = clone.textContent.replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  return img.alt || '';
}

const toShot = (img) => ({
  img,
  full: img.dataset.full || img.currentSrc || img.src,
  alt: img.alt || '',
  caption: captionFor(img),
  ratio: (Number(img.getAttribute('width')) || 3) / (Number(img.getAttribute('height')) || 2),
});

// Brings a photo on the page into view, unless all of it already is.
function reveal(img) {
  const { top, bottom, left, right } = img.getBoundingClientRect();
  const nav = document.getElementById('nav')?.offsetHeight || 0;
  if (top >= nav && bottom <= window.innerHeight && left >= 0 && right <= window.innerWidth) return;
  img.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
}

export function initLightbox({ root = document, getGroup }) {
  const box = document.getElementById('lightbox');
  const boxImg = document.getElementById('lbImg');
  if (!box || !boxImg) return { openShots() {} };
  const capEl = document.getElementById('lbCap');
  const countEl = document.getElementById('lbCount');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const pageTheme = themeMeta?.content;

  let shots = [];
  let index = -1;
  let openedAt = -1;
  let lastFocus = null;
  let onClose = null;

  // A tall photo on a wide screen leaves room beside it: let it use the full
  // height and move caption + controls into that room. On a phone held sideways
  // every photo gets the full height.
  const layout = () => {
    const shot = shots[index];
    if (!shot) return;
    const free = (window.innerWidth - window.innerHeight * shot.ratio) / 2;
    box.dataset.layout = SIDEWAYS.matches || free >= SIDE_SPACE ? 'side' : 'bar';
    box.style.setProperty('--ar', shot.ratio.toFixed(4));
  };

  /* ---- loading ---- */
  const arrived = new Set(); // files this page has already downloaded
  const coming = new Map(); // file -> { loader, done }, still on their way

  // Resolves to whether the file arrived.
  const fetchFile = (file) => {
    if (arrived.has(file)) return Promise.resolve(true);
    if (coming.has(file)) return coming.get(file).done;
    const loader = new Image();
    const done = new Promise((resolve) => {
      const end = (ok) => {
        coming.delete(file);
        if (ok) arrived.add(file);
        resolve(ok);
      };
      loader.onload = () => end(true);
      loader.onerror = () => end(false);
    });
    coming.set(file, { loader, done });
    loader.src = file;
    return done;
  };

  // Stops downloads nobody is waiting for any more.
  const dropFiles = (...keep) =>
    [...coming].forEach(([file, { loader }]) => {
      if (keep.includes(file)) return;
      coming.delete(file);
      loader.onload = loader.onerror = null;
      loader.src = '';
    });

  // The largest file; on a slow connection the one that is just sharp enough.
  const fileOf = (shot) => {
    const p = photo(slugOf(shot.full));
    if (!p || !isSlow()) return shot.full;
    return fileFor(p, Math.min(window.innerWidth, window.innerHeight * shot.ratio));
  };

  // What the page already shows of this photo, else its thumbnail.
  const previewOf = ({ img, full }) =>
    img?.complete && img.naturalWidth ? img.currentSrc : thumbOf(slugOf(full));

  const put = (file) => {
    boxImg.src = file;
    boxImg.style.opacity = '';
  };
  const blank = () => { boxImg.style.opacity = '0'; };

  let turn = 0; // goes up with every photo shown, so late files know they are late
  const show = async (shot) => {
    const mine = ++turn;
    const late = () => mine !== turn;
    const file = fileOf(shot);
    const preview = previewOf(shot);
    dropFiles(file, preview);

    if (!arrived.has(file)) {
      let sharp = false;
      // The photo before may stay for a blink, not on this photo's wall.
      if (!boxImg.hasAttribute('src')) blank();
      const wait = setTimeout(() => { if (!late()) blank(); }, 120);
      const previewed = fetchFile(preview).then((ok) => {
        if (late() || sharp || !ok) return;
        clearTimeout(wait);
        put(preview);
      });
      if (isSlow()) await previewed; // the whole line for the preview first
      if (late()) return clearTimeout(wait);
      const ok = await fetchFile(file);
      if (!ok) await previewed; // connection lost: the preview will have to do
      clearTimeout(wait);
      if (late() || (!ok && arrived.has(preview))) return;
      sharp = true;
    }
    put(file);

    // Now the neighbours, so the arrows / swipes feel instant.
    [index + 1, index - 1].forEach((i) => {
      const n = shots[(i + shots.length) % shots.length];
      if (n && n !== shot) fetchFile(isSlow() ? previewOf(n) : fileOf(n));
    });
  };

  const render = () => {
    const shot = shots[index];
    if (!shot) return;
    const [paint, ink] = paintOf(slugOf(shot.full));
    box.style.setProperty('--paint', paint);
    box.style.setProperty('--ink', ink);
    if (themeMeta) themeMeta.content = paint;
    layout();
    boxImg.alt = shot.alt;
    show(shot);
    if (capEl) capEl.textContent = shot.caption;
    if (countEl) countEl.textContent = shots.length > 1 ? `${index + 1} / ${shots.length}` : '';
  };

  /* ---- history ---- */
  const inHistory = () => !!(history.state && history.state.viewer);
  let leaving = false; // our own history.back() is on its way

  const enter = () => {
    // The step being left must not get its old scroll position back: hide()
    // decides where the page ends up.
    history.scrollRestoration = 'manual';
    history.pushState({ ...history.state, viewer: true }, '');
    history.scrollRestoration = 'auto';
  };
  const leave = () => {
    if (!inHistory() || leaving) return;
    leaving = true;
    history.back();
  };

  window.addEventListener('popstate', () => {
    const ours = leaving;
    leaving = false;
    if (inHistory()) {
      if (box.hidden) leave(); // Forward, to a photo that has been closed
      return;
    }
    if (!box.hidden) {
      if (ours) enter(); // another photo was opened in the meantime
      else hide();
    }
    // After the browser is done with this step.
    setTimeout(() => { if (!inHistory()) history.scrollRestoration = 'auto'; }, 300);
  });
  leave(); // the page was reloaded with a photo open

  // Open the viewer on a ready list of { full, alt, caption, ratio }, with
  // `closed(i)` called with the last one looked at.
  const openShots = (list, at, closed = null) => {
    if (!list[at]) return;
    shots = list;
    index = openedAt = at;
    onClose = closed;
    lastFocus = document.activeElement;
    if (!leaving) enter();
    render();
    box.hidden = false;
    document.body.dataset.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('lbClose')?.focus();
  };

  const open = (img) => {
    const group = getGroup(img).filter(Boolean);
    openShots(group.map(toShot), group.indexOf(img));
  };

  // A function declaration: the history code above needs it.
  function hide() {
    const shot = shots[index];
    const moved = index !== openedAt;
    box.hidden = true;
    turn++;
    dropFiles();
    boxImg.removeAttribute('src');
    if (themeMeta) themeMeta.content = pageTheme;
    document.body.style.overflow = document.body.dataset.prevOverflow || '';
    delete document.body.dataset.prevOverflow;
    // Back to where the visitor is by now, not to where they started.
    const here = moved && shot.img && shot.img.isConnected ? shot.img : lastFocus;
    if (here !== lastFocus) reveal(here);
    if (here instanceof HTMLElement) here.focus({ preventScroll: true });
    if (onClose) onClose(index);
    index = -1;
  }

  const close = () => {
    hide();
    leave();
  };

  const step = (dir) => {
    if (index < 0 || !shots.length) return;
    index = (index + dir + shots.length) % shots.length;
    render();
  };

  root.addEventListener('click', (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.closest('[data-lightbox]')) open(img);
  });

  // Photos already on the page (the home page's are in the HTML); the gallery
  // builds its own later and calls makeOpenable as it does.
  root.querySelectorAll('[data-lightbox] img').forEach(makeOpenable);

  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('[data-lightbox]')) return;
    e.preventDefault(); // Space would otherwise scroll the page
    open(img);
  });

  box.addEventListener('click', close);
  boxImg.addEventListener('click', (e) => e.stopPropagation());
  box.querySelector('.lightbox__bar')?.addEventListener('click', (e) => e.stopPropagation());
  document.getElementById('lbClose')?.addEventListener('click', close);
  document.getElementById('lbPrev')?.addEventListener('click', () => step(-1));
  document.getElementById('lbNext')?.addEventListener('click', () => step(1));
  const relayout = () => { if (!box.hidden) layout(); };
  window.addEventListener('resize', relayout);
  SIDEWAYS.addEventListener('change', relayout); // turning the phone

  // Swipe left / right on touch screens (a swipe never produces a click, so it
  // can't close the viewer by accident).
  // The photo can be pinch-zoomed with the browser's own zoom; while it is, a
  // one-finger drag pans the photo and must not flip to the next one.
  const pinchZoomed = () => !!window.visualViewport && window.visualViewport.scale > 1.02;
  let start = null;
  box.addEventListener('touchstart', (e) => {
    start = e.touches.length === 1 && !pinchZoomed() ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  box.addEventListener('touchend', (e) => {
    if (!start || box.hidden || pinchZoomed()) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    start = null;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  box.addEventListener('touchcancel', () => { start = null; }, { passive: true });

  addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'Tab') {
      // Keep Tab inside the viewer while it is open.
      const items = [...box.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!box.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  return { openShots };
}
