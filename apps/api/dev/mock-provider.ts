/**
 * Local mock partner API for trying the connector wizard end-to-end without real credentials.
 *   npm run mock --workspace apps/api   -> http://localhost:8790
 * Accepts X-Api-Key: demo-key (any X-Signature). Serves the shape used in examples/connectors/mock-hotels.dev.json.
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

const port = Number(process.env.MOCK_PORT || 8790);
if (process.argv[1]?.includes('mock-provider')) {
  createServer((req, res) => {
    const u = new URL(req.url || '/', `http://localhost:${port}`);
    res.setHeader('content-type', 'application/json');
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
