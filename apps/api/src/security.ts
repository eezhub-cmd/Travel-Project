/** Encryption at rest, password hashing, tokens. WebCrypto only (Workers + Node). */
import { fromBase64, sha256Hex, toBase64 } from '@gracelink/core';

const enc = new TextEncoder();
const dec = new TextDecoder();
let keyCache: { raw: string; key: CryptoKey } | null = null;

async function aesKey(rawB64: string): Promise<CryptoKey> {
  if (keyCache?.raw === rawB64) return keyCache.key;
  if (!rawB64) throw new Error('ENCRYPTION_KEY is not configured');
  const raw = fromBase64(rawB64);
  if (raw.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32)');
  const key = await crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
  keyCache = { raw: rawB64, key };
  return key;
}

/** Ties a visa application's encrypted travellers to its row. */
export const visaTravellersAad = (id: string) => `visa:${id}`;

export async function encryptSecret(plain: string, keyB64: string, aad: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, await aesKey(keyB64), enc.encode(plain));
  return `v1:${toBase64(iv)}:${toBase64(ct)}`;
}

export async function decryptSecret(blob: string, keyB64: string, aad: string): Promise<string> {
  const [v, ivB64, ctB64] = blob.split(':');
  if (v !== 'v1') throw new Error('Unknown secret format');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(ivB64) as BufferSource, additionalData: enc.encode(aad) }, await aesKey(keyB64), fromBase64(ctB64) as BufferSource);
  return dec.decode(pt);
}

const PBKDF2_ITER = 100_000; // max supported by Workers WebCrypto

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, PBKDF2_ITER);
  return `pbkdf2$${PBKDF2_ITER}$${toBase64(salt)}$${toBase64(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, iter, saltB64, hashB64] = stored.split('$');
  if (alg !== 'pbkdf2') return false;
  const bits = await pbkdf2(password, fromBase64(saltB64), Number(iter));
  return timingSafeEqual(toBase64(bits), hashB64);
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function randomToken(bytes = 32): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return toBase64(a).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** short URL-safe id, e.g. for sub-ids: "gl" + 12 base36 chars */
export function shortId(prefix = ''): string {
  const a = crypto.getRandomValues(new Uint8Array(10));
  let s = '';
  for (const b of a) s += (b % 36).toString(36);
  return prefix + s;
}

export async function hashIp(ip: string, salt = ''): Promise<string> {
  return (await sha256Hex(salt + '|' + ip)).slice(0, 24);
}

export { sha256Hex };
