/**
 * Shader for the sea at the foot of the home page (coast.ts): haze down to a horizon, breakers rolling
 * in, foam washing over wet sand, and dry sand under the footer. One full-screen triangle.
 *
 * Perspective: v is the distance below the horizon, 1 at the shoreline; a point that far down lies
 * z = 1 / v away on flat ground, and u * z to the side. The breakers are fronts at a distance that
 * shrinks with time, drawn far to near, each standing up from the water with a face, a crest and foam.
 * Colours come ready for the screen (sRGB) from coast.ts, which mixes them for the Sun and the weather.
 */
export const VERTEX = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uSize;       // picture size, CSS pixels
uniform float uPx;        // drawing-buffer pixels per CSS pixel
uniform float uFade;      // the haze fades in over this many pixels from the top
uniform float uHorizon;   // the horizon, pixels from the top
uniform float uSea;       // pixels from the horizon to the shoreline
uniform float uFoot;      // where the footer starts, pixels from the top
uniform float uTime;      // seconds
uniform float uTide;      // breakers that have come in (their spacing is 1)
uniform float uWave;      // breaker height, 1 in a breeze
uniform vec3 uFall;       // rain, snow, fog
uniform float uSlant;     // how much the wind leans the rain
uniform vec4 uGlint;      // sunlight or moonlight on the water: colour, strength
uniform float uMoonlit;   // 1 when that light is the Moon's
uniform vec3 uHaze, uSky, uDeep, uFace, uSand, uFoam;
out vec4 outColor;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 x) { return noise(x) * 0.55 + noise(x * 2.1 + 5.2) * 0.29 + noise(x * 4.3 + 9.7) * 0.16; }

// a net of foam, as it lies on the water behind a wave: thin threads that close up as cover grows
float lace(vec2 p, float cover) {
  vec2 warp = vec2(noise(p * 0.8 + 3.1), noise(p * 0.8 + 8.4)) * 1.4;
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8); // turned against each other, so the noise's grid does not show
  float a = 1.0 - abs(2.0 * noise(turn * p * 2.1 + warp) - 1.0);
  float b = 1.0 - abs(2.0 * noise(p * turn * 5.2 + warp * 1.9) - 1.0);
  float c = noise(p * 11.0 + warp);
  float k = a * 0.5 + b * 0.36 + c * 0.16;
  return smoothstep(1.02 - cover * 0.75, 1.2 - cover * 0.6, k + 0.12) * smoothstep(0.0, 0.15, cover);
}

float rain(vec2 p, float scale, float speed, float seed) {
  p.x += p.y * uSlant;
  vec2 g = vec2(p.x * scale, p.y * scale * 0.11);
  float column = floor(g.x);
  g.y += uTime * speed + hash12(vec2(column, seed)) * 17.0;
  float h = hash12(vec2(column, floor(g.y)) + seed);
  vec2 f = fract(g);
  float line = smoothstep(0.05, 0.0, abs(f.x - 0.2 - 0.6 * hash12(vec2(floor(g.y), column + seed))));
  return line * smoothstep(0.0, 0.45, f.y) * smoothstep(0.62, 0.5, f.y) * step(h, 0.25 + 0.6 * uFall.x);
}
float snow(vec2 p, float scale, float speed, float seed) {
  p.x += p.y * uSlant;
  vec2 g = p * scale + vec2(sin(uTime * 0.7 + p.y * 3.0 + seed) * 0.25, uTime * speed);
  vec2 cell = floor(g);
  float size = 0.06 + 0.1 * hash12(cell + seed * 1.7);
  return smoothstep(size, size * 0.3, length(fract(g) - 0.25 - 0.5 * hash22(cell + seed))) * step(hash12(cell + seed * 2.3), 0.3 + 0.6 * uFall.y);
}

const float GAP = 0.9;     // distance between two breakers
const int FRONTS = 6;

// how far up the sand the wash of the wave that broke f ago has run
float wash(float f) { return smoothstep(0.0, 0.3, f) * (1.0 - smoothstep(0.34, 1.0, f)); }

