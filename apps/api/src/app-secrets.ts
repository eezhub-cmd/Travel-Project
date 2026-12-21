/**
 * Platform-wide secrets that do not belong to a connector (Stripe keys, Tamreer keys). AES-256-GCM
 * encrypted in app_secrets; only the masked hint is ever returned to the admin panel.
 */
import { maskValue } from '@gracelink/core';
import type { AppContext, Db } from './platform';
import { decryptSecret, encryptSecret } from './security';
import { now } from './repo';

const aad = (name: string) => `app:${name}`;

export async function setAppSecret(app: AppContext, name: string, value: string, userId: string) {
  const ct = await encryptSecret(value, app.env.ENCRYPTION_KEY, aad(name));
  await app.db.run('INSERT INTO app_secrets(name,ciphertext,hint,updated_by,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET ciphertext=excluded.ciphertext, hint=excluded.hint, updated_by=excluded.updated_by, updated_at=excluded.updated_at',
    name, ct, maskValue(value), userId, now());
}

export async function deleteAppSecret(db: Db, name: string) {
  await db.run('DELETE FROM app_secrets WHERE name=?', name);
}

export async function getAppSecret(app: AppContext, name: string): Promise<string | null> {
  const r = await app.db.first<{ ciphertext: string }>('SELECT ciphertext FROM app_secrets WHERE name=?', name);
  return r ? decryptSecret(r.ciphertext, app.env.ENCRYPTION_KEY, aad(name)) : null;
}

export async function appSecretHints(db: Db, names: string[]): Promise<Record<string, string | null>> {
  if (!names.length) return {};
  const rows = await db.all<{ name: string; hint: string }>(`SELECT name, hint FROM app_secrets WHERE name IN (${names.map(() => '?').join(',')})`, ...names);
  return Object.fromEntries(names.map((n) => [n, rows.find((r) => r.name === n)?.hint ?? null]));
}
