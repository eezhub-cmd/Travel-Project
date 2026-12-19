/**
 * Cloudflare Pages Function: proxies /api/* to the GraceLink API Worker through a service binding.
 * This keeps the API same-origin with the site (SameSite=Strict admin cookies, no CORS).
 * Bind it in the Pages project: Settings → Functions → Service bindings → API = gracelink-api
 * (or via wrangler.toml in this folder).
 */
interface Env { API: Fetcher }

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.API) return new Response(JSON.stringify({ error: 'API service binding is not configured' }), { status: 503, headers: { 'content-type': 'application/json' } });
  return env.API.fetch(request);
};
