/**
 * Hotel APIs: one place to connect hotel partners. Every option ends in the same universal
 * connector (category "hotels"), so hotel partners get Test request, field mapping, deep links,
 * postbacks, versions and logs like any other connector, with no code or deploy.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { can, get, post, type User } from './api';
import { Badge, ErrorBox, HealthBadge, Toggle, fmtDate, useAsync } from './ui';
import liteapi from '../../../../examples/connectors/liteapi-hotels.json';
import sample from '../../../../examples/connectors/example-hotels-rest.json';

type Template = { key: string; title: string; tag: string; body: string; needs: string[]; file: any; action: string };

const TEMPLATES: Template[] = [
  {
    key: 'liteapi', title: 'LiteAPI', tag: 'Ready-made',
    body: 'Live hotel rates from LiteAPI (by Nuitee), booked on your own LiteAPI white-label site. Search, field mapping and the booking link are already set up.',
    needs: ['A LiteAPI account and API key (sandbox keys work for testing)', 'Your LiteAPI white-label domain, for the "Book" link'],
    file: liteapi, action: 'Add LiteAPI',
  },
  {
    key: 'sample', title: 'Sample hotel API', tag: 'Learn by example',
    body: 'A filled-in example of a hotel partner (API key and signature, paging, every hotel field mapped). Its addresses are not a real partner: replace them with your partner\'s values.',
    needs: ['Your partner\'s API documentation'],
    file: sample, action: 'Start from the sample',
  },
];

export default function HotelApis({ user }: { user: User }) {
  const [list, setList] = useState<any[] | null>(null);
  const a = useAsync<void>();
  const fileRef = useRef<HTMLInputElement>(null);
  const manager = can(user, 'manager');
  const load = () => a.run(async () => setList((await get('/connectors')).connectors.filter((c: any) => c.category === 'hotels')));
  useEffect(() => { load(); }, []);

  const toggle = (c: any, on: boolean) => a.run(async () => { await post(`/connectors/${c.id}/enabled`, { enabled: on }); await load(); });
  const health = (c: any) => a.run(async () => { await post(`/connectors/${c.id}/health`); await load(); });
  const addTemplate = (t: Template) => {
    const existing = list?.find((c) => c.name === t.file.definition.name);
    if (existing && !confirm(`"${existing.name}" is already added. Add another copy?`)) { location.hash = `#/connectors/${existing.id}`; return; }
    a.run(async () => {
      const r = await post('/connectors/import', t.file);
      location.hash = `#/connectors/${r.connector.id}/auth`;
    });
  };
  const importFile = (f: File) => a.run(async () => {
    let json: any;
    try { json = JSON.parse(await f.text()); } catch { throw new Error('That file is not valid JSON'); }
    if (json?.definition?.category && json.definition.category !== 'hotels') throw new Error(`That connector is for ${json.definition.category}, not hotels. Import it from API connectors instead.`);
    const r = await post('/connectors/import', json);
    location.hash = `#/connectors/${r.connector.id}/auth`;
  });

  const live = (list || []).filter((c) => c.enabled);
  return (
    <div class="hotel-apis">
      <header class="ph">
        <h1>Hotel APIs</h1>
        {manager && <a class="b primary" href="#/connectors/new-hotels/basics">+ Connect a hotel API</a>}
      </header>
      <p class="muted">Connect any hotel partner here, from a ready-made template or with the step-by-step wizard (REST, GraphQL or SOAP/XML, any login method). Every switched-on hotel API is searched at the same time when a traveller searches hotels, and the results are merged.</p>
      <ErrorBox error={a.error} />

      {list && (
        live.length
          ? <p class="okmsg">Hotel search is live on the site with {live.length} partner{live.length > 1 ? 's' : ''}: {live.map((c) => c.name).join(', ')}.</p>
          : <p class="warn-box">No hotel API is switched on yet. The Hotels button still shows on the site; travellers who search are offered to send their request to your team on WhatsApp.</p>
      )}

      <h2>Your hotel APIs</h2>
      {!list && <p class="muted">Loading…</p>}
      {list && list.length === 0 && <p class="card muted">None yet. Add one below.</p>}
      {list && list.length > 0 && (
        <div class="card flush">
          <table class="t">
            <thead><tr><th>Hotel API</th><th>Health</th><th class="n">Calls 24h</th><th class="n">Errors</th><th>On the site</th><th></th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr>
                  <td>
                    <a href={`#/connectors/${c.id}`}><strong>{c.name}</strong></a>
                    <div class="muted small"><Badge>{c.definition.protocol?.toUpperCase()} · {c.definition.environment}</Badge> v{c.version} · updated {fmtDate(c.updatedAt)}</div>
                  </td>
                  <td title={c.health.message || ''}><HealthBadge status={c.health.status} /></td>
                  <td class="n">{c.stats24h.calls}</td>
                  <td class="n">{c.stats24h.errors}</td>
                  <td><Toggle checked={c.enabled} disabled={!manager || a.busy} onChange={(v) => toggle(c, v)} label={c.enabled ? 'On' : 'Off'} /></td>
                  <td class="actions">
                    <a class="b ghost sm" href={`#/connectors/${c.id}/auth`}>Keys</a>
                    <a class="b ghost sm" href={`#/connectors/${c.id}/mapping`}>Test & map</a>
                    {manager && <button class="b ghost sm" onClick={() => health(c)} disabled={a.busy}>Check</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {manager && (
        <>
          <h2>Add a hotel API</h2>
          <div class="option-grid">
            {TEMPLATES.map((t) => (
              <div class="card option">
                <div class="row between"><strong>{t.title}</strong><Badge tone={t.key === 'liteapi' ? 'info' : 'muted'}>{t.tag}</Badge></div>
                <p class="small">{t.body}</p>
                <div class="small muted">You need:</div>
                <ul class="small">{t.needs.map((n) => <li>{n}</li>)}</ul>
                <button class="b primary" disabled={a.busy || !list} onClick={() => addTemplate(t)}>{t.action}</button>
              </div>
            ))}
            <div class="card option">
              <div class="row between"><strong>Any other hotel API</strong><Badge>Wizard</Badge></div>
              <p class="small">Booking engines, bed banks, affiliate programmes or a supplier's own API. The wizard opens on a hotel template with the usual search parameters (city, check-in, check-out, guests, rooms, currency) and every hotel field ready to map.</p>
              <div class="small muted">You need:</div>
              <ul class="small"><li>The partner's API address and search request</li><li>Your keys or login, and your affiliate ID</li></ul>
              <a class="b primary" href="#/connectors/new-hotels/basics">Open the wizard</a>
            </div>
            <div class="card option">
              <div class="row between"><strong>Import a connector file</strong><Badge>JSON</Badge></div>
              <p class="small">A hotel connector exported from another GraceLink panel (API connectors → Export), or one a partner or developer prepared for you. Keys are never in these files; you add them after importing.</p>
              <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importFile(f); (e.target as HTMLInputElement).value = ''; }} />
              <button class="b" disabled={a.busy} onClick={() => fileRef.current?.click()}>Choose file…</button>
            </div>
          </div>
        </>
      )}

      <div class="card info">
        <strong>After adding a hotel API</strong>
        <ul>
          <li><strong>Keys:</strong> save the partner's key or login. It is encrypted and never shown again in full.</li>
          <li><strong>Test & map:</strong> run Test request with a city and dates. Click values in the partner's answer to map the hotel name, total price, currency, stars, rating, photo and booking link.</li>
          <li><strong>Booking link:</strong> keep <code>{'{sub_id}'}</code> in it, so each click can be matched to the partner's commission report.</li>
          <li><strong>Switch it on.</strong> Hotel searches on the site include it straight away, with no deploy. The partner's postback address is on the connector's page.</li>
        </ul>
      </div>
    </div>
  );
}
