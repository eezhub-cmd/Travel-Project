/**
 * Cloudflare Pages Function: proxies /api/* to the GraceLink API Worker through a service binding.
 * This keeps the API same-origin with the site (SameSite=Strict admin cookies, no CORS).
 * Bind it in the Pages project: Settings → Functions → Service bindings → API = gracelink-api
 * (or via wrangler.toml in this folder).
 */
interface Env { API: Fetcher }

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  // the visitor's approximate location (day or night theme), answered here because only this request carries
  // Cloudflare's IP geolocation; nothing is stored
  if (new URL(request.url).pathname === '/api/geo') {
    const cf = ((request as unknown as { cf?: Record<string, unknown> }).cf) || {};
    const num = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.round(n * 10) / 10 : null; };
    return new Response(JSON.stringify({ lat: num(cf.latitude), lon: num(cf.longitude), timezone: typeof cf.timezone === 'string' ? cf.timezone : null }),
      { headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });
  }
  if (!env.API) return new Response(JSON.stringify({ error: 'API service binding is not configured' }), { status: 503, headers: { 'content-type': 'application/json' } });
  return env.API.fetch(request);
};
