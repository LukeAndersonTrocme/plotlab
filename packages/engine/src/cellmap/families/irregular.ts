/**
 * Irregular tilings: jigsaw pieces, L-trominoes, plus pentominoes and a quadtree of squares. Each builder fills the
 * frame's own rectangle (or the reach disc's square when no frame is given) with one tile to spare all round, and
 * returns tiles in unit space around the origin and the mean area of one whole tile, which is 1 for all four.
 */
import { createRng } from "../../rng.ts";
import type { Position } from "../../types.ts";
import { substream } from "./dots.ts";
import type { UnitBuilder } from "./fit.ts";

/** Random streams of the step seed, one per tiling, apart from the other families' (4, 16 to 39, 40). */
const JIGSAW_STREAM = 44, L_TROMINO_STREAM = 45, QUADTREE_STREAM = 46;

/** Half width and half height to fill, unit lengths: the frame's, or the square round the reach disc. */
const extent = (reach: number, half?: readonly [number, number]): readonly [number, number] => half ?? [reach, reach];

// ---------------- jigsaw ----------------

/**
 * One tab along a unit edge: (distance along it, bulge off it). The paper's head reaches 0.3 deep, where the heads of
 * two tabs bulging into the same piece from neighbouring sides meet corner to corner and pinch the piece in two at a
 * point; 0.29 leaves a neck 0.01 wide, so every piece is one simple ring.
 */
const HEAD = 0.29;
const TAB: readonly (readonly [number, number])[] = [[0.4, 0], [0.4, 0.12], [0.3, 0.12], [0.3, HEAD], [0.7, HEAD], [0.7, 0.12], [0.6, 0.12], [0.6, 0]];

/** Unit squares whose every edge carries a tab, bulging one way or the other at random. Tabs move area between neighbours, so a piece averages 1. */
export const jigsaw: UnitBuilder = (reach, seed, half) => {
  const [hx, hy] = extent(reach, half);
  // Squares [x, x + 1] × [y, y + 1] on the integer grid, a whole square beyond the frame all round: tabs reach HEAD into a neighbour.
  const x0 = Math.floor(-hx) - 1, y0 = Math.floor(-hy) - 1, nx = Math.ceil(hx) + 1 - x0, ny = Math.ceil(hy) + 1 - y0;
  const rng = createRng(substream(seed, JIGSAW_STREAM));
  const flip = () => (rng() < 0.5 ? -1 : 1);
  // Which way each tab bulges: horizontal edges (ny + 1 rows of nx) towards +y on 1, vertical edges (ny rows of nx + 1) towards +x.
  const hs = Int8Array.from({ length: (ny + 1) * nx }, flip), vs = Int8Array.from({ length: ny * (nx + 1) }, flip);
  /** The edge from (x, y) to (x + 1, y), bar its far end. */
  const hedge = (r: number, c: number): Position[] => {
    const x = x0 + c, y = y0 + r, s = hs[r * nx + c]!;
    return [[x, y], ...TAB.map(([t, d]): Position => [x + t, y + s * d])];
  };
  /** The edge from (x, y) to (x, y + 1), bar its far end. */
  const vedge = (r: number, c: number): Position[] => {
    const x = x0 + c, y = y0 + r, s = vs[r * (nx + 1) + c]!;
    return [[x, y], ...TAB.map(([t, d]): Position => [x + s * d, y + t])];
  };
  const tiles: Position[][] = [];
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      const bottom = hedge(r + 1, c), left = vedge(r, c);
      tiles.push([
        ...hedge(r, c), ...vedge(r, c + 1),
        [x0 + c + 1, y0 + r + 1], ...bottom.slice(1).reverse(),
        [x0 + c, y0 + r + 1], ...left.slice(1).reverse(),
      ]);
    }
  }
  return { tiles, unitArea: 1 };
};

// ---------------- L-trominoes ----------------

const L_U = 1 / Math.sqrt(3);
/** Two L-trominoes filling a 2 × 3 block, in units of L_U (three squares each, so area 3·L_U² = 1). */
const L_PAIR: readonly (readonly Position[])[] = [
  [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]],
  [[1, 1], [2, 1], [2, 3], [0, 3], [0, 2], [1, 2]],
];

