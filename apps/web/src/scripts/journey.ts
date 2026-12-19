/**
 * Home page film (components/Journey.astro). While the section is pinned, the scroll position
 * picks a frame from the three clips, played one after another, and draws it on a canvas. After
 * the last frame comes the landing: the frame stays still and slides up to fill the top half,
 * the site header (moved into the pinned view) fades back in, and the search box, which follows
 * the section, rises into the lower half. Then the pin lets go and the page scrolls normally.
 *
 * Kept light on purpose:
 * - frames are fetched only after the page's load event, coarse to fine (every 16th frame first,
 *   then the gaps), so scrolling works early with the nearest loaded frame;
 * - screens held upright get the portrait film, which has smaller frames and fewer of them;
 * - drawing happens at most once per animation frame, and only while the section is on screen;
 * - reduced motion, Data Saver or no IntersectionObserver: the still banner stays, nothing loads
 *   (decided before the first paint by the inline script in Journey.astro).
 */

type Size = { width: number; height: number; frames: number[] };
type Manifest = Record<'d' | 'm', Size>;

const CONCURRENCY = 6;
/** Scroll used by the landing, in screen heights. The film uses one screen per chapter (see global.css). */
const LANDING = 0.5;
/** How far the frozen frame slides up, as a share of the screen height. */
const SLIDE = 0.25;

export function initJourney(root: HTMLElement): void {
  // Journey.astro's inline script has already chosen film (is-live) or still banner before the first
  // paint: reduced motion, Data Saver or no IntersectionObserver keep the banner.
  if (!root.classList.contains('is-live')) return;
  const pin = root.querySelector<HTMLElement>('.journey-pin');
  const stage = root.querySelector<HTMLElement>('.journey-stage');
  const canvas = root.querySelector<HTMLCanvasElement>('.journey-canvas');
  const ctx = canvas?.getContext('2d', { alpha: false });
  if (!pin || !stage || !canvas || !ctx) { root.classList.remove('is-live'); return; }

  const manifest = JSON.parse(root.dataset.manifest || '{}') as Manifest;
  // portrait film for screens held upright, landscape film otherwise (chosen once, before the first paint)
  const key: 'd' | 'm' = root.classList.contains('is-portrait') ? 'm' : 'd';
  const size = manifest[key];
  const urls: string[] = [];
  const starts: number[] = []; // first frame index of each chapter
  size.frames.forEach((n, ch) => {
    starts.push(urls.length);
    for (let i = 0; i < n; i++) urls.push(`/journey/${key}/${ch + 1}/${String(i).padStart(3, '0')}.webp`);
  });
  const total = urls.length;
  const frames: (HTMLImageElement | undefined)[] = new Array(total);

  const intro = root.querySelector<HTMLElement>('[data-intro]');
  const caps = [...root.querySelectorAll<HTMLElement>('[data-cap]')];
  const hint = root.querySelector<HTMLElement>('.journey-hint');
  const bar = root.querySelector<HTMLElement>('.journey-progress span');
  // The site header lives in the pinned view, so it can fade out for the film and come back over the frozen frame.
  const header = document.querySelector<HTMLElement>('.site-header');
  if (header) pin.prepend(header);

  let target = 0; // frame the scroll position asks for
  let drawn = -1; // frame on the canvas
  let pending = false;
  let visible = true;
  const filmShare = size.frames.length / (size.frames.length + LANDING);

  const progress = () => {
    const r = root.getBoundingClientRect();
    const run = r.height - pin.offsetHeight;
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
    const film = Math.min(1, p / filmShare); // 0..1 through the frames
    const land = Math.max(0, (p - filmShare) / (1 - filmShare)); // 0..1 through the landing
    target = Math.round(film * (total - 1));
    const j = nearestLoaded(target);
    if (j >= 0 && j !== drawn) draw(j);

    intro?.classList.toggle('on', film < 0.02);
    hint?.classList.toggle('on', film < 0.02);
    caps.forEach((el, c) => {
      const a = starts[c] / total, b = (starts[c + 1] ?? total) / total;
      const local = (film - a) / (b - a);
      el.classList.toggle('on', land === 0 && local > (c === 0 ? 0.12 : 0.06) && local < (c === caps.length - 1 ? 0.8 : 0.88));
    });
    header?.classList.toggle('is-away', film >= 0.02 && land < 0.35);
    root.classList.toggle('landed', land > 0);
    stage.style.transform = land > 0 ? `translate3d(0, ${(-SLIDE * pin.offsetHeight * land).toFixed(1)}px, 0)` : '';
    if (bar) bar.style.transform = `scaleX(${film})`;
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
  // never compete with the page itself: start after the load event, when the browser is idle
  const go = () => { for (let k = 0; k < CONCURRENCY; k++) loadOne(); };
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 1500 }) : setTimeout(go, 200));
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });

  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) schedule();
  }).observe(root);

  addEventListener('scroll', schedule, { passive: true });
  new ResizeObserver(resize).observe(canvas);
}
