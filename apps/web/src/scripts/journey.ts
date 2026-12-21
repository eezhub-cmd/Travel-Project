/**
 * Home page opening (components/Journey.astro). While the section is pinned, the scroll position
 * moves the space scene (scripts/space-scene.ts): sunrise over the edge of the Earth, the Sun
 * swinging round to light Arabia, then a dive down through sunset into the night sky. After the last chapter
 * comes the landing: the picture stays still and slides up to fill the top half, and the search
 * box, which follows the section, rises into the lower half. The jet appears far off in the sky
 * once the camera is below the clouds and glides down, growing, to land on the runway along the
 * top of the search box. Then the pin lets go and the page scrolls normally.
 *
 * - the scene starts only after the page's load event, so the still image (the LCP element) and
 *   the rest of the page come first; the still image stays until the scene's first frame is drawn;
 * - no WebGL2: the still image stays, and the captions and landing still follow the scroll;
 * - reduced motion, Data Saver or no IntersectionObserver: the still banner stays, nothing loads
 *   (decided before the first paint by the inline script in Journey.astro).
 */
import { createSpaceScene, type SpaceScene } from './space-scene';

/** Scroll used by the landing, in screen heights. The story itself takes --screens screens (Journey.astro, global.css). */
const LANDING = 0.5;
/** Where each chapter starts and ends, as a share of the story: the last one, the dive from orbit to the ground, gets half. */
const BOUNDS = [0, 0.25, 0.5, 1];
/** How far the frozen picture slides up at most, as a share of the screen height. It slides less where the search
 *  box is tall (phones), so that the picture still reaches below the box and shows through all of its glass. */
const SLIDE = 0.25;
/** Picture kept below the search box's foot, in pixels (the page background fades in over the last 90). */
const BELOW_BOX = 110;
/** How slowly the jet follows the scroll (seconds to cover most of the gap). */
const JET_EASE = 0.45;
/** Where in the story the jet appears: once the camera has come out below the clouds. */
const JET_FROM = 0.9;
/** Where it touches down, as a share of the landing. */
const JET_TO = 0.9;
/** Where it first appears, as shares of the screen width and height, and how big it looks there. */
const JET_START = { x: 0.16, y: 0.2, scale: 0.08 };

