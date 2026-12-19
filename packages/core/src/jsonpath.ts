/**
 * Safe JSONPath subset (no eval):
 *   $               root
 *   .name  ['name'] child
 *   [0] [-1]        index
 *   [*] .*          wildcard over arrays AND object values
 *   ..name ..*      recursive descent
 *   [a,b]           union of names/indices
 *   [?(@.x == 'y')] filter: ==, !=, >, <, >=, <= against string/number/true/false/null literals,
 *                   or [?(@.x)] for existence
 * A path without a leading "$" is treated as relative ("price" == "$.price").
 */

type Seg =
  | { t: 'child'; names: (string | number)[] }
  | { t: 'wild' }
  | { t: 'desc'; name: string | '*' }
  | { t: 'filter'; path: Seg[]; op?: string; value?: unknown };

const cache = new Map<string, Seg[]>();

export class JsonPathError extends Error {}

export function compile(path: string): Seg[] {
  const hit = cache.get(path);
  if (hit) return hit;
  let p = path.trim();
  if (p.length > 500) throw new JsonPathError('Path too long');
  if (p.startsWith('$')) p = p.slice(1);
  else if (p && !p.startsWith('.') && !p.startsWith('[')) p = '.' + p;
  const segs: Seg[] = [];
  let i = 0;
  const readName = () => {
    const m = /^[A-Za-z0-9_\-$@:]+/.exec(p.slice(i));
    if (!m) throw new JsonPathError(`Unexpected "${p.slice(i, i + 10)}" in path ${path}`);
    i += m[0].length;
    return m[0];
  };
  while (i < p.length) {
    if (p.startsWith('..', i)) {
      i += 2;
      if (p[i] === '*') { i++; segs.push({ t: 'desc', name: '*' }); }
      else if (p[i] === '[') { const s = readBracket(); if (s.t === 'child' && s.names.length === 1) segs.push({ t: 'desc', name: String(s.names[0]) }); else throw new JsonPathError('Unsupported recursive bracket'); }
      else segs.push({ t: 'desc', name: readName() });
    } else if (p[i] === '.') {
      i++;
      if (p[i] === '*') { i++; segs.push({ t: 'wild' }); }
      else segs.push({ t: 'child', names: [readName()] });
    } else if (p[i] === '[') {
      segs.push(readBracket());
    } else {
      throw new JsonPathError(`Unexpected "${p[i]}" in path ${path}`);
    }
  }
  function readBracket(): Seg {
    const end = findClose(p, i);
    const inner = p.slice(i + 1, end).trim();
    i = end + 1;
    if (inner === '*') return { t: 'wild' };
    if (inner.startsWith('?(') && inner.endsWith(')')) return parseFilter(inner.slice(2, -1));
    const names = splitTop(inner).map((part) => {
      const s = part.trim();
      if (/^-?\d+$/.test(s)) return parseInt(s, 10);
      const q = /^(['"])(.*)\1$/.exec(s);
      if (q) return q[2];
      throw new JsonPathError(`Bad bracket expression [${inner}]`);
    });
    return { t: 'child', names };
  }
  cache.set(path, segs);
  if (cache.size > 2000) cache.clear();
  return segs;
}

function findClose(s: string, start: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let j = start; j < s.length; j++) {
    const c = s[j];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) return j; }
  }
  throw new JsonPathError('Unclosed [');
}

function splitTop(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  for (const c of s) {
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === ',') { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

function parseFilter(expr: string): Seg {
  const m = /^@((?:\.[A-Za-z0-9_\-]+|\[[^\]]+\])*)\s*(?:(==|!=|>=|<=|>|<)\s*(.+))?$/.exec(expr.trim());
  if (!m) throw new JsonPathError(`Unsupported filter ?(${expr})`);
  const path = compile('$' + m[1]);
  if (!m[2]) return { t: 'filter', path };
  const lit = m[3].trim();
  let value: unknown;
  if (/^(['"])(.*)\1$/.test(lit)) value = lit.slice(1, -1);
  else if (lit === 'true' || lit === 'false') value = lit === 'true';
  else if (lit === 'null') value = null;
  else if (/^-?\d+(\.\d+)?$/.test(lit)) value = Number(lit);
  else throw new JsonPathError(`Unsupported filter literal ${lit}`);
  return { t: 'filter', path, op: m[2], value };
}

function children(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') return Object.values(v as object);
  return [];
}

function descend(v: unknown, name: string | '*', out: unknown[], depth = 0) {
  if (depth > 64 || !v || typeof v !== 'object') return;
  if (Array.isArray(v)) {
    for (const c of v) { if (name === '*') out.push(c); descend(c, name, out, depth + 1); }
    return;
  }
  for (const [k, c] of Object.entries(v as object)) {
    if (name === '*' || k === name) out.push(c);
    descend(c, name, out, depth + 1);
  }
}

function evalSegs(nodes: unknown[], segs: Seg[]): unknown[] {
  let cur = nodes;
  for (const s of segs) {
    const next: unknown[] = [];
    for (const n of cur) {
      if (s.t === 'child') {
        for (const name of s.names) {
          if (typeof name === 'number') {
            if (Array.isArray(n)) { const idx = name < 0 ? n.length + name : name; if (idx >= 0 && idx < n.length) next.push(n[idx]); }
            else if (n && typeof n === 'object' && String(name) in (n as object)) next.push((n as Record<string, unknown>)[String(name)]);
          } else if (n && typeof n === 'object' && !Array.isArray(n) && Object.prototype.hasOwnProperty.call(n, name)) {
            next.push((n as Record<string, unknown>)[name]);
          }
        }
      } else if (s.t === 'wild') next.push(...children(n));
      else if (s.t === 'desc') descend(n, s.name, next);
      else if (s.t === 'filter') {
        for (const c of children(n)) {
          const vals = evalSegs([c], s.path);
          if (!s.op) { if (vals.length && vals[0] !== undefined && vals[0] !== null) next.push(c); continue; }
          const a = vals[0];
          const b = s.value;
          let ok = false;
          switch (s.op) {
            case '==': ok = a === b || (a != null && b != null && String(a) === String(b)); break;
            case '!=': ok = !(a === b || (a != null && b != null && String(a) === String(b))); break;
            case '>': ok = Number(a) > Number(b); break;
            case '<': ok = Number(a) < Number(b); break;
            case '>=': ok = Number(a) >= Number(b); break;
            case '<=': ok = Number(a) <= Number(b); break;
          }
          if (ok) next.push(c);
        }
      }
    }
    cur = next;
    if (cur.length > 100000) throw new JsonPathError('Path matched too many nodes');
  }
  return cur;
}

export function query(data: unknown, path: string): unknown[] {
  if (!path || path === '$') return [data];
  return evalSegs([data], compile(path));
}

export function first(data: unknown, path: string): unknown {
  return query(data, path)[0];
}

/** Items list: if the path resolves to exactly one array, its elements are the items. */
export function items(data: unknown, path: string): unknown[] {
  const r = query(data, path);
  if (r.length === 1 && Array.isArray(r[0])) return r[0];
  return r;
}
