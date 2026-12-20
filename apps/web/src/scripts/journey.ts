/**
 * Home page opening (components/Journey.astro). While the section is pinned, the scroll position
 * moves the space scene (scripts/space-scene.ts): sunrise over the edge of the Earth, the Sun
 * swinging round to light Arabia, then a dive down into the blue sky. After the last chapter
 * comes the landing: the picture stays still and slides up to fill the top half, the site header
 * (moved into the pinned view) fades back in, and the search box, which follows the section,
 * rises into the lower half while the jet comes down out of the sky to land on it. Then the pin lets go and the page
 * scrolls normally.
 *
 * - the scene starts only after the page's load event, so the still image (the LCP element) and
 *   the rest of the page come first; the still image stays until the scene's first frame is drawn;
 * - no WebGL2: the still image stays, and the captions and landing still follow the scroll;
 * - reduced motion, Data Saver or no IntersectionObserver: the still banner stays, nothing loads
 *   (decided before the first paint by the inline script in Journey.astro).
 */
import { createSpaceScene, type SpaceScene } from './space-scene';

/** Scroll used by the landing, in screen heights. The story uses one screen per chapter (see global.css). */
const LANDING = 0.5;
/** How far the frozen picture slides up, as a share of the screen height. */
const SLIDE = 0.25;
/** How slowly the jet over the search box follows the scroll (seconds to cover most of the gap). */
const JET_EASE = 0.45;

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
  // the block after the section: the search box, with the jet that lands on it (--jet in global.css)
  let landing: HTMLElement | null = null;
  for (let el = root.nextElementSibling; el && !landing; el = el.nextElementSibling) if (el instanceof HTMLElement && el.classList.contains('journey-landing')) landing = el;
  // The site header lives in the pinned view, so it can fade out for the story and come back over the frozen picture.
  const header = document.querySelector<HTMLElement>('.site-header');
  if (header) pin.prepend(header);

  let scene: SpaceScene | null = null;
  let pending = false;
  let visible = true;
  let jet = 0, jetTarget = 0, jetRaf = 0, jetLast = 0;
  const chapters = caps.length || 3;
  const storyShare = chapters / (chapters + LANDING);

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
      const local = story * chapters - c;
      el.classList.toggle('on', land === 0 && local > (c === 0 ? 0.12 : 0.06) && local < (c === chapters - 1 ? 0.8 : 0.88));
    });
    header?.classList.toggle('is-away', story >= 0.02 && land < 0.35);
    root.classList.toggle('landed', land > 0);
    stage.style.transform = land > 0 ? `translate3d(0, ${(-SLIDE * pin.offsetHeight * land).toFixed(1)}px, 0)` : '';
    if (bar) bar.style.transform = `scaleX(${story})`;
    // the dark veil that keeps the text readable over space lifts as the camera comes down into the blue sky
    root.style.setProperty('--veil', (1 - 0.8 * Math.min(1, Math.max(0, (story - 0.86) / 0.12))).toFixed(3));
      // the jet comes in to land as the search box arrives and stays put once it has touched down
    jetTarget = Math.min(1, Math.max(0, (land - 0.3) / 0.65));
    if (landing && !jetRaf && jet !== jetTarget) { jetLast = 0; jetRaf = requestAnimationFrame(easeJet); }
  };
  const easeJet = (now: number) => {
    const dt = jetLast ? Math.min(0.1, (now - jetLast) / 1000) : 1 / 60;
    jetLast = now;
    const gap = jetTarget - jet;
    jet = Math.abs(gap) < 0.002 ? jetTarget : jet + gap * (1 - Math.exp(-dt / JET_EASE));
    landing?.style.setProperty('--jet', jet.toFixed(4));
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
  landing?.style.setProperty('--jet', '0');
  update();
}