vec3 water(float u, float v, float px) {
  float z = 1.0 / max(v, 0.004);
  float x = u * z;
  // ripples: finer ones only near by, where a pixel is smaller than they are
  float dz = z * z * px;
  float r = 0.0;
  r += (noise(vec2(x * 1.1, z * 2.6 + uTime * 0.5)) - 0.5) * (1.0 - smoothstep(0.1, 0.4, dz * 2.6)) * 0.7;
  r += (noise(vec2(x * 3.6 + uTime * 0.15, z * 8.0 + uTime * 1.1)) - 0.5) * (1.0 - smoothstep(0.1, 0.4, dz * 8.0)) * 0.7;
  r += (noise(vec2(x * 10.0 - uTime * 0.3, z * 24.0 + uTime * 2.0)) - 0.5) * (1.0 - smoothstep(0.1, 0.4, dz * 24.0)) * 0.6;
  // far out: streaks of wind on the water
  float far = 1.0 - smoothstep(0.1, 0.45, v);
  float depth = sqrt(v);
  r += (noise(vec2(u * 17.0 + depth * 9.0 + uTime * 0.2, depth * 74.0 + u * 3.0 + uTime * 0.7)) - 0.5) * far * 0.45;
  r += (noise(vec2(u * 43.0 - depth * 21.0 - uTime * 0.3, depth * 131.0 - u * 5.0 + uTime * 0.9)) - 0.5) * far * 0.45;

  vec3 col = mix(uDeep, uFace, smoothstep(0.35, 1.0, v) * 0.4);
  col = mix(col, uSky, clamp(0.26 + r * 0.6, 0.0, 0.85));
  // shallow water over sand
  col = mix(col, mix(uSand * 0.72, uSky, 0.35), smoothstep(0.6, 1.02, v) * 0.55);
  // white horses out at sea when it blows
  float horses = smoothstep(1.05, 1.5, uWave) * smoothstep(0.80, 0.9, noise(vec2(u * 22.0, sqrt(v) * 60.0 + uTime * 0.35))) * smoothstep(0.03, 0.12, v) * far;
  col = mix(col, uFoam, horses * 0.7);
  // a broken path of sparkles under the Sun, ahead and to the left, or under the Moon, to the right
  float path = exp(-pow((u + min(0.5, uSize.x * 0.22 / uSea) * (1.0 - 2.0 * uMoonlit)) / (0.1 + 0.45 * v), 2.0));
  col += uGlint.rgb * uGlint.a * path * (smoothstep(0.08, 0.5, r) * 1.1 + 0.12);

  vec2 ground = vec2(x, z);
  float foam = v < 0.42 ? 0.0 : lace(ground * vec2(2.6, 4.2) + vec2(0.0, uTime * 0.22), smoothstep(0.42, 1.0, v) * 0.55) * 0.8;
  col = mix(col, uFoam, foam);

  float f = fract(uTide), n = floor(uTide);
  for (int i = FRONTS - 1; i >= 0; i--) {
    float id = mod(n + float(i), 251.0);          // this front keeps its shape as it comes nearer
    float near = GAP * (float(i) + 1.0 - f);      // distance from the shoreline
    float zi = 1.0 + near;
    // nothing of this front can reach here: neither its crest, its foot, nor the foam behind it
    float tall = 0.32 * uWave;
    if (v > 1.0 / max(zi - 0.4 - tall, 0.5) || (z > zi + 1.25 && v < (1.0 - tall) / (zi + 0.4))) continue;
    float xw = u * zi;
    float zc = zi + (noise(vec2(xw * 0.7 + id * 13.1, id)) - 0.5) * 0.8 * smoothstep(0.0, 1.2, near);
    float hump = smoothstep(0.25, 0.72, noise(vec2(xw * 0.95 + id * 5.3, id * 1.7)));
    float grow = smoothstep(5.4, 1.2, near) * mix(0.1, 1.0, smoothstep(0.0, 1.1, near));
    float h = uWave * 0.19 * grow * (0.3 + 0.7 * hump);
    // breaking: first where the wave is highest, all along it near the shore
    float brk = smoothstep(0.3, 0.75, hump * 0.5 + noise(vec2(xw * 1.3 + id * 9.0, id)) * 0.35 + (1.0 - smoothstep(0.3, 2.6, near)) * 0.75 - 0.2 + (uWave - 1.0) * 0.25);
    float jag = (fbm(vec2(xw * 11.0, uTime * 1.3 + id)) - 0.42) * brk * h * 0.75 / max(1.0, uWave);
    float vt = (1.0 - h - jag) / zc, vb = 1.0 / (zc - h * (0.85 + 0.8 * fbm(vec2(xw * 6.0 + id, uTime * 0.6))));

    // foam left lying behind the wave
    float behind = z - zc;
    float trail = brk * smoothstep(0.0, 0.04, behind) * (1.0 - smoothstep(0.05, 0.85, behind));
    if (trail > 0.01) col = mix(col, uFoam * mix(0.86, 1.0, uFoam.g), lace(vec2(xw * 3.2 + id * 3.0, z * 5.0), trail * 0.78) * 0.85);

    if (v > vt - px * 2.0 && v < vb && vb > vt) {
      float s = clamp((v - vt) / (vb - vt), 0.0, 1.0);       // 0 at the crest, 1 at the foot
      float edge = smoothstep(vt - px, vt + px, v) * (1.0 - smoothstep(0.72, 1.0, s) * (1.0 - brk * 0.4));
      float streak = noise(vec2(xw * 12.0 + s * 2.0, s * 2.2 - uTime * 1.2));
      // light shines through the thin top of the wave
      vec3 c = mix(uFace * 1.12, uDeep * 0.92, smoothstep(0.05, 0.8, s)) * (0.86 + 0.28 * streak);
      c = mix(c, uSky, 0.18 * smoothstep(0.5, 0.0, s) + 0.12 * streak);
      float tumble = fbm(vec2(xw * 10.0, s * 3.2 - uTime * 1.7));
      float spill = brk * smoothstep(0.0, 0.3, brk * 1.25 - s + (tumble - 0.5) * 1.3);
      c = mix(c, uFoam * (0.7 + 0.42 * tumble) * mix(1.0, 0.86, s), clamp(spill, 0.0, 1.0));
      c = mix(c, uFoam, (1.0 - brk) * exp(-s * 14.0) * 0.45 * hump);
      col = mix(col, c, edge * smoothstep(0.0, 0.012, h));
    }
  }
  return col;
}

