/**
 * Periodic tilings: the 8 Archimedean tilings (regular polygons, the same corner everywhere), their 4 Laves duals,
 * and 4 floor and wall patterns. Each builder returns tiles in unit space around the origin (edge length 1 for the
 * Archimedean ones) and the mean area of one whole tile.
 */
import { findRegions } from "../../geometry/regions.ts";
import { PointIndex } from "../../geometry/util.ts";
import type { Position } from "../../types.ts";
import type { UnitBuild, UnitBuilder } from "./fit.ts";

export type Vec = readonly [number, number];
const R3 = Math.sqrt(3);

/** The rectangle [−hx, hx] × [−hy, hy] grown by m all round, or undefined when there is no rectangle. */
export const grow = (half: readonly [number, number] | undefined, m: number): readonly [number, number] | undefined =>
  half && [half[0] + m, half[1] + m];

/** Lattice vectors i·v1 + j·v2 no longer than reach, and inside the rectangle [−box[0], box[0]] × [−box[1], box[1]] when given. */
export function lattice(v1: Vec, v2: Vec, reach: number, box?: readonly [number, number]): Vec[] {
  const det = Math.abs(v1[0] * v2[1] - v1[1] * v2[0]);
  const ni = Math.ceil((reach * Math.hypot(...v2)) / det), nj = Math.ceil((reach * Math.hypot(...v1)) / det);
  const out: Vec[] = [];
  for (let i = -ni; i <= ni; i++) {
    for (let j = -nj; j <= nj; j++) {
      const x = i * v1[0] + j * v2[0], y = i * v1[1] + j * v2[1];
      if (Math.hypot(x, y) <= reach && (!box || (Math.abs(x) <= box[0] && Math.abs(y) <= box[1]))) out.push([x, y]);
    }
  }
  return out;
}

/**
 * Copies of `tiles` (which fill one lattice cell) at every lattice vector, turned by `turn` radians. With `half`, only
 * the copies that can meet that rectangle: every point of a copy is within `pad` of its turned lattice vector.
 */
export function repeat(tiles: Position[][], v1: Vec, v2: Vec, reach: number, turn = 0, half?: readonly [number, number]): UnitBuild {
  let pad = 0;
  for (const t of tiles) for (const [x, y] of t) pad = Math.max(pad, Math.hypot(x, y));
  const c = Math.cos(turn), s = Math.sin(turn);
  const out: Position[][] = [];
  for (const [dx, dy] of lattice(v1, v2, reach + 2 * pad)) {
    if (half && (Math.abs(dx * c - dy * s) > half[0] + pad || Math.abs(dx * s + dy * c) > half[1] + pad)) continue;
    for (const t of tiles) out.push(t.map(([x, y]): Position => [(x + dx) * c - (y + dy) * s, (x + dx) * s + (y + dy) * c]));
  }
  return { tiles: out, unitArea: Math.abs(v1[0] * v2[1] - v1[1] * v2[0]) / tiles.length };
}

/** Corners of a regular n-gon of side 1 centred on the origin, the first at `firstDeg`. */
function ngon(n: number, firstDeg: number): Position[] {
  const r = 0.5 / Math.sin(Math.PI / n);
  const rad = (d: number) => (d * Math.PI) / 180;
  return Array.from({ length: n }, (_, i): Position => [r * Math.cos(rad(firstDeg + (360 * i) / n)), r * Math.sin(rad(firstDeg + (360 * i) / n))]);
}

