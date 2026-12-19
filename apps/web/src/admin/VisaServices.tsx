/** KSA visa services: setup, the services offered on /visa/, and the requests travellers send. */
import { useEffect, useState } from 'preact/hooks';
import { can, del, get, put, type User } from './api';
import { ListEditor, type FDef } from './Content';
import { SaveBar, useDraft } from './OwnBooking';
import { TamreerTab } from './TamreerCheck';
import { Badge, ErrorBox, Field, Select, Text, Toggle, fmtDate, useAsync } from './ui';

const SERVICE_FIELDS: FDef[] = [
  { k: 'id', label: 'Service ID', t: 'text', hint: 'Lowercase, e.g. exit_reentry_single. Links can preselect it: /visa/?service=ID' },
  { k: 'active', label: 'Shown on the site', t: 'bool' },
  { k: 'name', label: 'Name', t: 'loc' },
  { k: 'description', label: 'Short description', t: 'locarea' },
  { k: 'price_note', label: 'Price note (optional)', t: 'loc', hint: 'Shown as written, e.g. "From SAR 200, government fees extra"' },
  { k: 'ask_duration', label: 'Ask for the visa duration', t: 'bool' },
];
const blankService = () => ({ id: 'service_' + Date.now().toString(36), active: true, name: { en: '', ar: '' }, description: { en: '', ar: '' }, price_note: { en: '', ar: '' }, ask_duration: false });

const STATUS: [string, string][] = [['new', 'New'], ['contacted', 'Contacted'], ['in_progress', 'In progress'], ['done', 'Done'], ['cancelled', 'Cancelled']];
const tone = (s: string) => (s === 'done' ? 'ok' : s === 'cancelled' ? 'muted' : s === 'new' ? 'warn' : 'info') as 'ok' | 'muted' | 'info' | 'warn';

