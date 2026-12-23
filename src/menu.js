/* Full-screen menu for phones and tablets. Shared by the pages.
   Markup contract:
     <button data-menu-open>       — opens
     <div id="menu" data-open="false">
       <button data-menu-close>    — closes
       <a href="#..." data-menu-link>…</a>  — closes after navigating
*/

export function initMenu() {
  const menu = document.getElementById('menu');
  if (!menu) return;
  const openers = document.querySelectorAll('[data-menu-open]');

  const setOpen = (open, { restoreFocus = false } = {}) => {
    menu.dataset.open = open ? 'true' : 'false';
    document.body.style.overflow = open ? 'hidden' : '';
    openers.forEach((el) => el.setAttribute('aria-expanded', String(open)));
    if (open) menu.querySelector('[data-menu-close]')?.focus({ preventScroll: true });
    else if (restoreFocus) openers[0]?.focus({ preventScroll: true });
  };

  openers.forEach((el) => el.addEventListener('click', () => setOpen(true)));
  menu.querySelectorAll('[data-menu-close]').forEach((el) =>
    el.addEventListener('click', () => setOpen(false, { restoreFocus: true }))
  );
  menu.querySelectorAll('[data-menu-link]').forEach((el) =>
    el.addEventListener('click', () => setOpen(false))
  );
  addEventListener('keydown', (e) => {
    if (menu.dataset.open !== 'true') return;
    if (e.key === 'Escape') setOpen(false, { restoreFocus: true });
    if (e.key === 'Tab') {
      // The menu covers the page, so keep Tab inside it.
      const items = [...menu.querySelectorAll('a[href], button')];
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  return { close: () => setOpen(false) };
}
