/**
 * Patterns drawn from lines and circles: bosny's (nested diamonds, two diamonds, stained glass, hexagons), and ours
 * in his manner (the Truchet variants, overlapping circles, the spiral). Each builder returns its faces in unit space
 * around the origin and the mean area of one whole face.
 */
import type { Curve } from "../../geometry/regions.ts";
import { createRng } from "../../rng.ts";
import type { Position } from "../../types.ts";
import { pointInPolygon, polygonArea, polygonCentroid } from "../geometry.ts";
import { arc, arcBetween, arrangement, axes, chord, circle, diamond, onEdge, pyMod, round9 } from "./curves.ts";
import type { UnitBuild, UnitBuilder } from "./fit.ts";
import { repeat } from "./periodic.ts";

const R3 = Math.sqrt(3);
/** Faces this small (unit²) are dropped: crumbs where nearly equal points did not quite meet. */
const CRUMB = 1e-9;

// ---------------- bosny's patterns ----------------
// Measured from bosny's pictures, in their pixels, origin at the picture's centre. Both diamond patterns and the stained
// glass repeat on a centred square lattice: a motif at the centre and one at each corner of the picture.

/** Diamonds 50 px apart round each motif, the outer one shared with the four nearest motifs, and axis segments joining the third diamond to the shared one. */
export const diamonds: UnitBuilder = (reach, _seed, half) =>
  arrangement([...[50, 100, 150, 200].map(diamond), ...axes(150, 200)], [200, 200], [200, -200], reach, CRUMB, half);

/** Two diamonds round each motif, the outer one shared. */
export const diamondsTwo: UnitBuilder = (reach, _seed, half) => arrangement([diamond(50), diamond(100)], [100, 100], [100, -100], reach, CRUMB, half);

/**
 * Round each motif: a disc (r 47); a ring (r 147) whose overlaps with the four diagonal neighbours' rings are cut off
 * by straight chords; a twelve-pointed star through the ring's axis points; short arcs (r 100) across each axis, ending
 * on the star; and the cross, broken by the arcs' triangles, running out to the midpoints between motifs.
 */
export const glass: UnitBuilder = (reach, _seed, half) => {
  const r0 = 47, ring = 147, arcR = 100, phi = Math.atan2(37, 93), gap = 200;
  const curves: Curve[] = [circle(0, 0, r0), ...axes(r0, arcR), ...axes(ring, gap)];
  const h = Math.sqrt(ring ** 2 - 2 * (gap / 2) ** 2); // half chord: the chord sits midway between centres 200√2 apart
  const bites: Position[][] = [];
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    bites.push(circle(sx * gap, sy * gap, ring).points);
    const mx = (sx * gap) / 2, my = (sy * gap) / 2, ux = -sy / Math.SQRT2, uy = sx / Math.SQRT2;
    curves.push({ points: [[mx - h * ux, my - h * uy], [mx + h * ux, my + h * uy]], closed: false });
  }
  curves.push(...outside(circle(0, 0, ring).points, bites));
  const star: Position[] = [];
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2;
    star.push([ring * Math.cos(t), ring * Math.sin(t)], [arcR * Math.cos(t + phi), arcR * Math.sin(t + phi)],
      [arcR * Math.cos(t + Math.PI / 2 - phi), arcR * Math.sin(t + Math.PI / 2 - phi)]);
    // 13 angles from −phi to phi, as numpy's linspace makes them (the last exactly phi)
    const step = (2 * phi) / 12;
    const as = Array.from({ length: 13 }, (_, i) => (i === 12 ? phi : -phi + i * step));
    curves.push({ points: as.map((a): Position => [arcR * Math.cos(t + a), arcR * Math.sin(t + a)]), closed: false });
  }
  curves.push({ points: star, closed: true });
  return arrangement(curves, [gap, gap], [gap, -gap], reach, CRUMB, half);
};

/**
 * The parts of a closed polyline outside every polygon in `cuts`, as open polylines: each edge is cut where it
 * crosses a polygon's edge, and the pieces whose midpoint is outside all the polygons are kept and joined.
 */