void main() {
  float y = uSize.y - gl_FragCoord.y / uPx;
  float v = (y - uHorizon) / uSea, u = (gl_FragCoord.x / uPx - uSize.x * 0.5) / uSea;
  float px = 1.0 / (uSea * uPx);
  float alpha = smoothstep(0.0, uFade, y);
  vec3 col;

  if (v < 0.0) {
    col = uHaze;
  } else {
    // the shoreline: two washes, half a wave apart, each with its own reach along the beach
    float bay = (noise(vec2(u * 1.4, 4.0)) - 0.5) * 0.05;
    float f1 = fract(uTide), f2 = fract(uTide + 0.5);
    float n1 = mod(floor(uTide), 251.0), n2 = mod(floor(uTide + 0.5), 251.0);
    float reach = min(1.0, 0.75 + 0.25 * uWave);
    float run = max(wash(f1) * (0.3 + 0.8 * noise(vec2(u * 1.7 + n1 * 3.7, n1))), 0.7 * wash(f2) * (0.3 + 0.8 * noise(vec2(u * 2.1 + n2 * 5.1, n2 + 40.0)))) * reach;
    float ragged = (noise(vec2(u * 26.0, n1)) - 0.5) * 0.008;
    float shore = 1.0 + bay + 0.14 * run + ragged;

    // sand: dry, and darker and shining where the water has just been
    float grain = hash12(floor(gl_FragCoord.xy / uPx * 1.4)) - 0.5;
    vec3 dry = uSand * (1.0 + grain * 0.07 + (fbm(vec2(u * 3.0, v * 9.0)) - 0.5) * 0.12);
    float wetEdge = 1.165 + bay + (noise(vec2(u * 2.3, 9.0)) - 0.5) * 0.03;
    float wet = 1.0 - smoothstep(wetEdge - 0.035, wetEdge + 0.012, v);
    vec3 sand = mix(dry, mix(uSand * 0.66, uSky, 0.22 + 0.2 * (1.0 - smoothstep(shore, shore + 0.08, v))), wet);
    // a line of dried foam left by an earlier wave, and a few pebbles
    float old = abs(v - wetEdge - 0.012 - 0.02 * noise(vec2(u * 4.0, 2.0)));
    sand = mix(sand, uFoam, (1.0 - smoothstep(0.001, 0.007, old)) * smoothstep(0.35, 0.6, fbm(vec2(u * 42.0, v * 60.0))) * smoothstep(0.35, 0.6, noise(vec2(u * 3.0, 7.0))) * 0.6);
    vec2 g = vec2(u, v * 1.6) * 24.0, cell = floor(g);
    if (hash12(cell + 3.0) < 0.05 && y < uFoot) {
      vec2 o = (fract(g) - 0.3 - 0.4 * hash22(cell)) * vec2(1.0, 1.35);
      float size = 0.05 + 0.1 * hash12(cell + 8.0);
      sand *= 1.0 - 0.3 * smoothstep(size * 1.7, size * 0.6, length(o - vec2(0.02, 0.05)));
      sand = mix(sand, mix(uSand * 0.4, uSky * 0.8, hash12(cell + 5.0) * 0.6) * (1.1 - o.y * 3.0), smoothstep(size, size * 0.75, length(o)));
    }

    if (v < shore) {
      col = v < 1.12 ? water(u, v, px) : sand;
      // the last thin sheet of water lets the sand through
      float sheet = smoothstep(0.88, 1.03, v);
      if (sheet > 0.0) {
        vec3 thin = mix(sand, uSky, 0.24);
        thin = mix(thin, uFoam, lace(vec2(u * 7.0 + n1, v * 26.0 - run * 3.0), 0.55) * 0.75);
        col = mix(col, thin, sheet);
      }
      float rim = (shore - v) / 0.022;
      col = mix(col, uFoam, (1.0 - smoothstep(0.35, 1.0, rim + (fbm(vec2(u * 60.0, v * 90.0)) - 0.5) * 0.9)) * 0.92);
    } else {
      col = sand * (1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.008, v - shore)));
    }
    // the far sea melts into the haze; fog brings that closer
    float z = 1.0 / max(v, 0.004);
    float mist = 0.4 * (1.0 - smoothstep(0.0, 0.035, v)) + uFall.z * (1.0 - exp(-z * 0.45)) * (1.0 - smoothstep(0.95, 1.15, v));
    col = mix(col, uHaze, clamp(mist, 0.0, 0.96));
  }

  // rain and snow in front, gone by the footer's text
  float air = 1.0 - smoothstep(uFoot - 60.0, uFoot, y);
  vec2 p = vec2(gl_FragCoord.x / uPx - uSize.x * 0.5, -y) / 380.0;
  if (uFall.x > 0.0) col += uFoam * (rain(p, 16.0, 4.5, 3.0) * 0.24 + rain(p, 30.0, 6.0, 11.0) * 0.14) * min(1.0, uFall.x * 2.5) * air;
  if (uFall.y > 0.0) col = mix(col, uFoam, min(1.0, snow(p, 5.0, 0.55, 2.0) + snow(p, 9.0, 0.75, 5.0) * 0.8 + snow(p, 16.0, 0.95, 9.0) * 0.55) * 0.85 * min(1.0, uFall.y * 2.5) * air);

  col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}`;
