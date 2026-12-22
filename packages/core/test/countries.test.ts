import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, countryName, exactCountry, findCountries } from '../src/countries';

describe('countries', () => {
  it('has a real name for every code, in both languages', () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    expect(COUNTRY_CODES.length).toBeGreaterThan(240);
    for (const c of COUNTRY_CODES) for (const l of ['en', 'ar'] as const) expect(countryName(c, l), c).not.toBe(c);
  });
  it('finds what people type', () => {
    expect(findCountries('uk', 'en')[0].code).toBe('GB');
    expect(findCountries('pak', 'en').map((c) => c.code)).toEqual(['PK']);
    expect(findCountries('arab emirates', 'en')[0].code).toBe('AE');
    expect(findCountries('سعودية', 'ar')[0].code).toBe('SA');
    expect(findCountries('الامارات', 'ar')[0].code).toBe('AE');
    expect(findCountries('', 'en')).toEqual([]);
    expect(exactCountry('turkey', 'en')).toBe('TR');
    expect(exactCountry('France', 'ar')).toBe('FR');
    expect(exactCountry('Fran', 'en')).toBe('');
  });
});
