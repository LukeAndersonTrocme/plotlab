import type { Position } from "@plotlab/engine";
import { pointInRing } from "../bands/trace.ts";
import { ditherTone, type DitherMethod } from "../dither/index.ts";
import { stipplePoints } from "../stipple/index.ts";

/**
 * Dither and stipple inside Fill's shapes (#120). The texture is computed once over a grid
 * built from the shapes' darkness, then every mark goes to the shape it lands in. Called once
 * per layer (one texture across the page) or once per shape (lined up with each shape).
 */

export interface Shape {
  rings: Position[][];
  tone: number;
}

/** Inside a shape: an odd number of its rings around the point, so holes are outside. */
function inside(p: Position, rings: Position[][]): boolean {
  let n = 0;
  for (const r of rings) if (pointInRing(p, r)) n++;
  return n % 2 === 1;
}

function bbox(rings: Position[][]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of rings[0] ?? []) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** The index of the last shape containing a point (later shapes are drawn on top), else -1. */
export function shapeIndexAt(shapes: Shape[]): (p: Position) => number {
  const boxes = shapes.map((s) => bbox(s.rings));
  return (p) => {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const [x0, y0, x1, y1] = boxes[i]!;
      if (p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1 && inside(p, shapes[i]!.rings)) return i;
    }
    return -1;
  };
}

export interface ToneGrid {
  /** Darkness of the shape at each cell centre, 0 outside every shape. Row-major, w × h. */
  tone: Float64Array;
  /** The shape at each cell centre, -1 outside every shape. */
  owner: Int32Array;
  w: number;
  h: number;
  /** Paper position of the grid's corner. */
  x0: number;
  y0: number;
}

const EPS = 1e-9;

/**
 * A grid of `cellMm` cells over the shapes' combined bounding box, its corner snapped down to
 * `origin + k · cellMm` so runs with the same origin line up. Each shape is filled by scanline:
 * every edge drops its crossing into the rows whose centre line it spans, and each row fills
 * between pairs of crossings (even-odd, so holes stay empty). The cost is the number of
 * crossings plus the cells filled, so a page-sized band with thousands of vertices stays fast.
 * Later shapes paint over earlier ones.
 */
export function toneGrid(shapes: Shape[], cellMm: number, origin: Position): ToneGrid {
  const boxes = shapes.map((s) => bbox(s.rings));
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const [a, b, c, d] of boxes) (bx0 = Math.min(bx0, a)), (by0 = Math.min(by0, b)), (bx1 = Math.max(bx1, c)), (by1 = Math.max(by1, d));
  if (!Number.isFinite(bx0)) return { tone: new Float64Array(0), owner: new Int32Array(0), w: 0, h: 0, x0: origin[0], y0: origin[1] };
  const x0 = origin[0] + Math.floor((bx0 - origin[0]) / cellMm + EPS) * cellMm;
  const y0 = origin[1] + Math.floor((by0 - origin[1]) / cellMm + EPS) * cellMm;
  const w = Math.max(1, Math.ceil((bx1 - x0) / cellMm - EPS)), h = Math.max(1, Math.ceil((by1 - y0) / cellMm - EPS));
  const tone = new Float64Array(w * h), owner = new Int32Array(w * h).fill(-1);
  // The first row whose centre line lies at or above y (centres at y0 + (j + 0.5) · cell).
  const rowAt = (y: number) => Math.ceil((y - y0) / cellMm - 0.5);
  const colAt = (x: number) => Math.ceil((x - x0) / cellMm - 0.5);
  shapes.forEach((s, i) => {
    const j0 = Math.max(0, rowAt(boxes[i]![1])), j1 = Math.min(h - 1, rowAt(boxes[i]![3]));
    if (j1 < j0) return;
    const rows: number[][] = Array.from({ length: j1 - j0 + 1 }, () => []);
    for (const ring of s.rings) {
      for (let e = 0; e < ring.length; e++) {
        const [ax, ay] = ring[e]!, [bx, by] = ring[(e + 1) % ring.length]!;
        if (ay === by) continue;
        // Half-open in y, so a vertex shared by two edges counts once.
        const lo = Math.min(ay, by), hi = Math.max(ay, by);
        for (let j = Math.max(j0, rowAt(lo)); j <= Math.min(j1, rowAt(hi) - 1); j++) {
          const yc = y0 + (j + 0.5) * cellMm;
          rows[j - j0]!.push(ax + ((yc - ay) * (bx - ax)) / (by - ay));
        }
      }
    }
    rows.forEach((xs, r) => {
      xs.sort((p, q) => p - q);
      const row = (j0 + r) * w;
      for (let m = 0; m + 1 < xs.length; m += 2) {
        for (let k = Math.max(0, colAt(xs[m]!)); k <= Math.min(w - 1, colAt(xs[m + 1]!) - 1); k++) {
          tone[row + k] = s.tone;
          owner[row + k] = i;
        }
      }
    });
  });
  return { tone, owner, w, h, x0, y0 };
}

