// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// ─────────────────────────────────────────────────────────────
// SITE ADDRESS
// While the site lives at https://boraalili.github.io/trego/ keep
// `base: '/trego'`. When you add a custom domain (e.g. trego.mk),
// set `site` to 'https://trego.mk' and change `base` to '/'.
// ─────────────────────────────────────────────────────────────
export default defineConfig({
  site: 'https://boraalili.github.io',
  base: '/trego',
  trailingSlash: 'always',
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/kerko/') && !page.includes('/admin/'),
      i18n: {
        defaultLocale: 'sq',
        locales: { sq: 'sq-AL', mk: 'mk-MK', en: 'en-GB' },
      },
    }),
  ],
  image: {
    responsiveStyles: true,
  },
});
