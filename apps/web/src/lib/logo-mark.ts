/**
 * Animated GraceLink emblem: the globe turns west to east and the plane flies
 * round it on the swoosh's orbit, passing in front of the globe and then behind it.
 *
 * It is plain SVG, shared by the site (Astro) and the admin panel (Preact):
 * - the land is a seamless 360° strip (brand/earth-*.webp) slid inside a circular
 *   clip with a CSS transform, so the spin runs on the compositor;
 * - the plane follows the orbit with SVG animateMotion, its trail streaming out behind it
 *   (dashed strokes on the same path, on the same clock). One copy of both is drawn
 *   behind the globe (clipped to outside the disc) and one in front (clipped to the
 *   near half of the orbit), so it disappears behind the globe and comes back.
 * Visitors who prefer reduced motion get the still logo (see pauseLogoMarks).
 * Map data: Natural Earth (public domain), via the world-atlas package.
 */

export type LogoVariant = 'gold' | 'blue';

// Geometry, in viewBox units (196 x 128).
const CX = 98, CY = 64, R = 60;
const ORX = 87, ORY = 25, TILT = -22; // orbit ellipse, rising to the right like the logo's swoosh
const STRIP_W = 288, STRIP_H = 2 * R; // land strip: 360° of longitude; the disc shows 150°
const START_LON = -15; // Atlantic in the middle, as in the logo
const PLANE_W = 32, PLANE_H = 25.3;

const rad = (TILT * Math.PI) / 180;
const u = [Math.cos(rad), Math.sin(rad)]; // along the orbit's long axis (to the upper right)
const v = [-Math.sin(rad), Math.cos(rad)]; // towards the viewer's side of the orbit
const pt = (a: number, b: number) => `${(CX + a * u[0] + b * v[0]).toFixed(2)} ${(CY + a * u[1] + b * v[1]).toFixed(2)}`;
const LEFT = pt(-ORX, 0), RIGHT = pt(ORX, 0);
const arc = (ry: number, sweep: 0 | 1, to: string) => `A${ORX} ${ry} ${TILT} 0 ${sweep} ${to}`;

// Starts at the right end (the plane's place in the logo), goes behind the globe, then round the front.
const ORBIT = `M${RIGHT} ${arc(ORY, 0, LEFT)} ${arc(ORY, 0, RIGHT)}`;
// The trail (the logo's swoosh) streams out behind the plane: stacked strokes along the orbit,
// each ending at the plane. The short ones are thick and the long ones thin, so the trail tapers;
// their translucency adds up, so it is solid at the plane and fades towards its end.
// Lengths are in pathLength units (the orbit = 1000); the plane and the trail share one clock.
const DUR = '16s';
const TRAIL_LAYERS = 12, TRAIL_LEN = 630, TRAIL_WIDTH = 7.2; // longest layer, thickest layer
const TRAIL: Array<[length: number, width: number]> = Array.from({ length: TRAIL_LAYERS }, (_, i) => [
  Math.round(TRAIL_LEN * (1 - i / TRAIL_LAYERS)), +(TRAIL_WIDTH * ((i + 1) / TRAIL_LAYERS)).toFixed(2),
]);
const trail = () => TRAIL.map(([len, w]) => `<path d="${ORBIT}" pathLength="1000" fill="none" stroke="url(#ID-sw)" stroke-width="${w}" stroke-opacity=".45" stroke-dasharray="${len} ${1000 - len}" stroke-dashoffset="${len}">`
  + `<animate attributeName="stroke-dashoffset" values="${len};${len - 1000}" dur="${DUR}" repeatCount="indefinite"/></path>`).join('');
// Everything on the viewer's side of the orbit's long axis.
const NEAR_SIDE = `M${pt(-400, 0)} L${pt(400, 0)} L${pt(400, 400)} L${pt(-400, 400)}Z`;
const OUTSIDE_GLOBE = `M-40 -40H236V168H-40Z M${CX - R} ${CY}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`;

const stripX = CX - ((START_LON + 180) / 360) * STRIP_W;

