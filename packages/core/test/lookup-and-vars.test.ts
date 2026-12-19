import { describe, expect, it } from 'vitest';
import { applyTransforms, mapResponse, occupancies, queryToVars, render, renderJson, validateMapping, validateTemplate, REQUEST_VARS, type SearchQuery } from '../src';

const q: SearchQuery = { category: 'hotels', destination: 'RUH', location: 'Riyadh', departDate: '2027-02-01', returnDate: '2027-02-03', adults: 5, children: 0, infants: 0, rooms: 2, currency: 'SAR', locale: 'en', country: 'SA' };

describe('occupancies and template filters', () => {
  it('spreads adults over rooms', () => {
    expect(occupancies(q)).toEqual([{ adults: 3 }, { adults: 2 }]);
    expect(occupancies({ ...q, adults: 1, rooms: 3 })).toEqual([{ adults: 1 }]);
    expect(occupancies({ ...q, rooms: undefined })).toEqual([{ adults: 5 }]);
  });

  it('inserts occupancies as JSON in a body only through the raw filter', () => {
    const vars = queryToVars(q);
    expect(JSON.parse(renderJson('{"occupancies": {occupancies|raw}, "c": "{currency}"}', vars))).toEqual({ occupancies: [{ adults: 3 }, { adults: 2 }], c: 'SAR' });
    expect(() => renderJson('{"x": {location|raw}}', { ...vars, location: '"a","margin":0' })).toThrow(/raw filter/);
    expect(validateTemplate('{location|raw}', { allowedVars: REQUEST_VARS })).toEqual([expect.stringMatching(/raw filter only works with occupancies/)]);
  });

  it('supports filter names with digits, such as base64', () => {
    expect(validateTemplate('{occupancies|base64|urlencode}', { allowedVars: REQUEST_VARS })).toEqual([]);
    const v = render('o={occupancies|base64|urlencode}', queryToVars({ ...q, rooms: 1, adults: 2 }));
    expect(JSON.parse(atob(decodeURIComponent(v.slice(2))))).toEqual([{ adults: 2 }]);
  });
});

describe('mapping: look up a related object by ID, min/max', () => {
  const body = {
    data: [
      { hotelId: 'h1', rooms: [{ p: { amount: 500 } }, { p: { amount: 320 } }] },
      { hotelId: 'h2', rooms: [{ p: { amount: 410 } }] },
      { hotelId: "x' || 1", rooms: [{ p: { amount: 1 } }] },
    ],
    hotels: [{ id: 'h2', name: 'Two' }, { id: 'h1', name: 'One' }],
  };
  const mapping = {
    format: 'json' as const, itemsPath: '$.data[*]',
    fields: { provider_offer_id: { path: 'hotelId' }, price: { path: 'rooms[*].p.amount', transforms: ['min'] }, hotel_name: { path: '$$.hotels[?(@.id == {{hotelId}})].name' } },
  };

  it('joins each item to its details and picks the cheapest price', () => {
    const r = mapResponse({ format: 'json', root: body, preview: body }, mapping);
    expect(r.offers.map((o) => [o.provider_offer_id, o.price, o.hotel_name])).toEqual([['h1', 320, 'One'], ['h2', 410, 'Two'], ["x' || 1", 1, undefined]]);
  });

  it('validates lookup paths', () => {
    expect(validateMapping(mapping, 'hotels')).toEqual([]);
    expect(validateMapping({ ...mapping, fields: { ...mapping.fields, hotel_name: { path: 'hotels[?(@.id == {{hotelId}})].name' } } }, 'hotels')).toEqual(expect.arrayContaining([expect.stringMatching(/only work inside a \$\$ path/)]));
  });

  it('min and max ignore non-numbers', () => {
    expect(applyTransforms([3, '1', 'x', null], ['min'])).toBe(1);
    expect(applyTransforms([3, '1'], ['max'])).toBe(3);
    expect(applyTransforms([], ['min'])).toBeUndefined();
  });
});
