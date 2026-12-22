import type { APIRoute } from 'astro';
import { allRoutes, getContent, SITE } from '../lib/build-data';

/** sitemap.xml with en/ar alternates for home, route and destination pages. */
export const GET: APIRoute = async () => {
  const content = await getContent();
  const paths = ['/', '/visa/', '/visa/apply/', '/services/', ...(await allRoutes()).map((r) => `/flights/${r.origin.toLowerCase()}-${r.destination.toLowerCase()}/`), ...(content.destinations || []).map((d: any) => `/destinations/${d.code.toLowerCase()}/`)];
  const today = new Date().toISOString().slice(0, 10);
  const url = (p: string, loc: 'en' | 'ar') => SITE + (loc === 'ar' ? '/ar' + p : p);
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${paths.flatMap((p) => (['en', 'ar'] as const).map((loc) => `  <url><loc>${url(p, loc)}</loc><lastmod>${today}</lastmod><xhtml:link rel="alternate" hreflang="en" href="${url(p, 'en')}"/><xhtml:link rel="alternate" hreflang="ar" href="${url(p, 'ar')}"/></url>`)).join('\n')}
</urlset>`;
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};
