import type { Frame, Position } from "../types.ts";
import { polygonArea, polygonCentroid } from "./geometry.ts";
import type { CellMap, Neighbour } from "./types.ts";

/** Distance from p to segment a–b. */
function distToSegment(p: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Distance from p to the infinite line through a–b (a ≠ b). */
function distToLine(p: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.hypot(dx, dy);
}

/** Length along the longer edge where the shorter lies within tol of its line, else 0. */
function edgeOverlap(a0: Position, a1: Position, b0: Position, b1: Position, tol: number): number {
  const la = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
  const lb = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]);
  if (la === 0 || lb === 0) return 0;
  const [r0, r1, s0, s1, lr] = la >= lb ? [a0, a1, b0, b1, la] : [b0, b1, a0, a1, lb];
  if (distToLine(s0, r0, r1) > tol || distToLine(s1, r0, r1) > tol) return 0;
  const ux = (r1[0] - r0[0]) / lr, uy = (r1[1] - r0[1]) / lr;
  const t0 = (s0[0] - r0[0]) * ux + (s0[1] - r0[1]) * uy;
  const t1 = (s1[0] - r0[0]) * ux + (s1[1] - r0[1]) * uy;
  return Math.max(0, Math.min(lr, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)));
}

type Box = readonly [number, number, number, number];

/**
 * How far the box tests reach: tol grown by a millionth, so a box test is never stricter than the float distance
 * tests it guards (they round by about an ulp of the coordinates, far less than tol·1e-6 for any cell size in use).
 */
const boxSlack = (tol: number) => tol * (1 + 1e-6);

/** Indices of the ring's edges (i → i+1) whose bounding box meets `box`, ascending. */
function edgesIn(ring: Position[], box: Box): number[] {
  const out: number[] = [];
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i]!, q = ring[(i + 1) % n]!;
    if (Math.max(p[0], q[0]) >= box[0] && Math.min(p[0], q[0]) <= box[2] && Math.max(p[1], q[1]) >= box[1] && Math.min(p[1], q[1]) <= box[3]) out.push(i);
  }
  return out;
}

/**
 * Relationship between two rings: shared edge length (0 if none) and whether they touch at all. `boxA` and `boxB`
 * are the rings' bounding boxes grown by `boxSlack(tol)`. Only edges whose boxes meet the other ring's grown box are compared: any other pair overlaps by 0 and no vertex there is
 * within tol of the other ring, so the result is the same as comparing every pair, only faster for many-sided rings.
 */
function relate(a: Position[], b: Position[], boxA: Box, boxB: Box, tol: number): Neighbour | null {
  const ea = edgesIn(a, boxB), eb = edgesIn(b, boxA), slack = boxSlack(tol);
  let shared = 0;
  for (const i of ea) {
    const a0 = a[i]!, a1 = a[(i + 1) % a.length]!;
    const ax0 = Math.min(a0[0], a1[0]) - slack, ax1 = Math.max(a0[0], a1[0]) + slack, ay0 = Math.min(a0[1], a1[1]) - slack, ay1 = Math.max(a0[1], a1[1]) + slack;
    for (const k of eb) {
      const b0 = b[k]!, b1 = b[(k + 1) % b.length]!;
      if (Math.max(b0[0], b1[0]) < ax0 || Math.min(b0[0], b1[0]) > ax1 || Math.max(b0[1], b1[1]) < ay0 || Math.min(b0[1], b1[1]) > ay1) continue;
      shared += edgeOverlap(a0, a1, b0, b1, tol);
    }
  }
  if (shared > tol) return { j: -1, sharedMm: shared, vertexOnly: false };
  return touchesAtVertex(a, ea, b, eb, tol) ? { j: -1, sharedMm: 0, vertexOnly: true } : null;
}

/** True when any vertex of one ring lies within tol of the other's boundary (edges listed in ea, eb; see `relate`). */
function touchesAtVertex(a: Position[], ea: number[], b: Position[], eb: number[], tol: number): boolean {
  const slack = boxSlack(tol);
  for (const [P, EP, Q, EQ] of [[a, ea, b, eb], [b, eb, a, ea]] as const) {
    // A vertex within tol of an edge of Q is an end of one of P's listed edges.
    for (const i of EP) {
      for (const p of [P[i]!, P[(i + 1) % P.length]!]) {
        for (const k of EQ) {
          const q0 = Q[k]!, q1 = Q[(k + 1) % Q.length]!;
          if (p[0] < Math.min(q0[0], q1[0]) - slack || p[0] > Math.max(q0[0], q1[0]) + slack || p[1] < Math.min(q0[1], q1[1]) - slack || p[1] > Math.max(q0[1], q1[1]) + slack) continue;
          if (distToSegment(p, q0, q1) <= tol) return true;
        }
      }
    }
  }
  return false;
}

/**
 * Geometric adjacency: cells sharing edge length (collinear within tolMm) are edge neighbours;
 * cells that only touch at a vertex get `vertexOnly`. Symmetric; each list sorted by `j`.
 */
export function findNeighbours(polygons: Position[][], tolMm: number): Neighbour[][] {
  const n = polygons.length;
  const out: Neighbour[][] = Array.from({ length: n }, () => []);
  if (n < 2) return out;
  const box = polygons.map((ring) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const pad = boxSlack(tolMm);
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad] as const;
  });
  let w = 0;
  for (const b of box) w += (b[2] - b[0] + b[3] - b[1]) / 2;
  const size = Math.max((2 * w) / n, 1e-12);
  const buckets = new Map<string, number[]>();
  const range = (b: readonly number[]) => [Math.floor(b[0]! / size), Math.floor(b[1]! / size), Math.floor(b[2]! / size), Math.floor(b[3]! / size)] as const;
  box.forEach((b, i) => {
    const [gx0, gy0, gx1, gy1] = range(b);
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      const key = `${gx},${gy}`;
      const list = buckets.get(key);
      if (list) list.push(i); else buckets.set(key, [i]);
    }
  });
  // stamp[j] === i marks pair (i, j) as already examined while visiting cell i.
  const stamp = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const a = box[i]!;
    const [gx0, gy0, gx1, gy1] = range(a);
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      const list = buckets.get(`${gx},${gy}`);
      if (!list) continue;
      for (const j of list) {
        if (j <= i || stamp[j] === i) continue;
        stamp[j] = i;
        const b = box[j]!;
        if (a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) continue;
        const r = relate(polygons[i]!, polygons[j]!, a, b, tolMm);
        if (!r) continue;
        out[i]!.push({ ...r, j });
        out[j]!.push({ ...r, j: i });
      }
    }
  }
  for (const list of out) list.sort((u, v) => u.j - v.j);
  return out;
}

/** Wrap polygons as a CellMap (centroids, areas, adjacency). Does not drop polygons. Default tolMm = 1e-6 × √(mean area). */
export function buildCellMap(polygons: Position[][], frame: Frame, opts: { tolMm?: number; grid?: CellMap["grid"] } = {}): CellMap {
  const areas = Float64Array.from(polygons, polygonArea);
  let sum = 0;
  for (const a of areas) sum += a;
  const tol = opts.tolMm ?? 1e-6 * Math.sqrt(polygons.length ? sum / polygons.length : 0);
  const map: CellMap = {
    frame,
    polygons,
    centroids: polygons.map(polygonCentroid),
    areas,
    neighbours: findNeighbours(polygons, tol),
  };
  if (opts.grid) map.grid = opts.grid;
  return map;
}
