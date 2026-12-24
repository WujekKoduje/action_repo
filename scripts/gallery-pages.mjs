/* One page per gallery (portraits.html, pets.html, …), made from gallery.html.

   src/gallery.js draws the photos in the browser, but link previews and search
   engines read the page's own head, so each gallery needs a file of its own.
   gallery.html?section=<key> is the address from before; it still works and
   turns into the new one.

   A Vite plugin: writes the pages and sitemap.xml on build, and answers for
   them in `npm run dev`. */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SECTIONS, SECTION_ORDER } from '../src/gallery-data.js';
import { PHOTO_WORDS, PHOTOGRAPHER, SHARE_BOX, SHARE_PHOTOS, SITE } from './site.mjs';

const TEMPLATE = 'gallery.html';
const text = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const address = (path) => new URL(path, SITE).href;

function swap(html, from, to) {
  if (html.split(from).length !== 2) throw new Error(`${TEMPLATE}: expected exactly one "${from}"`);
  return html.replace(from, () => to);
}

function structuredData(key) {
  const { title, items } = SECTIONS[key];
  const creator = { '@type': 'Person', name: PHOTOGRAPHER, url: SITE };
  const data = {
    '@context': 'https://schema.org',
    '@type': 'ImageGallery',
    name: title,
    url: address(`${key}.html`),
    author: creator,
    image: items.map((item) => ({
      '@type': 'ImageObject',
      contentUrl: address(item.src),
      width: item.w,
      height: item.h,
      description: item.alt,
      creator,
      creditText: PHOTOGRAPHER,
      copyrightNotice: `© ${PHOTOGRAPHER}`,
    })),
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function galleryPage(template, key) {
  const { title, items } = SECTIONS[key];
  const name = `${title} — ${PHOTOGRAPHER} Photography`;
  const about = `${items.length} ${PHOTO_WORDS[key]} by ${PHOTOGRAPHER} (Wujek Baca), automotive and portrait photographer in Kraków, Poland.`;
  const shared = SHARE_PHOTOS[key].file.replace('-full', '');
  const alt = items.find((item) => item.src.endsWith(`/${shared}`)).alt;
  const url = address(`${key}.html`);

  const head = `<title>${text(name)}</title>
  <meta name="description" content="${text(about)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${text(name)}" />
  <meta property="og:description" content="${text(about)}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${address(`share/${key}.jpg`)}" />
  <meta property="og:image:width" content="${SHARE_BOX.width}" />
  <meta property="og:image:height" content="${SHARE_BOX.height}" />
  <meta property="og:image:alt" content="${text(alt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${url}" />
  <script type="application/ld+json">${structuredData(key)}</script>`;

  const own = template.match(/<!-- page -->[\s\S]*?<!-- \/page -->/);
  if (!own) throw new Error(`${TEMPLATE}: the "page" markers are missing`);
  let html = swap(template, own[0], head);
  html = swap(html, 'id="galleryTitle">Gallery<', `id="galleryTitle">${text(title)}<`);
  return swap(html, 'id="galleryCount"><', `id="galleryCount">${items.length} photos<`);
}

function sitemap() {
  const page = (path, images = []) =>
    `  <url>\n    <loc>${address(path)}</loc>\n${images
      .map((src) => `    <image:image><image:loc>${address(src)}</image:loc></image:image>\n`)
      .join('')}  </url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${[
  page('', ['images/hero.webp']),
  ...SECTION_ORDER.map((key) => page(`${key}.html`, SECTIONS[key].items.map((item) => item.src))),
  page('contact.html'),
  page('camera.html'),
].join('\n')}
</urlset>
`;
}

export function galleryPages() {
  let root;
  return {
    name: 'gallery-pages',
    enforce: 'post',
    configResolved(config) { root = config.root; },

    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const key = req.url.match(/^\/([\w-]+)\.html(?:\?|$)/)?.[1];
        if (!SECTION_ORDER.includes(key)) return next();
        try {
          const page = galleryPage(await readFile(resolve(root, TEMPLATE), 'utf8'), key);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(await server.transformIndexHtml(`/${key}.html`, page));
        } catch (err) {
          next(err);
        }
      });
    },

    generateBundle(_, bundle) {
      const template = bundle[TEMPLATE];
      if (!template) return this.error(`${TEMPLATE} is missing from the build`);
      SECTION_ORDER.forEach((key) =>
        this.emitFile({
          type: 'asset',
          fileName: `${key}.html`,
          source: galleryPage(String(template.source), key),
        })
      );
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() });
    },
  };
}
