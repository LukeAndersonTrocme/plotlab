/**
 * Curves the line patterns are drawn with (circles, arcs, chords, diamonds), and `arrangement`, which copies one
 * repeat unit of curves across a lattice and cuts the plane into faces with the region finder. Point counts and
 * start angles are fixed, so equal curves in different places have the same points and their crossings line up.
 */
import { findRegions, type Curve } from "../../geometry/regions.ts";
import { splitHoles } from "../../geometry/merge.ts";
import type { Position } from "../../types.ts";
import { polygonArea, polygonCentroid } from "../geometry.ts";
import type { UnitBuild } from "./fit.ts";
import { lattice, repeat, type Vec } from "./periodic.ts";

/** x rounded to 9 decimals. */
export const round9 = (x: number) => Math.round(x * 1e9) / 1e9 + 0;

/** A closed polygonal circle of n points, the first at angle 0. */
export function circle(cx: number, cy: number, r: number, n = 96): Curve {
  const points = Array.from({ length: n }, (_, i): Position => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
  return { points, closed: true };
}

const AXIS: readonly Vec[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/**
 * A quarter circle of n steps from angle a0 (a multiple of 90 degrees), counter-clockwise. Its ends sit exactly on
 * the axes through the centre (cos(π/2) is 6e-17, not 0), where the next tile's arcs end.
 */
export function arc(cx: number, cy: number, r: number, a0: number, n = 24): Curve {
  const points = Array.from({ length: n + 1 }, (_, i): Position => [cx + r * Math.cos(a0 + ((Math.PI / 2) * i) / n), cy + r * Math.sin(a0 + ((Math.PI / 2) * i) / n)]);
  for (const i of [0, n]) {
    const q = (((Math.round((2 * a0) / Math.PI) + (i === n ? 1 : 0)) % 4) + 4) % 4;
    points[i] = [cx + r * AXIS[q]![0], cy + r * AXIS[q]![1]];
  }
  return { points, closed: false };
}

/** The straight cut across a corner: the ends of `arc`, joined. */
export function chord(cx: number, cy: number, r: number, a0: number): Curve {
  const p = arc(cx, cy, r, a0).points;
  return { points: [p[0]!, p[p.length - 1]!], closed: false };
}

/**
 * The point a fraction t of the way from corner a to corner b, rounded to 9 decimals. It is the same whichever way
 * round the corners are given, so two hexagons sharing an edge get the same point.
 */
export function onEdge(a: Position, b: Position, t: number): Position {
  if (b[0] < a[0] || (b[0] === a[0] && b[1] < a[1])) [a, b, t] = [b, a, 1 - t];
  return [round9(a[0] + t * (b[0] - a[0])), round9(a[1] + t * (b[1] - a[1]))];
}

/** The shorter circular arc round c from p0 to p1 (both the same distance from c) in n steps, ending exactly on them. */
export function arcBetween(c: Position, p0: Position, p1: Position, n = 16): Curve {
  const r = Math.hypot(p0[0] - c[0], p0[1] - c[1]);
  const a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]);
  const d = pyMod(Math.atan2(p1[1] - c[1], p1[0] - c[0]) - a0 + Math.PI, 2 * Math.PI) - Math.PI;
  const mid = Array.from({ length: n - 1 }, (_, i): Position => [c[0] + r * Math.cos(a0 + (d * (i + 1)) / n), c[1] + r * Math.sin(a0 + (d * (i + 1)) / n)]);
  return { points: [p0, ...mid, p1], closed: false };
}

/** The square |x| + |y| = c, closed. */
export function diamond(c: number): Curve {
  return { points: [[c, 0], [0, c], [-c, 0], [0, -c]], closed: true };
}

/** The four axis segments from radius r0 to r1. */
export function axes(r0: number, r1: number): Curve[] {
  return AXIS.map(([dx, dy]) => ({ points: [[r0 * dx, r0 * dy], [r1 * dx, r1 * dy]], closed: false }));
}

/** x mod m, with the sign of m (as Python's %). */
export const pyMod = (x: number, m: number) => ((x % m) + m) % m;

/** Hole-free faces of the curves, with more than `minArea` each. */
export function faces(curves: Curve[], minArea: number): Position[][] {
  return findRegions(curves, { snapMm: 1e-9 }).flatMap(splitHoles).filter((f) => polygonArea(f) > minArea);
}

/**
 * Copies of `curves` (one repeat unit) at every lattice vector, cut into hole-free faces of more than `minArea`,
 * covering the disc of radius `reach`: see `repeatFaces`.
 *
 * The faces are found once, on a patch round the origin, and copied across the lattice: the same faces as cutting the
 * whole disc, far quicker.
 */
export function arrangement(curves: Curve[], v1: Vec, v2: Vec, reach: number, minArea: number, half?: readonly [number, number]): UnitBuild {
  const span = 2 * Math.max(Math.hypot(...v1), Math.hypot(...v2));
  let pad = 0;
  for (const c of curves) for (const [x, y] of c.points) pad = Math.max(pad, Math.hypot(x, y));
  const seen = new Set<string>(), lines: Curve[] = [];
  for (const [dx, dy] of lattice(v1, v2, span + pad + span)) {
    for (const c of curves) {
      const points = c.points.map(([x, y]): Position => [x + dx, y + dy]);
      const key = points.map(([x, y]) => `${Math.round(x * 1e6) / 1e6 + 0},${Math.round(y * 1e6) / 1e6 + 0}`).sort().join(" ") + (c.closed ? " c" : "");
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ points, closed: c.closed });
    }
  }
  return repeatFaces(faces(lines, minArea), v1, v2, reach, half);
}

/**
 * The faces of a lattice-periodic pattern, found on a patch round the origin (reaching at least twice the longer
 * lattice vector), copied across the lattice to cover the disc of radius `reach`. The unit area is the lattice cell's
 * area over the number of distinct faces per cell: faces with their centroid near the origin, counted once per lattice
 * translation class (the centroid modulo the lattice, to 5 decimals); the one nearest the origin in each class is the
 * one copied. With `half`, only the copies that can meet that rectangle (see `repeat`).
 */
export function repeatFaces(patch: Position[][], v1: Vec, v2: Vec, reach: number, half?: readonly [number, number]): UnitBuild {
  const span = 2 * Math.max(Math.hypot(...v1), Math.hypot(...v2));
  // Inverse of the matrix with columns v1, v2.
  const det = v1[0] * v2[1] - v2[0] * v1[1];
  const classes = new Map<string, { face: Position[]; d: number }>();
  const r5 = (v: number) => pyMod(Math.round(v * 1e5) / 1e5, 1) + 0;
  for (const face of patch) {
    const [x, y] = polygonCentroid(face), d = Math.hypot(x, y);
    if (d >= span) continue;
    const f = (v2[1] * x - v2[0] * y) / det, g = (-v1[1] * x + v1[0] * y) / det;
    const key = `${r5(f - Math.floor(f))},${r5(g - Math.floor(g))}`, had = classes.get(key);
    if (!had || d < had.d) classes.set(key, { face, d });
  }
  // One face per class fills one lattice cell, so repeat's unit area is the cell's area over the number of classes.
  const reps = [...classes.values()].map((c) => c.face);
  const sum = reps.reduce((s, f) => s + polygonArea(f), 0);
  if (Math.abs(sum - Math.abs(det)) > 1e-6 * Math.abs(det)) {
    throw new Error(`Pattern faces do not fill one lattice cell: ${reps.length} faces cover ${sum}, the cell is ${Math.abs(det)}.`);
  }
  return repeat(reps, v1, v2, reach, 0, half);
}
