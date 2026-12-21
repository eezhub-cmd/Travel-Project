/**
 * Stripe helpers that need no network: form encoding for Stripe's API and webhook signature
 * checking (Stripe-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body" with the endpoint secret>).
 * https://docs.stripe.com/webhooks#verify-manually
 */
import { hmac, toHex } from '../hash';

type FormValue = string | number | boolean | null | undefined | FormValue[] | { [k: string]: FormValue };

/** Stripe's bracket notation: { a: { b: 1 }, c: [{ d: 2 }] } → a[b]=1&c[0][d]=2 (null/undefined skipped). */
export function stripeForm(obj: Record<string, FormValue>): string {
  const out = new URLSearchParams();
  const walk = (v: FormValue, key: string) => {
    if (v === null || v === undefined) return;
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${key}[${i}]`)); return; }
    if (typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, `${key}[${k}]`); return; }
    out.append(key, String(v));
  };
  for (const [k, v] of Object.entries(obj)) walk(v, k);
  return out.toString();
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** True when the header was made by Stripe with this endpoint secret, for this exact body, recently. */
export async function verifyStripeSignature(rawBody: string, header: string | null | undefined, secret: string, toleranceSeconds = 300, nowSeconds = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!header || !secret) return false;
  let t = '';
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') sigs.push(v);
  }
  if (!/^\d{1,12}$/.test(t) || !sigs.length) return false;
  if (Math.abs(nowSeconds - Number(t)) > toleranceSeconds) return false;
  const expected = toHex(await hmac('sha256', secret, `${t}.${rawBody}`));
  return sigs.some((s) => safeEqual(s, expected));
}

/** Test helper and documentation of the scheme: the header Stripe would send. */
export async function signStripePayload(rawBody: string, secret: string, t = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${t},v1=${toHex(await hmac('sha256', secret, `${t}.${rawBody}`))}`;
}
