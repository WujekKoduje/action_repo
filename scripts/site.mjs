/* What search engines and link previews are told about the pages. Read by the
   build (scripts/gallery-pages.mjs) and by scripts/paint.mjs, which cuts the
   preview images. */

export const SITE = 'https://lukaszmatysiak.art/';
export const PHOTOGRAPHER = 'Łukasz Matysiak';

// The photo in a shared link: one for the site, one per gallery.
// `y`: where the middle of the landscape crop sits, 0 = top, 1 = bottom.
export const SHARE_BOX = { width: 1200, height: 630 };
export const SHARE_PHOTOS = {
  home: { file: 'hero.webp', y: 0.42 },
  automotive: { file: 'automotive-8-full.webp', y: 0.5 },
  portraits: { file: 'portrait-3-full.webp', y: 0.35 },
  'automotive-portraits': { file: 'cars-4-full.webp', y: 0.5 },
  products: { file: 'product-5-full.webp', y: 0.5 },
  pets: { file: 'pets-3-full.webp', y: 0.4 },
};

// "27 automotive photos by …"
export const PHOTO_WORDS = {
  automotive: 'automotive photos',
  portraits: 'portraits',
  'automotive-portraits': 'photos of cars and people',
  products: 'product photos',
  pets: 'pet photos',
};
