import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

// Test-site builds: Cloudflare Pages builds of any branch other than the production branch
// (PRODUCTION_BRANCH, default "main") are the test site. They read build data from the staging API
// and are kept out of search engines. SITE_NOINDEX=1 forces the same for any other build.
const PROD_BRANCH = process.env.PRODUCTION_BRANCH || 'main';
const STAGING_API_URL = 'https://gracelink-api-staging.gracelink.workers.dev';
if (process.env.CF_PAGES === '1' && process.env.CF_PAGES_BRANCH && process.env.CF_PAGES_BRANCH !== PROD_BRANCH) {
  process.env.SITE_NOINDEX ||= '1';
  process.env.API_BUILD_URL ||= STAGING_API_URL;
  process.env.SITE_URL ||= process.env.CF_PAGES_URL;
}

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
