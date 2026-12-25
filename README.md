# Wujek Baca — Łukasz Matysiak Portfolio

Photography portfolio for **Łukasz Matysiak** (`@wujekbaca`), automotive &
portrait photographer based in Kraków, Poland.

A static site built with [Vite](https://vitejs.dev/). No framework — plain HTML,
CSS and small vanilla-JS modules. The first versions followed Claude Design
handoffs; the current design (white walls, colours measured from the photos)
replaced their look and kept their content and functions.

## Pages

| Page                          | What it is                                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `index.html`                  | Portfolio — hero with the **colour band** (one strip per horizontal photo; slide along it to look through them), "every frame matters", numbers, brand marquee, then five preview sections (**Automotive** with a randomized hero shot, **Portraits**, **Cars & People**, **Products**, **Pets**), each ending in a link to its full gallery, then contact and a footer. The **Camera Experience** section is commented out for now; the footer links to its page. |
| `automotive.html`, `portraits.html`, `automotive-portraits.html`, `products.html`, `pets.html` | The full galleries. Uncropped rows, order (original / by colour) and size (S / M / L, remembered) switches, EXIF captions on automotive, client-side switching between them from the nav. The five files are made from `gallery.html` by `scripts/gallery-pages.mjs`; the address from before, `gallery.html?section=<key>`, still works. |
| `contact.html`                | Contact form (name / email / phone / message) that delivers by email through [Web3Forms](https://web3forms.com). Works without JS too (plain POST, redirected back to `contact.html?sent=1`). The nav's Contact link tracks the visitor's scroll position (`?from=<section>`) so *Back to portfolio* returns them where they were. |
| `camera.html`                 | **Camera Experience** — a scroll/swipe-driven 3D Canon EOS 5D Mark IV on a hand-written WebGL 1.0 renderer. Turn it with scroll or a sideways drag; once its back faces you, START/STOP → PLAY → SET drive the rear monitor through a menu and 13 frames. Standalone styles (`src/camera.css`) — doesn't load the shared sheet. |
| `404.html`                    | Shown by GitHub Pages for any address that doesn't exist. |

## Stack

| Concern    | Choice                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Bundler    | Vite 8, multi-page (`index` / `gallery` / `contact` / `camera`), `base: './'` so it runs from any path |
| Styles     | `src/styles.css` (shared by index / gallery / contact) + `src/camera.css` (camera page)         |
| Behaviour  | `src/main.js` (portfolio), `src/gallery.js`, `src/contact.js`, `src/camera.js`; shared `menu.js`, `lightbox.js`, `paint.js`, `photo-sizes.js`, `connection.js` |
| Colour     | `src/paint-data.js` — **generated** by `scripts/paint.mjs`: one colour ("paint") measured from each photo, a readable text colour for it, and the order of the strips |
| Data       | `src/gallery-data.js` — **generated** from `scripts/photo-manifest.mjs`; every photo, alt, EXIF and dimension, plus the camera-LCD frame list |
| Images     | `public/images/*` — web-sized WebP (`<slug>.webp` grid + `<slug>-full.webp` lightbox), optimized logos, and the 13 camera-LCD frames (`camera-N.webp`, 1536×1024) |
| Smaller copies | `public/small/*` (~45 KB, phones and laptop grids) and `public/thumbs/*` (~15 KB, previews) — **generated** by `scripts/paint.mjs` |
| 3D model   | `public/camera/*` — mesh + textures for the Camera Experience. The textures are tuned: two are lossless WebP (pixel for pixel the handoff's PNGs), the normal map is a 4:4:4 JPEG at quality 85, checked against the original in the rendered picture. Don't compress them further; the handoff's files are in git before December 2026 |
| Fonts      | Self-hosted woff2 in `src/fonts/` (latin + latin-ext; SIL OFL): Archivo everywhere, plus Space Mono on the 3D camera's own screen. `@font-face` rules live in `src/fonts.css` / `src/fonts-camera.css`; the site makes no third-party requests |
| Deploy     | GitHub Actions → GitHub Pages, custom domain `lukaszmatysiak.art` (`public/CNAME`)               |

The site has no brand colour: walls, strips, caption chips and the photo viewer
take theirs from the photos. The nav wears the colour of the wall it passes over
and marks the active section; below 1024 px it opens a full-screen menu. Photos
emerge from a block of their own paint. Responsive to 375 px,
honours `prefers-reduced-motion`, works without JS (previews + a note on the
gallery).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
```

## Claude Code design skills

`.claude/settings.json` enables three design plugins for further development
of the site in [Claude Code](https://code.claude.com):

| Plugin | From | Use it for |
| ------ | ---- | ---------- |
| `frontend-design` | Anthropic's `claude-plugins-official` marketplace | Distinctive, production-grade frontend work |
| `impeccable` | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0) | Design commands (`/impeccable audit`, `polish`, `critique` …) and a detector that checks edits to UI files |
| `taste-skill` | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT) | Art direction and a local browser check for pages |

Open the project in Claude Code and accept the folder trust prompt, then install
the plugins once per machine:

```bash
claude plugin install frontend-design@claude-plugins-official --scope project
claude plugin install impeccable@impeccable --scope project
claude plugin install taste-skill@taste-skill --scope project
```

Impeccable runs hooks on session start, on every edit and when a turn ends,
and fetches its checksummed engine binary the first time. Switch its checks off
with `/impeccable hooks off`, or drop `impeccable@impeccable` from
`enabledPlugins` to remove it.

Treat these as reviewers and helpers for targeted changes, not as a reason to
restyle the site.

## Build & test

```bash
npm run build      # -> dist/  (all four pages)
npm run preview    # serve the production build locally
npm test           # build + scripts/smoke.mjs — HEAD-checks every asset /
                   # image on every page, the camera model files, the CC BY
                   # credit, and a few data invariants
```

## Images

The ~500 MB of originals from the design handoff are **not** committed.
`public/images/` holds the optimized derivatives the site loads (~40 MB, 127
photos × 2 sizes + logos + camera frames) and `src/gallery-data.js` is generated
alongside them.

Regenerating needs the handoff `uploads/` folder. Photos added later live
elsewhere (see each item's `dir` in the manifest); if an original can't be
found, its published copies are kept as they are:

```bash
npm run optimize:images -- "/path/to/handoff/.../project/uploads"
# only photos that have no files yet, e.g. after adding some to the manifest:
npm run optimize:images -- --new
# data only (no re-encode), e.g. after editing photo-manifest.mjs:
npm run optimize:images -- --data-only
```

Encoding is followed by `npm run paint`, which measures each photo's colour and
writes `src/paint-data.js`, `public/thumbs/`, `public/small/` and the one-ink client logos in
`public/marks/`, plus the link preview images in `public/share/` and the home
screen icon. Run it by itself after adding or removing photos by hand;
`npm test` fails if a photo has no colour.

Edit photo metadata / ordering in `scripts/photo-manifest.mjs`, never in the
generated `src/gallery-data.js`.

### Search engines and link previews

- Every gallery page gets its own title, description, preview image and photo
  list (with credit) at build time: `scripts/gallery-pages.mjs`, with the texts
  and the choice of preview photos in `scripts/site.mjs`. The same script writes
  `sitemap.xml`.
- Preview images are landscape JPEGs of 1200×630; apps crop other shapes.

### Going back

- An open photo is a step in the browser's history, so Back (or the swipe on a
  phone) closes it. Closing leaves the page at the photo last looked at.
- Switching galleries is a step too, and Back returns to the same place on the
  page. Both are in `src/lightbox.js` and `src/gallery.js`.

### Slow connections

- The browser picks between `public/small/` and `public/images/` by screen
  (`srcset`; which file is meant for what is in `src/photo-sizes.js`).
- The viewer shows a preview at once, then the sharp file, and only then
  fetches the photos next to it.
- `src/connection.js` tells whether the line is slow: Chrome, Edge and Samsung
  Internet report it, and for Safari and Firefox it is measured from the files
  the page has loaded anyway. On a slow line, or with data saver on, the viewer
  uses the page-sized file and skips the full-size neighbours.

`public/images/camera-still.webp` is a transparent render of the 3D camera
(taken from `camera.html` at 2× and cropped) for the Camera Experience section
of the home page (commented out for now); wherever it is shown, it needs the same
CC BY credit as the page itself.

## Deployment

`.github/workflows/deploy.yml` runs `npm test` on every push **and pull request**
to `main`; pushes to `main` also publish `dist/` to GitHub Pages.

- Enable once: **Settings → Pages → Source: GitHub Actions**.
- Custom domain: `public/CNAME` holds `lukaszmatysiak.art`, so it ships in the
  build artifact and the domain survives every deploy.

## Credits & licences

The 3D camera on `camera.html` is **"Canon EOS 5D Mark IV" by RAW
(sketchfab.com/ocbsketch), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**.
The credit lives in `camera.html` (`.attr`, bottom-left) and **must stay there and
stay legible** (small is fine, ≥4.5:1 contrast, never hover-only). The home page's
Camera Experience section shows a render of the model, so its credit
(`.camera-credit`) comes back with it when the section does. `npm test` fails if
the model is shown without it. All photographs are Łukasz Matysiak's own work.

## Known iPhone Safari quirk: first tap

The site used to open with a full-screen intro overlay. On iPhone Safari the
first tap on a link after it was ignored when the overlay had been dismissed by
**swiping** (a tap was fine): the overlay was the thing the finger landed on, was
switched off mid-touch, and was deleted while the page was still gliding. The
overlay has since been removed (the hero now opens on its own), which removes
the cause.

As a safety net, `src/tap-fallback.js` (iPhone only) delivers the click itself
if a clear tap on a link, button or photo ends and no click follows within
300 ms; a click the browser sends late is swallowed, so nothing fires twice.
Normal taps, swipes and long presses are untouched. It only logs a console
message when it steps in, and is safe to delete if it is ever judged unnecessary.
