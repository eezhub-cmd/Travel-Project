/** Secret masking for logs, test views and API responses. */

const SENSITIVE_KEYS = /^(authorization|proxy-authorization|x-api-key|api-key|apikey|x-access-token|token|access_token|client_secret|password|secret|signature|sig|key|x-signature|cookie|set-cookie)$/i;

export function maskValue(v: string): string {
  if (!v) return '';
  if (v.length <= 4) return '••••';
  return '••••' + v.slice(-4);
}

/** Replace every occurrence of any secret value in text. */
export function maskText(text: string, secrets: Record<string, string>): string {
  let out = text;
  const values = Object.values(secrets).filter((s) => typeof s === 'string' && s.length >= 4).sort((a, b) => b.length - a.length);
  for (const s of values) {
    out = out.split(s).join('***');
    const enc = encodeURIComponent(s);
    if (enc !== s) out = out.split(enc).join('***');
    try { const b = btoa(s); if (b.length >= 6) out = out.split(b).join('***'); } catch { /* non-latin1 */ }
  }
  return out;
}

export function maskHeaders(h: Record<string, string>, secrets: Record<string, string>): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) o[k] = SENSITIVE_KEYS.test(k) ? '***' : maskText(v, secrets);
  return o;
}

export function maskUrl(url: string, secrets: Record<string, string>): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (SENSITIVE_KEYS.test(k)) u.searchParams.set(k, '***');
    return maskText(u.toString(), secrets);
  } catch {
    return maskText(url, secrets);
  }
}
