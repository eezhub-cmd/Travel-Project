/**
 * The home page's space scene: a close-up of the Earth with the Moon and the Sun moving around it
 * as the visitor scrolls (driven by scripts/journey.ts). Drawn live with WebGL2 by one shader
 * (space-shader.ts), so it stays sharp at every screen size and pixel density.
 *
 * Keeping it fast:
 * - it draws when the scroll position changes, easing towards it, and otherwise about 30 times a
 *   second for the Earth's slow spin; never while off screen or in a background tab;
 * - the drawing size follows the screen (pixel density capped at 2, about 8.3 million pixels at
 *   most) and steps down by itself if a device cannot keep up;
 * - textures load after the page has finished loading: a light 2K set first (about 0.8 MB), then
 *   sharper maps only if the screen can show the difference and the device has the memory.
 *
 * Maps (public/space/v1/, made by tools/make-space-assets.py): Earth day, night lights and clouds
 * from Solar System Scope (CC BY 4.0, based on NASA data); Moon from NASA's Scientific
 * Visualization Studio (public domain).
 */
import { VERTEX, FRAGMENT } from './space-shader';

type V3 = [number, number, number];
type Keys = Array<[t: number, value: number]>;

const DEG = Math.PI / 180;
const ASSETS = '/space/v1/';
/** Focal length: 22° across the shorter side, a long lens that flattens the close-up. */
const F = 1 / Math.tan(11 * DEG);
const MAX_DPR = 2;
const MAX_PIXELS = 3840 * 2160;
const MOON_R = 0.273;   // Moon radius, Earth radii
const MOON_ORBIT = 2.3; // shortened from the real 60 Earth radii, so both fit in the picture
/** The Earth keeps turning, west to east, even while nobody scrolls: degrees per second (a turn in 4 minutes). */
const SPIN_RATE = 1.5;
/** While only the spin moves the picture, draw at most this often (ms): it moves too slowly to need more. */
const IDLE_FRAME = 33;

// ---------- the story, as keyframes over the scroll (0 = top, 1 = end of the last chapter) ----------
// Earth position: x and y as a share of half the screen width and height; r as a share of half
// the shorter side. One set for wide screens and one for tall ones, blended in between.
const WIDE = {
  x: [[0, 0.3], [0.33, 0.36], [0.66, 0.44], [1, 0.42]] as Keys,
  y: [[0, -1.75], [0.33, -0.78], [0.66, -0.06], [1, 0]] as Keys,
  r: [[0, 1.6], [0.33, 0.86], [0.66, 0.52], [1, 0.42]] as Keys,
};
const TALL = {
  x: [[0, 0.06], [0.33, 0.06], [0.66, 0], [1, 0]] as Keys,
  y: [[0, -0.88], [0.33, -0.45], [0.66, -0.08], [1, 0]] as Keys,
  r: [[0, 1.5], [0.33, 1.02], [0.66, 0.8], [1, 0.72]] as Keys,
};
// Earth's turn: the point facing the camera moves from the Mediterranean night towards Arabia.
const LON: Keys = [[0, 28], [0.33, 34], [0.66, 40], [1, 46]];
const LAT: Keys = [[0, -14], [0.33, -2], [0.66, 12], [1, 20]];
const ROLL: Keys = [[0, -8], [1, -18]];
// The Sun: first just behind the edge of the Earth (sunrise), measured in Earth's apparent radius,
// then swinging round to light the face of the Earth, measured in degrees from straight behind it.
const SUN_EDGE: Keys = [[0, 0.993], [0.14, 1.1], [0.3, 2.2]];
const SUN_ANGLE: Keys = [[0.28, 20], [0.45, 62], [0.6, 100], [0.8, 118], [1, 128]];
const SUN_AROUND: Keys = [[0, 0], [0.2, -10], [0.4, -70], [0.6, -90], [1, -60]];
// The Moon: comes out from behind the Earth on the right, crosses in front of it, ends on the left.
const MOON_PSI: Keys = [[0, 215], [0.3, 400], [0.5, 450], [0.72, 500], [1, 525]];
const EXPOSURE: Keys = [[0, 1.15], [0.35, 1], [1, 1]];

