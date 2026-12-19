/** Revenue & analytics: KPI tiles, per-day bar charts (one series each, one axis), per-connector and per-route tables. */
import { useEffect, useState } from 'preact/hooks';
import { get } from './api';
import { ErrorBox, pct, useAsync } from './ui';

interface Day { date: string; searches: number; clicks: number; conversions: number; commission: number }

/** Single-series daily bar chart with hover tooltip. Thin bars, 2px gaps, 4px rounded tops anchored to the baseline. */
function DayBars({ days, field, label, format = (v: number) => v.toLocaleString('en-GB') }: { days: Day[]; field: keyof Omit<Day, 'date'>; label: string; format?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 380, H = 150, padL = 34, padB = 20, padT = 10;
  const vals = days.map((d) => d[field] as number);
  const max = Math.max(1, ...vals);
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
  const bw = (W - padL) / Math.max(1, days.length);
  const barW = Math.max(2, Math.min(18, bw - 2));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const h = hover !== null ? days[hover] : null;
  return (
    <figure class="chart">
      <figcaption>{label} <span class="muted">· total {format(vals.reduce((a, b) => a + b, 0))}</span></figcaption>
      <div class="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} per day`} onMouseLeave={() => setHover(null)}>
          {[0, 0.5, 1].map((f) => (
            <g>
              <line x1={padL} x2={W} y1={y(nice * f)} y2={y(nice * f)} class="gridline" />
              <text x={padL - 6} y={y(nice * f) + 4} class="axis" text-anchor="end">{format(nice * f)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const v = d[field] as number;
            const x = padL + i * bw + (bw - barW) / 2;
            const top = y(v), base = H - padB;
            const r = Math.min(4, barW / 2, base - top);
            const path = v > 0 ? `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${base} Z` : '';
            return (
              <g onMouseEnter={() => setHover(i)}>
                <rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
                {path && <path d={path} class={'bar' + (hover === i ? ' hot' : '')} />}
              </g>
            );
          })}
          <line x1={padL} x2={W} y1={H - padB} y2={H - padB} class="base" />
          {days.length > 0 && <text x={padL} y={H - 4} class="axis">{days[0].date.slice(5)}</text>}
          {days.length > 1 && <text x={W} y={H - 4} class="axis" text-anchor="end">{days[days.length - 1].date.slice(5)}</text>}
        </svg>
        {h && (() => { const pos = ((padL + hover! * bw + bw / 2) / W) * 100; return <div class="tip" style={{ left: `${pos}%`, transform: `translate(${pos > 75 ? -100 : pos < 25 ? 0 : -50}%, -100%)` }}><strong>{h.date}</strong><br />{label}: {format(h[field] as number)}</div>; })()}
      </div>
    </figure>
  );
}

export default function Dashboard() {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today);
  const [connector, setConnector] = useState('');
  const [route, setRoute] = useState('');
  const [data, setData] = useState<any>(null);
  const [connectors, setConnectors] = useState<any[]>([]);
  const a = useAsync<void>();
  const load = () => a.run(async () => {
    const q = new URLSearchParams({ from, to });
    if (connector) q.set('connector', connector);
    if (route) q.set('route', route.toUpperCase());
    setData(await get('/analytics?' + q));
  });
  useEffect(() => { load(); get('/connectors').then((r) => setConnectors(r.connectors)).catch(() => {}); }, [from, to, connector]);
  const money = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const tot = data?.totals;
  return (
    <div>
      <header class="ph"><h1>Revenue & analytics</h1></header>
      <div class="filters-row">
        <label>From <input type="date" value={from} max={to} onChange={(e) => setFrom((e.target as HTMLInputElement).value)} /></label>
        <label>To <input type="date" value={to} min={from} max={today} onChange={(e) => setTo((e.target as HTMLInputElement).value)} /></label>
        <label>Connector <select value={connector} onChange={(e) => setConnector((e.target as HTMLSelectElement).value)}><option value="">All</option>{connectors.map((c) => <option value={c.id}>{c.name}</option>)}</select></label>
        <label>Route <input placeholder="RUH-LHR" value={route} onInput={(e) => setRoute((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && load()} size={9} /></label>
        <button class="b ghost sm" onClick={load}>Apply</button>
      </div>
      <ErrorBox error={a.error} />
      {tot && (
        <>
          <div class="kpis">
            <div class="kpi"><span>Searches</span><strong>{tot.searches.toLocaleString('en-GB')}</strong></div>
            <div class="kpi"><span>Partner clicks out</span><strong>{tot.clicks.toLocaleString('en-GB')}</strong></div>
            <div class="kpi"><span>Click-through rate</span><strong>{pct(tot.ctr)}</strong></div>
            <div class="kpi"><span>Conversions</span><strong>{tot.conversions.toLocaleString('en-GB')}</strong></div>
            <div class="kpi"><span>Commission (reported)</span><strong>{money(tot.commission)}</strong><small>{money(tot.confirmedCommission)} confirmed</small></div>
            <div class="kpi"><span>Failed redirects</span><strong>{tot.failedRedirects}</strong></div>
            <div class="kpi"><span>WhatsApp booking requests</span><strong>{(tot.whatsappRequests ?? 0).toLocaleString('en-GB')}</strong><small><a href="#/own">{tot.whatsappIssued ?? 0} marked issued</a></small></div>
            <div class="kpi"><span>Visa requests</span><strong>{(tot.visaRequests ?? 0).toLocaleString('en-GB')}</strong><small><a href="#/visa">Open requests</a></small></div>
            <div class="kpi"><span>Visa checks (Tamreer)</span><strong>{(tot.visaChecks ?? 0).toLocaleString('en-GB')}</strong><small><a href="#/visa/check">Check log</a></small></div>
          </div>
          <p class="muted small">{data.note}</p>
          <div class="charts">
            <DayBars days={data.days} field="searches" label="Searches" />
            <DayBars days={data.days} field="clicks" label="Clicks out" />
            <DayBars days={data.days} field="commission" label="Commission" format={money} />
          </div>
          <details class="card">
            <summary>Daily table</summary>
            <table class="t"><thead><tr><th>Date</th><th class="n">Searches</th><th class="n">Clicks</th><th class="n">Conversions</th><th class="n">Commission</th></tr></thead>
              <tbody>{data.days.map((d: Day) => <tr><td>{d.date}</td><td class="n">{d.searches}</td><td class="n">{d.clicks}</td><td class="n">{d.conversions}</td><td class="n">{money(d.commission)}</td></tr>)}</tbody></table>
          </details>
          <section class="card">
            <h2>By connector</h2>
            <table class="t">
              <thead><tr><th>Connector</th><th class="n">Clicks</th><th class="n">WhatsApp</th><th class="n">Conversions</th><th class="n">Conv. rate</th><th class="n">Commission</th><th class="n">API calls</th><th class="n">Errors</th><th class="n">Avg ms</th><th class="n">Slow (&gt;3s)</th></tr></thead>
              <tbody>
                {data.connectors.length === 0 && <tr><td colSpan={10} class="muted">No activity in this range.</td></tr>}
                {data.connectors.map((c: any) => (
                  <tr><td>{c.deleted ? <span class="muted">{c.name}</span> : <a href={c.id === 'gracelink' ? '#/own' : `#/connectors/${c.id}`}>{c.name}</a>}</td><td class="n">{c.clicks}</td><td class="n">{c.whatsapp ?? 0}</td><td class="n">{c.conversions}</td><td class="n">{pct(c.conversionRate)}</td><td class="n">{money(c.commission)}</td><td class="n">{c.calls}</td><td class="n">{c.errors}</td><td class="n">{c.avgMs ?? '—'}</td><td class="n">{c.slow}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section class="card">
            <h2>Top routes</h2>
            <table class="t">
              <thead><tr><th>Route</th><th class="n">Searches</th><th class="n">Clicks</th><th class="n">CTR</th></tr></thead>
              <tbody>
                {data.routes.length === 0 && <tr><td colSpan={4} class="muted">No searches in this range.</td></tr>}
                {data.routes.map((r: any) => <tr><td><button class="linkish" onClick={() => { setRoute(r.route); }}>{r.route}</button></td><td class="n">{r.searches}</td><td class="n">{r.clicks}</td><td class="n">{pct(r.ctr)}</td></tr>)}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