function outside(ring: Position[], cuts: Position[][]): Curve[] {
  const out: Curve[] = [];
  let run: Position[] | null = null;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p = ring[i]!, q = ring[(i + 1) % n]!;
    const ts = [0, 1];
    for (const c of cuts) {
      for (let j = 0, m = c.length; j < m; j++) {
        const t = crossAt(p, q, c[j]!, c[(j + 1) % m]!);
        if (t !== null) ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    const at = (t: number): Position => (t === 0 ? p : t === 1 ? q : [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = ts[k]!, b = ts[k + 1]!;
      if (b <= a) continue;
      const mid = at((a + b) / 2);
      if (cuts.some((c) => pointInPolygon(mid, c))) {
        if (run) out.push({ points: run, closed: false });
        run = null;
        continue;
      }
      if (!run) run = [at(a)];
      run.push(at(b));
    }
  }
  if (run) {
    // The ring starts outside every cut: the last run carries on into the first.
    const first = out[0];
    if (first && first.points[0] === ring[0]) first.points = [...run, ...first.points.slice(1)];
    else out.push({ points: run, closed: false });
  }
  return out;
}

/** Where segment p→q crosses segment a→b, as a fraction of the way along p→q, strictly inside both; null if not. */
function crossAt(p: Position, q: Position, a: Position, b: Position): number | null {
  const rx = q[0] - p[0], ry = q[1] - p[1], sx = b[0] - a[0], sy = b[1] - a[1];
  const d = rx * sy - ry * sx;
  if (d === 0) return null;
  const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / d, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / d;
  return t > 0 && t < 1 && u >= 0 && u <= 1 ? t : null;
}

/** Hexagons with corners left and right, edge to edge, on a 300 × 200 repeat: about 15% taller than regular ones. */
export const hex: UnitBuilder = (reach, _seed, half) =>
  repeat([[[100, 0], [50, 100], [-50, 100], [-100, 0], [-50, -100], [50, -100]]], [150, 100], [0, 200], reach, 0, half);

// ---------------- ours, in bosny's manner ----------------

/**
 * One fixed table of turns per seed and stream, so a tile's turn does not depend on reach. Stream 0 is the square
 * Truchets'; the hexagonal one draws from its own stream (as Python does), so the two patterns are not correlated.
 */
const TRUCHET_SIDE = 1024;
// Module-level cache of the last table built (1 MB); fitToFrame builds twice per call with the same seed.
let turns: { seed: number; stream: number; bits: Uint8Array } | null = null;
function turnTable(seed: number, stream = 0): Uint8Array {
  if (turns?.seed !== seed || turns.stream !== stream) {
    const rng = createRng(stream ? (Math.imul(seed, 0x9e3779b1) + stream) >>> 0 : seed), bits = new Uint8Array(TRUCHET_SIDE * TRUCHET_SIDE);
    for (let i = 0; i < bits.length; i++) bits[i] = rng() < 0.5 ? 0 : 1;
    turns = { seed, stream, bits };
  }
  return turns.bits;
}
const turnAt = (bits: Uint8Array, i: number, j: number) => bits[pyMod(i, TRUCHET_SIDE) * TRUCHET_SIDE + pyMod(j, TRUCHET_SIDE)]!;

/**
 * Unit squares, each with quarter arcs (or straight cuts, for the zigzag) at 1/3 and 2/3 round two opposite corners,
 * one of the two ways at random. They end a third of the way along each edge, so they run on into the next tile as
 * ribbons; the tile edges are cell edges, which keeps every cell tile-sized. Five faces a tile: round each of the two
 * corners a sector and a band, and the middle between them. These are the faces the region finder cuts from the grid
 * lines and arcs (every edge is cut at 1/3 and 2/3 only), built a tile at a time: over the square round the disc,
 * or just the unit squares that meet the rectangle when there is one.
 */
function truchetWith(corner: typeof arc): UnitBuilder {
  return (reach, seed, half): UnitBuild => {
    const n = Math.ceil(reach) + 1, bits = turnTable(seed), tiles: Position[][] = [];
    const ni = half ? Math.min(n, Math.ceil(half[0]) + 1) : n, nj = half ? Math.min(n, Math.ceil(half[1]) + 1) : n;
    for (let i = -ni; i < ni; i++) {
      for (let j = -nj; j < nj; j++) {
        // The tile's corners counter-clockwise from (i, j), and which two (opposite) get the arcs.
        const square: Position[] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        const first = turnAt(bits, i, j) ? 0 : 1;
        const middle: Position[] = [];
        for (let q = 0; q < 4; q++) {
          if ((q - first) % 2) { middle.push(square[q]!); continue; }
          const [cx, cy] = square[q]!;
          const inner = corner(cx, cy, 1 / 3, (q * Math.PI) / 2).points, outer = corner(cx, cy, 2 / 3, (q * Math.PI) / 2).points;
          tiles.push([[cx, cy], ...inner], [...outer, ...[...inner].reverse()]);
          middle.push(...[...outer].reverse());
        }
        tiles.push(middle);
      }
    }
    return { tiles, unitArea: 1 / 5 };
  };
}

export const truchet: UnitBuilder = truchetWith(arc);
export const zigzag: UnitBuilder = truchetWith(chord);

const HEX_STREAM = 4;

/**
 * Regular hexagons (side 1, corners left and right), each with arcs of radius 1/3 and 2/3 round three alternate
 * corners, one of the two ways at random: the concentric Truchet on hexagons. Seven faces a hexagon: a sector and a
 * band round each of the three corners, and the middle. Built a hexagon at a time, as the Truchet squares are.
 */
export const hexTruchet: UnitBuilder = (reach, seed, half) => {
  const bits = turnTable(seed, HEX_STREAM);
  const n = Math.ceil(reach / 1.5) + 2, tiles: Position[][] = [];
  // A hexagon (circumradius 1) meets the rectangle only if its centre is within 1 of it: 2 keeps the disc's margin.
  const [bx, by] = half ? [Math.min(reach, half[0]) + 2, Math.min(reach, half[1]) + 2] : [reach + 2, reach + 2];
  const ni = Math.min(n, Math.ceil(bx / 1.5));
  for (let i = -ni; i <= ni; i++) {
    // cy = √3 (j + i/2) within by of 0
    const j0 = Math.max(-2 * n, Math.floor(-by / R3 - i / 2)), j1 = Math.min(2 * n, Math.ceil(by / R3 - i / 2));
    for (let j = j0; j <= j1; j++) {
      const cx = 1.5 * i, cy = R3 * (j + i / 2);
      if (Math.abs(cx) > bx || Math.abs(cy) > by) continue;
      const c = Array.from({ length: 6 }, (_, k): Position => [round9(cx + Math.cos((Math.PI / 3) * k)), round9(cy + Math.sin((Math.PI / 3) * k))]);
      const first = turnAt(bits, i, j), middle: Position[] = [];
      for (let k = 0; k < 6; k++) {
        if ((k - first) % 2) { middle.push(c[k]!); continue; }
        const next = c[(k + 1) % 6]!, prev = c[(k + 5) % 6]!;
        const inner = arcBetween(c[k]!, onEdge(c[k]!, next, 1 / 3), onEdge(c[k]!, prev, 1 / 3)).points;
        const outer = arcBetween(c[k]!, onEdge(c[k]!, next, 2 / 3), onEdge(c[k]!, prev, 2 / 3)).points;
        tiles.push([c[k]!, ...inner], [...outer, ...[...inner].reverse()]);
        middle.push(...[...outer].reverse());
      }
      tiles.push(middle);
    }
  }
  return { tiles, unitArea: (3 * R3) / 2 / 7 };
};

/** Equal circles on a triangular lattice, one radius apart, all drawn: lenses and curved triangles. */
export const flower: UnitBuilder = (reach, _seed, half) => arrangement([circle(0, 0, 1)], [1, 0], [0.5, R3 / 2], reach, CRUMB, half);

/** Points a turn of the spiral; cell length along the band, in band widths. */
export const SPIRAL_STEPS = 720, SPIRAL_CELL = 1.5;

/** Python's round(): halves go to the even neighbour. */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  return x - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(x);
}

/**
 * Cells of an Archimedean spiral band, one band width a turn (r = θ / 2π), out to radius `turnCount` + 1: the centre
 * (its first turn, closed along the x axis), then each turn cut across into cells about SPIRAL_CELL long. Every point
 * is the k-th of one sequence, so cells on neighbouring turns share their edge points exactly. With `half`, only the
 * cells that meet that rectangle are kept.
 */
function spiralCells(turnCount: number, half?: readonly [number, number]): Position[][] {
  const pt = (k: number): Position => {
    const a = (2 * Math.PI * k) / SPIRAL_STEPS;
    return [(k / SPIRAL_STEPS) * Math.cos(a), (k / SPIRAL_STEPS) * Math.sin(a)];
  };
  const range = (a: number, b: number, d = 1) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => a + d * i);
  const cells: Position[][] = [range(0, SPIRAL_STEPS).map(pt)];
  for (let n = 0; n < turnCount; n++) {
    const m = Math.max(1, roundHalfEven((2 * Math.PI * (n + 1)) / SPIRAL_CELL));
    const cuts = Array.from({ length: m + 1 }, (_, i) => n * SPIRAL_STEPS + roundHalfEven((i * SPIRAL_STEPS) / m));
    for (let c = 0; c < m; c++) {
      const a = cuts[c]!, b = cuts[c + 1]!;
      const cell = [...range(a, b).map(pt), ...range(b, a, -1).map((k) => pt(k + SPIRAL_STEPS))];
      if (!half || meets(cell, half)) cells.push(cell);
    }
  }
  return cells;
}

