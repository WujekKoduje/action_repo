import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { galleryPages } from './scripts/gallery-pages.mjs';

const root = dirname(fileURLToPath(import.meta.url));

// Relative base keeps the build portable: it works when served from the domain
// root, from a GitHub Pages project path (/lukaszmatysiak-art/), or from `vite preview`.
export default defineConfig({
  base: './',
  plugins: [galleryPages()],
  build: {
    target: 'es2018',
    assetsInlineLimit: 2048,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        gallery: resolve(root, 'gallery.html'),
        contact: resolve(root, 'contact.html'),
        camera: resolve(root, 'camera.html'),
        missing: resolve(root, '404.html'),
      },
    },
  },
});
