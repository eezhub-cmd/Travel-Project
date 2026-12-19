/** Cloudflare Workers entry point. */
import { createApp, scheduled } from './app';
import { D1Db, WorkersCache, type AppContext, type Env } from './platform';

const cache = new WorkersCache();

function appContext(env: Env, ctx: ExecutionContext): AppContext {
  return {
    db: new D1Db(env.DB),
    cache,
    env,
    defer: (p) => ctx.waitUntil(p.catch((e) => console.error('deferred task failed', e))),
    isDev: env.ENVIRONMENT === 'development',
  };
}

const app = createApp((c) => appContext(c.env as Env, c.executionCtx as ExecutionContext));

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(scheduled(appContext(env, ctx)));
  },
} satisfies ExportedHandler<Env>;
