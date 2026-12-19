/**
 * Local mock partner API for trying the connector wizard end-to-end without real credentials.
 *   npm run mock --workspace apps/api   -> http://localhost:8790
 * Accepts X-Api-Key: demo-key (any X-Signature). Serves the shape used in examples/connectors/mock-hotels.dev.json.
 * Also serves a LiteAPI-shaped POST /v3.0/hotels/rates for any key starting with sand_, and a
 * Tamreer (Muqeem visa check) mock under /api/... built from the integration guide's test data
 * (set DEV_TAMREER_BASE=http://localhost:8790 in .dev.vars; App ID TestApp1, App Key test-app-key-123).
 */
import { createServer } from 'node:http';

export function mockHotels(city: string, checkin: string, checkout: string, currency: string, page: number) {
  const names = ['Grace Palace', 'Riverside Suites', 'Old Town Inn', 'Skyline Tower Hotel', 'Garden Court', 'Harbour View', 'The Minaret', 'Desert Rose Resort'];
  const nights = Math.max(1, Math.round((Date.parse(checkout) - Date.parse(checkin)) / 86400000) || 1);
  const hotels = names.map((n, i) => {
    const nightly = 220 + ((i * 97 + page * 13) % 600);
    return {
      id: `H${page}${i}`,
      name: `${n} ${city}`,
      category: String(3 + (i % 3)),
      rate: { total: nightly * nights, nightly, currency: currency.toLowerCase() },
      reviews: { score: 3.6 + (i % 5) * 0.3, count: 120 + i * 37 },
      address: { line1: `${10 + i} Example Street`, city },
      geo: { lat: 51.5 + i * 0.01, lng: -0.12 + i * 0.01 },
      images: [{ url: `https://picsum.photos/seed/gl${i}/480/320` }],
      booking_token: `tok_${page}_${i}`,
    };
  });
  return page > 1 ? hotels.slice(0, 3) : hotels;
}

/**
 * A LiteAPI-shaped POST /v3.0/hotels/rates response (prices in data[], hotel details in hotels[]),
 * following the structure in LiteAPI's docs. Values are made up.
 */
export function mockLiteapiRates(body: { iataCode?: string; checkin?: string; checkout?: string; currency?: string; occupancies?: { adults: number }[] }) {
  const cur = body.currency || 'USD';
  const nights = Math.max(1, Math.round((Date.parse(body.checkout || '') - Date.parse(body.checkin || '')) / 86400000) || 1);
  const rooms = body.occupancies?.length || 1;
  const names = ['Corniche Grand', 'Al Olaya Residence', 'Palm Courtyard Hotel'];
  const ids = ['lp1a2b3', 'lp4c5d6', 'lp7e8f9'];
  return {
    data: ids.map((hotelId, i) => ({
      hotelId,
      roomTypes: [0, 1].map((r) => {
        const amount = (300 + i * 120 + r * 85) * nights * rooms;
        return {
          offerId: `off_${hotelId}_${r}`,
          supplier: 'Nuitee', supplierId: 2,
          offerRetailRate: { amount, currency: cur },
          suggestedSellingPrice: { amount: amount + 20, currency: cur, source: 'providerDirect' },
          offerInitialPrice: { amount: amount + 40, currency: cur },
          priceType: 'commission', rateType: 'standard',
          rates: [{ rateId: `rate_${hotelId}_${r}`, occupancyNumber: 1, name: r ? 'Deluxe King' : 'Standard Twin', boardType: r ? 'BI' : 'RO', boardName: r ? 'Breakfast Included' : 'Room Only', retailRate: { total: [{ amount, currency: cur }] }, cancellationPolicies: { refundableTag: r ? 'RFN' : 'NRFN' } }],
        };
      }).reverse(), // most expensive first, so the mapping has to pick the minimum
    })),
    hotels: ids.map((id, i) => ({
      id, name: names[i], main_photo: `https://picsum.photos/seed/lite${i}/480/320`, address: `${12 + i} King Fahd Road`, city_name: body.iataCode === 'RUH' ? 'Riyadh' : 'City',
      country_code: 'sa', latitude: 24.7 + i / 100, longitude: 46.67 + i / 100, rating: 8.1 + i / 4, stars: 3 + i, review_count: 210 + i * 45,
    })),
    sandbox: true,
  };
}