const rect = (x: number, y: number, w: number, h: number): Position[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const hexlat = (a: number): [Vec, Vec] => [[a, 0], [a / 2, (a * R3) / 2]];

// ---------------- Archimedean tilings and their duals ----------------

export type ArchimedeanName = "3-6-3-6" | "4-8-8" | "3-12-12" | "4-6-12" | "3-4-6-4" | "3-3-3-4-4" | "3-3-4-3-4" | "3-3-3-3-6";

/** Corners of each tiling (edge length 1) in one lattice cell, and the lattice. Corners one unit apart are joined. */
function vertexSet(config: ArchimedeanName): { corners: Position[]; v1: Vec; v2: Vec } {
  switch (config) {
    case "3-6-3-6": return { corners: [[1, 0], [0.5, R3 / 2], [1.5, R3 / 2]], ...lat(hexlat(2)) };
    case "4-8-8": return { corners: ngon(4, 0), v1: [1 + Math.SQRT2, 0], v2: [0, 1 + Math.SQRT2] };
    case "3-12-12": return { corners: ngon(12, 15), ...lat(hexlat(2 + R3)) };
    case "4-6-12": return { corners: ngon(12, 15), ...lat(hexlat(3 + R3)) };
    case "3-4-6-4": return { corners: ngon(6, 30), ...lat(hexlat(1 + R3)) };
    case "3-3-3-4-4": return { corners: [[0, 0], [0, 1]], v1: [1, 0], v2: [0.5, 1 + R3 / 2] };
    case "3-3-4-3-4": {
      const a = Math.sqrt(2 + R3), u = 1 / (2 * Math.SQRT2 * a);
      const snub: Position[] = [[u, u + 0.5], [-u, -u + 0.5], [-u + 0.5, u], [u + 0.5, -u]];
      return { corners: snub.map(([x, y]): Position => [x * a, y * a]), v1: [a, 0], v2: [0, a] };
    }
    case "3-3-3-3-6": {
      const q = Math.atan2(R3 / 2, 2.5); // turn the hexagon so the lattice lies flat
      return { corners: ngon(6, (-q * 180) / Math.PI), ...lat(hexlat(Math.sqrt(7))) };
    }
  }
}
const lat = ([v1, v2]: [Vec, Vec]) => ({ v1, v2 });

/** How many distinct corners one lattice cell holds (corners shared by neighbouring copies count once). */
function cornersPerCell(corners: Position[], v1: Vec, v2: Vec): number {
  // Inverse of the matrix with columns v1, v2.
  const det = v1[0] * v2[1] - v2[0] * v1[1];
  const keys = new Set<string>();
  for (const [x, y] of corners) {
    let f = (v2[1] * x - v2[0] * y) / det, g = (-v1[1] * x + v1[0] * y) / det;
    f -= Math.floor(f + 1e-6);
    g -= Math.floor(g + 1e-6);
    const r = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
    keys.add(`${r(f)},${r(g)}`);
  }
  return keys.size;
}

/**
 * All faces of an Archimedean tiling within reach, the mean face area, and the area per corner. Corners closer than
 * 1e-6 are merged (3.12.12 corners sit on two dodecagons), corners one unit apart are joined, and the region finder
 * cuts the edges into faces.
 */
function faces(config: ArchimedeanName, reach: number, half?: readonly [number, number]): { faces: Position[][]; faceArea: number; cornerArea: number } {
  const { corners, v1, v2 } = vertexSet(config);
  const xs: number[] = [], ys: number[] = [];
  const buckets = new Map<number, number[]>();
  const key = (gx: number, gy: number) => (gx + 1_000_000) * 2_000_003 + (gy + 1_000_000);
  const segments: { points: Position[]; closed: boolean }[] = [];
  const near = 1 + 1e-6, BUCKET = 1.01; // buckets wider than `near`, so joined corners are never two buckets apart
  // The faces the region finder cuts are whole only well inside the corners joined, so the corners run 10 past the
  // rectangle as they run 10 past the disc.
  for (const [dx, dy] of lattice(v1, v2, reach + 10, grow(half, 10))) {
    for (const [cx, cy] of corners) {
      const x = cx + dx, y = cy + dy, gx = Math.floor(x / BUCKET), gy = Math.floor(y / BUCKET);
      let repeat = false;
      const joins: number[] = [];
      for (let ox = -1; ox <= 1 && !repeat; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (const j of buckets.get(key(gx + ox, gy + oy)) ?? []) {
            const d = Math.hypot(xs[j]! - x, ys[j]! - y);
            if (d <= 1e-6) { repeat = true; break; }
            if (d <= near) joins.push(j);
          }
          if (repeat) break;
        }
      }
      if (repeat) continue;
      const id = xs.length;
      xs.push(x);
      ys.push(y);
      const list = buckets.get(key(gx, gy));
      if (list) list.push(id); else buckets.set(key(gx, gy), [id]);
      for (const j of joins) segments.push({ points: [[xs[j]!, ys[j]!], [x, y]], closed: false });
    }
  }
  const found = findRegions(segments, { snapMm: 1e-9, minArea: 1e-9 }).map((r) => r.outer);
  const perCell = cornersPerCell(corners, v1, v2), degree = config.split("-").length;
  const det = Math.abs(v1[0] * v2[1] - v1[1] * v2[0]);
  // Euler: faces = edges − corners per cell.
  return { faces: found, faceArea: det / (perCell * (degree / 2 - 1)), cornerArea: det / perCell };
}

