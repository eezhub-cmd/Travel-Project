/** Applies connector authentication to an outgoing request. */
import type { AuthDef } from './connector-def';
import type { AdapterContext } from './adapter';
import { render, type TemplateVars } from './template';
import { digest, hmac, toBase64, toHex } from './hash';
import { HttpError } from './http';

export interface PendingRequest {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

function need(secrets: Record<string, string>, name: string): string {
  const v = secrets[name];
  if (v === undefined || v === '') throw new HttpError(`Secret "${name}" is not set for this connector`);
  return v;
}

export async function getOAuthToken(a: Extract<AuthDef, { type: 'oauth2_cc' }>, connectorKey: string, ctx: AdapterContext, force = false): Promise<string> {
  const cacheKey = `oauth:${connectorKey}`;
  if (!force) {
    const cached = await ctx.cache.get(cacheKey);
    if (cached) return cached;
  }
  const clientId = need(ctx.secrets, a.clientIdSecret);
  const clientSecret = need(ctx.secrets, a.clientSecretSecret);
  const form = new URLSearchParams({ grant_type: 'client_credentials' });
  if (a.scope) form.set('scope', a.scope);
  if (a.audience) form.set('audience', a.audience);
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
  if (a.clientAuth === 'basic') headers.authorization = 'Basic ' + btoa(`${clientId}:${clientSecret}`);
  else { form.set('client_id', clientId); form.set('client_secret', clientSecret); }
  const res = await ctx.fetch({ url: a.tokenUrl, method: 'POST', headers, body: form.toString() }, 'oauth2 token');
  if (res.status !== 200) throw new HttpError(`OAuth2 token request failed (HTTP ${res.status})`, res.status);
  let j: { access_token?: string; expires_in?: number };
  try { j = JSON.parse(res.text); } catch { throw new HttpError('OAuth2 token response is not JSON'); }
  if (!j.access_token) throw new HttpError('OAuth2 token response has no access_token');
  const ttl = Math.max(30, Math.min((j.expires_in ?? 1800) - 60, 86400));
  await ctx.cache.put(cacheKey, j.access_token, ttl);
  // make the token maskable in logs
  ctx.secrets[`__oauth_${connectorKey}`] = j.access_token;
  return j.access_token;
}

export async function applyAuth(req: PendingRequest, auth: AuthDef[], vars: TemplateVars, ctx: AdapterContext, connectorKey: string, forceRefresh = false): Promise<void> {
  for (const a of auth) {
    switch (a.type) {
      case 'none': break;
      case 'api_key': {
        const v = (a.prefix ? a.prefix + ' ' : '') + need(ctx.secrets, a.secret);
        if (a.in === 'header') req.headers[a.name] = v;
        else req.url.searchParams.set(a.name, v);
        break;
      }
      case 'bearer': req.headers.authorization = 'Bearer ' + need(ctx.secrets, a.secret); break;
      case 'basic': req.headers.authorization = 'Basic ' + btoa(`${need(ctx.secrets, a.usernameSecret)}:${need(ctx.secrets, a.passwordSecret)}`); break;
      case 'oauth2_cc': {
        const token = await getOAuthToken(a, connectorKey, ctx, forceRefresh);
        ctx.secrets[`__oauth_${connectorKey}`] = token;
        req.headers.authorization = 'Bearer ' + token;
        break;
      }
      case 'signature': {
        const sv = { ...vars, request_method: req.method, request_path: req.url.pathname + req.url.search, request_body: req.body ?? '' };
        const toSign = render(a.stringToSign, sv, ctx.secrets);
        const bytes = a.mode === 'hmac'
          ? await hmac(a.algorithm as 'sha1' | 'sha256' | 'sha512', need(ctx.secrets, a.keySecret!), toSign)
          : await digest(a.algorithm, toSign);
        const sig = a.encoding === 'base64' ? toBase64(bytes) : toHex(bytes);
        if (a.in === 'header') req.headers[a.name] = sig;
        else req.url.searchParams.set(a.name, sig);
        break;
      }
    }
  }
}
