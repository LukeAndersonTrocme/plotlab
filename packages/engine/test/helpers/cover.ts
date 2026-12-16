import { expect } from "vitest";
import type { CellMap, Frame, Position } from "../../src/index.ts";
import { createRng, pointInPolygon } from "../../src/index.ts";

/** Orientation sign of a, b, c with a relative tolerance, so nearly straight corners count as straight. */
function orient(a: Position, b: Position, c: Position): number {
  const d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const scale = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) + Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]);
  return Math.abs(d) <= 1e-12 * scale * scale ? 0 : Math.sign(d);
}
const between = (a: Position, b: Position, p: Position) =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
function segsTouch(a: Position, b: Position, c: Position, d: Position): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (o1 === 0 && between(a, b, c)) || (o2 === 0 && between(a, b, d)) || (o3 === 0 && between(c, d, a)) || (o4 === 0 && between(c, d, b));
}

/** No repeated points, no two non-adjacent edges meeting, no adjacent edges folding back. */
export function isSimple(ring: Position[]): boolean {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!, c = ring[(i + 2) % n]!;
    if (a[0] === b[0] && a[1] === b[1]) return false;
    if (orient(a, b, c) === 0 && (c[0] - b[0]) * (b[0] - a[0]) + (c[1] - b[1]) * (b[1] - a[1]) < 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segsTouch(a, b, ring[j]!, ring[(j + 1) % n]!)) return false;
    }
  }
  return true;
}

function distToSegment(p: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const nearBoundary = (p: Position, ring: Position[], tol: number) =>
  ring.some((a, i) => distToSegment(p, a, ring[(i + 1) % ring.length]!) <= tol);

/**
 * The map covers the frame once: its cells' areas sum to the frame's area within `droppedTolMm2`, every ring is
 * simple, and 2 000 random points each fall in exactly one cell (points within 1e-6 mm of a cell edge are let off).
 * Returns the dropped area (frame area minus the cells' area sum).
 */
export function expectCover(map: CellMap, frame: Frame, droppedTolMm2: number): number {
  let sum = 0;
  for (const a of map.areas) sum += a;
  const dropped = frame.widthMm * frame.heightMm - sum;
  expect(Math.abs(dropped), `dropped area ${dropped} mm²`).toBeLessThanOrEqual(droppedTolMm2);
  const bad = map.polygons.findIndex((r) => !isSimple(r));
  expect(bad, `ring ${bad} is not simple: ${JSON.stringify(map.polygons[bad])}`).toBe(-1);

  // Bucket the cells by bounding box so each point tests only the cells near it.
  const size = Math.sqrt((frame.widthMm * frame.heightMm) / Math.max(1, map.polygons.length)) * 2;
  const buckets = new Map<number, number[]>();
  const key = (gx: number, gy: number) => gx * 100_003 + gy;
  map.polygons.forEach((ring, i) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (let gx = Math.floor((x0 - frame.xMm) / size); gx <= Math.floor((x1 - frame.xMm) / size); gx++) {
      for (let gy = Math.floor((y0 - frame.yMm) / size); gy <= Math.floor((y1 - frame.yMm) / size); gy++) {
        const list = buckets.get(key(gx, gy));
        if (list) list.push(i); else buckets.set(key(gx, gy), [i]);
      }
    }
  });
  const rng = createRng(20261216);
  for (let s = 0; s < 2000; s++) {
    const p: Position = [frame.xMm + rng() * frame.widthMm, frame.yMm + rng() * frame.heightMm];
    const near = buckets.get(key(Math.floor((p[0] - frame.xMm) / size), Math.floor((p[1] - frame.yMm) / size))) ?? [];
    const hits = near.filter((i) => pointInPolygon(p, map.polygons[i]!));
    if (hits.length === 1) continue;
    const onEdge = near.some((i) => nearBoundary(p, map.polygons[i]!, 1e-6));
    expect(onEdge, `point ${p} is in ${hits.length} cells (${hits.join(", ")})`).toBe(true);
  }
  return dropped;
}
