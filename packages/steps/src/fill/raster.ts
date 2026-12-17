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
 * `origin + k · cellMm` so runs with the same origin line up. Each shape paints only the cells
 * in its own bounding box, so many small shapes stay cheap.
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
  shapes.forEach((s, i) => {
    const [a, b, c, d] = boxes[i]!;
    const i0 = Math.max(0, Math.floor((a - x0) / cellMm)), i1 = Math.min(w - 1, Math.floor((c - x0) / cellMm));
    const j0 = Math.max(0, Math.floor((b - y0) / cellMm)), j1 = Math.min(h - 1, Math.floor((d - y0) / cellMm));
    for (let j = j0; j <= j1; j++) {
      for (let k = i0; k <= i1; k++) {
        if (inside([x0 + (k + 0.5) * cellMm, y0 + (j + 0.5) * cellMm], s.rings)) {
          tone[j * w + k] = s.tone;
          owner[j * w + k] = i;
        }
      }
    }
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
  const cell = Math.max(0.05, o.spacing) / 3;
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
