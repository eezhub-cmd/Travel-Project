/** Small UI kit for the admin panel. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { ApiError } from './api';

export function Field(p: { label: string; hint?: ComponentChildren; children: ComponentChildren; wide?: boolean }) {
  return (
    <label class={'fld' + (p.wide ? ' wide' : '')}>
      <span class="fld-l">{p.label}</span>
      {p.children}
      {p.hint && <span class="fld-h">{p.hint}</span>}
    </label>
  );
}

export function Text(p: { value: string | number | undefined; onInput: (v: string) => void; placeholder?: string; type?: "text" | "password" | "email" | "url" | "search"; mono?: boolean; disabled?: boolean; autocomplete?: string }) {
  return <input class={p.mono ? 'mono' : ''} {...({ type: p.type || 'text' } as any)} value={p.value ?? ''} placeholder={p.placeholder} disabled={p.disabled} autocomplete={p.autocomplete || 'off'} onInput={(e) => p.onInput((e.target as HTMLInputElement).value)} />;
}

export function Num(p: { value: number | undefined; onInput: (v: number) => void; min?: number; max?: number; step?: number }) {
  return <input type="number" value={p.value ?? ''} min={p.min} max={p.max} step={p.step} onInput={(e) => p.onInput(Number((e.target as HTMLInputElement).value))} />;
}

export function Area(p: { value: string | undefined; onInput: (v: string) => void; rows?: number; placeholder?: string; mono?: boolean }) {
  return <textarea class={p.mono === false ? '' : 'mono'} rows={p.rows || 6} value={p.value ?? ''} placeholder={p.placeholder} spellcheck={false} onInput={(e) => p.onInput((e.target as HTMLTextAreaElement).value)} />;
}

export function Select<T extends string>(p: { value: T; options: (T | [T, string])[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <select value={p.value} disabled={p.disabled} onChange={(e) => p.onChange((e.target as HTMLSelectElement).value as T)}>
      {p.options.map((o) => (Array.isArray(o) ? <option value={o[0]}>{o[1]}</option> : <option value={o}>{o}</option>))}
    </select>
  );
}

export function Toggle(p: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <label class="toggle">
      <input type="checkbox" role="switch" checked={p.checked} disabled={p.disabled} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
      <span class="track" aria-hidden="true"></span>
      {p.label && <span>{p.label}</span>}
    </label>
  );
}

export function Badge(p: { tone?: 'ok' | 'warn' | 'bad' | 'muted' | 'info'; children: ComponentChildren }) {
  return <span class={`bdg ${p.tone || 'muted'}`}>{p.children}</span>;
}

export function healthTone(s: string): 'ok' | 'warn' | 'bad' | 'muted' {
  return s === 'healthy' ? 'ok' : s === 'degraded' ? 'warn' : s === 'down' ? 'bad' : 'muted';
}

export function HealthBadge({ status }: { status: string }) {
  const icon = status === 'healthy' ? '●' : status === 'degraded' ? '▲' : status === 'down' ? '■' : '○';
  return <Badge tone={healthTone(status)}>{icon} {status}</Badge>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const e = error as ApiError;
  return (
    <div class="err" role="alert">
      <strong>{e.message || String(error)}</strong>
      {e.issues?.length > 0 && <ul>{e.issues.slice(0, 30).map((i) => <li>{i}</li>)}</ul>}
    </div>
  );
}

export function useAsync<T>() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError(e); return undefined; } finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}

export const fmtDate = (ms?: number | null) => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Collapsible JSON tree; leaves are clickable (used by the visual field mapper). */
export function JsonTree(p: { data: unknown; path?: string; onPick?: (path: string, value: unknown, isArray: boolean) => void; depth?: number; selected?: string; expand?: boolean }) {
  const { data, path = '$', onPick, depth = 0 } = p;
  // open the top levels and the whole first item of each list, so values are clickable right away
  const [open, setOpen] = useState(depth < 3 || (!!p.expand && depth < 10));
  if (data === null || typeof data !== 'object') {
    return (
      <button type="button" class={'leaf ' + (p.selected === path ? 'sel' : '')} title={path} onClick={() => onPick?.(path, data, false)}>
        <span class={'v ' + typeof data}>{JSON.stringify(data)?.slice(0, 120)}</span>
      </button>
    );
  }
  const isArr = Array.isArray(data);
  const entries = isArr ? (data as unknown[]).slice(0, 25).map((v, i) => [i, v] as const) : Object.entries(data as object).slice(0, 200);
  const childPath = (k: string | number) => (isArr ? `${path}[${k}]` : /^[A-Za-z_$][\w$-]*$/.test(String(k)) ? `${path}.${k}` : `${path}['${k}']`);
  return (
    <div class="tree">
      <button type="button" class="tog" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '▾' : '▸'} {isArr ? `[${(data as unknown[]).length}]` : `{${Object.keys(data as object).length}}`}</button>
      {isArr && onPick && <button type="button" class="pick-list" onClick={() => onPick(path, data, true)} title="Use this array as the results list">use as results list</button>}
      {open && (
        <ul>
          {entries.map(([k, v]) => (
            <li><span class="k">{String(k)}:</span> <JsonTree data={v} path={childPath(k)} onPick={onPick} depth={depth + 1} selected={p.selected} expand={isArr ? k === 0 : p.expand} /></li>
          ))}
          {isArr && (data as unknown[]).length > 25 && <li class="muted">… {(data as unknown[]).length - 25} more</li>}
        </ul>
      )}
    </div>
  );
}

export function download(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
