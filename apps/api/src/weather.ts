/**
 * Current weather for the site's sky and colours (GET /api/weather). From MET Norway's Locationforecast
 * (free, commercial use allowed, CC BY 4.0: the credit is on the site's terms page). Its terms ask for an
 * identifying User-Agent and for answers to be cached until they expire. The visitor's browser never contacts MET Norway:
 * it only sees this server and a location rounded to half a degree (about 50 km).
 */
import type { AppContext } from './platform';
import { rateLimitAllow } from './search';

export type WeatherKind = 'clear' | 'cloudy' | 'overcast' | 'fog' | 'rain' | 'snow' | 'storm';
export interface Weather { kind: WeatherKind; /** rain or snow strength, 0..1 */ intensity: number; /** sky covered, 0..1 */ clouds: number; /** m/s */ wind: number }

const URL_BASE = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const half = (n: number) => Math.round(n * 2) / 2 || 0;

/** Reads the entry for `now` out of a Locationforecast answer; null if it is not in the expected shape. */
export function readForecast(j: any, now: number): Weather | null {
  const series = j?.properties?.timeseries;
  if (!Array.isArray(series) || !series.length) return null;
  const entry = series.filter((s: any) => Date.parse(s?.time) <= now).pop() ?? series[0];
  const d = entry?.data?.instant?.details;
  if (!d || typeof d.cloud_area_fraction !== 'number') return null;
  const next = entry.data.next_1_hours ?? entry.data.next_6_hours;
  const symbol = String(next?.summary?.symbol_code ?? '').split('_')[0];
  const clouds = Math.min(1, Math.max(0, d.cloud_area_fraction / 100));
  const wind = typeof d.wind_speed === 'number' ? Math.min(60, Math.max(0, d.wind_speed)) : 3;
  const wet = /rain|sleet|snow/.test(symbol);
  const intensity = wet ? (symbol.startsWith('light') ? 0.35 : symbol.startsWith('heavy') ? 1 : 0.65) : 0;
  const kind: WeatherKind = /thunder/.test(symbol) ? 'storm' : /snow|sleet/.test(symbol) ? 'snow' : /rain/.test(symbol) ? 'rain'
    : symbol === 'fog' ? 'fog' : clouds >= 0.85 ? 'overcast' : clouds >= 0.3 ? 'cloudy' : 'clear';
  return { kind, intensity, clouds, wind };
}

export async function currentWeather(app: AppContext, lat: number, lon: number): Promise<Weather | null> {
  const la = half(lat), lo = half(lon), key = `weather:v1:${la}:${lo}`;
  const hit = await app.cache.get(key);
  if (hit) return JSON.parse(hit);
  // a ceiling for the whole site, well under MET Norway's limit
  if (!(await rateLimitAllow(app, 'weather:out', 120, 60))) return null;
  let w: Weather | null = null, ttl = 300; // a failure is remembered for 5 minutes
  try {
    const r = await fetch(`${URL_BASE}?lat=${la}&lon=${lo}`, {
      headers: { 'user-agent': `GraceLinkTravel/1.0 (+${app.env.PUBLIC_SITE_URL || 'travel website'})`, accept: 'application/json' },
      redirect: 'manual', signal: AbortSignal.timeout(6000),
    });
    if (r.ok) {
      w = readForecast(await r.json(), Date.now());
      const left = (Date.parse(r.headers.get('expires') || '') - Date.now()) / 1000;
      if (w) ttl = Math.min(7200, Math.max(900, Number.isFinite(left) ? left : 1800));
    } else console.warn('weather: MET Norway answered', r.status);
  } catch (e) { console.warn('weather:', (e as Error).message); }
  await app.cache.put(key, JSON.stringify(w), ttl);
  return w;
}
