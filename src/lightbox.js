/* Fullscreen image lightbox with prev / next / esc / swipe, shared by both pages.

   `getGroup(clickedImg)` returns the ordered list of <img> the arrows should
   cycle through for that click (e.g. just the current section, or the grid).
   Shows a "3 / 35" counter and the photo's caption (its <figcaption>, else alt). */

const SWIPE_MIN = 50; // px of horizontal travel that counts as a swipe
const FOCUSABLE = 'button:not([hidden]):not([disabled])';

// Photos open the viewer on click; this makes them reachable and operable from
// the keyboard too (Tab to focus, Enter or Space to open). They stay <img>
// elements — the alt text is their accessible name — so layouts are untouched.
export function makeOpenable(img) {
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.setAttribute('aria-haspopup', 'dialog');
}

export function initLightbox({ root = document, getGroup }) {
  const box = document.getElementById('lightbox');
  const boxImg = document.getElementById('lbImg');
  if (!box || !boxImg) return;
  const capEl = document.getElementById('lbCap');
  const countEl = document.getElementById('lbCount');

  let group = [];
  let index = -1;
  let lastFocus = null;

  const hiRes = (img) => img.dataset.full || img.currentSrc || img.src;

  // The shot's own caption if it has one (portrait titles, camera + lens for
  // automotive), otherwise its alt text. <br> in a caption becomes " · ".
  const captionFor = (img) => {
    const fc = img.closest('figure')?.querySelector('figcaption');
    if (fc) {
      const clone = fc.cloneNode(true);
      clone.querySelectorAll('br').forEach((br) => br.replaceWith(' · '));
      const text = clone.textContent.replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    return img.alt || '';
  };

  const render = () => {
    const img = group[index];
    if (!img) return;
    boxImg.src = hiRes(img);
    boxImg.alt = img.alt || '';
    if (capEl) capEl.textContent = captionFor(img);
    if (countEl) countEl.textContent = group.length > 1 ? `${index + 1} / ${group.length}` : '';
    // Warm the neighbours so the arrows / swipes feel instant.
    [index + 1, index - 1].forEach((i) => {
      const n = group[(i + group.length) % group.length];
      if (n && n !== img) new Image().src = hiRes(n);
    });
  };

  const open = (img) => {
    group = getGroup(img).filter(Boolean);
    index = group.indexOf(img);
    if (index < 0) return;
    lastFocus = document.activeElement;
    render();
    box.hidden = false;
    document.body.dataset.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('lbClose')?.focus();
  };

  const close = () => {
    box.hidden = true;
    document.body.style.overflow = document.body.dataset.prevOverflow || '';
    delete document.body.dataset.prevOverflow;
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
    index = -1;
  };

  const step = (dir) => {
    if (index < 0 || !group.length) return;
    index = (index + dir + group.length) % group.length;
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
  document.getElementById('lbClose')?.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });
  document.getElementById('lbPrev')?.addEventListener('click', (e) => {
    e.stopPropagation();
    step(-1);
  });
  document.getElementById('lbNext')?.addEventListener('click', (e) => {
    e.stopPropagation();
    step(1);
  });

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
}