/** True when the ring's bounding box meets the rectangle [−hx, hx] × [−hy, hy]. */
function meets(ring: Position[], [hx, hy]: readonly [number, number]): boolean {
  let lx = Infinity, ly = Infinity, ux = -Infinity, uy = -Infinity;
  for (const [x, y] of ring) {
    if (x < lx) lx = x;
    if (x > ux) ux = x;
    if (y < ly) ly = y;
    if (y > uy) uy = y;
  }
  return lx <= hx && ux >= -hx && ly <= hy && uy >= -hy;
}

/** Mean area of the spiral's cells with their centroid within 40 of the centre, in a fixed sample of 52 turns. */
// Module-level cache: the sample does not depend on the frame or seed, so it is computed once per process.
let spiralUnit = 0;
function spiralUnitArea(): number {
  if (!spiralUnit) {
    const near = spiralCells(52).filter((c) => Math.hypot(...polygonCentroid(c)) < 40);
    spiralUnit = near.reduce((s, c) => s + polygonArea(c), 0) / near.length;
  }
  return spiralUnit;
}

/** One spiral, centred, filling the frame. */
export const spiral: UnitBuilder = (reach, _seed, half) => ({ tiles: spiralCells(Math.ceil(reach * Math.SQRT2) + 2, half), unitArea: spiralUnitArea() });