/** Smooth curve through keyframes (Hermite, with Catmull-Rom tangents; flat at both ends). */
function track(keys: Keys, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  const n = keys.length - 1;
  if (t >= keys[n][0]) return keys[n][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const [t0, p0] = keys[i], [t1, p1] = keys[i + 1];
  const h = t1 - t0, s = (t - t0) / h;
  const slope = (j: number) => (j <= 0 || j >= n ? 0 : (keys[j + 1][1] - keys[j - 1][1]) / (keys[j + 1][0] - keys[j - 1][0]));
  const m0 = slope(i) * h, m1 = slope(i + 1) * h;
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
}
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (...v: V3[]): V3 => v.reduce((s, x) => [s[0] + x[0], s[1] + x[1], s[2] + x[2]], [0, 0, 0] as V3);
const norm = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const angle = (a: V3, b: V3) => Math.acos(Math.min(1, Math.max(-1, dot(norm(a), norm(b)))));

/** A body's surface point (longitude/latitude, degrees) in its own frame: y north, x at 0°, 90°E at -z. */
const surface = (lon: number, lat: number): V3 => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.sin(lat * DEG), -Math.cos(lat * DEG) * Math.sin(lon * DEG)];

/**
 * Rotation (view → body frame, column-major for GLSL) that turns the body so the point lon/lat
 * faces `toward` (a view-space direction from the body's centre), north up, rolled by `roll`.
 */
function facing(toward: V3, lon: number, lat: number, roll: number): Float32Array {
  const back = norm(toward);
  let right = norm(cross([0, 1, 0], back));
  let up = cross(back, right);
  const c = Math.cos(roll * DEG), s = Math.sin(roll * DEG);
  [right, up] = [add(scale(right, c), scale(up, s)), add(scale(up, c), scale(right, -s))];
  const n = surface(lon, lat);
  const east: V3 = [-Math.sin(lon * DEG), 0, -Math.cos(lon * DEG)];
  const north = norm(cross(n, east));
  const m = new Float32Array(9);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) m[j * 3 + i] = east[i] * right[j] + north[i] * up[j] + n[i] * back[j];
  return m;
}

function rotY(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 1, 0, s, 0, c]);
}

interface Frame {
  earth: V3; earthRot: Float32Array; cloudShift: number;
  sun: V3; sunVis: number; sunScreen: V3;
  moon: V3; moonRot: Float32Array;
  starRot: Float32Array; exposure: number;
}

/** Everything the shader needs for scroll position t on a screen of aspect ratio w/h. */
function frameAt(t: number, aspect: number, spin = 0): Frame {
  const halfW = Math.max(aspect, 1), halfH = Math.max(1 / aspect, 1);
  const wide = smooth(0.8, 1.25, aspect);
  const mix = (a: Keys, b: Keys) => track(b, t) + (track(a, t) - track(b, t)) * wide;
  const x = mix(WIDE.x, TALL.x) * halfW, y = mix(WIDE.y, TALL.y) * halfH, r = mix(WIDE.r, TALL.r);

  const dirC = norm([x, y, -F]);
  const alpha = Math.atan(r / F);          // Earth's apparent radius, radians
  const earth = scale(dirC, 1 / Math.sin(alpha));
  const toCam = scale(dirC, -1);
  const earthRot = facing(toCam, track(LON, t) - spin, track(LAT, t), track(ROLL, t));

  // the Sun, around the line from the camera through the Earth's centre
  const phi = track(SUN_EDGE, Math.min(t, 0.3)) * alpha + (track(SUN_ANGLE, t) * DEG - track(SUN_EDGE, Math.min(t, 0.3)) * alpha) * smooth(0.28, 0.45, t);
  const rightT = norm(cross(dirC, [0, 1, 0]));
  const upT = cross(rightT, dirC);
  const beta = track(SUN_AROUND, t) * DEG;
  const side = add(scale(upT, Math.cos(beta)), scale(rightT, Math.sin(beta)));
  const sun = norm(add(scale(dirC, Math.cos(phi)), scale(side, Math.sin(phi))));

  // the Moon, on a slightly tilted orbit; its near side always faces the Earth
  const psi = track(MOON_PSI, t) * DEG;
  const across: V3 = norm(cross([0, 1, 0], toCam));
  const tilt = 12 * DEG;
  const out = norm(add(scale(toCam, Math.cos(tilt)), scale(cross(toCam, across), Math.sin(tilt))));
  const moon = add(earth, scale(across, MOON_ORBIT * Math.cos(psi)), scale(out, MOON_ORBIT * Math.sin(psi)));
  const toEarth = add(earth, scale(moon, -1));
  const moonRot = facing(toEarth, 0, 0, 0);

  // how much of the Sun's disc shows past the Earth (with its atmosphere) and the Moon
  const R_SUN = 0.0095;
  let sunVis = smooth(alpha * 1.004 - R_SUN, alpha * 1.004 + R_SUN, phi);
  const moonAlpha = Math.asin(Math.min(1, MOON_R / Math.hypot(...moon)));
  sunVis *= smooth(moonAlpha - R_SUN, moonAlpha + R_SUN, angle(sun, moon));
  // where the Sun is on screen, for the lens ghosts
  let sunScreen: V3 = [0, 0, 0];
  if (sun[2] < 0) {
    const px = (sun[0] / -sun[2]) * F, py = (sun[1] / -sun[2]) * F;
    const off = Math.max(Math.abs(px) - halfW, Math.abs(py) - halfH);
    sunScreen = [px, py, 1 - smooth(-0.1, 0.4, off)];
  }

  return {
    earth, earthRot, cloudShift: -0.012 * t - spin * 0.00004, sun, sunVis, sunScreen, moon, moonRot,
    starRot: rotY(t * 14 * DEG), exposure: track(EXPOSURE, t),
  };
}

