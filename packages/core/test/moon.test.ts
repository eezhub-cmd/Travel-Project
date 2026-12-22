import { describe, expect, it } from 'vitest';
import { moonAt, moonPhase } from '../src/moon';

/** distance between two angles, degrees */
const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('the phase of the Moon', () => {
  // known new moons, full moons, quarters and eclipses (UTC)
  it.each([
    ['new, 6 Jan 2000', '2000-01-06T18:14:00Z', 0],
    ['new, 30 Dec 2024', '2024-12-30T22:27:00Z', 0],
    ['new (total solar eclipse), 12 Aug 2026', '2026-08-12T17:37:00Z', 0],
    ['full, 27 Dec 2023', '2023-12-27T00:33:00Z', 180],
    ['full (lunar eclipse), 14 Mar 2025', '2025-03-14T06:55:00Z', 180],
    ['first quarter, 13 Jul 2024', '2024-07-13T22:49:00Z', 90],
    ['last quarter, 22 Dec 2024', '2024-12-22T22:18:00Z', 270],
  ])('%s', (_, at, angle) => {
    expect(off(moonPhase(Date.parse(at)).angle, angle)).toBeLessThan(1);
  });

  it('grows from new to full and shrinks again over a lunar month', () => {
    const start = Date.parse('2026-08-12T17:37:00Z');
    const lit = Array.from({ length: 30 }, (_, d) => moonPhase(start + d * 864e5).lit);
    expect(lit[0]).toBeLessThan(0.01);
    expect(Math.max(...lit)).toBeGreaterThan(0.99);
    const top = lit.indexOf(Math.max(...lit));
    expect(top).toBeGreaterThan(13); expect(top).toBeLessThan(17);
    for (let d = 1; d <= top; d++) expect(lit[d]).toBeGreaterThan(lit[d - 1]);
    for (let d = top + 1; d < 29; d++) expect(lit[d]).toBeLessThan(lit[d - 1]);
  });

  it('knows the lit share at each quarter', () => {
    expect(moonAt(0).lit).toBeCloseTo(0); expect(moonAt(90).lit).toBeCloseTo(0.5); expect(moonAt(180).lit).toBeCloseTo(1);
  });
});
