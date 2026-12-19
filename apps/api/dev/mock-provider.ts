/**
 * Local mock partner API for trying the connector wizard end-to-end without real credentials.
 *   npm run mock --workspace apps/api   -> http://localhost:8790
 * Accepts X-Api-Key: demo-key (any X-Signature). Serves the shape used in examples/connectors/mock-hotels.dev.json.
 * Also serves a LiteAPI-shaped POST /v3.0/hotels/rates for any key starting with sand_.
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

const port = Number(process.env.MOCK_PORT || 8790);
if (process.argv[1]?.includes('mock-provider')) {
  createServer((req, res) => {
    const u = new URL(req.url || '/', `http://localhost:${port}`);
    res.setHeader('content-type', 'application/json');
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