function Requests({ manager }: { manager: boolean }) {
  const [filter, setFilter] = useState('');
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<Record<string, { status: string; note: string }>>({});
  const a = useAsync<void>();
  const load = () => a.run(async () => setRows((await get(`/visa-requests${filter ? `?status=${filter}` : ''}`)).requests));
  useEffect(() => { load(); }, [filter]);
  const stopEdit = (id: string) => { const n = { ...edit }; delete n[id]; setEdit(n); };
  const save = (id: string) => a.run(async () => {
    const e = edit[id];
    await put(`/visa-requests/${encodeURIComponent(id)}`, e);
    setRows(rows!.map((r) => (r.id === id ? { ...r, status: e.status, team_note: e.note, updated_at: Date.now() } : r)));
    stopEdit(id);
  });
  const remove = (r: any) => {
    if (!confirm(`Delete request ${r.reference} from ${r.name}? This cannot be undone.`)) return;
    a.run(async () => { await del(`/visa-requests/${encodeURIComponent(r.id)}`); setRows(rows!.filter((x) => x.id !== r.id)); });
  };
  return (
    <div class="stack">
      <p class="muted small">Each request is logged when a traveller sends the form; WhatsApp then opens on their phone with the details and the reference code. Only the last 4 digits of an iqama number are kept here; the full number is in the traveller's WhatsApp message. Delete requests you no longer need.</p>
      <div class="row">
        <Select value={filter} options={[['', 'All requests'], ...STATUS]} onChange={setFilter} />
        <button class="b ghost sm" onClick={load}>Refresh</button>
      </div>
      <ErrorBox error={a.error} />
      {rows && rows.length === 0 && <p class="muted">No visa requests yet.</p>}
      {rows && rows.length > 0 && (
        <div class="scroll-x">
          <table class="t">
            <thead><tr><th>Reference</th><th>When</th><th>Service</th><th>Traveller</th><th>Details</th><th>Status</th>{manager && <th></th>}</tr></thead>
            <tbody>{rows.map((r) => {
              const e = edit[r.id];
              return (
                <tr>
                  <td><code>{r.reference}</code><div class="muted small">{r.locale === 'ar' ? 'Arabic' : 'English'}</div></td>
                  <td class="nowrap">{fmtDate(r.created_at)}</td>
                  <td>{r.service_name}{r.duration_months ? <div class="muted small">{r.duration_months} month(s)</div> : null}</td>
                  <td><strong>{r.name}</strong><div class="small"><a href={`tel:${String(r.phone).replace(/[^+\d]/g, '')}`}>{r.phone}</a></div>{r.iqama_masked && <div class="muted small">Iqama {r.iqama_masked}</div>}</td>
                  <td class="small">{[r.nationality, r.travel_date && `Travel ${r.travel_date}`].filter(Boolean).join(' · ')}{r.notes && <div class="muted">{r.notes}</div>}</td>
                  <td>
                    {e ? (
                      <div class="stack">
                        <Select value={e.status} options={STATUS} onChange={(v) => setEdit({ ...edit, [r.id]: { ...e, status: v } })} />
                        <Text value={e.note} placeholder="Team note" onInput={(v) => setEdit({ ...edit, [r.id]: { ...e, note: v } })} />
                      </div>
                    ) : (
                      <>
                        <Badge tone={tone(r.status)}>{STATUS.find(([k]) => k === r.status)?.[1] || r.status}</Badge>
                        {r.team_note && <div class="muted small">{r.team_note}</div>}
                      </>
                    )}
                  </td>
                  {manager && <td class="nowrap">{e
                    ? <><button class="b primary sm" disabled={a.busy} onClick={() => save(r.id)}>Save</button> <button class="b ghost sm" onClick={() => stopEdit(r.id)}>Cancel</button></>
                    : <><button class="b ghost sm" onClick={() => setEdit({ ...edit, [r.id]: { status: r.status, note: r.team_note || '' } })}>Update</button> <button class="b ghost sm danger" onClick={() => remove(r)}>Delete</button></>}</td>}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function VisaServices({ user, tab }: { user: User; tab?: string }) {
  const [content, setContent] = useState<any>(null);
  const load = useAsync<void>();
  const manager = can(user, 'manager');
  useEffect(() => { load.run(async () => setContent(await get('/content'))); }, []);
  const setup = useDraft<any>('visa_setup', content?.visa_setup, 'Saved. The visa page uses it straight away.');
  const current = tab === 'services' || tab === 'check' ? tab : 'requests';
  const contactWa = content?.contacts?.whatsapp || '';
  const s = setup.draft;

  return (
    <div>
      <header class="ph"><h1>Visa services</h1></header>
      <p class="muted">KSA exit/re-entry, final exit and visa status requests, and instant visa checks through Muqeem's Tamreer API. Travellers choose a service on the <a href="/visa/" target="_blank" rel="noopener">visa page</a>, fill in a short form and send it to your WhatsApp with a reference code; your team handles the rest.</p>
      <details class="card small">
        <summary><strong>About Muqeem and Tamreer</strong></summary>
        <p><strong>Checks</strong> run through Tamreer, the API of Muqeem's Visa Validity Portal (vv.muqeem.sa → Direct Integration). Set it up in the <a href="#/visa/check">Muqeem check</a> tab.</p>
        <p><strong>Issuing, extending or cancelling</strong> exit/re-entry and final exit visas are Muqeem operations done by the resident's sponsoring establishment; they are not part of Tamreer. Those requests come to your team through the request form and WhatsApp.</p>
      </details>
      <ErrorBox error={load.error} />
      {s && (
        <div class="card stack">
          <Toggle checked={!!s.enabled} disabled={!manager} label={s.enabled ? 'On: the visa page takes requests' : 'Off: the visa page says the service is not available online'} onChange={(v) => setup.change({ ...s, enabled: v })} />
          <div class="grid g2">
            <Field label="WhatsApp number for visa requests" hint={contactWa ? `Empty = the contact WhatsApp number (${contactWa})` : 'International format. Required: no contact WhatsApp number is set in Content → Contact details.'}>
              <Text value={s.whatsapp} placeholder={contactWa || '+966 …'} disabled={!manager} onInput={(v) => setup.change({ ...s, whatsapp: v })} />
            </Field>
            <Field label="Official visa check link" hint="Muqeem's public Visa Validity Portal. Empty = hide the box.">
              <Text value={s.officialCheckUrl} mono disabled={!manager} onInput={(v) => setup.change({ ...s, officialCheckUrl: v })} />
            </Field>
          </div>
          <ErrorBox error={setup.a.error} />
          {manager && current !== 'services' && <SaveBar dirty={setup.dirty} busy={setup.a.busy} saved={setup.saved} onRevert={setup.revert} onSave={setup.save} />}
        </div>
      )}
      <div class="tabs-a" role="tablist">
        {[['requests', 'Requests'], ['services', `Services${s ? ` (${s.services.length})` : ''}`], ['check', 'Muqeem check']].map(([k, l]) => (
          <button role="tab" aria-selected={current === k} class={current === k ? 'on' : ''} onClick={() => { location.hash = `#/visa/${k}`; }}>{l}</button>
        ))}
      </div>
      {current === 'requests' && <div class="card"><Requests manager={manager} /></div>}
      {current === 'check' && s && <TamreerTab manager={manager} setup={setup} services={s.services} />}
      {current === 'services' && s && (
        <div class="card stack">
          <p class="muted small">The services travellers can choose, in the order shown. Fees are not built in: add a price note if you want to show one.</p>
          <ListEditor fields={SERVICE_FIELDS} value={s.services} onChange={(v) => setup.change({ ...s, services: v })} blank={blankService} label={(x) => x.name?.en || x.id} />
          <ErrorBox error={setup.a.error} />
          {manager && <SaveBar dirty={setup.dirty} busy={setup.a.busy} saved={setup.saved} onRevert={setup.revert} onSave={setup.save} />}
        </div>
      )}
    </div>
  );
}
