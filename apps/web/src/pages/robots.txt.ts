import type { APIRoute } from 'astro';
import { SITE } from '../lib/build-data';
export const GET: APIRoute = () => new Response(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\nDisallow: /search/\nDisallow: /ar/search/\n\nSitemap: ${SITE}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain' } });