export function initJourney(root: HTMLElement): void {
  if (!root.classList.contains('is-live')) return;
  const pin = root.querySelector<HTMLElement>('.journey-pin');
  const stage = root.querySelector<HTMLElement>('.journey-stage');
  const canvas = root.querySelector<HTMLCanvasElement>('.journey-canvas');
  if (!pin || !stage || !canvas) { root.classList.remove('is-live'); return; }

  const intro = root.querySelector<HTMLElement>('[data-intro]');
  const caps = [...root.querySelectorAll<HTMLElement>('[data-cap]')];
  const hint = root.querySelector<HTMLElement>('.journey-hint');
  const bar = root.querySelector<HTMLElement>('.journey-progress span');
  let box: HTMLElement | null = null;
  // the block after the section: the search box, with the jet that lands on it (flown in by placeJet below)
  let landing: HTMLElement | null = null;
  for (let el = root.nextElementSibling; el && !landing; el = el.nextElementSibling) if (el instanceof HTMLElement && el.classList.contains('journey-landing')) landing = el;
  box = landing?.querySelector<HTMLElement>('.search-card') ?? null;

  let scene: SpaceScene | null = null;
  let pending = false;
  let visible = true;
  const jetEl = landing?.querySelector<HTMLElement>('.landing-jet') ?? null;
  let jet = 0, jetTarget = 0, jetRaf = 0, jetLast = 0, first = true;
  const screens = parseFloat(getComputedStyle(root).getPropertyValue('--screens')) || 4;
  const storyShare = screens / (screens + LANDING);

  const progress = () => {
    const r = root.getBoundingClientRect();
    const run = r.height - pin.offsetHeight;
    return run > 0 ? Math.min(1, Math.max(0, -r.top / run)) : 0;
  };

  const update = () => {
    pending = false;
    const p = progress();
    const story = Math.min(1, p / storyShare); // 0..1 through the chapters
    const land = Math.max(0, (p - storyShare) / (1 - storyShare)); // 0..1 through the landing
    scene?.setProgress(story);

    intro?.classList.toggle('on', story < 0.02);
    hint?.classList.toggle('on', story < 0.02);
    caps.forEach((el, c) => {
      const a = BOUNDS[c] ?? 1, b = BOUNDS[c + 1] ?? 1;
      const local = (story - a) / (b - a);
      el.classList.toggle('on', land === 0 && local > (c === 0 ? 0.12 : 0.06) && local < (c === caps.length - 1 ? 0.85 : 0.88));
    });
    root.classList.toggle('landed', land > 0);
    let slide = SLIDE * pin.offsetHeight;
    if (box) {
      // where the box's foot will be once the landing is over (the pin is then at the top of the screen)
      const r = root.getBoundingClientRect();
      const footAtEnd = box.getBoundingClientRect().bottom - (r.top + (r.height - pin.offsetHeight));
      slide = Math.min(slide, Math.max(0, pin.offsetHeight - footAtEnd - BELOW_BOX));
    }
    stage.style.transform = land > 0 ? `translate3d(0, ${(-slide * land).toFixed(1)}px, 0)` : '';
    if (bar) bar.style.transform = `scaleX(${story})`;
    // the picture shows through behind the glass search box, down to where the slid-up picture ends
    if (landing) landing.style.setProperty('--reveal', `${Math.max(0, stage.getBoundingClientRect().bottom - landing.getBoundingClientRect().top).toFixed(0)}px`);
    // the dark veil that keeps the text readable over space lifts as the camera comes down into the sky
    root.style.setProperty('--veil', (land > 0 ? 0.15 : 1 - 0.65 * Math.min(1, Math.max(0, (story - 0.66) / 0.2))).toFixed(3));
    // the jet: from far off in the sky, once below the clouds, down to the runway, measured in screens of scroll
    const flown = (story - JET_FROM) * screens + land * LANDING;
    jetTarget = Math.min(1, Math.max(0, flown / ((1 - JET_FROM) * screens + JET_TO * LANDING)));
    if (first) { jet = jetTarget; first = false; } // opened part-way down: no fly-in replay
    if (jetEl && !jetRaf && jet !== jetTarget) { jetLast = 0; jetRaf = requestAnimationFrame(easeJet); }
    else placeJet();
  };
  /** Puts the jet on its glide path: `jet` 0 is the start in the sky, 1 is on the runway, where it then stays. */
  const placeJet = () => {
    if (!jetEl) return;
    if (jet >= 1) { jetEl.style.transform = ''; jetEl.style.opacity = '1'; return; }
    // where the jet sits on the runway right now (it moves with the search box), without its transform
    const box = (jetEl.offsetParent as HTMLElement | null)?.getBoundingClientRect();
    if (!box) return;
    const cx = box.left + jetEl.offsetLeft + jetEl.offsetWidth / 2, cy = box.top + jetEl.offsetTop + jetEl.offsetHeight / 2;
    const sx = innerWidth * JET_START.x, sy = innerHeight * JET_START.y;
    // it stays small while far away and grows quickly as it comes close, sinking down the glide path
    const near = jet * jet;
    const x = sx + (cx - sx) * jet, y = sy + (cy - sy) * (0.35 * jet + 0.65 * near);
    const scale = JET_START.scale + (1 - JET_START.scale) * near;
    jetEl.style.transform = `translate3d(${(x - cx).toFixed(1)}px, ${(y - cy).toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${((1 - jet) * 4).toFixed(2)}deg)`;
    jetEl.style.opacity = Math.min(1, jet * 6).toFixed(3);
  };
  const easeJet = (now: number) => {
    const dt = jetLast ? Math.min(0.1, (now - jetLast) / 1000) : 1 / 60;
    jetLast = now;
    const gap = jetTarget - jet;
    jet = Math.abs(gap) < 0.002 ? jetTarget : jet + gap * (1 - Math.exp(-dt / JET_EASE));
    placeJet();
    jetRaf = jet !== jetTarget ? requestAnimationFrame(easeJet) : 0;
  };
  const schedule = () => { if (!pending && visible) { pending = true; requestAnimationFrame(update); } };

  // the scene waits for the page: after the load event, when the browser is idle
  const start = () => {
    scene = createSpaceScene(canvas, {
      best: new URLSearchParams(location.search).has('space-stills'),
      onReady: () => root.classList.add('ready'),
    });
    if (!scene) return;
    scene.setProgress(Math.min(1, progress() / storyShare), true);
    scene.setVisible(visible);
    canvas.addEventListener('space-lost', () => root.classList.remove('ready'));
    (window as Window & { __space?: SpaceScene }).__space = scene; // used by tools/make-space-stills.mjs
  };
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 200));
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });

  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    scene?.setVisible(visible);
    if (visible) schedule();
  }).observe(root);

  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  update();
}
