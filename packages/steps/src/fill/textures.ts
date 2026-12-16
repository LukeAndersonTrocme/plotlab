import type { Position } from "@plotlab/engine";
import { pointInRing } from "../bands/trace.ts";
import { discPath, PITCH_SHARE } from "./disc.ts";
import { hatch } from "./lattice.ts";
import { shapeCentre } from "./shapes.ts";

/**
 * Fill textures beyond the lattices (#117): one per shape, not a grid across the page.
 */

/** Inside the shape: odd number of rings around the point (so holes are outside). */
function inside(p: Position, rings: Position[][]): boolean {
  let n = 0;
  for (const r of rings) if (pointInRing(p, r)) n++;
  return n % 2 === 1;
}

/** Distance from `p` to the nearest edge of any ring. */
function edgeDistance(p: Position, rings: Position[][]): number {
  let best = Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
      best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
    }
  }
  return best;
}

/** Samples per side when the centre is not inside the shape. */
const GRID = 16;

/**
 * Where a shape's single dot goes, and how much room it has there (distance to the nearest
 * edge). The bounding-box centre when it is inside; otherwise (a concave band, or one with a
 * hole in the middle) the inside point farthest from every edge, on a 16 × 16 grid.
 */
export function insidePoint(rings: Position[][]): { at: Position; room: number } {
  const c = shapeCentre(rings);
  if (inside(c, rings)) return { at: c, room: edgeDistance(c, rings) };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of rings[0] ?? []) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  let best: { at: Position; room: number } = { at: c, room: 0 };
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const p: Position = [x0 + ((i + 0.5) * (x1 - x0)) / GRID, y0 + ((j + 0.5) * (y1 - y0)) / GRID];
      if (!inside(p, rings)) continue;
      const room = edgeDistance(p, rings);
      if (room > best.room) best = { at: p, room };
    }
  }
  return best;
}

/**
 * One filled dot per shape, its area growing with darkness: radius = share · room · √darkness.
 * Drawn as rings at the pen's width, so it fills solid; too small to fill, it is a pen tap.
 */
export function singleDot(rings: Position[][], darkness: number, penMm: number, largestShare: number): Position[][] {
  if (!(darkness > 0)) return [];
  const { at, room } = insidePoint(rings);
  if (!(room > 0)) return [];
  return [discPath(at, largestShare * room * Math.sqrt(Math.min(1, darkness)), penMm, "rings")];
}

/** A pen-down step between hatch lines may be at most this many hatch pitches long. */
const JOIN_PITCHES = 3;

/**
 * Hatch lines joined into zigzags: each line is added to the current path when the step from
 * its nearer end is short (≤ JOIN_PITCHES pitches) and stays in the shape (its middle inside or
 * on the edge), so a shape's fill is one pen-down stroke instead of a lift per line. Otherwise a
 * new path starts (across a gap in a concave shape, say).
 */
function zigzag(lines: Position[][], rings: Position[][], pitch: number): Position[][] {
  const out: Position[][] = [];
  let cur: Position[] | null = null;
  for (const l of lines) {
    if (cur) {
      const end = cur[cur.length - 1]!;
      const [a, b] = Math.hypot(l[0]![0] - end[0], l[0]![1] - end[1]) <= Math.hypot(l[1]![0] - end[0], l[1]![1] - end[1]) ? [l[0]!, l[1]!] : [l[1]!, l[0]!];
      const step = Math.hypot(a[0] - end[0], a[1] - end[1]);
      const mid: Position = [(a[0] + end[0]) / 2, (a[1] + end[1]) / 2];
      if (step <= JOIN_PITCHES * pitch && (inside(mid, rings) || edgeDistance(mid, rings) < pitch / 2)) {
        cur.push(a, b);
        continue;
      }
    }
    cur = [l[0]!, l[1]!];
    out.push(cur);
  }
  return out;
}

/** Longest a corner may move, in insets: sharper spikes are dropped rather than followed. */
const MITER_LIMIT = 4;

/**
 * The shape shrunk by `d`: each ring's edges move `d` into the shape (holes grow), meeting at
 * mitred corners. A corner that lands outside the shape or nearer than `d` to its edge (a part
 * thinner than 2d collapsing, or a spike) is dropped. A ring left with under 3 corners goes;
 * a hole that goes keeps its old outline (a little ink in the hole beats ink over all of it).
 * Returns [] when the outer ring goes: the shape is too thin.
 */
export function insetRings(rings: Position[][], d: number): Position[][] {
  const out: Position[][] = [];
  for (const [ri, ring] of rings.entries()) {
    const pts = ring.filter((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      return p[0] !== q[0] || p[1] !== q[1];
    });
    const n = pts.length;
    const kept: Position[] = [];
    if (n >= 3) {
      // Each edge's unit normal, turned to point into the shape.
      const normals = pts.map((a, i) => {
        const b = pts[(i + 1) % n]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
        const eps = Math.min(1e-4, len / 4);
        if (!inside([(a[0] + b[0]) / 2 + eps * nx, (a[1] + b[1]) / 2 + eps * ny], rings)) [nx, ny] = [-nx, -ny];
        return [nx, ny] as const;
      });
      for (let i = 0; i < n; i++) {
        const n1 = normals[(i + n - 1) % n]!, n2 = normals[i]!;
        const denom = 1 + n1[0] * n2[0] + n1[1] * n2[1];
        if (denom < 1e-9) continue;
        const mx = ((n1[0] + n2[0]) * d) / denom, my = ((n1[1] + n2[1]) * d) / denom;
        if (Math.hypot(mx, my) > MITER_LIMIT * d) continue;
        const v: Position = [pts[i]![0] + mx, pts[i]![1] + my];
        if (inside(v, rings) && edgeDistance(v, rings) >= d * (1 - 1e-6)) kept.push(v);
      }
    }
    if (kept.length >= 3) out.push(kept);
    else if (ri === 0) return [];
    else out.push(ring);
  }
  return out;
}

/**
 * A shape filled with ink: the shape shrunk by half the pen width (so the ink stops at its edge
 * instead of spreading half a pen past it), its outline, then a hatch at PITCH_SHARE × the pen
 * width (as filled dots use), so neighbouring strokes overlap, joined into zigzags. A shape
 * thinner than the pen gets one pen tap. Darkness is not used: the shape's size carries it.
 */
export function solid(rings: Position[][], penMm: number, angleDeg: number, origin: Position): Position[][] {
  const inset = insetRings(rings, penMm / 2);
  if (!inset.length) {
    const { at } = insidePoint(rings);
    return [[at, at]];
  }
  const outlines = inset.map((r) => [...r, r[0]!]);
  const pitch = PITCH_SHARE * penMm;
  return [...outlines, ...zigzag(hatch(inset, pitch, angleDeg, origin), inset, pitch)];
}