// ---------------- Tamreer (Muqeem Visa Validity Portal) ----------------

export const TAMREER_MOCK_CREDS = { appId: 'TestApp1', appKey: 'test-app-key-123' };
export const TAMREER_MOCK_TOKEN = 'mock-tamreer-token';

/** The four test records from "Tamreer REST Services – Integration Guide" v1.2, page 15. */
const ER_RECORDS = [
  { iqamaNumber: '2000000000', visaNumber: '10001', fullName: 'AHMED OMAR', passportNumber: 'AA1234567', birthDate: '1999-01-01', iqamaExpiryDate: '2026-12-30', visaExpiryDate: '2024-07-21', permitted: false },
  { iqamaNumber: '2000000001', visaNumber: '10002', fullName: 'AHMED OMAR', passportNumber: 'AA1234561', birthDate: '1999-01-02', iqamaExpiryDate: '2030-12-28', visaExpiryDate: '2030-07-21', permitted: true },
];
const VISIT_RECORDS = [
  { borderID: '3000000000', visaNumber: '20001', fullName: 'Kumar Rajo', passportNumber: 'BB1234567', birthDate: '1980-01-01', visaExpiryDate: '2025-04-01', permitted: false },
  { borderID: '3000000001', visaNumber: '20002', fullName: 'Mohammed Ali', passportNumber: 'CC1234567', birthDate: '1980-01-01', visaExpiryDate: '2030-04-01', permitted: true },
];

const problem = (status: number, type: string, title: string) => ({ status, json: { type: `https://www.elm.sa/problem/${type}`, title, status } });
/** Not in the guide: what Tamreer returns when nothing matches. Assumed here as success=false. */
const notFound = { status: 200, json: { success: false, message: { en: 'No matching visa found', ar: 'لا توجد تأشيرة مطابقة' }, permittedToEnter: false, data: null } };