export interface DitherOptions {
  method: DitherMethod;
  matrix: number;
  cellMm: number;
  seed: number;
  origin: Position;
}

/** Centres of the inked dither cells, grouped by shape: `result[i]` belongs to `shapes[i]`. */
export function ditherMarks(shapes: Shape[], o: DitherOptions): Position[][] {
  const out: Position[][] = shapes.map(() => []);
  const g = toneGrid(shapes, o.cellMm, o.origin);
  if (g.w === 0) return out;
  const on = ditherTone(g.tone, g.w, g.h, o.method, o.matrix, true, o.seed);
  for (let j = 0; j < g.h; j++) {
    for (let k = 0; k < g.w; k++) {
      const i = g.owner[j * g.w + k]!;
      if (on[j * g.w + k] && i >= 0) out[i]!.push([g.x0 + (k + 0.5) * o.cellMm, g.y0 + (j + 0.5) * o.cellMm]);
    }
  }
  return out;
}

/** Most cells in a stipple tone grid: the Stipple step's density-grid cap. */
const MAX_GRID_CELLS = 1_500_000;

/** Area of a shape: its outer ring less its holes (shoelace). */
export function shapeArea(rings: Position[][]): number {
  let total = 0;
  rings.forEach((r, n) => {
    let a = 0;
    for (let e = 0; e < r.length; e++) {
      const [x1, y1] = r[e]!, [x2, y2] = r[(e + 1) % r.length]!;
      a += x1 * y2 - x2 * y1;
    }
    total += (n === 0 ? 1 : -1) * Math.abs(a / 2);
  });
  return Math.max(0, total);
}

export interface StippleMarkOptions {
  spacing: number;
  iterations: number;
  seed: number;
  warn?: (message: string) => void;
}

/**
 * Stipple dots over the shapes, grouped by shape. The tone grid is a third of the spacing
 * across, as the Stipple step's own density grid; dots that relax outside every shape are dropped.
 */
export function stippleMarks(shapes: Shape[], o: StippleMarkOptions): Position[][] {
  const out: Position[][] = shapes.map(() => []);
  // A third of the spacing, but no more cells than the Stipple step's own density grid allows.
  const area = shapes.reduce((m, s) => {
    const [a, b, c, d] = bbox(s.rings);
    return { x0: Math.min(m.x0, a), y0: Math.min(m.y0, b), x1: Math.max(m.x1, c), y1: Math.max(m.y1, d) };
  }, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const boxArea = Number.isFinite(area.x0) ? (area.x1 - area.x0) * (area.y1 - area.y0) : 0;
  const cell = Math.max(Math.max(0.05, o.spacing) / 3, Math.sqrt(boxArea / MAX_GRID_CELLS));
  const g = toneGrid(shapes, cell, [0, 0]);
  if (g.w === 0) return out;
  const frame = { xMm: g.x0, yMm: g.y0, widthMm: g.w * cell, heightMm: g.h * cell };
  const pts = stipplePoints(Float32Array.from(g.tone), g.w, g.h, frame, { spacing: o.spacing, iterations: o.iterations, curve: 1, seed: o.seed, warn: o.warn });
  for (const p of pts) {
    const k = Math.floor((p[0] - g.x0) / cell), j = Math.floor((p[1] - g.y0) / cell);
    if (k < 0 || j < 0 || k >= g.w || j >= g.h) continue;
    const i = g.owner[j * g.w + k]!;
    if (i >= 0 && inside(p, shapes[i]!.rings)) out[i]!.push(p);
  }
  return out;
}
