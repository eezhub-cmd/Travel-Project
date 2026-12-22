/** Connector list: health, enable switch, 24h stats, import/export, delete. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { can, del, get, post, type User } from './api';
import { Badge, ErrorBox, HealthBadge, Toggle, download, fmtDate, useAsync } from './ui';

export default function Connectors({ user }: { user: User }) {
  const [list, setList] = useState<any[] | null>(null);
  const a = useAsync<void>();
  const fileRef = useRef<HTMLInputElement>(null);
  const load = () => a.run(async () => setList((await get('/connectors')).connectors));
  useEffect(() => { load(); }, []);
  const manager = can(user, 'manager');

  const toggle = (c: any, on: boolean) => a.run(async () => { await post(`/connectors/${c.id}/enabled`, { enabled: on }); await load(); });
  const health = (c: any) => a.run(async () => { await post(`/connectors/${c.id}/health`); await load(); });
  const exportOne = (c: any) => a.run(async () => download(`${c.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.connector.json`, await get(`/connectors/${c.id}/export`)));
  const remove = (c: any) => { if (confirm(`Delete connector "${c.name}"? Its secrets and version history are removed. Click and conversion records are kept.`)) a.run(async () => { await del(`/connectors/${c.id}`); await load(); }); };
  const importFile = (f: File) => a.run(async () => {
    let json: unknown;
    try { json = JSON.parse(await f.text()); } catch { throw new Error('That file is not valid JSON'); }
    const r = await post('/connectors/import', json);
    location.hash = `#/connectors/${r.connector.id}/auth`;
  });

  return (
    <div>
      <header class="ph">
        <h1>All connectors</h1>
        {manager && (
          <div class="row">
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importFile(f); (e.target as HTMLInputElement).value = ''; }} />
            <button class="b ghost" onClick={() => fileRef.current?.click()}>Import JSON</button>
            <a class="b primary" href="#/connectors/new">+ New connector</a>
          </div>
        )}
      </header>
      <p class="muted">Every enabled connector for a category is called in parallel on each search. Built-in adapters and connectors you create here share the same interface: search, normalize, deep link, health check. To add a known partner quickly, use <a href="#/partners">Partner APIs</a>.</p>
      <ErrorBox error={a.error} />
      {!list && <p class="muted">Loading…</p>}
      {list && list.length === 0 && <p class="card muted">No connectors yet.</p>}
      {list && list.length > 0 && (
        <div class="card flush">
          <table class="t">
            <thead><tr><th>Connector</th><th>Category</th><th>Health</th><th class="n">Calls 24h</th><th class="n">Errors</th><th class="n">Avg ms</th><th>Enabled</th><th></th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr>
                  <td>
                    <a href={`#/connectors/${c.id}`}><strong>{c.name}</strong></a>
                    <div class="muted small">{c.kind === 'builtin' ? <Badge tone="info">built-in · {c.builtin}</Badge> : <Badge>{c.definition.protocol?.toUpperCase()} · {c.definition.environment}</Badge>} v{c.version} · updated {fmtDate(c.updatedAt)}</div>
                  </td>
                  <td>{c.category}</td>
                  <td title={c.health.message || ''}><HealthBadge status={c.health.status} /><div class="muted small">{c.health.checkedAt ? fmtDate(c.health.checkedAt) : ''}</div></td>
                  <td class="n">{c.stats24h.calls}</td>
                  <td class="n">{c.stats24h.errors}</td>
                  <td class="n">{c.stats24h.avg_ms ? Math.round(c.stats24h.avg_ms) : '—'}</td>
                  <td><Toggle checked={c.enabled} disabled={!manager || a.busy} onChange={(v) => toggle(c, v)} label={c.enabled ? 'On' : 'Off'} /></td>
                  <td class="actions">
                    <a class="b ghost sm" href={`#/connectors/${c.id}`}>Edit</a>
                    {manager && <button class="b ghost sm" onClick={() => health(c)} disabled={a.busy}>Check</button>}
                    <button class="b ghost sm" onClick={() => exportOne(c)}>Export</button>
                    {can(user, 'super_admin') && <button class="b ghost sm danger" onClick={() => remove(c)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