/** Mock Tamreer: path under /api (production) or /api/test (testing host). */
export function mockTamreer(path: string, headers: Record<string, string | undefined>, body: any): { status: number; json: unknown } {
  const p = path.replace(/^\/api(\/test)?/, '');
  if (p === '/v1/integration/authenticate') {
    if (path.startsWith('/api/test')) return { status: 401, json: { type: 'https://www.elm.sa/problem/problem-with-message', title: 'Unauthorized', status: 401, detail: 'Full authentication is required to access this resource' } };
    if (body?.appId !== TAMREER_MOCK_CREDS.appId || body?.appKey !== TAMREER_MOCK_CREDS.appKey) return problem(401, 'unauthorized-app-id', 'Bad Credentials');
    return { status: 200, json: { transactionId: 'tx-auth-1', expiresIn: 86_400_000, id_token: TAMREER_MOCK_TOKEN } };
  }
  if (headers.authorization !== `Bearer ${TAMREER_MOCK_TOKEN}`) return { status: 401, json: { type: 'https://www.elm.sa/problem/problem-with-message', title: 'Unauthorized', status: 401 } };
  if (p === '/v1/integration/er/check') {
    const cross = body?.crossCheckBy;
    const baseKey = body?.iqamaNumber && cross !== 'iqamaNumber' ? 'iqamaNumber' : body?.visaNumber && cross !== 'visaNumber' ? 'visaNumber' : null;
    if (!baseKey || !cross || !body[cross]) return problem(400, 'constraint-violation', 'Constraint Violation');
    const r = ER_RECORDS.find((x) => (x as any)[baseKey] === body[baseKey] && (x as any)[cross] === body[cross]);
    if (!r) return notFound;
    return { status: 200, json: { success: true, message: null, permittedToEnter: r.permitted, data: {
      iqamaNumber: r.iqamaNumber, visaNumber: r.visaNumber, fullName: r.fullName,
      status: r.permitted ? { ar: 'سارية', en: 'Active', code: '2' } : { ar: 'منتهية', en: 'Expired', code: '1' },
      passportNumber: r.passportNumber,
      type: r.permitted ? { code: '2', ar: 'متعددة', en: 'MULTIPLE' } : { code: '1', ar: 'مفرد', en: 'SINGLE' },
      duration: r.permitted ? 180 : 60, returnBeforeGre: r.visaExpiryDate, returnBeforeHij: r.permitted ? 14520301 : 14460115,
      insideKingdom: false, issueDateGre: r.permitted ? '2030-01-22' : '2023-07-26', issueDateHij: 14450108,
      birthDateGre: r.birthDate, birthDateHij: 14190913, iqamaExpiryGre: r.iqamaExpiryDate, iqamaExpiryHij: 14480721, premium: false,
    } } };
  }
  if (p === '/v1/integration/visit/check') {
    const baseKey = body?.visaNumber ? 'visaNumber' : body?.borderID ? 'borderID' : null;
    if (!baseKey || !body?.birthDate) return problem(400, 'constraint-violation', 'Constraint Violation');
    const r = VISIT_RECORDS.find((x) => (x as any)[baseKey] === body[baseKey] && x.birthDate === body.birthDate);
    if (!r) return notFound;
    return { status: 200, json: { success: true, message: null, permittedToEnter: r.permitted, data: {
      visaNumber: r.visaNumber,
      visaStatus: r.permitted ? { ar: 'صادرة', en: 'Issued', code: '2' } : { ar: 'مستخدمة', en: 'Used', code: '1' },
      fullName: r.fullName, birthDateG: r.birthDate, passportNumber: r.passportNumber,
      visaType: { ar: 'زيارة عائلية', en: 'Family visit' },
      numberOfEntries: { ar: 'متعددة', en: 'Multiple', code: '2' },
      visaIssueDateG: r.permitted ? '2029-04-01' : '2024-04-01', visaExpiryDateG: r.visaExpiryDate,
      visaDurationInDays: 90, residentDaysUsed: r.permitted ? 0 : 90, visaRemainingDuration: r.permitted ? 90 : 0,
    } } };
  }
  return { status: 404, json: { title: 'Not Found', status: 404 } };
}

const port = Number(process.env.MOCK_PORT || 8790);
if (process.argv[1]?.includes('mock-provider')) {
  createServer((req, res) => {
    const u = new URL(req.url || '/', `http://localhost:${port}`);
    res.setHeader('content-type', 'application/json');
    if (u.pathname.startsWith('/api/') && req.method === 'POST') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        let body: unknown = null;
        try { body = JSON.parse(raw || '{}'); } catch { /* invalid */ }
        const r = mockTamreer(u.pathname, { authorization: req.headers.authorization }, body);
        res.statusCode = r.status;
        res.end(JSON.stringify(r.json));
      });
      return;
    }
    if (u.pathname === '/v3.0/hotels/rates' && req.method === 'POST') {
      if (!String(req.headers['x-api-key'] || '').startsWith('sand_')) { res.statusCode = 401; res.end(JSON.stringify({ error: { message: 'Invalid API key' } })); return; }
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => res.end(JSON.stringify(mockLiteapiRates(JSON.parse(raw || '{}')))));
      return;
    }
    if (req.headers['x-api-key'] !== 'demo-key') { res.statusCode = 401; res.end(JSON.stringify({ error: { message: 'Invalid API key' } })); return; }
    if (u.pathname === '/v1/hotels/search') {
      const p = (k: string) => u.searchParams.get(k) || '';
      res.end(JSON.stringify({ data: { hotels: mockHotels(p('city') || 'London', p('checkin'), p('checkout'), p('currency') || 'SAR', Number(p('page') || 1)) } }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: 'Not found' } }));
  }).listen(port, () => console.log(`Mock partner API on http://localhost:${port}`));
}
