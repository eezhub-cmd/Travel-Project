/**
 * End-to-end API test on Node: real Hono app + SQLite, outbound HTTP served by a fake fetch.
 * Covers stage 2 (Travelpayouts search → redirect → postback) and stage 3/4 admin flows.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { MemoryCache, type AppContext, type Env } from '../src/platform';
import { NodeDb } from '../dev/node-db';
import { mockHotels } from '../dev/mock-provider';

const KEY = Buffer.alloc(32, 7).toString('base64');
const env = { ENCRYPTION_KEY: KEY, SETUP_TOKEN: 'setup-123', IP_HASH_SALT: 's', ENVIRONMENT: 'production', PUBLIC_SITE_URL: 'https://gracelink.example' } as unknown as Env;
const db = new NodeDb(':memory:');
const pending: Promise<unknown>[] = [];
const ctx: AppContext = { db, cache: new MemoryCache(), env, defer: (p) => { pending.push(p); }, isDev: false };
const app = createApp(() => ctx);
const flush = async () => { await Promise.all(pending.splice(0)); };

const outbound: { url: string; headers: Record<string, string> }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = vi.fn(async (input: any, init: any = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  outbound.push({ url, headers });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  const u = new URL(url);
  if (u.hostname === 'cloudflare-dns.com') return json({ Answer: u.searchParams.get('type') === 'A' ? [{ type: 1, data: '93.184.216.34' }] : [] });
  if (u.hostname === 'api.travelpayouts.com') {
    if (headers['x-access-token'] !== 'tp-secret-token') return json({ success: false, error: 'Unauthorized' }, 401);
    if (u.pathname === '/aviasales/v3/prices_for_dates') return json({ success: true, currency: u.searchParams.get('currency'), data: [
      { origin: 'RUH', destination: 'LON', origin_airport: 'RUH', destination_airport: 'LHR', price: 2450, airline: 'SV', flight_number: 119, departure_at: '2027-03-10T02:10:00+03:00', return_at: '2027-03-17T10:00:00+00:00', transfers: 0, return_transfers: 0, duration: 900, duration_to: 420, duration_back: 480, link: '/search/RUH1003LHR17031?t=SV1' },
      { origin: 'RUH', destination: 'LON', origin_airport: 'RUH', destination_airport: 'LGW', price: 1980, airline: 'TK', flight_number: 145, departure_at: '2027-03-10T05:00:00+03:00', return_at: '2027-03-17T12:00:00+00:00', transfers: 1, return_transfers: 1, duration_to: 600, duration_back: 640, link: '/search/RUH1003LGW17031?t=TK1' },
    ] });
    if (u.pathname === '/v1/city-directions') return json({ success: true, data: { IST: { destination: 'IST', price: 900, airline: 'XY', transfers: 0 }, DXB: { destination: 'DXB', price: 400, airline: 'XY', transfers: 0 } } });
    if (u.pathname === '/aviasales/v3/grouped_prices') return json({ success: true, data: { '2027-03-10': { price: 1980, airline: 'TK', transfers: 1 }, '2027-03-12': { price: 1700, airline: 'XY', transfers: 0 } } });
  }
  if (u.hostname === 'sandbox.example-hotels.com' && u.pathname === '/v1/hotels/search') {
    if (headers['x-api-key'] !== 'demo-key' || !/^[0-9a-f]{64}$/.test(headers['x-signature'] || '')) return json({ error: { message: 'Invalid API key' } }, 401);
    const p = (k: string) => u.searchParams.get(k) || '';
    return json({ data: { hotels: mockHotels(p('city'), p('checkin'), p('checkout'), p('currency'), Number(p('page') || 1)) } });
  }
  return realFetch(input, init);
}) as typeof fetch;

let cookie = '';
let csrf = '';
async function call(method: string, path: string, body?: unknown, opts: { auth?: boolean; csrf?: string | null; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', ...(opts.headers || {}) };
  if (opts.auth !== false && cookie) headers.cookie = cookie;
  if (method !== 'GET' && opts.csrf !== null && csrf) headers['x-csrf-token'] = opts.csrf ?? csrf;
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  await flush();
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}

const future = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

beforeAll(async () => {
  const r = await call('POST', '/api/admin/setup', { setupToken: 'setup-123', email: 'owner@gracelink.example', password: 'correct horse battery staple' });
  expect(r.status).toBe(200);
  const login = await app.request('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ email: 'owner@gracelink.example', password: 'correct horse battery staple' }) });
  expect(login.status).toBe(200);
  cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  csrf = ((await login.json()) as any).csrfToken;
  expect(cookie).toMatch(/^__Host-gl_admin=/);
  expect(login.headers.get('set-cookie')).toMatch(/HttpOnly/i);
  expect(login.headers.get('set-cookie')).toMatch(/SameSite=Strict/i);
});

describe('admin security', () => {
  it('rejects setup twice, bad logins and missing CSRF', async () => {
    expect((await call('POST', '/api/admin/setup', { setupToken: 'setup-123', email: 'x@y.z', password: 'another long password' })).status).toBe(409);
    expect((await call('POST', '/api/admin/login', { email: 'owner@gracelink.example', password: 'wrong' }, { auth: false })).status).toBe(401);
    expect((await call('PUT', '/api/admin/settings', { searchCacheSeconds: 60 }, { csrf: null })).status).toBe(403);
    expect((await call('GET', '/api/admin/connectors', undefined, { auth: false })).status).toBe(401);
    expect((await call('PUT', '/api/admin/settings', { searchCacheSeconds: 60 }, { headers: { origin: 'https://evil.example' } })).status).toBe(403);
  });

  it('enforces roles', async () => {
    expect((await call('POST', '/api/admin/users', { email: 'viewer@gracelink.example', role: 'viewer', password: 'viewer password 123' })).status).toBe(201);
    const login = await app.request('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.10' }, body: JSON.stringify({ email: 'viewer@gracelink.example', password: 'viewer password 123' }) });
    const vCookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const vCsrf = ((await login.json()) as any).csrfToken;
    const r = await app.request('/api/admin/connectors/import', { method: 'POST', headers: { cookie: vCookie, 'x-csrf-token': vCsrf, 'content-type': 'application/json' }, body: '{}' });
    expect(r.status).toBe(403);
    const ok = await app.request('/api/admin/connectors', { headers: { cookie: vCookie } });
    expect(ok.status).toBe(200);
  });

  it('blocks SSRF targets and bad templates when saving connectors', async () => {
    const ex = JSON.parse(readFileSync(join(import.meta.dirname, '../../../examples/connectors/example-hotels-rest.json'), 'utf8'));
    ex.definition.baseUrls.sandbox = 'https://169.254.169.254';
    ex.definition.search.query.x = '{secret:not_declared}';
    const r = await call('POST', '/api/admin/connectors/import', ex);
    expect(r.status).toBe(400);
    expect(r.json.issues.join('\n')).toMatch(/private|reserved|IP/);
    expect(r.json.issues.join('\n')).toMatch(/not_declared/);
  });
});

describe('stage 2: Travelpayouts end to end', () => {
  let searchId = '';
  let offerId = '';

  it('configures the seeded Travelpayouts connector, stores the token encrypted and masked', async () => {
    const list = await call('GET', '/api/admin/connectors');
    const tp = list.json.connectors.find((c: any) => c.builtin === 'travelpayouts');
    expect(tp).toBeTruthy();
    expect(tp.enabled).toBe(false);
    // cannot enable without the token
    expect((await call('POST', `/api/admin/connectors/${tp.id}/enabled`, { enabled: true })).status).toBe(400);
    const def = { ...tp.definition, marker: '123456', postback: { ...tp.definition.postback, enabled: true } };
    expect((await call('PUT', `/api/admin/connectors/${tp.id}`, { definition: def, note: 'set marker' })).status).toBe(200);
    const s = await call('PUT', `/api/admin/connectors/${tp.id}/secrets/api_token`, { value: 'tp-secret-token' });
    expect(s.status).toBe(200);
    expect(s.json.secrets[0].hint).toBe('••••oken');
    const stored = await db.first<{ ciphertext: string }>('SELECT ciphertext FROM secrets WHERE name=?', 'api_token');
    expect(stored!.ciphertext).toMatch(/^v1:/);
    expect(stored!.ciphertext).not.toContain('tp-secret-token');
    expect((await call('POST', `/api/admin/connectors/${tp.id}/enabled`, { enabled: true })).status).toBe(200);
    const detail = await call('GET', `/api/admin/connectors/${tp.id}`);
    expect(detail.text).not.toContain('tp-secret-token');
    expect(detail.json.connector.version).toBe(2);
  });

  it('searches, merges and returns offers without deep links or secrets', async () => {
    const r = await call('POST', '/api/search', { category: 'flights', tripType: 'round', origin: 'RUH', destination: 'LHR', departDate: future(60), returnDate: future(67), adults: 1, currency: 'SAR' }, { auth: false });
    expect(r.status).toBe(200);
    expect(r.json.offers).toHaveLength(2);
    expect(r.json.offers[0].price).toBe(1980); // cheapest first
    expect(r.json.providers[0]).toMatchObject({ status: 'ok', count: 2 });
    expect(r.text).not.toContain('tp-secret-token');
    expect(outbound.some((o) => o.url.includes('prices_for_dates') && o.url.includes('currency=sar'))).toBe(true);
    searchId = r.json.search_id;
    offerId = r.json.offers[0].id;
    const logs = await call('GET', '/api/admin/logs');
    expect(logs.json.logs.length).toBeGreaterThan(0);
    expect(logs.text).not.toContain('tp-secret-token');
  });

  it('serves repeated searches from cache', async () => {
    const before = outbound.filter((o) => o.url.includes('prices_for_dates')).length;
    const r = await call('POST', '/api/search', { category: 'flights', tripType: 'round', origin: 'RUH', destination: 'LHR', departDate: future(60), returnDate: future(67), adults: 1, currency: 'SAR' }, { auth: false });
    expect(r.json.cached).toBe(true);
    expect(outbound.filter((o) => o.url.includes('prices_for_dates')).length).toBe(before);
  });

  it('validates public input', async () => {
    const r = await call('POST', '/api/search', { category: 'flights', origin: 'RUH', destination: 'LHR', departDate: '2001-01-01' }, { auth: false });
    expect(r.status).toBe(400);
  });

  it('redirects through /api/go with an affiliate marker + sub-id and logs the click', async () => {
    const r = await call('GET', `/api/go/${searchId}/${offerId}`, undefined, { auth: false });
    expect(r.status).toBe(302);
    const loc = r.headers.get('location')!;
    expect(loc).toMatch(/^https:\/\/www\.aviasales\.com\/search\/RUH1003LGW17031\?t=TK1&marker=123456\.gl[a-z0-9]+$/);
    const subId = loc.split('marker=123456.')[1];
    const click = await db.first<{ sub_id: string; status: string; connector_id: string }>('SELECT * FROM clicks WHERE sub_id=?', subId);
    expect(click).toMatchObject({ status: 'redirected', connector_id: 'tp_main' });

    // conversion postback matched by sub-id ("marker.subid" form accepted)
    const tp = (await call('GET', '/api/admin/connectors/tp_main')).json.connector;
    const pbPath = new URL(tp.postbackUrl).pathname;
    const pb = await call('GET', `${pbPath}?sub_id=123456.${subId}&action_id=A1&price=2000&profit=40&currency=sar&state=paid`, undefined, { auth: false });
    expect(pb.json).toEqual({ ok: true, matched_click: true });
    expect((await call('GET', `${pbPath.replace(/[^/]+$/, 'wrong-token')}?sub_id=x`, undefined, { auth: false })).status).toBe(404);

    const a = await call('GET', '/api/admin/analytics');
    expect(a.json.totals).toMatchObject({ clicks: 1, conversions: 1, commission: 40 });
    expect(a.json.totals.searches).toBeGreaterThanOrEqual(2);
    expect(a.json.connectors[0]).toMatchObject({ id: 'tp_main', clicks: 1, conversions: 1 });
  });

  it('logs failed redirects for expired/unknown offers', async () => {
    const r = await call('GET', `/api/go/${searchId}/doesnotexist`, undefined, { auth: false });
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toMatch(/redirect-error/);
    expect((await call('GET', '/api/admin/clicks?status=failed')).json.clicks.length).toBe(1);
  });

  it('serves calendar and popular directions from the Data API', async () => {
    const cal = await call('GET', '/api/calendar?origin=RUH&destination=LHR&month=2027-03&currency=SAR', undefined, { auth: false });
    expect(cal.json.days['2027-03-12'].price).toBe(1700);
    const pop = await call('GET', '/api/popular?origin=RUH&currency=SAR', undefined, { auth: false });
    expect(pop.json.directions[0]).toMatchObject({ destination: 'DXB', price: 400 });
  });
});

describe('stage 3: universal connector via import + test + versions', () => {
  let id = '';
  it('imports the example connector disabled, tests it with saved secrets, enables it, searches hotels', async () => {
    const ex = JSON.parse(readFileSync(join(import.meta.dirname, '../../../examples/connectors/example-hotels-rest.json'), 'utf8'));
    const imp = await call('POST', '/api/admin/connectors/import', ex);
    expect(imp.status).toBe(201);
    id = imp.json.connector.id;
    expect(imp.json.connector.enabled).toBe(false);
    await call('PUT', `/api/admin/connectors/${id}/secrets/api_key`, { value: 'demo-key' });
    await call('PUT', `/api/admin/connectors/${id}/secrets/api_secret`, { value: 'demo-secret-xyz' });
    // draft with a smaller page size to exercise pagination (page 1 full → fetch page 2)
    const draft = { ...ex.definition, search: { ...ex.definition.search, pagination: { ...ex.definition.search.pagination, pageSize: 8 } } };
    const t = await call('POST', '/api/admin/connectors/test', { connectorId: id, kind: 'generic', definition: draft, query: { location: 'London', destination: 'London', departDate: future(30), returnDate: future(33), adults: 2 } });
    expect(t.status).toBe(200);
    expect(t.json.ok).toBe(true);
    expect(t.json.offerCount).toBe(11); // 8 on page 1 + 3 on page 2
    expect(t.json.offers[0]).toMatchObject({ category: 'hotels', currency: 'SAR' });
    expect(t.json.previews[0].data.data.hotels.length).toBe(8);
    expect(t.json.sampleDeepLink).toMatch(/^https:\/\/www\.example-hotels\.com\/book\/tok_1_0\?aid=YOUR_AFFILIATE_ID&label=gl_test_subid/);
    expect(JSON.stringify(t.json.exchanges)).not.toContain('demo-key');
    expect(t.json.exchanges[0].requestHeaders['X-Api-Key']).toBe('***');
    expect((await call('POST', `/api/admin/connectors/${id}/enabled`, { enabled: true })).status).toBe(200);
    const cats = await call('GET', '/api/categories', undefined, { auth: false });
    expect(cats.json.categories).toEqual(['flights', 'hotels']);
    const s = await call('POST', '/api/search', { category: 'hotels', destination: 'London', location: 'London', departDate: future(30), returnDate: future(33), adults: 2, currency: 'GBP' }, { auth: false });
    expect(s.json.offers.length).toBe(8); // saved definition: pageSize 50, page 1 returned 8 → no page 2
    expect(s.json.offers[0].display_currency).toBe('GBP');
  });

  it('keeps version history, rolls back, exports without secrets', async () => {
    const cur = (await call('GET', `/api/admin/connectors/${id}`)).json.connector;
    const def = { ...cur.definition, limits: { ...cur.definition.limits, priority: 80 } };
    expect((await call('PUT', `/api/admin/connectors/${id}`, { definition: def, baseVersion: cur.version })).status).toBe(200);
    expect((await call('PUT', `/api/admin/connectors/${id}`, { definition: def, baseVersion: cur.version })).status).toBe(409);
    const vs = await call('GET', `/api/admin/connectors/${id}/versions`);
    expect(vs.json.versions.map((v: any) => v.version)).toEqual([2, 1]);
    const rb = await call('POST', `/api/admin/connectors/${id}/rollback`, { version: 1 });
    expect(rb.json.connector.version).toBe(3);
    expect(rb.json.connector.priority).toBe(50);
    const exp = await call('GET', `/api/admin/connectors/${id}/export`);
    expect(exp.json.format).toBe('gracelink-connector');
    expect(exp.text).not.toContain('demo-key');
    const auditRows = await call('GET', '/api/admin/audit');
    const actions = auditRows.json.audit.map((a: any) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['connector.imported', 'secret.set', 'connector.rolled_back', 'connector.exported']));
    expect(auditRows.text).not.toContain('demo-secret-xyz');
  });
});

describe('stage 4: CMS + settings', () => {
  it('validates and saves content, exposes it publicly', async () => {
    const bad = await call('PUT', '/api/admin/content/widgets', { value: [{ id: 'w', placement: 'home', scriptUrl: 'https://evil.example/x.js' }] });
    expect(bad.status).toBe(400);
    const ok = await call('PUT', '/api/admin/content/popular_routes', { value: [{ origin: 'RUH', destination: 'LHR' }] });
    expect(ok.status).toBe(200);
    const pub = await call('GET', '/api/content', undefined, { auth: false });
    expect(pub.json.popular_routes).toEqual([{ origin: 'RUH', destination: 'LHR' }]);
    expect(pub.json.contacts.offices[0].phones).toContain('+966 53 665 2276');
  });
  it('updates settings with validation', async () => {
    expect((await call('PUT', '/api/admin/settings', { currencies: ['SAR', 'XYZ'], rates: { SAR: 3.75 } })).status).toBe(400);
    const r = await call('PUT', '/api/admin/settings', { defaultCurrency: 'GBP', searchCacheSeconds: 300 });
    expect(r.json.settings).toMatchObject({ defaultCurrency: 'GBP', searchCacheSeconds: 300 });
  });
});
