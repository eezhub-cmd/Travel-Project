/**
 * The sea at the foot of the home page (components/Coast.astro): it takes over where the sky picture
 * ends, runs from the horizon to the shore, and its dry sand is the footer's background. Same Sun and
 * weather as the sky above (scripts/sky.ts).
 *
 * Keeping it fast: it starts after the page has loaded, draws about 30 times a second and only while on
 * screen in a visible tab, and draws fewer pixels by itself if a device cannot keep up. Nothing is
 * downloaded for it. With reduced motion it is a still picture; without WebGL2 the plain colours in
 * global.css stay.
 */
import { VERTEX, FRAGMENT } from './coast-shader';
import { airOf, currentSky, type Sky } from './sky';

const FRAME = 32;                 // ms
const MAX_PIXELS = 1_500_000;
const HAZE = 150;                 // px over which the sky picture turns into haze
const BEACH = 104;                // px of beach between the shoreline and the footer
const BREAKERS = 0.105;           // breakers coming in per second

type RGB = [number, number, number];
const hex = (s: string): RGB => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
const NAMES = ['haze', 'sky', 'deep', 'face', 'foam'] as const;
/** Colours for the Sun's height in degrees; heights in between are blends. */
const BY_SUN: Array<[height: number, ...colours: RGB[]]> = [
  [-12, ...['40384a', '1b2242', '0a1322', '17323d', '76809c'].map(hex)],
  [-4, ...['a4735f', '6b4a62', '182836', '2f5055', 'c6a6aa'].map(hex)],
  [2, ...['cba58f', 'a88794', '26434a', '4b7a72', 'f8e2d6'].map(hex)],
  [12, ...['ccd3d6', '91a9c0', '22494a', '38796a', 'fbfcfc'].map(hex)],
];
const GREY = ['a3abb4', '87919d', '2c4346', '4c6e6a', 'eceff2'].map(hex);
/** The sand follows the page's light or dark theme (it turns with it at sunrise and sunset), so the footer's text stays readable. */
const SAND = { light: hex('c6ab8b'), lightGrey: hex('b9a892'), dusk: hex('41333a'), night: hex('1f1c29') };

const mix = (a: RGB, b: RGB, k: number) => a.map((x, i) => x + (b[i] - x) * k) as RGB;
const ramp = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Everything that follows the sky, as one list of numbers the picture can ease between. */
function lookOf(s: Sky): number[] {
  const air = airOf(s.weather), h = s.height;
  let i = 0;
  while (i < BY_SUN.length - 2 && h > BY_SUN[i + 1][0]) i++;
  const [ha, ...a] = BY_SUN[i], [hb, ...b] = BY_SUN[i + 1];
  const k = Math.min(1, Math.max(0, (h - ha) / (hb - ha)));
  const gloom = Math.max(ramp(0.65, 1, air.clouds), air.fog), day = ramp(-6, 6, h);
  const dim = 1 - 0.16 * Math.max(air.rain, air.storm);
  const colours = NAMES.map((n, c) => {
    const base = mix(mix(a[c], b[c], k), GREY[c], gloom * day * 0.92);
    return n === 'foam' ? base : mix([0, 0, 0], base, dim);
  });
  const sand = h > -0.833 ? mix(SAND.light, SAND.lightGrey, gloom) : mix(SAND.dusk, SAND.night, ramp(-4, -10, h));
  const low = 1 - ramp(6, 20, h);
  // light on the water: the Sun by day, the Moon at night, as strong as the Moon is full
  const moonlit = 1 - ramp(-10, -5, h);
  const glint = mix(mix([1, 0.97, 0.88], [1, 0.62, 0.32], low), [0.72, 0.8, 1], moonlit);
  const shine = (ramp(-3, 1, h) * (0.3 + 0.35 * low) + moonlit * 0.34 * s.moon.lit) * (1 - gloom);
  const wave = Math.min(1.5, 0.72 + 0.28 * air.wind) + 0.1 * air.storm;
  return [...colours.flat(), ...sand, ...glint, shine, wave, air.rain, air.snow, air.fog, 0.05 * air.wind, moonlit];
}

