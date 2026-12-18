import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

// Static output for Cloudflare Pages. Route/destination pages are pre-rendered at build time.
export default defineConfig({
  site: process.env.SITE_URL || 'https://gracelinktravel.com',
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'ignore',
  integrations: [preact()],
  build: { inlineStylesheets: 'auto' },
  vite: {
    server: {
      // local dev: forward /api to the API (npm run dev:api → :8787)
      proxy: { '/api': { target: process.env.API_DEV_URL || 'http://localhost:8787', changeOrigin: false } },
    },
  },
});
