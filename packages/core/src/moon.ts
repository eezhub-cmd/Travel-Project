/**
 * The Moon's phase for a moment in time, worked out from the date alone (no service, no download).
 * Mean elements and the main periodic terms from Meeus, "Astronomical Algorithms", chapter 48:
 * good to a fraction of a degree, so new and full moons land within about an hour.
 */
export interface MoonPhase {
  /** Angle from the Sun as seen from Earth, degrees 0..360: 0 new, 90 first quarter, 180 full, 270 last quarter. */
  angle: number;
  /** Share of the disc that is lit, 0..1. */
  lit: number;
}

const RAD = Math.PI / 180;

export function moonPhase(at: number | Date): MoonPhase {
  const days = (Number(at) - 946728000000) / 864e5; // since 1 Jan 2000, 12:00 UTC
  const T = days / 36525;
  const D = (297.8501921 + 445267.1114034 * T) * RAD;  // mean distance from the Sun
  const M = (357.5291092 + 35999.0502909 * T) * RAD;   // the Sun's mean anomaly
  const Mm = (134.9633964 + 477198.8675055 * T) * RAD; // the Moon's mean anomaly
  const deg = D / RAD + 6.289 * Math.sin(Mm) - 2.1 * Math.sin(M) + 1.274 * Math.sin(2 * D - Mm)
    + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * Mm) + 0.11 * Math.sin(D);
  return moonAt(((deg % 360) + 360) % 360);
}

/** The phase at a given angle from the Sun (degrees). */
export const moonAt = (angle: number): MoonPhase => ({ angle, lit: (1 - Math.cos(angle * RAD)) / 2 });