/** 2 × 3 blocks of two L-trominoes each, every block mirrored left to right or not at random. */
export const lTromino: UnitBuilder = (reach, seed, half) => {
  const [hx, hy] = extent(reach, half);
  const bw = 2 * L_U, bh = 3 * L_U;
  // Blocks start at x = (c + ½)·bw and y = r·bh, the paper's phase; one block to spare all round.
  const c0 = Math.floor(-hx / bw - 0.5) - 1, c1 = Math.ceil(hx / bw - 1.5) + 1, r0 = Math.floor(-hy / bh) - 1, r1 = Math.ceil(hy / bh);
  const rng = createRng(substream(seed, L_TROMINO_STREAM));
  const tiles: Position[][] = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const flip = rng() < 0.5, bx = (c + 0.5) * bw, by = r * bh;
      for (const shape of L_PAIR) {
        const pts = shape.map(([x, y]): Position => [bx + (flip ? 2 - x : x) * L_U, by + y * L_U]);
        tiles.push(flip ? pts.reverse() : pts);
      }
    }
  }
  return { tiles, unitArea: 1 };
};

// ---------------- plus pentominoes ----------------

const P_U = 1 / Math.sqrt(5);
/** A plus of five squares round its centre, in units of P_U (area 5·P_U² = 1). */
const PLUS: readonly Position[] = [[-0.5, -1.5], [0.5, -1.5], [0.5, -0.5], [1.5, -0.5], [1.5, 0.5], [0.5, 0.5], [0.5, 1.5], [-0.5, 1.5], [-0.5, 0.5], [-1.5, 0.5], [-1.5, -0.5], [-0.5, -0.5]];
/** The paper's phase: its lattice starts at the corner of a 100 × 100 frame, centred here. */
const PLUS_SHIFT = 50;

/** Plus pentominoes centred on ((2i − j)·P_U − 50, (i + 2j)·P_U − 50). No randomness: the seed is not used. */
export const plus: UnitBuilder = (reach, _seed, half) => {
  const [hx, hy] = extent(reach, half);
  // Centres within one plus (3 P_U) of the rectangle, as a = 2i − j and b = i + 2j in units of P_U.
  const a0 = (-hx - 3 * P_U + PLUS_SHIFT) / P_U, a1 = (hx + 3 * P_U + PLUS_SHIFT) / P_U;
  const b0 = (-hy - 3 * P_U + PLUS_SHIFT) / P_U, b1 = (hy + 3 * P_U + PLUS_SHIFT) / P_U;
  // i = (2a + b) / 5 and j = (2b − a) / 5, so their bounds come from the rectangle's corners.
  const i0 = Math.floor((2 * a0 + b0) / 5), i1 = Math.ceil((2 * a1 + b1) / 5), j0 = Math.floor((2 * b0 - a1) / 5), j1 = Math.ceil((2 * b1 - a0) / 5);
  const tiles: Position[][] = [];
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const a = 2 * i - j, b = i + 2 * j;
      if (a < a0 || a > a1 || b < b0 || b > b1) continue;
      tiles.push(PLUS.map(([x, y]): Position => [(a + x) * P_U - PLUS_SHIFT, (b + y) * P_U - PLUS_SHIFT]));
    }
  }
  return { tiles, unitArea: 1 };
};

// ---------------- quadtree ----------------

const QT_DEPTH = 3, QT_SPLIT = 0.5;
/** Expected leaves of one root: e(0) = 1 and e(d + 1) = ½ + ½·4·e(d), so e(3) = 11.5. */
const QT_LEAVES = 11.5;
/** Root side: a root of area QT_LEAVES makes the expected mean leaf area 1. */
const QT_ROOT = Math.sqrt(QT_LEAVES);

/** A grid of square roots, each split into four with probability ½ and its quarters likewise, down to depth 3. */
export const quadtree: UnitBuilder = (reach, seed, half) => {
  const [hx, hy] = extent(reach, half);
  // Roots start at ((c + ½)·side, (r + ½)·side), the paper's phase; one root to spare all round.
  const c0 = Math.floor(-hx / QT_ROOT - 0.5) - 1, c1 = Math.ceil(hx / QT_ROOT - 1.5) + 1;
  const r0 = Math.floor(-hy / QT_ROOT - 0.5) - 1, r1 = Math.ceil(hy / QT_ROOT - 1.5) + 1;
  const rng = createRng(substream(seed, QUADTREE_STREAM));
  const tiles: Position[][] = [];
  const split = (x: number, y: number, s: number, d: number): void => {
    if (d < QT_DEPTH && rng() < QT_SPLIT) {
      const h = s / 2;
      for (const dx of [0, h]) for (const dy of [0, h]) split(x + dx, y + dy, h, d + 1);
    } else tiles.push([[x, y], [x + s, y], [x + s, y + s], [x, y + s]]);
  };
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) split((c + 0.5) * QT_ROOT, (r + 0.5) * QT_ROOT, QT_ROOT, 0);
  return { tiles, unitArea: 1 };
};
