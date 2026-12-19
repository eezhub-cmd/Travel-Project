import { describe, expect, it } from 'vitest';
import { ErCheckSchema, normalizeTamreer, parseTamreerToken, publicTamreerResult, tamreerBody, tamreerError, tamreerUrls, VisitCheckSchema } from '../src/tamreer';

describe('Tamreer helpers (integration guide v1.2)', () => {
  it('builds the hosts and paths from the guide', () => {
    expect(tamreerUrls({ environment: 'production', testSignIn: 'production' })).toEqual({
      authenticate: 'https://vv.muqeem.sa/api/v1/integration/authenticate',
      er: 'https://vv.muqeem.sa/api/v1/integration/er/check',
      visit: 'https://vv.muqeem.sa/api/v1/integration/visit/check',
    });
    const t = tamreerUrls({ environment: 'test', testSignIn: 'production' });
    expect(t.er).toBe('https://vv.muqeem.sa/api/test/v1/integration/er/check');
    expect(t.authenticate).toBe('https://vv.muqeem.sa/api/v1/integration/authenticate');
    expect(tamreerUrls({ environment: 'test', testSignIn: 'test' }).authenticate).toBe('https://vv.muqeem.sa/api/test/v1/integration/authenticate');
  });

  it('builds request bodies with one base input and one cross-match field', () => {
    const er = ErCheckSchema.parse({ kind: 'er', base: 'iqamaNumber', number: '2000000000', crossCheckBy: 'visaNumber', crossValue: '25176165' });
    expect(tamreerBody(er)).toEqual({ crossCheckBy: 'visaNumber', iqamaNumber: '2000000000', visaNumber: '25176165' });
    const visit = VisitCheckSchema.parse({ kind: 'visit', base: 'visaNumber', number: '125552', birthDate: '1990-01-28' });
    expect(tamreerBody(visit)).toEqual({ birthDate: '1990-01-28', visaNumber: '125552' });
  });

  it('validates numbers and dates', () => {
    const er = (x: object) => ErCheckSchema.safeParse({ kind: 'er', base: 'iqamaNumber', number: '2000000000', crossCheckBy: 'birthDate', crossValue: '1999-01-01', ...x }).success;
    expect(er({})).toBe(true);
    expect(er({ number: '1000000000' })).toBe(false);
    expect(er({ crossCheckBy: 'iqamaNumber', crossValue: '2000000001' })).toBe(false);
    expect(er({ crossValue: '01/01/1999' })).toBe(false);
    expect(er({ crossCheckBy: 'passportNumber', crossValue: 'AA-123' })).toBe(false);
    const visit = (x: object) => VisitCheckSchema.safeParse({ kind: 'visit', base: 'borderID', number: '3000000000', birthDate: '1980-01-01', ...x }).success;
    expect(visit({})).toBe(true);
    expect(visit({ number: '2000000000' })).toBe(false);
    expect(visit({ base: 'visaNumber', number: '1234' })).toBe(false);
  });

  it('reads the token under either spelling the guide uses', () => {
    expect(parseTamreerToken({ expiresIn: 86400000, id_token: 'a' })).toEqual({ token: 'a', expiresInMs: 86400000 });
    expect(parseTamreerToken({ expireIn: 1000, Id_token: 'b' })).toEqual({ token: 'b', expiresInMs: 1000 });
    expect(parseTamreerToken({})).toBeNull();
  });

  it('maps Elm problem types to short errors', () => {
    expect(tamreerError(401, { type: 'https://www.elm.sa/problem/unauthorized-app-id', title: 'Bad Credentials', status: 401 })).toMatchObject({ kind: 'auth', http: 401 });
    expect(tamreerError(401, { type: 'https://www.elm.sa/problem/expired-app-id' }).message).toContain('expired');
    expect(tamreerError(400, { type: 'https://www.elm.sa/problem/constraint-violation' }).kind).toBe('invalid');
    expect(tamreerError(500, { type: 'https://www.elm.sa/problem/muqeem-exception', transaction_id: '123456', code: 'MQM-S-0001' })).toMatchObject({ kind: 'unavailable', code: 'MQM-S-0001', transactionId: '123456' });
  });

  it('normalizes the guide\'s example answer and hides personal details from the public view', () => {
    const example = { success: true, message: null, permittedToEnter: false, data: { iqamaNumber: '2000000000', visaNumber: '10001', fullName: 'AHMED OMAR', status: { ar: 'منتهية', en: 'Expired', code: '1' }, passportNumber: 'AA1234567', type: { ar: 'مفرد', en: 'SINGLE', code: '1' }, duration: 60, returnBeforeGre: '2024-07-21', returnBeforeHij: 14460115, insideKingdom: false, issueDateGre: '2023-07-26', issueDateHij: 14450108, birthDateGre: '1999-01-01', birthDateHij: 14190913, iqamaExpiryGre: '2026-12-30', iqamaExpiryHij: 14480721, premium: false } };
    const r = normalizeTamreer('er', example);
    expect(r).toMatchObject({ found: true, permittedToEnter: false, fullName: 'AHMED OMAR', durationDays: 60, returnBefore: '2024-07-21', insideKingdom: false, iqamaExpiry: '2026-12-30', status: { en: 'Expired', code: '1' } });
    const pub = JSON.stringify(publicTamreerResult(r));
    for (const s of ['AHMED', 'AA1234567', '1999-01-01', '2000000000', '2026-12-30']) expect(pub).not.toContain(s);
    expect(normalizeTamreer('visit', { success: false, message: 'Not found', permittedToEnter: false, data: null })).toMatchObject({ found: false, message: 'Not found', status: null });
  });
});
