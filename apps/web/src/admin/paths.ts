/**
 * Turns a path clicked in the response tree into the path syntax the mapping engine expects.
 * The tree always shows JSON (XML responses are converted for display), so for XML connectors
 * the clicked JSON path is translated to XPath.
 */
type Seg = string | number;

export function parseTreePath(p: string): Seg[] {
  const out: Seg[] = [];
  const re = /\.([A-Za-z_$][\w$-]*)|\[(\d+)\]|\['((?:[^'\\]|\\.)*)'\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(p))) out.push(m[1] ?? (m[2] !== undefined ? Number(m[2]) : m[3].replace(/\\'/g, "'")));
  return out;
}

const jsonSeg = (s: Seg) => (typeof s === 'number' ? `[${s}]` : /^[A-Za-z_$][\w$-]*$/.test(s) ? `.${s}` : `['${s.replace(/'/g, "\\'")}']`);
const toJson = (segs: Seg[]) => '$' + segs.map(jsonSeg).join('');

/** If leaf sits inside one item of the items array, return the part after the item index. */
function under(items: Seg[], leaf: Seg[]): Seg[] | null {
  if (leaf.length <= items.length || typeof leaf[items.length] !== 'number') return null;
  for (let i = 0; i < items.length; i++) if (items[i] !== leaf[i]) return null;
  return leaf.slice(items.length + 1);
}

// ---- JSON ----
export function jsonItemsPath(treePath: string) { return toJson(parseTreePath(treePath)); }

export function jsonFieldPath(itemsPath: string, treePath: string) {
  const leaf = parseTreePath(treePath);
  const rel = under(parseTreePath(itemsPath), leaf);
  if (rel) return toJson(rel);
  return '$$' + toJson(leaf).slice(1); // absolute: same value for every item
}

// ---- XML (tree shows xmlToJson output: elements by name, "@attr", "#text") ----
const xname = (n: string) => (n.includes(':') ? `*[local-name()='${n.split(':').pop()}']` : n);

function xsteps(segs: Seg[]): string[] {
  const steps: string[] = [];
  for (const s of segs) {
    if (typeof s === 'number') { if (steps.length) steps[steps.length - 1] += `[${s + 1}]`; continue; }
    if (s === '#text') steps.push('text()');
    else if (s.startsWith('@')) steps.push(s);
    else steps.push(xname(s));
  }
  return steps;
}

/** Items: select every element with the clicked array's element name, wherever it is. */
export function xmlItemsPath(treePath: string) {
  const segs = parseTreePath(treePath).filter((s): s is string => typeof s === 'string');
  const last = segs[segs.length - 1] || '*';
  return '//' + xname(last);
}

/** XML items selected with //Name match the tree array at any depth, so compare by element name. */
export function xmlFieldPath(itemsXPath: string, treePath: string) {
  const leaf = parseTreePath(treePath);
  const m = /\/\/(?:\*\[local-name\(\)='([^']+)'\]|([\w.-]+(?::[\w.-]+)?))$/.exec(itemsXPath.trim());
  const itemName = m ? (m[1] ?? m[2]) : null;
  if (itemName) {
    // find the deepest occurrence of the item element followed by an index (or a single element)
    for (let i = leaf.length - 1; i >= 0; i--) {
      const s = leaf[i];
      if (typeof s === 'string' && (s === itemName || s.split(':').pop() === itemName.split(':').pop())) {
        const rest = leaf.slice(typeof leaf[i + 1] === 'number' ? i + 2 : i + 1);
        return xsteps(rest).join('/') || '.';
      }
    }
  }
  return '/' + xsteps(leaf).join('/');
}
