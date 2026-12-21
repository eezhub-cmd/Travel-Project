import { describe, expect, it } from 'vitest';
import {
  allocate, assertBalanced, canMove, checkInvoice, checkPassengers, ContactInputSchema, costEntry, DEFAULT_ACCOUNTS, feeEntry, formatMoney, fromMinor,
  invoiceNumber, isSafeLink, journalCsv, MarkupRuleSchema, PassengerInputSchema, priceOffer, profitAndLoss, refundEntry, renderInvoiceHtml, saleEntry, SellSetupSchema,
  supplierRefundEntry, toMinor, trialBalance, vatInMargin, vatReport, type InvoiceDoc, type JournalEntry, type LedgerLine,
} from '../src';

describe('money', () => {
  it('parses decimals exactly into minor units', () => {
    expect(toMinor('1234.50', 'GBP')).toBe(123450);
    expect(toMinor('0.1', 'GBP')).toBe(10);
    expect(toMinor('10', 'JPY')).toBe(10);
    expect(toMinor('1.2345', 'KWD')).toBe(1235); // 3 decimals, half up
    expect(toMinor('19.995', 'USD')).toBe(2000);
    expect(toMinor(0.1 + 0.2, 'GBP')).toBe(30);
  });
  it('rejects anything that is not a plain non-negative decimal', () => {
    for (const bad of ['-1', '1e3', '', 'abc', '1,000.00', '0x10', ' 1 2']) expect(() => toMinor(bad, 'GBP')).toThrow();
  });
  it('formats back', () => {
    expect(fromMinor(123450, 'GBP')).toBe('1234.50');
    expect(fromMinor(5, 'GBP')).toBe('0.05');
    expect(fromMinor(-5, 'GBP')).toBe('-0.05');
    expect(fromMinor(1235, 'KWD')).toBe('1.235');
    expect(fromMinor(10, 'JPY')).toBe('10');
    expect(formatMoney(123450, 'GBP')).toBe('£1,234.50');
  });
  it('allocates without losing a penny', () => {
    const parts = allocate(1000, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(allocate(7, [0, 0])).toEqual([7, 0]);
  });
});

describe('pricing', () => {
  const setup = SellSetupSchema.parse({
    markupRules: [
      MarkupRuleSchema.parse({ id: 'ba-business', airlines: ['BA'], cabins: ['business'], percent: 3, fixed: 25 }),
      MarkupRuleSchema.parse({ id: 'off', active: false, percent: 40 }),
      MarkupRuleSchema.parse({ id: 'from-lhr', origins: ['LHR'], perPassenger: 10, minMarkup: 15, maxMarkup: 100 }),
    ],
    defaultMarkup: { percent: 2 },
  });
  it('applies the first matching active rule', () => {
    const p = priceOffer(setup, 100000, 'GBP', { supplier: 'duffel', airline: 'BA', cabin: 'business', origin: 'LHR', passengers: 2 });
    expect(p.rule_id).toBe('ba-business');
    expect(p.markup_minor).toBe(3000 + 2500);
    expect(p.sell_minor).toBe(105500);
  });
  it('uses per-passenger amounts with min and max caps', () => {
    const p = priceOffer(setup, 41237, 'GBP', { supplier: 'duffel', airline: 'EK', origin: 'LHR', passengers: 1 });
    expect(p.rule_id).toBe('from-lhr');
    // £10 per passenger is below the £15 minimum; then rounded up to a whole pound
    expect(p.sell_minor).toBe(41237 + 1500 + 63);
    expect(p.markup_minor).toBe(1563);
    const many = priceOffer(setup, 50000, 'GBP', { supplier: 'duffel', origin: 'LHR', passengers: 20 });
    expect(many.markup_minor).toBe(10000); // capped at £100
  });
  it('falls back to the default markup and skips inactive rules', () => {
    const p = priceOffer(setup, 10000, 'GBP', { supplier: 'duffel', origin: 'JFK', passengers: 1 });
    expect(p.rule_id).toBeUndefined();
    expect(p.markup_minor).toBe(200);
    expect(p.sell_minor).toBe(10200);
  });
  it('never makes the price lower than the supplier price', () => {
    const none = SellSetupSchema.parse({ roundUp: false });
    const p = priceOffer(none, 12345, 'GBP', { supplier: 'duffel', passengers: 1 });
    expect(p.sell_minor).toBe(12345);
    expect(p.markup_minor).toBe(0);
  });
  it('computes VAT inside the margin only when that treatment is chosen', () => {
    expect(vatInMargin(SellSetupSchema.parse({}), 1200)).toBe(0);
    const vat = SellSetupSchema.parse({ vat: { treatment: 'margin_inclusive', rate: 20 } });
    expect(vatInMargin(vat, 1200)).toBe(200);
    expect(vatInMargin(vat, -500)).toBe(0);
  });
});

describe('passengers', () => {
  const adult = PassengerInputSchema.parse({ type: 'adult', title: 'mr', given_name: 'John', family_name: "O'Neil", gender: 'm', born_on: '1990-01-15', document: { number: 'ab12345', issuing_country: 'GB', expires_on: '2030-01-01' } });
  const infant = PassengerInputSchema.parse({ type: 'infant_without_seat', title: 'miss', given_name: 'Amy', family_name: 'Neil', gender: 'f', born_on: '2026-06-01', document: { number: 'X1234567', issuing_country: 'GB', expires_on: '2031-06-01' } });
  it('normalises passport numbers and rejects non-Latin names', () => {
    expect(adult.document?.number).toBe('AB12345');
    expect(PassengerInputSchema.safeParse({ ...adult, given_name: 'محمد' }).success).toBe(false);
    expect(PassengerInputSchema.safeParse({ ...adult, given_name: '<script>' }).success).toBe(false);
  });
  it('accepts a valid party', () => {
    expect(checkPassengers([adult, infant], ['adult', 'infant_without_seat'], '2027-03-10', '2027-03-17', true, '2026-12-21')).toEqual([]);
  });
  it('catches type, age, passport and infant problems', () => {
    expect(checkPassengers([adult], ['adult', 'adult'], '2027-03-10', '2027-03-17', true, '2026-12-21')).toHaveLength(1);
    const kid = { ...adult, born_on: '2020-01-01' };
    expect(checkPassengers([kid], ['adult'], '2027-03-10', '2027-03-17', false, '2026-12-21').join()).toMatch(/12 or older/);
    const expiring = { ...adult, document: { ...adult.document!, expires_on: '2027-03-17' } };
    expect(checkPassengers([expiring], ['adult'], '2027-03-10', '2027-03-17', true, '2026-12-21').join()).toMatch(/valid after/);
    const noDoc = { ...adult, document: undefined };
    expect(checkPassengers([noDoc], ['adult'], '2027-03-10', '2027-03-17', true, '2026-12-21').join()).toMatch(/passport details/);
    expect(checkPassengers([infant], ['infant_without_seat'], '2027-03-10', '2027-03-17', false, '2026-12-21').join()).toMatch(/with an adult/);
    const oldInfant = { ...infant, born_on: '2025-03-12' };
    expect(checkPassengers([adult, oldInfant], ['adult', 'infant_without_seat'], '2027-03-10', '2027-03-17', false, '2026-12-21').join()).toMatch(/under 2/);
  });
  it('validates contact details', () => {
    expect(ContactInputSchema.parse({ email: ' A@Example.com ', phone: '+447350490078' }).email).toBe('a@example.com');
    expect(ContactInputSchema.safeParse({ email: 'a@example.com', phone: '07350 490078' }).success).toBe(false);
  });
});

describe('safe links', () => {
  it('allows site paths and https links only', () => {
    for (const ok of ['/terms/', '/ar/terms/?x=1#a', 'https://gracelinktravel.com/terms', 'https://example.com']) expect(isSafeLink(ok), ok).toBe(true);
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil.example', 'http://example.com', 'https:///x', 'https://a b', 'terms', 'vbscript:x', ' /terms/']) expect(isSafeLink(bad), bad).toBe(false);
  });
});

describe('booking status', () => {
  it('only allows defined moves', () => {
    expect(canMove('awaiting_payment', 'authorized')).toBe(true);
    expect(canMove('confirmed', 'awaiting_payment')).toBe(false);
    expect(canMove('failed', 'confirmed')).toBe(false);
    expect(canMove('needs_attention', 'confirmed')).toBe(true);
  });
});

describe('accounting', () => {
  const lines = (...es: JournalEntry[]): LedgerLine[] => es.flatMap((e) => e.lines.map((l) => ({ ...l, date: e.date })));
  const ref = { booking_id: 'b1', memo: 'GL-TEST' };
  it('records a sale with VAT on the margin and balances', () => {
    const e = saleEntry('2027-01-05', { sell: 50000, supplier: 47600, vat: 400, currency: 'GBP' }, ref);
    assertBalanced(e);
    expect(e.lines.find((l) => l.account === '4100')?.credit).toBe(2000);
    expect(e.lines.find((l) => l.account === '2200')?.credit).toBe(400);
  });
  it('balances a sale below cost', () => {
    const e = saleEntry('2027-01-05', { sell: 9900, supplier: 10000, vat: 0, currency: 'GBP' }, ref);
    assertBalanced(e);
    expect(e.lines.find((l) => l.account === '4100')?.debit).toBe(100);
  });
  it('produces a correct profit and loss, trial balance and VAT report', () => {
    const all = lines(
      saleEntry('2027-01-05', { sell: 50000, supplier: 47600, vat: 400, currency: 'GBP' }, ref),
      costEntry('2027-01-05', 47600, 'GBP', ref),
      feeEntry('2027-01-06', 750, 'GBP', ref),
      refundEntry('2027-01-10', 1200, 200, 'GBP', ref),
      supplierRefundEntry('2027-01-11', 1000, 'GBP', ref),
    );
    const tb = trialBalance(all);
    expect(tb.reduce((a, r) => a + r.balance, 0)).toBe(0);
    const [pl] = profitAndLoss(all, DEFAULT_ACCOUNTS);
    // income 47600 + 2000 − 1000 (refund net of VAT); expenses 47600 − 1000 + 750
    expect(pl.totalIncome).toBe(48600);
    expect(pl.totalExpenses).toBe(47350);
    expect(pl.profit).toBe(1250);
    expect(vatReport(all)).toEqual([{ currency: 'GBP', charged: 400, reversed: 200, payable: 200 }]);
  });
  it('keeps currencies apart', () => {
    expect(() => assertBalanced({ date: '2027-01-01', kind: 'manual', memo: '', lines: [
      { account: '1200', debit: 100, credit: 0, currency: 'GBP' }, { account: '3000', debit: 0, credit: 100, currency: 'USD' },
    ] })).toThrow(/balance/);
    expect(() => assertBalanced({ date: '2027-01-01', kind: 'manual', memo: '', lines: [{ account: '1200', debit: 1.5, credit: 0, currency: 'GBP' }, { account: '3000', debit: 0, credit: 1.5, currency: 'GBP' }] })).toThrow();
  });
  it('exports CSV safe from spreadsheet formulas', () => {
    const csv = journalCsv([{ entry_id: 'e1', date: '2027-01-01', kind: 'manual', memo: '=HYPERLINK("x")', account: '1200', account_name: 'Bank, main', debit: 100, credit: 0, currency: 'GBP', reference: '' }], fromMinor);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Bank, main"');
    expect(csv).toContain(',1.00,,GBP,');
  });
});

describe('invoices', () => {
  const company = SellSetupSchema.parse({}).company;
  const doc: InvoiceDoc = {
    kind: 'invoice', number: invoiceNumber('GLT', 2027, 42), issued_on: '2027-01-05', currency: 'GBP', company,
    customer: { name: 'Jane <b>Doe</b>', email: 'jane@example.com' }, booking_ref: 'GL7K2Q9', supplier_ref: 'ABC123',
    lines: [{ description: 'Flight LHR → JED', quantity: 1, amount: 47600, vat: 0 }, { description: 'Service fee', quantity: 1, amount: 2400, vat: 400, vat_rate: 20 }],
    total: 50000, vat_total: 400, paid: { method: 'card', amount: 50000, on: '2027-01-05' },
  };
  it('numbers invoices sequentially with padding', () => {
    expect(doc.number).toBe('GLT-2027-000042');
  });
  it('checks totals', () => {
    expect(() => checkInvoice(doc)).not.toThrow();
    expect(() => checkInvoice({ ...doc, total: 49999 })).toThrow();
    expect(() => checkInvoice({ ...doc, vat_total: 0 })).toThrow();
  });
  it('escapes everything it prints', () => {
    const html = renderInvoiceHtml(doc);
    expect(html).toContain('Jane &lt;b&gt;Doe&lt;/b&gt;');
    expect(html).not.toContain('<b>Doe');
    expect(html).toContain('GLT-2027-000042');
    expect(html).toContain('£500.00');
  });
});
