import type { Position } from "../types.ts";

/** Signed shoelace sum / 2 (positive for one winding). */
function signedArea(ring: Position[]): number {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % n]!;
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}

/** Absolute area of a simple ring, mm². */
export function polygonArea(ring: Position[]): number {
  return Math.abs(signedArea(ring));
}

/** Area centroid of a simple ring; falls back to the vertex mean for a degenerate ring. */
export function polygonCentroid(ring: Position[]): Position {
  const a = signedArea(ring);
  const n = ring.length;
  if (Math.abs(a) < 1e-300) {
    let mx = 0, my = 0;
    for (const [x, y] of ring) { mx += x; my += y; }
    return n ? [mx / n, my / n] : [0, 0];
  }
  let cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % n]!;
    const f = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

/** Sutherland–Hodgman clip of a ring to a rectangle; `[]` when nothing is left. */
export function clipToRect(ring: Position[], x0: number, y0: number, x1: number, y1: number): Position[] {
  // Each side: [inside test, intersection of segment a→b with the side].
  const sides: [(p: Position) => boolean, (a: Position, b: Position) => Position][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  let out = ring;
  for (const [inside, cross] of sides) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i]!;
      const prev = inp[(i + inp.length - 1) % inp.length]!;
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur));
    }
    if (!out.length) return [];
  }
  return out;
}

/** Even-odd point-in-polygon test. */
export function pointInPolygon(p: Position, ring: Position[]): boolean {
  const [px, py] = p;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
