/**
 * Local development server (Node 22+): same Hono app, SQLite file instead of D1, memory cache.
 *   npm run dev:api   -> http://localhost:8787
 * Reads non-secret config + dev secrets from apps/api/.dev.vars (same file wrangler uses).
 */
import { serve } from '@hono/node-server';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp, scheduled } from '../src/app';
import { MemoryCache, type AppContext, type Env } from '../src/platform';
import { NodeDb } from './node-db';

function loadDevVars(): Record<string, string> {
  const f = join(import.meta.dirname, '..', '.dev.vars');
  if (!existsSync(f)) return {};
  return Object.fromEntries(readFileSync(f, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
}

const vars = { ...loadDevVars(), ...process.env } as Record<string, string>;
if (!vars.ENCRYPTION_KEY) {
  console.error('Missing ENCRYPTION_KEY. Create apps/api/.dev.vars (see .dev.vars.example).');
  process.exit(1);
}
const env = { ...vars, ENVIRONMENT: vars.ENVIRONMENT || 'development' } as unknown as Env;
const db = new NodeDb(vars.SQLITE_FILE || join(import.meta.dirname, '..', 'dev.sqlite'));
const cache = new MemoryCache();
const ctx: AppContext = { db, cache, env, defer: (p) => { p.catch((e) => console.error('deferred task failed', e)); }, isDev: env.ENVIRONMENT === 'development' };

const app = createApp(() => ctx);
const port = Number(vars.PORT || 8787);
serve({ fetch: app.fetch, port }, () => console.log(`GraceLink API (dev) on http://localhost:${port}`));
setInterval(() => scheduled(ctx).catch((e) => console.error('scheduled failed', e)), 15 * 60_000);
