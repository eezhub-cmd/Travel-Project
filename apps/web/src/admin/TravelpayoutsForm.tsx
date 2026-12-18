/** Settings for the built-in Travelpayouts (Aviasales) adapter. Same interface as generic connectors. */
import { useState } from 'preact/hooks';
import { can, del, post, put, type User } from './api';
import { Badge, ErrorBox, Field, HealthBadge, Num, Select, Text, Toggle, fmtDate, useAsync } from './ui';
import { SampleForm, TestResult, defaultSample, sampleToQuery } from './TestPanel';
import { PostbackEditor } from './ConnectorEditor';

export default function TravelpayoutsForm({ conn, user, onSaved }: { conn: any; meta: any; user: User; onSaved: () => void }) {
  const [cfg, setCfg] = useState<any>(JSON.parse(JSON.stringify(conn.definition)));
  const [dirty, setDirty] = useState(false);
  const [token, setToken] = useState('');
  const [sample, setSample] = useState(defaultSample('flights'));
  const [result, setResult] = useState<any>(null);
  const [secrets, setSecrets] = useState<any[]>(conn.secrets || []);
  const save = useAsync<void>();
  const test = useAsync<void>();
  const misc = useAsync<void>();
  const manager = can(user, 'manager');
  const set = (patch: any) => { setCfg({ ...cfg, ...patch }); setDirty(true); };
  const setLive = (patch: any) => set({ liveSearch: { ...cfg.liveSearch, ...patch } });
  const hint = secrets.find((s) => s.name === 'api_token');

  return (
    <div class="editor">
      <header class="ph">
        <div>
          <a href="#/connectors" class="muted small">← Connectors</a>
          <h1>{cfg.name} <Badge tone="info">built-in</Badge></h1>
          <div class="row wrap small"><HealthBadge status={conn.health.status} /><span class="muted">{conn.health.message}</span><span class="muted">v{conn.version}</span></div>
        </div>
        {manager && (
          <div class="row">
            <Toggle checked={conn.enabled} label={conn.enabled ? 'Enabled' : 'Disabled'} disabled={misc.busy || dirty} onChange={(v) => misc.run(async () => { await post(`/connectors/${conn.id}/enabled`, { enabled: v }); onSaved(); })} />
            <button class="b ghost sm" disabled={misc.busy} onClick={() => misc.run(async () => { await post(`/connectors/${conn.id}/health`); onSaved(); })}>Health check</button>
          </div>
        )}
      </header>
      <ErrorBox error={misc.error} />

      <div class="card info">
        <h3>What works with a new Travelpayouts account</h3>
        <ul>
          <li><strong>Works now:</strong> cached flight prices (Data API: prices for dates, grouped prices for the price calendar, popular directions), city/airport autocomplete, and affiliate deep links to Aviasales carrying your marker and a per-click sub-ID (<code>marker.subid</code>).</li>
          <li><strong>Needs approval:</strong> real-time Flight Search API. Travelpayouts currently requires a project with at least 50,000 monthly active users and grants access per partner. Keep "Real-time search" off until access is granted.</li>
          <li><strong>Closed:</strong> Hotellook (hotel API, widgets and landing pages) stopped working on 20 October 2025, so hotels come from other connectors.</li>
          <li>Cached prices are 2–7 days old; the site labels them as indicative and the partner shows the live fare.</li>
        </ul>
      </div>

      <div class="card stack">
        <h3>Account</h3>
        <div class="grid g3">
          <Field label="Display name"><Text value={cfg.name} onInput={(v) => set({ name: v })} /></Field>
          <Field label="Partner ID (marker)" hint="Travelpayouts dashboard → Profile. Numeric."><Text value={cfg.marker} onInput={(v) => set({ marker: v.trim() })} mono /></Field>
          <Field label="Project ID (trs)" hint="Needed for the Partner Links API"><Text value={cfg.trs} onInput={(v) => set({ trs: v.trim() })} mono /></Field>
          <Field label="Market" hint="Optional market code for the Data API, e.g. sa"><Text value={cfg.market} onInput={(v) => set({ market: v.trim().toLowerCase() })} mono /></Field>
          <Field label="Booking site"><Text value={cfg.bookingHost} onInput={(v) => set({ bookingHost: v.trim() })} mono /></Field>
          <Field label="Results per search"><Num value={cfg.limit} min={1} max={100} onInput={(v) => set({ limit: v })} /></Field>
        </div>
        <Field label="API token (secret)" hint="Travelpayouts dashboard → Profile → API token. Stored encrypted; never shown again.">
          <div class="row">
            <span class="w140">{hint ? <span title={`updated ${fmtDate(hint.updated_at)}`}>{hint.hint}</span> : <span class="muted">not set</span>}</span>
            <input type="password" autocomplete="new-password" value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value)} disabled={!manager} />
            {manager && <button class="b ghost sm" disabled={!token || misc.busy} onClick={() => misc.run(async () => { const r = await put(`/connectors/${conn.id}/secrets/api_token`, { value: token }); setSecrets(r.secrets); setToken(''); })}>Save token</button>}
            {manager && hint && <button class="b ghost sm danger" onClick={() => confirm('Delete the stored API token?') && misc.run(async () => { const r = await del(`/connectors/${conn.id}/secrets/api_token`); setSecrets(r.secrets); })}>Delete</button>}
          </div>
        </Field>
        <h3>Deep links</h3>
        <div class="grid g2">
          <Field label="Mode"><Select value={cfg.deeplinkMode} options={[['marker', 'Direct link with marker (works now)'], ['partner_links_api', 'Partner Links API (short tracked links)']]} onChange={(v) => set({ deeplinkMode: v })} /></Field>
        </div>
        <p class="muted small">Partner Links API mode falls back to the direct link if the API call fails. Its response field name is a configuration point (see report).</p>
        <h3>Real-time search <Badge tone="warn">needs Travelpayouts approval</Badge></h3>
        <Toggle checked={cfg.liveSearch.enabled} onChange={(v) => setLive({ enabled: v })} label="Use the real-time Flight Search API instead of cached prices" disabled={!manager} />
        {cfg.liveSearch.enabled && (
          <div class="grid g2">
            <Field label="Registered host" hint="The site domain registered with Travelpayouts for the search API"><Text value={cfg.liveSearch.host} onInput={(v) => setLive({ host: v.trim() })} mono /></Field>
            <Field label="Max polls"><Num value={cfg.liveSearch.maxPolls} min={1} max={12} onInput={(v) => setLive({ maxPolls: v })} /></Field>
            <Field label="Start URL" hint="Confirm against the docs you receive on approval"><Text value={cfg.liveSearch.startUrl} onInput={(v) => setLive({ startUrl: v.trim() })} mono /></Field>
            <Field label="Results URL"><Text value={cfg.liveSearch.resultsUrl} onInput={(v) => setLive({ resultsUrl: v.trim() })} mono /></Field>
          </div>
        )}
        <h3>Limits</h3>
        <div class="grid g4">
          <Field label="Timeout ms"><Num value={cfg.timeoutMs} min={1000} max={30000} onInput={(v) => set({ timeoutMs: v })} /></Field>
          <Field label="Cache seconds"><Num value={cfg.cacheSeconds} min={0} max={86400} onInput={(v) => set({ cacheSeconds: v })} /></Field>
          <Field label="Priority"><Num value={cfg.priority} min={0} max={100} onInput={(v) => set({ priority: v })} /></Field>
          <Field label="Rate limit (requests / seconds)"><div class="row"><Num value={cfg.rateLimit.requests} min={1} onInput={(v) => set({ rateLimit: { ...cfg.rateLimit, requests: v } })} /><span>/</span><Num value={cfg.rateLimit.perSeconds} min={1} onInput={(v) => set({ rateLimit: { ...cfg.rateLimit, perSeconds: v } })} /></div></Field>
        </div>
        <PostbackEditor value={cfg.postback} onChange={(p) => set({ postback: p })} conn={conn} manager={manager} onRotated={onSaved} disabled={!manager} />
        <p class="muted small">Travelpayouts does not publish a postback format we could verify. The default parameter names are a configuration point: match them to what your Travelpayouts account sends. Widgets are managed under Content → Widgets.</p>
        {manager && (
          <div class="savebar inline">
            <ErrorBox error={save.error} />
            <div class="row">
              <span class={dirty ? 'dirty' : 'muted'}>{dirty ? 'Unsaved changes' : `Saved · v${conn.version}`}</span>
              <button class="b primary" disabled={!dirty || save.busy} onClick={() => save.run(async () => { await put(`/connectors/${conn.id}`, { definition: cfg, baseVersion: conn.version }); setDirty(false); onSaved(); })}>Save</button>
            </div>
          </div>
        )}
      </div>

      <div class="card stack">
        <h3>Test request</h3>
        <SampleForm value={sample} onChange={setSample} category="flights" />
        <div class="row">
          <button class="b primary" disabled={test.busy || !manager} onClick={() => test.run(async () => setResult(await post('/connectors/test', { connectorId: conn.id, kind: 'builtin', builtin: 'travelpayouts', definition: cfg, query: sampleToQuery(sample, 'flights') })))}>{test.busy ? 'Requesting…' : 'Test request'}</button>
          <button class="b ghost" disabled={test.busy || !manager} onClick={() => test.run(async () => setResult(await post('/connectors/test', { connectorId: conn.id, kind: 'builtin', builtin: 'travelpayouts', definition: cfg, mode: 'health' })))}>Test health check</button>
        </div>
        <ErrorBox error={test.error} />
        <TestResult result={result} category="flights" />
      </div>
    </div>
  );
}