export function initCoast(root: HTMLElement): void {
  const canvas = root.querySelector<HTMLCanvasElement>('.coast-canvas');
  const footer = document.querySelector<HTMLElement>('.site-footer');
  const landing = document.querySelector<HTMLElement>('.journey-landing');
  if (!canvas || !footer || !landing) return;
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
  const prog = gl && program(gl);
  if (!gl || !prog) return;
  gl.useProgram(prog);
  gl.bindVertexArray(gl.createVertexArray());
  const cache: Record<string, WebGLUniformLocation | null> = {};
  const U = (n: string) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(prog, n)));

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const journey = document.querySelector<HTMLElement>('.journey');
  let target = lookOf(currentSky()), look = target;
  let quality = 1, visible = true, lost = false, raf = 0, last = 0, lastDraw = 0, time = 40, tide = 3.62;
  let geo = { w: 0, h: 0, horizon: 0, sea: 1, foot: 0 };
  const slow: number[] = [];

  /** Place the picture: from the foot of the sky picture (at the end of its slide) to the end of the page. */
  const layout = () => {
    const at = (el: Element) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }; };
    const own = at(root), foot = at(footer), box = at(landing);
    const live = !!journey?.classList.contains('is-live');
    const skyEnd = live ? at(journey!).bottom - (parseFloat(journey!.dataset.slide || '0') || 0) : box.bottom + HAZE;
    const top = skyEnd - HAZE;
    const horizon = Math.max(skyEnd, box.bottom + 90) - top;
    const w = root.clientWidth, h = Math.round(foot.bottom - top);
    geo = { w, h, horizon, sea: Math.max(160, own.bottom - BEACH - top - horizon), foot: foot.top - top };
    canvas.style.top = `${(top - own.top).toFixed(1)}px`;
    canvas.style.height = `${h}px`;
    let px = Math.min(devicePixelRatio || 1, 2);
    if (w * h * px * px > MAX_PIXELS) px = Math.sqrt(MAX_PIXELS / (w * h));
    px *= quality;
    const cw = Math.max(1, Math.round(w * px)), ch = Math.max(1, Math.round(h * px));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  };

  const draw = () => {
    if (lost) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U('uSize'), geo.w, geo.h);
    gl.uniform1f(U('uPx'), canvas.height / geo.h);
    gl.uniform1f(U('uFade'), HAZE - 6);
    gl.uniform1f(U('uHorizon'), geo.horizon);
    gl.uniform1f(U('uSea'), geo.sea);
    gl.uniform1f(U('uFoot'), geo.foot);
    gl.uniform1f(U('uTime'), time);
    gl.uniform1f(U('uTide'), tide);
    ['uHaze', 'uSky', 'uDeep', 'uFace', 'uFoam', 'uSand'].forEach((n, i) => gl.uniform3f(U(n), look[i * 3], look[i * 3 + 1], look[i * 3 + 2]));
    gl.uniform4f(U('uGlint'), look[18], look[19], look[20], look[21]);
    gl.uniform1f(U('uWave'), look[22]);
    gl.uniform3f(U('uFall'), look[23], look[24], look[25]);
    gl.uniform1f(U('uSlant'), look[26]);
    gl.uniform1f(U('uMoonlit'), look[27]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const tick = (now: number) => {
    raf = 0;
    if (!visible || lost || still.matches) return;
    raf = requestAnimationFrame(tick);
    if (last && now - lastDraw < FRAME - 4) return;
    const gap = last ? now - last : FRAME;
    const dt = Math.min(0.1, gap / 1000);
    last = lastDraw = now;
    slow.push(gap);
    if (slow.length >= 20) {
      const mid = [...slow].sort((a, b) => a - b)[10];
      if (mid > 48 && quality > 0.45) { quality *= 0.8; layout(); }
      slow.length = 0;
    }
    time = (time + dt) % 3600;
    tide = (tide + dt * BREAKERS) % 5020; // a whole number of rounds of the shader's 251 wave shapes
    if (look !== target) {
      const k = 1 - Math.exp(-dt / 0.6);
      const next = look.map((x, i) => x + (target[i] - x) * k);
      look = next.every((x, i) => Math.abs(x - target[i]) < 0.002) ? target : next;
    }
    draw();
  };
  const kick = () => { last = 0; slow.length = 0; if (!raf && visible && !lost && !still.matches) raf = requestAnimationFrame(tick); };
  const refresh = () => { layout(); draw(); };

  refresh();
  document.documentElement.classList.add('coast-on');
  refresh(); // the class can change the footer's height
  const ro = new ResizeObserver(refresh);
  for (const el of [root, footer, landing]) ro.observe(el);
  journey?.addEventListener('journey-slide', refresh);
  addEventListener('gl:sky', () => {
    const next = lookOf(currentSky());
    if (next.every((x, i) => x === target[i])) return;
    target = next;
    if (still.matches) { look = target; draw(); }
  });
  still.addEventListener('change', kick);
  new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible) { draw(); kick(); } }).observe(canvas);
  canvas.addEventListener('webglcontextlost', () => { lost = true; document.documentElement.classList.remove('coast-on'); });
}

function program(gl: WebGL2RenderingContext): WebGLProgram | null {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('coast:', gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('coast:', gl.getProgramInfoLog(p)); return null; }
  return p;
}
