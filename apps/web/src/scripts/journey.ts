/**
 * Scroll journey (components/Journey.astro). While the section is pinned, the scroll position
 * picks a frame from the three clips, played one after another, and draws it on a canvas.
 *
 * Kept light on purpose:
 * - nothing is fetched until the page has loaded and the section is within a screen of the viewport
 *   (until then the pinned view shows its first frame as a lazy-loaded image);
 * - frames load coarse to fine (every 16th frame first, then the gaps), so scrolling works
 *   early with the nearest loaded frame and gets smoother as the rest arrive;
 * - phones get smaller frames, and fewer of them;
 * - drawing happens at most once per animation frame, and only while the section is on screen;
 * - reduced motion, Data Saver or no IntersectionObserver: the stills stay and nothing loads.
 */

type Size = { width: number; height: number; frames: number[] };
type Manifest = Record<'d' | 'm', Size>;

const CONCURRENCY = 6;

export function initJourney(root: HTMLElement): void {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  const canvas = root.querySelector<HTMLCanvasElement>('.journey-canvas');
  const ctx = canvas?.getContext('2d', { alpha: false });
  if (reduce || saveData || !canvas || !ctx || !('IntersectionObserver' in window)) return;

  const manifest = JSON.parse(root.dataset.manifest || '{}') as Manifest;
  const key: 'd' | 'm' = Math.max(innerWidth, innerHeight) < 900 ? 'm' : 'd';
  const size = manifest[key];
  const urls: string[] = [];
  const starts: number[] = []; // first frame index of each chapter
  size.frames.forEach((n, ch) => {
    starts.push(urls.length);
    for (let i = 0; i < n; i++) urls.push(`/journey/${key}/${ch + 1}/${String(i).padStart(3, '0')}.webp`);
  });
  const total = urls.length;
  const frames: (HTMLImageElement | undefined)[] = new Array(total);

  const caps = [...root.querySelectorAll<HTMLElement>('[data-cap]')];
  const cta = root.querySelector<HTMLElement>('.journey-cta');
  const bar = root.querySelector<HTMLElement>('.journey-progress span');

  root.classList.add('is-live');

  let target = 0; // frame the scroll position asks for
  let drawn = -1; // frame on the canvas
  let pending = false;
  let visible = false;

  const progress = () => {
    const r = root.getBoundingClientRect();
    const run = r.height - innerHeight;
    return run > 0 ? Math.min(1, Math.max(0, -r.top / run)) : 0;
  };

  const nearestLoaded = (i: number) => {
    for (let d = 0; d < total; d++) {
      if (frames[i - d]) return i - d;
      if (frames[i + d]) return i + d;
    }
    return -1;
  };

  const draw = (i: number) => {
    const img = frames[i];
    if (!img) return;
    const cw = canvas.width, ch = canvas.height;
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight); // cover
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
    drawn = i;
    root.classList.add('ready');
  };

  const update = () => {
    pending = false;
    const p = progress();
    target = Math.round(p * (total - 1));
    const j = nearestLoaded(target);
    if (j >= 0 && j !== drawn) draw(j);
    // captions: each chapter's caption shows through the middle of its stretch
    caps.forEach((el, c) => {
      const a = starts[c] / total, b = (starts[c + 1] ?? total) / total;
      const local = (p - a) / (b - a);
      el.classList.toggle('on', local > 0.06 && local < (c === caps.length - 1 ? 0.78 : 0.86));
    });
    cta?.classList.toggle('on', p > 0.84);
    if (bar) bar.style.transform = `scaleX(${p})`;
  };
  const schedule = () => { if (!pending && visible) { pending = true; requestAnimationFrame(update); } };

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    drawn = -1;
    update();
  };

  // coarse to fine: every 16th frame, then every 8th, 4th, 2nd, then the rest
  const order: number[] = [];
  const seen = new Set<number>();
  for (const step of [16, 8, 4, 2, 1]) {
    for (let i = 0; i < total; i += step) if (!seen.has(i)) { seen.add(i); order.push(i); }
    if (!seen.has(total - 1)) { seen.add(total - 1); order.push(total - 1); }
  }
  let next = 0;
  const loadOne = (): Promise<void> | undefined => {
    if (next >= order.length) return;
    const i = order[next++];
    const img = new Image();
    img.decoding = 'async';
    img.src = urls[i];
    return img.decode().then(() => {
      frames[i] = img;
      // redraw if this frame is closer to what the scroll asks for than what is shown
      if (visible && (drawn < 0 || Math.abs(i - target) < Math.abs(drawn - target))) schedule();
    }, () => { /* skip a frame that failed; neighbours stand in */ }).then(() => loadOne());
  };
  // start once the section is near, but never before the page itself has finished loading
  let started = false;
  const pageLoaded = new Promise<void>((r) => (document.readyState === 'complete' ? r() : addEventListener('load', () => r(), { once: true })));
  const start = () => {
    if (started) return;
    started = true;
    pageLoaded.then(() => {
      const go = () => { for (let k = 0; k < CONCURRENCY; k++) loadOne(); };
      if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 200);
    });
  };

  new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) start(); }, { rootMargin: '100% 0px' }).observe(root);
  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) schedule();
  }).observe(root);

  addEventListener('scroll', schedule, { passive: true });
  new ResizeObserver(resize).observe(canvas);
}