const PALETTE = {
  gold: {
    land: '/brand/earth-gold.webp', plane: '/brand/plane-gold.webp',
    ocean: '<circle cx="98" cy="64" r="60" fill="#0a1028" fill-opacity=".45"/>',
    rim: '<circle cx="98" cy="64" r="59.2" fill="none" stroke="url(#ID-rim)" stroke-width="1.6"/>',
    defs: `<linearGradient id="ID-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7dc8c"/><stop offset=".55" stop-color="#c9973a"/><stop offset="1" stop-color="#8e6220"/></linearGradient>
      <linearGradient id="ID-sw" gradientUnits="userSpaceOnUse" x1="${LEFT.split(' ')[0]}" y1="${LEFT.split(' ')[1]}" x2="${RIGHT.split(' ')[0]}" y2="${RIGHT.split(' ')[1]}"><stop offset="0" stop-color="#8f6119"/><stop offset=".55" stop-color="#f4d67f"/><stop offset="1" stop-color="#d6a647"/></linearGradient>
      <radialGradient id="ID-sh" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#fff6dc" stop-opacity=".18"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#040816" stop-opacity=".62"/></radialGradient>`,
  },
  blue: {
    land: '/brand/earth-white.webp', plane: '/brand/plane-blue.webp',
    ocean: '<circle cx="98" cy="64" r="60" fill="url(#ID-sea)"/>',
    rim: '',
    defs: `<radialGradient id="ID-sea" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#4a9af0"/><stop offset=".6" stop-color="#2468c4"/><stop offset="1" stop-color="#123f8c"/></radialGradient>
      <linearGradient id="ID-sw" gradientUnits="userSpaceOnUse" x1="${LEFT.split(' ')[0]}" y1="${LEFT.split(' ')[1]}" x2="${RIGHT.split(' ')[0]}" y2="${RIGHT.split(' ')[1]}"><stop offset="0" stop-color="#1b4fa3"/><stop offset="1" stop-color="#2f7ce0"/></linearGradient>
      <radialGradient id="ID-sh" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#0a2a66" stop-opacity=".45"/></radialGradient>`,
  },
} as const;

/** SVG markup for the emblem. `id` must be unique on the page (it prefixes the SVG ids). */
export function logoMarkSvg(variant: LogoVariant, id: string, className = ''): string {
  const p = PALETTE[variant];
  const plane = () => `<g><image href="${p.plane}" x="${-PLANE_W / 2}" y="${-PLANE_H / 2}" width="${PLANE_W}" height="${PLANE_H}">`
    + `<animateTransform attributeName="transform" type="scale" values="1;.78;1;1.12;1" keyTimes="0;.25;.5;.75;1" dur="${DUR}" repeatCount="indefinite"/></image>`
    + `<animateMotion dur="${DUR}" repeatCount="indefinite" rotate="auto"><mpath href="#ID-orbit"/></animateMotion></g>`;
  const svg = `<svg class="glm ${className}" viewBox="0 0 196 128" aria-hidden="true" focusable="false">
  <defs>${p.defs}
    <path id="ID-orbit" d="${ORBIT}"/>
    <clipPath id="ID-disc"><circle cx="${CX}" cy="${CY}" r="${R - 0.6}"/></clipPath>
    <clipPath id="ID-out"><path clip-rule="evenodd" d="${OUTSIDE_GLOBE}"/></clipPath>
    <clipPath id="ID-near"><path d="${NEAR_SIDE}"/></clipPath>
  </defs>
  <g clip-path="url(#ID-out)">${trail()}${plane()}</g>
  ${p.ocean}
  <g clip-path="url(#ID-disc)"><g class="glm-spin">
    <image href="${p.land}" x="${stripX - STRIP_W}" y="${CY - R}" width="${STRIP_W}" height="${STRIP_H}" preserveAspectRatio="none"/>
    <image href="${p.land}" x="${stripX}" y="${CY - R}" width="${STRIP_W}" height="${STRIP_H}" preserveAspectRatio="none"/>
  </g></g>
  <circle cx="${CX}" cy="${CY}" r="${R}" fill="url(#ID-sh)"/>
  ${p.rim}
  <g clip-path="url(#ID-near)">${trail()}${plane()}</g>
</svg>`;
  return svg.replace(/ID-/g, `${id}-`);
}

/** Stops the plane for visitors who ask for reduced motion (CSS already stops the globe). */
export function pauseLogoMarks(root: ParentNode = document): void {
  if (typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll<SVGSVGElement>('svg.glm').forEach((s) => s.pauseAnimations?.());
}