// ---------- textures ----------
type MapName = 'day' | 'night' | 'clouds' | 'moon';
/** Sizes available for each map, in thousands of pixels across (see tools/make-space-assets.py). */
const SIZES: Record<MapName, number[]> = { day: [2, 4, 8], night: [2, 4], clouds: [2, 4], moon: [1, 2] };
const FILE: Record<MapName, string> = { day: 'earth-day', night: 'earth-night', clouds: 'earth-clouds', moon: 'moon' };

export interface SpaceOptions {
  /** Called once, when the first frame is on the canvas. */
  onReady?: () => void;
  /** Load the sharpest maps the device can hold, whatever the screen (used to make the still images). */
  best?: boolean;
}

export interface SpaceScene {
  /** Scroll position through the story, 0..1. The picture eases towards it. */
  setProgress(t: number, immediate?: boolean): void;
  setVisible(visible: boolean): void;
  /** Resolves when the sharpest maps chosen for this screen are in use. */
  sharp: Promise<void>;
}

export function createSpaceScene(canvas: HTMLCanvasElement, opts: SpaceOptions = {}): SpaceScene | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.best });
  if (!gl) return null;
  const prog = program(gl);
  if (!prog) return null;
  gl.useProgram(prog);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const u = (name: string) => gl.getUniformLocation(prog, name);
  const U = {
    res: u('uRes'), halfMin: u('uHalfMin'), f: u('uF'), earth: u('uEarth'), earthRot: u('uEarthRot'), cloudShift: u('uCloudShift'),
    sun: u('uSun'), sunVis: u('uSunVis'), sunScreen: u('uSunScreen'), moon: u('uMoon'), moonRot: u('uMoonRot'), moonR: u('uMoonR'),
    starRot: u('uStarRot'), exposure: u('uExposure'),
  };
  const units: Record<MapName, number> = { day: 0, night: 1, clouds: 2, moon: 3 };
  gl.uniform1i(u('uDay'), 0); gl.uniform1i(u('uNight'), 1); gl.uniform1i(u('uClouds'), 2); gl.uniform1i(u('uMoonTex'), 3);
  gl.uniform1f(U.f, F); gl.uniform1f(U.moonR, MOON_R);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const maxAniso = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) : 0;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

  const loaded: Partial<Record<MapName, number>> = {};
  const upload = (name: MapName, img: ImageBitmap, k: number) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + units[name]);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const colour = name === 'day' || name === 'moon';
    if (colour) gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    img.close();
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    loaded[name] = k;
  };
  const fetchMap = async (name: MapName, k: number) => {
    const res = await fetch(`${ASSETS}${FILE[name]}-${k}k.webp`);
    if (!res.ok) throw new Error(`${res.status}`);
    return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };

  // ---------- drawing ----------
  let target = 0, shown = 0, visible = true, ready = false, raf = 0, last = 0, lastDraw = 0;
  let spin = 0;                          // degrees the Earth has turned since the scene started
  const spinning = !opts.best;           // the stills show the opening exactly
  let quality = 1;                       // steps down if frames take too long
  const slow: number[] = [];
  let aspect = 1;

  const size = () => {
    const r = canvas.getBoundingClientRect();
    let dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
    const px = r.width * r.height * dpr * dpr;
    if (px > MAX_PIXELS) dpr *= Math.sqrt(MAX_PIXELS / px);
    dpr *= quality;
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    aspect = r.width / Math.max(1, r.height);
  };

  const draw = () => {
    const w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    const fr = frameAt(shown, aspect, spin);
    gl.uniform2f(U.res, w, h);
    gl.uniform1f(U.halfMin, Math.min(w, h) / 2);
    gl.uniform3fv(U.earth, fr.earth);
    gl.uniformMatrix3fv(U.earthRot, false, fr.earthRot);
    gl.uniform1f(U.cloudShift, fr.cloudShift);
    gl.uniform3fv(U.sun, fr.sun);
    gl.uniform1f(U.sunVis, fr.sunVis);
    gl.uniform3fv(U.sunScreen, fr.sunScreen);
    gl.uniform3fv(U.moon, fr.moon);
    gl.uniformMatrix3fv(U.moonRot, false, fr.moonRot);
    gl.uniformMatrix3fv(U.starRot, false, fr.starRot);
    gl.uniform1f(U.exposure, fr.exposure);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const tick = (now: number) => {
    raf = 0;
    if (!ready || !visible) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    const moving = shown !== target;
    // watch how long frames take while scrolling; draw fewer pixels if the device falls behind
    if (last && moving) {
      slow.push(now - last);
      if (slow.length >= 12) {
        const sorted = [...slow].sort((a, b) => a - b);
        if (sorted[6] > 24 && quality > 0.55) { quality *= 0.85; size(); }
        slow.length = 0;
      }
    }
    last = now;
    if (spinning) spin += SPIN_RATE * dt;
    if (moving) {
      const gap = target - shown;
      shown = Math.abs(gap) < 1e-4 ? target : shown + gap * (1 - Math.exp(-dt / 0.12));
    }
    // only the slow spin is moving: about 30 frames a second is plenty
    if (moving || now - lastDraw >= IDLE_FRAME) { draw(); lastDraw = now; }
    if (spinning || shown !== target) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  const kick = () => { if (!raf && ready && visible) raf = requestAnimationFrame(tick); };

  new ResizeObserver(() => { size(); if (ready) draw(); }).observe(canvas);
  size();

  // ---------- loading ----------
  /** The sharpest map worth loading: about one map pixel per screen pixel where the Earth is largest. */
  const wanted = (name: MapName): number => {
    const sizes = SIZES[name].filter((k) => k * 1024 <= maxTex);
    if (opts.best) return sizes[sizes.length - 1];
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
    if (conn?.effectiveType && /(^|-)2g|3g/.test(conn.effectiveType)) return sizes[0];
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    const r = canvas.getBoundingClientRect();
    const halfMin = (Math.min(r.width, r.height) / 2) * Math.min(devicePixelRatio || 1, MAX_DPR);
    const earthPx = halfMin * 1.6;
    // circumference in screen pixels; the clouds and night lights are soft, so they need less
    const need = 2 * Math.PI * earthPx * (name === 'moon' ? 0.28 : name === 'day' ? 1 : 0.6);
    let pick = sizes[0];
    for (const k of sizes) if (k * 1024 <= need * 1.6) pick = k;
    if (pick >= 8 && memory < 8) pick = 4;
    return pick;
  };

  const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 100));
  const first: MapName[] = ['day', 'night', 'clouds', 'moon'];
  const sharp = (async () => {
    const base = await Promise.all(first.map((n) => fetchMap(n, opts.best ? wanted(n) : SIZES[n][0])));
    base.forEach((img, i) => upload(first[i], img, opts.best ? wanted(first[i]) : SIZES[first[i]][0]));
    ready = true;
    shown = target;
    draw();
    opts.onReady?.();
    kick(); // start the spin
    // then the sharper maps, one at a time, swapped in while the browser is idle
    for (const n of first) {
      const k = wanted(n);
      if ((loaded[n] ?? 0) >= k) continue;
      try {
        const img = await fetchMap(n, k);
        await new Promise<void>((done) => idle(() => { upload(n, img, k); if (visible) draw(); done(); }));
      } catch { /* keep the lighter map */ }
    }
  })();
  sharp.catch(() => { /* no maps: the still image stays */ });

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ready = false; canvas.dispatchEvent(new CustomEvent('space-lost', { bubbles: true })); });

  return {
    setProgress(t, immediate) {
      target = Math.min(1, Math.max(0, t));
      if (immediate || !ready) { shown = target; if (ready) draw(); return; }
      kick();
    },
    setVisible(v) { visible = v; last = 0; if (v) { if (ready) draw(); kick(); } },
    sharp: sharp.then(() => undefined, () => undefined),
  };
}

function program(gl: WebGL2RenderingContext): WebGLProgram | null {
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('space scene:', gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const vs = shader(gl.VERTEX_SHADER, VERTEX), fs = shader(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vs || !fs) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, vs); gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('space scene:', gl.getProgramInfoLog(p)); return null; }
  return p;
}
