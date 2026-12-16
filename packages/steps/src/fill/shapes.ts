import type { GeoFeature, Position } from "@plotlab/engine";

/**
 * Reading any closed shape for Fill (#117): bands from Bands, squares from Grid cells, later
 * tilings. Fill only needs each shape's darkness and, for the band options (Cycle, per-band
 * settings, cross-hatch, leave the lightest as paper), a band number.
 */

/** Shapes without a band number (Grid cells) are split into this many even darkness bands. */
export const FALLBACK_BANDS = 5;

const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

/** Darkness 0..1: the band's tone range midpoint, else `tone`, else `level / count`. */
export function shapeTone(f: GeoFeature, count: number): number {
  const lo = num(f.properties.toneLo), hi = num(f.properties.toneHi);
  if (Number.isFinite(lo) && Number.isFinite(hi)) return (lo + hi) / 2;
  const t = num(f.properties.tone);
  if (Number.isFinite(t)) return t;
  return (num(f.properties.level) || 1) / Math.max(1, count);
}

/**
 * The band number of each shape. Shapes that all carry a `level` keep it. Otherwise each shape
 * goes into one of FALLBACK_BANDS even bands by its darkness: absolute, so dropping the lightest
 * cells upstream doesn't renumber the rest (Levels 5 midpoints land in their own band).
 */
export function shapeBands(polys: GeoFeature[]): { levelOf: (f: GeoFeature) => number; count: number } {
  const hasLevels = polys.length > 0 && polys.every((f) => Number.isFinite(num(f.properties.level)) && num(f.properties.level) >= 1);
  if (hasLevels) {
    const count = polys.reduce((m, f) => Math.max(m, num(f.properties.level)), 0);
    return { levelOf: (f) => num(f.properties.level) || 1, count };
  }
  const n = FALLBACK_BANDS;
  return { levelOf: (f) => Math.min(n, Math.max(1, Math.floor(shapeTone(f, n) * n) + 1)), count: n };
}


/** The centre of a shape's outer ring's bounding box. */
export function shapeCentre(rings: Position[][]): Position {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of rings[0] ?? []) {
    x0 = Math.min(x0, x!);
    x1 = Math.max(x1, x!);
    y0 = Math.min(y0, y!);
    y1 = Math.max(y1, y!);
  }
  return Number.isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0];
}
