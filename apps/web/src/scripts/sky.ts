/** The visitor's sky now (Sun and weather), shared by the home page's space scene and its sea. Kept up to date by Base.astro. */
export interface Sky {
  /** the Sun's height above the horizon, degrees */
  height: number;
  /** null: not known, a few clouds */
  weather: { kind: string; clouds: number; intensity: number; wind: number } | null;
}
export const currentSky = (): Sky => (window as Window & { GLTheme?: { sky: Sky | null } }).GLTheme?.sky ?? { height: 38, weather: null };

/** The weather as numbers the scenes can fade between (0..1; wind: 1 is a 4 m/s breeze). */
export interface Air { clouds: number; rain: number; snow: number; fog: number; storm: number; wind: number }
export function airOf(w: Sky['weather']): Air {
  if (!w) return { clouds: 0.5, rain: 0, snow: 0, fog: 0, storm: 0, wind: 1 };
  const wet = w.kind === 'rain' || w.kind === 'storm';
  return {
    // rain and snow fall from a mostly covered sky, whatever the hourly average says
    clouds: Math.max(w.clouds, wet || w.kind === 'snow' ? 0.85 : 0), rain: wet ? Math.max(w.intensity, 0.35) : 0,
    snow: w.kind === 'snow' ? Math.max(w.intensity, 0.35) : 0, fog: w.kind === 'fog' ? 1 : 0, storm: w.kind === 'storm' ? 1 : 0,
    wind: Math.min(3.5, Math.max(0.4, w.wind / 4)),
  };
}