export function archimedean(config: ArchimedeanName): UnitBuilder {
  return (reach, _seed, half) => {
    const f = faces(config, reach, half);
    return { tiles: f.faces, unitArea: f.faceArea };
  };
}

/** The Laves dual: one tile per corner, through the centres of the faces around it. */
export function dual(config: ArchimedeanName): UnitBuilder {
  const degree = config.split("-").length;
  return (reach, _seed, half) => {
    const f = faces(config, reach + 4, grow(half, 4));
    const index = new PointIndex(f.faces.length * 4);
    const around: Position[][] = [];
    for (const face of f.faces) {
      let mx = 0, my = 0;
      for (const [x, y] of face) { mx += x; my += y; }
      const c: Position = [mx / face.length, my / face.length];
      for (const [x, y] of face) {
        const id = index.id(x, y);
        (around[id] ??= []).push(c);
      }
    }
    const tiles: Position[][] = [];
    for (let id = 0; id < index.size; id++) {
      const cs = around[id]!;
      if (cs.length !== degree) continue;
      const x = index.xs[id]!, y = index.ys[id]!;
      const angle = cs.map((c) => Math.atan2(c[1] - y, c[0] - x));
      tiles.push(cs.map((_, i) => i).sort((a, b) => angle[a]! - angle[b]!).map((i) => cs[i]!));
    }
    return { tiles, unitArea: f.cornerArea };
  };
}

// ---------------- floors and walls ----------------

/** n × 1 bricks, laid as stairs and turned 45 degrees so the zigzags run upright. */
export const herringbone: UnitBuilder = (reach, _seed, half) => repeat([rect(0, 0, 3, 1), rect(0, 1, 1, 3)], [1, 1], [6, 0], reach, Math.PI / 4, half);

export const basketweave: UnitBuilder = (reach, _seed, half) =>
  repeat([rect(0, 0, 2, 1), rect(0, 1, 2, 1), rect(2, 0, 1, 2), rect(3, 0, 1, 2)], [2, 2], [4, 0], reach, 0, half);

export const twoSquares: UnitBuilder = (reach, _seed, half) => repeat([rect(0, 0, 2, 2), rect(2, 0, 1, 1)], [2, 1], [-1, 2], reach, 0, half);

/**
 * Equal discs (48-gons) in offset rows, each tucked under the row above: a scale is the disc at the origin less the
 * discs at (−1, −1) and (1, −1). Those discs cross it at (−1, 0), (0, −1) and (1, 0), which are corners of all three
 * 48-gons, so the scale is the top half of its own disc and an arc of each lower disc. Shared arcs use the same
 * points in both scales.
 */
const SCALE: Position[] = (() => {
  const n = 48;
  const at = (cx: number, cy: number, i: number): Position => [cx + Math.cos((2 * Math.PI * i) / n), cy + Math.sin((2 * Math.PI * i) / n)];
  const ring: Position[] = [];
  for (let i = 0; i <= n / 2; i++) ring.push(at(0, 0, i)); // (1, 0) over the top to (−1, 0)
  for (let i = n / 4 - 1; i >= 0; i--) ring.push(at(-1, -1, i)); // down to (0, −1)
  for (let i = n / 2 - 1; i > n / 4; i--) ring.push(at(1, -1, i)); // up towards (1, 0)
  return ring;
})();

export const scales: UnitBuilder = (reach, _seed, half) => repeat([SCALE], [2, 0], [1, 1], reach, 0, half);
