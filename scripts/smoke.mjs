/**
 * Post-build smoke test — no browser required.
 *
 * Builds nothing itself; run `npm run build` first (or use `npm test`, which
 * chains them). Serves `dist/` with `vite preview`, then:
 *   - fetches index.html, contact.html, camera.html, 404.html and every gallery
 *   - extracts asset URLs from the HTML and from src/gallery-data.js
 *   - HEAD-checks every image / script / stylesheet resolves (200/304)
 *   - sanity-checks a few invariants (CNAME present, section counts, etc.)
 *
 * Exits non-zero on the first failure.
 */
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { smallWidth } from '../src/photo-sizes.js';
import { speedOf } from '../src/connection.js';
import { SITE } from './site.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4183;
const BASE = `http://localhost:${PORT}`;

let failures = 0;
const fail = (msg) => {
  failures++;
  console.error(`  ✗ ${msg}`);
};
const ok = (msg) => console.log(`  ✓ ${msg}`);

function startPreview() {
  // Run vite's JS entry directly with the current node — avoids the Windows
  // `.cmd` shim (spawn EINVAL since Node's CVE-2024-27980 fix) and any shell.
  const viteBin = resolve(ROOT, 'node_modules/vite/bin/vite.js');
  const proc = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  return new Promise((res, rej) => {
    let out = '';
    const to = setTimeout(
      () => rej(new Error(`preview server did not start in 30s. Output:\n${out}`)),
      30000
    );
    const onData = (d) => {
      out += d.toString().replace(/\x1b\[[0-9;]*m/g, ''); // strip ANSI colour
      if (out.includes(`localhost:${PORT}`) || /ready in/i.test(out)) {
        clearTimeout(to);
        setTimeout(() => res(proc), 400); // let it bind the socket
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('exit', (c) => rej(new Error(`preview exited early (${c}). Output:\n${out}`)));
  });
}

async function head(url) {
  try {
    const r = await fetch(url, { method: 'GET' });
    return r.status;
  } catch (e) {
    return `ERR ${e.message}`;
  }
}

function assetUrls(html) {
  const urls = new Set();
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (!/\.(webp|png|svg|jpe?g|css|js|ico|woff2?)(\?|$)/i.test(u)) continue; // assets only
    urls.add('/' + u.replace(/^\.?\//, ''));
  }
  return [...urls];
}

async function run() {
  if (!existsSync(resolve(ROOT, 'dist/index.html'))) {
    console.error('dist/ missing — run `npm run build` first.');
    process.exit(1);
  }

  const server = await startPreview();
  try {
    // ---- CNAME shipped ----
    console.log('build output:');
    existsSync(resolve(ROOT, 'dist/CNAME'))
      ? ok('dist/CNAME present (custom domain preserved on deploy)')
      : fail('dist/CNAME missing — GitHub Pages will drop the custom domain');

    // ---- index.html ----
    console.log('\nindex.html:');
    const index = await (await fetch(`${BASE}/index.html`)).text();
    for (const u of assetUrls(index)) {
      const s = await head(BASE + u);
      s === 200 || s === 304 ? ok(`${u} → ${s}`) : fail(`${u} → ${s}`);
    }

    // ---- contact.html ----
    console.log('\ncontact.html:');
    const contact = await (await fetch(`${BASE}/contact.html`)).text();
    for (const u of assetUrls(contact)) {
      const s = await head(BASE + u);
      s === 200 || s === 304 ? ok(`${u} → ${s}`) : fail(`${u} → ${s}`);
    }
    contact.includes('action="https://api.web3forms.com/submit"')
      ? ok('contact form posts to web3forms')
      : fail('contact form is missing the web3forms action');
    /name="access_key" value="[0-9a-f-]{36}"/.test(contact)
      ? ok('contact form has an access_key')
      : fail('contact form is missing access_key');
    ['name', 'email', 'message'].every((f) => contact.includes(`name="${f}"`))
      ? ok('contact form has name/email/message fields')
      : fail('contact form is missing a required field');
    /<details[^>]* id="privacy"[\s\S]*web3forms\.com\/privacy/.test(contact)
      ? ok('contact form says how the details are used')
      : fail('contact form is missing its privacy note');

    // ---- camera.html ----
    console.log('\ncamera.html:');
    const camera = await (await fetch(`${BASE}/camera.html`)).text();
    for (const u of assetUrls(camera)) {
      const s = await head(BASE + u);
      s === 200 || s === 304 ? ok(`${u} → ${s}`) : fail(`${u} → ${s}`);
    }
    // Runtime-fetched model + textures (referenced from JS, so not in the HTML).
    for (const f of ['camera-mesh.json', 'camera-diffuse.webp', 'camera-normal.jpg', 'camera-specgloss.webp']) {
      const there = existsSync(resolve(ROOT, 'dist/camera', f));
      there ? ok(`/camera/${f} is there`) : fail(`/camera/${f} is missing`);
    }
    // Self-hosted fonts: every woff2 referenced from the built stylesheets must resolve.
    console.log('\nself-hosted fonts:');
    const fontFiles = new Set();
    for (const page of [index, contact, camera, await (await fetch(`${BASE}/gallery.html`)).text()]) {
      for (const u of assetUrls(page).filter((x) => x.endsWith('.css'))) {
        const css = await (await fetch(BASE + u)).text();
        for (const m of css.matchAll(/url\(([^)]+?\.woff2)\)/g)) {
          fontFiles.add(new URL(m[1].replace(/['"]/g, ''), BASE + u).pathname);
        }
      }
    }
    for (const f of fontFiles) {
      const s = await head(BASE + f);
      s === 200 || s === 304 ? ok(`${f} → ${s}`) : fail(`${f} → ${s}`);
    }
    fontFiles.size >= 6 ? ok(`${fontFiles.size} font files shipped`) : fail(`only ${fontFiles.size} font files found in the built CSS`);

    // The 3D model is CC BY 4.0 — the credit must stay in the page.
    /RAW \(sketchfab\.com\/ocbsketch\)/.test(camera) && camera.includes('creativecommons.org/licenses/by/4.0')
      ? ok('camera.html keeps the CC BY 4.0 model credit')
      : fail('camera.html is missing the CC BY 4.0 model credit');
    ['camCanvas', 'lcdTex', 'hotStart', 'hotPlay', 'hotSet'].every((id) => camera.includes(`id="${id}"`))
      ? ok('camera.html has the canvas + hotspot elements the script needs')
      : fail('camera.html is missing an element camera.js expects');

    // ---- Camera Experience: reached from the home page's footer ----
    const shown = index.replace(/<!--[\s\S]*?-->/g, ''); // without what is commented out
    /<footer[\s\S]*href="camera\.html"[\s\S]*<\/footer>/.test(shown)
      ? ok('index.html footer links to the Camera Experience')
      : fail('index.html footer is missing the Camera Experience link');
    for (const [name, html] of [['index.html', index], ['gallery.html', await (await fetch(`${BASE}/gallery.html`)).text()], ['contact.html', contact]]) {
      /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html)
        ? fail(`${name} still loads fonts from Google (fonts are self-hosted)`)
        : ok(`${name} loads no third-party fonts`);
    }

    // ---- gallery.html + every section ----
    const { SECTIONS, SECTION_ORDER, CAMERA_SHOTS } = await import(
      pathToFileURL(resolve(ROOT, 'src/gallery-data.js')).href + `?t=${Date.now()}`
    );
    console.log('\ngallery.html:');
    const gallery = await (await fetch(`${BASE}/gallery.html`)).text();
    for (const u of assetUrls(gallery)) {
      const s = await head(BASE + u);
      s === 200 || s === 304 ? ok(`${u} → ${s}`) : fail(`${u} → ${s}`);
    }

    // ---- what search engines and link previews read ----
    console.log('\nsearch engines and link previews:');
    const inDist = (address) => resolve(ROOT, 'dist', address.replace(SITE, '').replace(/^\.?\//, '') || 'index.html');
    const tag = (html, name) => html.match(new RegExp(`<(?:meta (?:property|name)|link rel)="${name}" (?:content|href)="([^"]+)"`))?.[1];
    const pages = { '': index, 'contact.html': contact, 'camera.html': camera };
    for (const key of SECTION_ORDER) pages[`${key}.html`] = await readFile(inDist(`${key}.html`), 'utf8').catch(() => '');
    for (const [path, html] of Object.entries(pages)) {
      const bad = [];
      if (tag(html, 'canonical') !== SITE + path) bad.push('canonical');
      if (tag(html, 'og:url') !== SITE + path) bad.push('og:url');
      if (tag(html, 'robots')) bad.push('hidden from search');
      const image = tag(html, 'og:image');
      const size = image && existsSync(inDist(image)) ? await sharp(inDist(image)).metadata() : {};
      if (size.format !== 'jpeg' || size.width !== 1200 || size.height !== 630) bad.push('preview image');
      bad.length ? fail(`/${path}: ${bad.join(', ')}`) : ok(`/${path || 'index.html'} can be found and has a preview image`);
    }
    for (const key of SECTION_ORDER) {
      const html = pages[`${key}.html`];
      const { title, items } = SECTIONS[key];
      const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || '{}');
      const named = html.includes(`<title>${title.replace('&', '&amp;')} — `) && html.includes(`>${items.length} photos<`);
      named && data.image?.length === items.length && data.image.every((i) => existsSync(inDist(i.contentUrl)))
        ? ok(`${key}.html has its own title and lists ${items.length} photos`)
        : fail(`${key}.html: title or photo list is wrong`);
    }
    JSON.parse(index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || '{}')['@graph']?.length === 2
      ? ok('home page says whose site it is')
      : fail('home page structured data is missing');
    tag(gallery, 'robots') === 'noindex' && tag(gallery, 'og:image')
      ? ok('gallery.html (the old address) stays out of search, with a preview image')
      : fail('gallery.html: should be noindex and have a preview image');

    const sitemap = await readFile(inDist('sitemap.xml'), 'utf8').catch(() => '');
    const locs = [...sitemap.matchAll(/<(?:image:)?loc>([^<]+)</g)].map((m) => m[1]);
    const total = SECTION_ORDER.reduce((n, k) => n + SECTIONS[k].items.length, 0);
    locs.length === Object.keys(pages).length + total + 1 && locs.every((l) => l.startsWith(SITE) && existsSync(inDist(l)))
      ? ok(`sitemap.xml lists ${Object.keys(pages).length} pages and ${total + 1} photos, all there`)
      : fail(`sitemap.xml: ${locs.length} entries, missing ${locs.filter((l) => !existsSync(inDist(l))).join(', ') || 'some'}`);
    (await readFile(inDist('robots.txt'), 'utf8').catch(() => '')).includes(`Sitemap: ${SITE}sitemap.xml`)
      ? ok('robots.txt points to the sitemap')
      : fail('robots.txt is missing or has no sitemap');

    // ---- 404.html is shown at any address, so its links must not be relative to it ----
    const missing = await readFile(inDist('404.html'), 'utf8').catch(() => '');
    missing.includes('<base href="/" />') && missing.indexOf('<base') < missing.search(/ (?:src|href)="\.\//)
      ? ok('404.html works at any depth')
      : fail('404.html needs <base href="/" /> before its first link');

    // ---- links between the pages, and the home screen icon ----
    const all = { ...pages, 'gallery.html': gallery, '404.html': missing };
    const dead = Object.entries(all).flatMap(([path, html]) =>
      [...html.matchAll(/href="((?!https?:|#|\/)[^"#?]+)[^"]*"/g)].filter((m) => !existsSync(inDist(m[1]))).map((m) => `${path || 'index.html'} → ${m[1]}`)
    );
    dead.length === 0 ? ok('every link between the pages leads somewhere') : fail(`dead links: ${dead.join(', ')}`);
    const icons = Object.values(all).every((html) => tag(html, 'apple-touch-icon'));
    const icon = await sharp(inDist('apple-touch-icon.png')).metadata().catch(() => ({}));
    icons && icon.width === 180 && icon.height === 180
      ? ok('every page has the home screen icon')
      : fail('apple-touch-icon is missing from a page, or not 180×180');

    // ---- the form says what is wrong next to the field ----
    const required = [...contact.matchAll(/<(?:input|textarea)[^>]* required[^>]*>/g)].map((m) => m[0].match(/aria-describedby="([^"]+)"/)?.[1]);
    required.length === 3 && required.every((id) => id && contact.includes(`id="${id}"`))
      ? ok('every required field has a place for its message')
      : fail('contact form: a required field has no message element');

    // ---- every image referenced by the gallery data ----
    console.log('\ngallery-data images:');
    let imgCount = 0;
    for (const key of SECTION_ORDER) {
      for (const it of SECTIONS[key].items) {
        for (const p of [it.src, it.full]) {
          imgCount++;
          const s = await head(BASE + p.replace(/^\.\//, '/'));
          if (s !== 200 && s !== 304) fail(`${key}: ${p} → ${s}`);
        }
      }
    }
    ok(`${imgCount} gallery images all resolve`);

    // ---- colours + thumbnails behind the bands (scripts/paint.mjs) ----
    const { PAINT, BAND } = await import(
      pathToFileURL(resolve(ROOT, 'src/paint-data.js')).href + `?t=${Date.now()}`
    );
    const slugs = SECTION_ORDER.flatMap((k) =>
      SECTIONS[k].items.map((it) => it.src.match(/([^/]+)\.webp$/)[1])
    );
    const unpainted = slugs.filter((s) => !PAINT[s] || !BAND.includes(s));
    unpainted.length === 0 && BAND.length === slugs.length
      ? ok(`all ${slugs.length} photos have a colour and a strip in the band`)
      : fail(`run "npm run paint": no colour or strip for ${unpainted.join(', ') || 'removed photos'}`);
    // vite preview answers unknown paths with the home page, so look at the type.
    // The home page's band: horizontal photos and the Leica (initHero), at most 100.
    const wide = SECTION_ORDER.flatMap((k) => SECTIONS[k].items).filter((it) => it.w > it.h).length + 1;
    index.includes(`look through ${wide} photos<`) && index.includes(`aria-valuemax="${wide}"`) && wide <= 100
      ? ok(`the home page's band holds ${wide} photos`)
      : fail(`the home page's band holds ${wide} photos: index.html must say so, and 100 is the limit`);

    const derived = ['small/hero.webp', ...slugs.flatMap((s) => [`thumbs/${s}.webp`, `small/${s}.webp`])];
    const lost = (
      await Promise.all(
        derived.map(async (f) => {
          const r = await fetch(`${BASE}/${f}`);
          await r.arrayBuffer();
          return r.ok && /image\/webp/.test(r.headers.get('content-type')) ? null : f;
        })
      )
    ).filter(Boolean);
    lost.length === 0
      ? ok(`${derived.length} previews and phone-sized photos all resolve`)
      : fail(`run "npm run paint": missing ${lost.join(', ')}`);

    // ---- phones get the small files: every photo on the home page offers one ----
    const items = new Map(SECTION_ORDER.flatMap((k) => SECTIONS[k].items).map((it) => [it.src, it]));
    const photos = [...index.matchAll(/<img [^>]*?src="(\.\/images\/[\w-]+\.webp)"[^>]*?data-full[^>]*>/g)];
    const wrong = photos.filter(([tag, src]) => {
      const it = items.get(src);
      const small = src.replace('images/', 'small/');
      return !it || !/ sizes="[^"]+"/.test(tag) ||
        !tag.includes(`srcset="${small} ${smallWidth(it.w, it.h)}w, ${src} ${it.w}w"`);
    });
    photos.length >= 24 && wrong.length === 0
      ? ok(`${photos.length} home page photos offer a phone-sized file`)
      : fail(`home page srcset is missing or wrong: ${wrong.map((m) => m[1]).join(', ') || 'no photos found'}`);

    // ---- slow-connection measurement ----
    const file = (from, to, kb) => ({ from, to, bytes: kb * 1024 });
    const cases = [
      ['too little data says nothing', speedOf([file(0, 900, 40)]) === null],
      ['100 KB in 2 s is slow', speedOf([file(0, 2000, 100)]) < 125],
      ['100 KB in 0.2 s is fast', speedOf([file(0, 200, 100)]) > 125],
      ['files side by side share the line', Math.round(speedOf([file(0, 1000, 100), file(0, 1000, 100)])) === 205],
      ['the pause between two files is not counted', Math.round(speedOf([file(0, 500, 100), file(60000, 60500, 100)])) === 205],
    ].filter(([, pass]) => !pass);
    cases.length === 0
      ? ok('connection speed is worked out correctly')
      : fail(`connection speed: ${cases.map(([name]) => name).join('; ')}`);

    let shotCount = 0;
    for (const shot of CAMERA_SHOTS) {
      shotCount++;
      const s = await head(BASE + shot.src.replace(/^\.\//, '/'));
      if (s !== 200 && s !== 304) fail(`camera shot ${shot.src} → ${s}`);
    }
    CAMERA_SHOTS.length === 13
      ? ok(`${shotCount} camera LCD frames all resolve`)
      : fail(`expected 13 camera LCD frames, got ${CAMERA_SHOTS.length}`);

    // ---- invariants ----
    console.log('\ninvariants:');
    const expected = { automotive: 43, portraits: 38, 'automotive-portraits': 23, products: 16, pets: 9 };
    for (const [k, n] of Object.entries(expected)) {
      SECTIONS[k]?.items.length === n
        ? ok(`${k}: ${n} photos`)
        : fail(`${k}: expected ${n}, got ${SECTIONS[k]?.items.length}`);
    }
    for (const m of index.matchAll(/data-count-for="([^"]+)">(\d+) photos/g)) {
      const [, key, shown] = m;
      Number(shown) === expected[key]
        ? ok(`"see all" card for ${key} shows ${shown}`)
        : fail(`"see all" card for ${key} shows ${shown}, data has ${expected[key]}`);
    }
    // The portfolio's random hero shows an EXIF overlay and only ever picks from
    // the original 13 shots (first 14 minus index 4 — see initAutomotive), so
    // those must have a chip. Later additions may lack one (stripped EXIF).
    SECTIONS.automotive.items.slice(0, 14).filter((_, i) => i !== 4).every((i) => i.chip)
      ? ok('every automotive hero-pool item has an EXIF chip')
      : fail('some automotive hero-pool items missing chip');
    // The home page's Camera Experience section is switched off for now. If it
    // shows the model again, the credit has to be there with it (CC BY).
    !/images\/camera-still\.webp/.test(shown)
      ? ok('home page does not show the 3D model, so it needs no credit')
      : /class="camera-credit"[^>]*>[^<]*RAW \(sketchfab\.com\/ocbsketch\)/.test(shown)
        ? ok('home page camera section carries the CC BY credit')
        : fail('home page shows the 3D model without the CC BY credit');
    const stillS = await head(BASE + '/images/camera-still.webp');
    stillS === 200 || stillS === 304 ? ok(`/images/camera-still.webp → ${stillS}`) : fail(`/images/camera-still.webp → ${stillS}`);
    for (const [name, html] of [['index.html', index], ['gallery.html', gallery]]) {
      ['lbCap', 'lbCount', 'lbPrev', 'lbNext', 'lbClose'].every((id) => html.includes(`id="${id}"`))
        ? ok(`${name} lightbox has caption + counter + controls`)
        : fail(`${name} lightbox is missing an element lightbox.js expects`);
    }
    (index.match(/<img /g) || []).length >= 40
      ? ok(`index.html has ${(index.match(/<img /g) || []).length} <img> tags`)
      : fail('index.html has too few <img> tags');

    console.log(
      failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`
    );
  } finally {
    server.kill();
  }
  process.exit(failures === 0 ? 0 : 1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
