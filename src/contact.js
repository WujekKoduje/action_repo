import './styles.css';
import { initMenu } from './menu.js';
import { SECTION_PAINT, applyPaint, initBands } from './paint.js';

/* ============================================================
   Contact page — form validation + Web3Forms submission.
   Progressive enhancement: the <form> has a real action/method/
   redirect, so it still works if this script fails to load.
   ============================================================ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit';
const VALID_SECTIONS = Object.keys(SECTION_PAINT);

function fromSection() {
  const from = new URLSearchParams(location.search).get('from');
  return VALID_SECTIONS.includes(from) ? from : 'automotive';
}

// The back link returns to the section the visitor came from, and the wall
// wears that section's paint.
function initOrigin() {
  const section = fromSection();
  $$('[data-back-link]').forEach((a) => (a.href = `index.html#${section}`));
  applyPaint($('#contactWall'), SECTION_PAINT[section]);
  applyPaint($('#nav .nav__link--active'), SECTION_PAINT[section]);
  $('#nav .nav__link--active')?.style.setProperty('--mark', 'var(--paint)');
}

function showSent({ focus = false } = {}) {
  $('#contactFormSection')?.setAttribute('hidden', '');
  $('#contactLead')?.setAttribute('hidden', '');
  const sent = $('#contactSent');
  sent?.removeAttribute('hidden');
  if (focus) sent?.focus();
}

// Non-JS submissions come back here via the form's `redirect` field.
function initSentFromRedirect() {
  if (new URLSearchParams(location.search).get('sent') === '1') showSent();
}

function initForm() {
  const form = $('#contactForm');
  const errorEl = $('#formError');
  const submitBtn = $('#formSubmit');
  if (!form) return;

  const setError = (msg, field) => {
    errorEl.hidden = !msg;
    errorEl.textContent = msg || '';
    $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const { name, email, message } = form.elements;
    const empty = [name, email, message].filter((el) => !el.value.trim());
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim());

    if (empty.length) {
      setError('Please fill in your name, email and message.', empty[0]);
      return;
    }
    if (!emailOk) {
      setError('Please enter a valid email address.', email);
      return;
    }
    setError('');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      const res = await fetch(WEB3FORMS_ENDPOINT, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Submission failed.');
      showSent({ focus: true });
    } catch {
      setError("Couldn't send your message — please try again, or email me directly via Instagram.");
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send';
    }
  });
}

function boot() {
  initMenu();
  initBands();
  initSentFromRedirect();
  initOrigin();
  initForm();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
