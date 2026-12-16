/**
 * Stacked-target patterns: bosny's overlapping rings, and ours in his manner (waves, stacked squares, triangles,
 * spirals and mixed shapes), plus ripples. A target is a nest of shapes one band apart round a centre; targets are
 * laid one on another, later on top, and a cell is a visible piece of one band of one target.
 *
 * The paper builds these by subtracting shapes (`_stack` in its `mosaics.py`). Here every target's outlines are drawn
 * (only the parts no later target hides: those could only be merged away again), the region finder cuts the plane,
 * each face is labelled with the topmost target over it and that target's band, and neighbouring faces with the same
 * label are merged: the same cells. Pieces of 1e-4 unit² or less (a band is 1 unit wide) are dropped, as in the paper.
 *
 * Ripples are rings round random seeds, each cut off at its seed's Voronoi cell; slivers join a neighbouring piece of
 * the same cell instead of being dropped.
 */
import { Delaunay } from "d3-delaunay";
import { interiorPoint, mergeByLabel, mergeSmall, splitHoles } from "../../geometry/merge.ts";
import { findRegions, type Curve, type Region } from "../../geometry/regions.ts";
import { createRng } from "../../rng.ts";
import type { Frame, Position } from "../../types.ts";
import { polygonArea, polygonCentroid } from "../geometry.ts";
import { circle, repeatFaces } from "./curves.ts";
import { placeDiscs } from "./dots.ts";
import type { UnitBuild, UnitBuilder } from "./fit.ts";
import { roundHalfEven, SPIRAL_CELL, SPIRAL_STEPS } from "./lines.ts";

/** Bands a random target has, centre not counted: RINGS_MIN to RINGS_MAX. */
const RINGS_MIN = 2, RINGS_MAX = 7;
/** Bands of each wave target. */
const WAVES_BANDS = 3;
/** Ripple seeds are at least this far apart (band widths), and every point is about this close to one. */
const RIPPLES_GAP = 3;
/** Visible pieces this small (unit², a band is 1 wide) are dropped. */
const DROP = 1e-4;
/** Ripple pieces under this (unit²) join a neighbour. */
const RIPPLE_SLIVER = 0.05;
/** Points on a circle, as the paper's `buffer(quad_segs=24)`. */
const CIRCLE_POINTS = 96;
/** Labels: target index × STRIDE + piece index within the target. */
const STRIDE = 1024;
/** Segments a line is cut into blocks of, for hiding. */
const BLOCK = 16;
/** Cells with their centroid within this distance of the centre (unit lengths) give the unit area, as the paper's `_sampled_unit`. */
const SAMPLE_NEAR = 40;
/** Snap grid of the region finder, unit lengths. */
const SNAP = 1e-9;

type Shape = "circle" | "square" | "triangle" | "spiral";

interface Target {
  x: number;
  y: number;
  shape: Shape;
  /** Bands round the centre; the outline is band k's. */
  k: number;
  cos: number;
  sin: number;
  mirror: boolean;
  /** Inradius and circumradius of the outline. */
  inr: number;
  circ: number;
  hull?: Position[];
}

function target(x: number, y: number, shape: Shape, k: number, turnDeg = 0, mirror = false): Target {
  const t = (turnDeg * Math.PI) / 180, outer = 0.5 + k;
  const [inr, circ] =
    shape === "square" ? [outer, outer * Math.SQRT2] : shape === "triangle" ? [outer, 2 * outer] : [outer * Math.cos(Math.PI / CIRCLE_POINTS), outer];
  return { x, y, shape, k, cos: Math.cos(t), sin: Math.sin(t), mirror, inr, circ };
}

/** The outline of band b (0 is the centre), counter-clockwise (y up). */
function outline(t: Target, b: number): Position[] {
  if (t.shape === "square") {
    const h = 0.5 + b;
    return ([[h, -h], [h, h], [-h, h], [-h, -h]] as const).map(([u, v]): Position => [t.x + u * t.cos - v * t.sin, t.y + u * t.sin + v * t.cos]);
  }
  if (t.shape === "triangle") {
    const r = 1 + 2 * b;
    return [90, 210, 330].map((a): Position => {
      const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
      return [t.x + r * (c * t.cos - s * t.sin), t.y + r * (s * t.cos + c * t.sin)];
    });
  }
  return circle(t.x, t.y, 0.5 + b, CIRCLE_POINTS).points;
}

const hull = (t: Target) => (t.hull ??= outline(t, t.k));

const STEP = (2 * Math.PI) / CIRCLE_POINTS, COS_HALF = Math.cos(Math.PI / CIRCLE_POINTS);
/** Edge normals of a triangle with a corner at 90°: towards the edge midpoints at 30°, 150° and 270°. */
const TRI_NORMALS = [30, 150, 270].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)] as const);

/**
 * The size of the smallest outline of the target's shape through p, in the outlines' own measure: p is inside band
 * b's outline exactly when this is at most 0.5 + b. For a circle it is the radius of the 96-gon through p.
 */
function gauge(t: Target, px: number, py: number): number {
  const dx = px - t.x, dy = py - t.y;
  if (t.shape === "square") {
    const u = dx * t.cos + dy * t.sin, v = -dx * t.sin + dy * t.cos;
    return Math.max(Math.abs(u), Math.abs(v));
  }
  if (t.shape === "triangle") {
    let g = -Infinity;
    for (const [c, s] of TRI_NORMALS) g = Math.max(g, dx * (c * t.cos - s * t.sin) + dy * (s * t.cos + c * t.sin));
    return g;
  }
  const r = Math.hypot(dx, dy);
  if (r === 0) return 0;
  const a = Math.atan2(dy, dx);
  return (r * Math.cos(a - (Math.floor(a / STEP) + 0.5) * STEP)) / COS_HALF;
}

const contains = (t: Target, px: number, py: number) => gauge(t, px, py) <= 0.5 + t.k;

// ---------------- the spiral inside a stacked spiral target ----------------

/** Cut indices of each turn of the spiral (as `spiralCells` in lines.ts), and the cells before each turn. */
const SPIRAL_CUTS: number[][] = [], SPIRAL_BEFORE: number[] = [];
for (let n = 0, before = 1; n <= RINGS_MAX; n++) {
  const m = Math.max(1, roundHalfEven((2 * Math.PI * (n + 1)) / SPIRAL_CELL));
  SPIRAL_CUTS.push(Array.from({ length: m + 1 }, (_, i) => n * SPIRAL_STEPS + roundHalfEven((i * SPIRAL_STEPS) / m)));
  SPIRAL_BEFORE.push(before);
  before += m;
}

/** The k-th point of the spiral r = θ / 2π, one band a turn. */
function spiralPoint(k: number): Position {
  const a = (2 * Math.PI * k) / SPIRAL_STEPS;
  return [(k / SPIRAL_STEPS) * Math.cos(a), (k / SPIRAL_STEPS) * Math.sin(a)];
}

/** A point of the spiral's own space, placed: mirrored if the target is, turned, moved to the centre. */
function place(t: Target, [u, v]: Position): Position {
  if (t.mirror) u = -u;
  return [t.x + u * t.cos - v * t.sin, t.y + u * t.sin + v * t.cos];
}

/** Where the ray from the origin at angle a meets the spiral's chord from point i to i + 1, as a distance. */
function chordRadius(i: number, ca: number, sa: number): number {
  const [x0, y0] = spiralPoint(i), [x1, y1] = spiralPoint(i + 1);
  const ex = x1 - x0, ey = y1 - y0;
  return (x0 * ey - y0 * ex) / (ca * ey - sa * ex);
}

/** Which of the spiral's cells (0 the centre, then turn by turn) holds the point. */
function spiralPiece(t: Target, px: number, py: number): number {
  const dx = px - t.x, dy = py - t.y;
  let u = dx * t.cos + dy * t.sin;
  const v = -dx * t.sin + dy * t.cos;
  if (t.mirror) u = -u;
  const r = Math.hypot(u, v);
  let a = Math.atan2(v, u);
  if (a < 0) a += 2 * Math.PI;
  const ca = Math.cos(a), sa = Math.sin(a);
  const f = Math.min(SPIRAL_STEPS - 1, Math.floor((a / (2 * Math.PI)) * SPIRAL_STEPS));
  const at = (m: number) => chordRadius(m * SPIRAL_STEPS + f, ca, sa);
  // The turn m whose band (between the spiral at turn m and at turn m + 1) holds the point; −1 is the centre.
  let m = Math.floor(r - a / (2 * Math.PI));
  while (m >= 0 && at(m) > r) m--;
  while (at(m + 1) <= r) m++;
  if (m < 0) return 0;
  m = Math.min(m, RINGS_MAX);
  const cuts = SPIRAL_CUTS[m]!, along = m * SPIRAL_STEPS + (a / (2 * Math.PI)) * SPIRAL_STEPS;
  let c = 0;
  while (c + 2 < cuts.length && cuts[c + 1]! <= along) c++;
  return SPIRAL_BEFORE[m]! + c;
}

/** The spiral target's lines in its own space: the spiral out past the disc, and the cuts across each turn. */
// Module-level cache: one set of lines for each band count.
const spiralCache: Position[][][] = [];
function spiralLines(k: number): Position[][] {
  if (spiralCache[k]) return spiralCache[k];
  const end = Math.ceil((0.5 + k) * SPIRAL_STEPS) + 1;
  const lines: Position[][] = [Array.from({ length: end + 1 }, (_, i) => spiralPoint(i))];
  for (let n = 0; n <= k; n++) {
    for (const c of SPIRAL_CUTS[n]!) if (c / SPIRAL_STEPS < 0.5 + k) lines.push([spiralPoint(c), spiralPoint(c + SPIRAL_STEPS)]);
  }
  return (spiralCache[k] = lines);
}

/** Which piece of the target holds the point: its band, or its spiral cell; −1 if outside it. */
function pieceAt(t: Target, px: number, py: number): number {
  const g = gauge(t, px, py);
  if (g > 0.5 + t.k) return -1;
  if (t.shape === "spiral") return spiralPiece(t, px, py);
  return Math.max(0, Math.ceil(g - 0.5));
}

// ---------------- clipping lines against targets ----------------

/** The span [t0, t1] of a→b inside a convex counter-clockwise polygon (Cyrus–Beck), or null. */
function spanInside(ax: number, ay: number, bx: number, by: number, poly: Position[]): [number, number] | null {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  for (let i = 0, n = poly.length; i < n; i++) {
    const [x0, y0] = poly[i]!, [x1, y1] = poly[(i + 1) % n]!;
    const ex = x1 - x0, ey = y1 - y0;
    const num = ex * (ay - y0) - ey * (ax - x0), den = ex * dy - ey * dx;
    if (den === 0) {
      if (num < 0) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

/** Distance from (px, py) to the segment a→b, squared. */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
}

/**
 * Adds to `out` the parts of the polyline that are inside the outline of `own` (if given) and outside every hider: runs of whole
 * segments, cut where a hider's outline crosses them.
 */
function emit(points: Position[], closed: boolean, own: Target | null, hiders: Target[], out: Curve[]): void {
  let run: Position[] | null = null;
  const close = () => {
    if (run) out.push({ points: run, closed: false });
    run = null;
  };
  const n = points.length, segs = closed ? n : n - 1;
  const spans: [number, number][] = [], near: Target[] = [];
  // Segments go in blocks: a block inside one hider is dropped whole, and each segment is tested only against the
  // hiders that come near its block.
  for (let s0 = 0; s0 < segs; s0 += BLOCK) {
    const s1 = Math.min(segs, s0 + BLOCK);
    let lx = Infinity, ly = Infinity, ux = -Infinity, uy = -Infinity;
    for (let s = s0; s <= s1; s++) {
      const [x, y] = points[s % n]!;
      if (x < lx) lx = x;
      if (x > ux) ux = x;
      if (y < ly) ly = y;
      if (y > uy) uy = y;
    }
    const bx = (lx + ux) / 2, by = (ly + uy) / 2, br = Math.hypot(ux - lx, uy - ly) / 2;
    near.length = 0;
    let gone = false;
    for (const t of hiders) {
      const d = Math.hypot(t.x - bx, t.y - by);
      if (d + br <= t.inr) {
        gone = true;
        break;
      }
      if (d < br + t.circ) near.push(t);
    }
    if (gone) {
      close();
      continue;
    }
    for (let s = s0; s < s1; s++) {
      const a = points[s]!, b = points[(s + 1) % n]!;
      let lo = 0, hi = 1;
      const ownIn2 = own ? own.inr * own.inr : 0;
      if (own && ((a[0] - own.x) ** 2 + (a[1] - own.y) ** 2 > ownIn2 || (b[0] - own.x) ** 2 + (b[1] - own.y) ** 2 > ownIn2)) {
        const inside = spanInside(a[0], a[1], b[0], b[1], hull(own));
        if (!inside) lo = hi = 0;
        else [lo, hi] = inside;
      }
      spans.length = 0;
      let hidden = lo >= hi;
      for (let h = 0; h < near.length && !hidden; h++) {
        const t = near[h]!;
        const da = (a[0] - t.x) ** 2 + (a[1] - t.y) ** 2, db = (b[0] - t.x) ** 2 + (b[1] - t.y) ** 2, in2 = t.inr * t.inr;
        let span: [number, number] | null = [0, 1];
        if (da > in2 || db > in2) {
          if (segDist2(t.x, t.y, a[0], a[1], b[0], b[1]) >= t.circ * t.circ) continue;
          span = spanInside(a[0], a[1], b[0], b[1], hull(t));
          if (!span) continue;
        }
        if (span[0] <= lo && span[1] >= hi) {
          hidden = true;
          // The next segment is likely hidden by the same target: try it first.
          if (h) [near[0], near[h]] = [t, near[0]!];
        } else spans.push(span);
      }
      // The visible spans: [lo, hi] less the hidden ones.
      const visible: [number, number][] = [];
      if (!hidden) {
        spans.sort((p, q) => p[0] - q[0]);
        let from = lo;
        for (const [t0, t1] of spans) {
          if (t0 > from) visible.push([from, Math.min(t0, hi)]);
          from = Math.max(from, t1);
          if (from >= hi) break;
        }
        if (from < hi) visible.push([from, hi]);
      }
      if (!visible.length) close();
      const at = (t: number): Position => (t === 0 ? a : t === 1 ? b : [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      for (const [t0, t1] of visible) {
        if (run && t0 === 0) run.push(at(t1));
        else {
          close();
          run = [at(t0), at(t1)];
        }
        if (t1 !== 1) close();
      }
    }
  }
  close();
}

// ---------------- the stack ----------------

/** Targets bucketed by centre, in squares at least as wide as the largest target. */
class Buckets {
  readonly size: number;
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly targets: Target[]) {
    this.size = targets.reduce((m, t) => Math.max(m, t.circ), 1e-9);
    targets.forEach((t, i) => {
      const key = this.key(Math.floor(t.x / this.size), Math.floor(t.y / this.size));
      const c = this.cells.get(key);
      if (c) c.push(i);
      else this.cells.set(key, [i]);
    });
  }
  private key(i: number, j: number) {
    return (i + 0x8000) * 0x10000 + (j + 0x8000);
  }
  /** Indices of the targets with a centre within `reach` of (x, y)'s square, in no order. */
  near(x: number, y: number, reach: number, f: (i: number) => void) {
    const i0 = Math.floor((x - reach) / this.size), i1 = Math.floor((x + reach) / this.size);
    const j0 = Math.floor((y - reach) / this.size), j1 = Math.floor((y + reach) / this.size);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of this.cells.get(this.key(i, j)) ?? []) f(k);
  }
  /** The index of the topmost (last) target over (x, y), or −1. */
  top(x: number, y: number): number {
    let best = -1;
    this.near(x, y, this.size, (k) => {
      if (k > best && contains(this.targets[k]!, x, y)) best = k;
    });
    return best;
  }
}

/** The rectangle [−hx, hx] × [−hy, hy] as a frame. */
const box = (hx: number, hy: number): Frame => ({ xMm: -hx, yMm: -hy, widthMm: 2 * hx, heightMm: 2 * hy });

/** Hole-free visible pieces of the targets (later on top) inside the rectangle, over 1e-4 unit² each. */
function stack(targets: Target[], hx: number, hy: number): Position[][] {
  const buckets = new Buckets(targets), curves: Curve[] = [];
  targets.forEach((t, i) => {
    if (Math.abs(t.x) - t.circ > hx || Math.abs(t.y) - t.circ > hy) return;
    const later: Target[] = [];
    let covered = false;
    buckets.near(t.x, t.y, t.circ + buckets.size, (j) => {
      if (j <= i || covered) return;
      const u = targets[j]!, d = Math.hypot(u.x - t.x, u.y - t.y);
      if (d + t.circ <= u.inr) covered = true;
      else if (d < t.circ + u.circ) later.push(u);
    });
    if (covered) return;
    // Later targets hide in drawing order, latest first: the top one hides most.
    later.reverse();
    const lines = (points: () => Position[], closed: boolean, reach: number, own: Target | null) => {
      const hiders: Target[] = [];
      for (const u of later) {
        const d = Math.hypot(u.x - t.x, u.y - t.y);
        if (d + reach <= u.inr) return; // wholly hidden
        if (d < reach + u.circ) hiders.push(u);
      }
      emit(points(), closed, own, hiders, curves);
    };
    if (t.shape === "spiral") {
      lines(() => hull(t), true, t.circ, null);
      for (const l of spiralLines(t.k)) lines(() => l.map((p) => place(t, p)), false, t.circ, t);
    } else {
      for (let b = 0; b <= t.k; b++) {
        const reach = t.shape === "square" ? (0.5 + b) * Math.SQRT2 : t.shape === "triangle" ? 1 + 2 * b : 0.5 + b;
        lines(() => outline(t, b), true, reach, null);
      }
    }
  });
  const regions = findRegions(curves, { frame: box(hx, hy), snapMm: SNAP });
  const merged = mergeByLabel(regions, (_, [x, y]) => {
    const i = buckets.top(x, y);
    return i < 0 ? -1 : i * STRIDE + pieceAt(targets[i]!, x, y);
  });
  return merged.flatMap(splitHoles).filter((p) => polygonArea(p) > DROP);
}

/** The seed of stream `stream` of a step seed, as lines.ts makes the hexagonal Truchet's. */
const substream = (seed: number, stream: number) => (Math.imul(seed, 0x9e3779b1) + stream) >>> 0;

/** Streams of each random family, four apart: centres, bands, turns, shapes. */
const STREAMS = { circle: 16, square: 20, triangle: 24, spiral: 28, mixed: 32, ripples: 36 } as const;

/** The largest circumradius a random target of the shape can have. */
const largest = (shape: Shape | "mixed") => (shape === "triangle" || shape === "mixed" ? 2 : shape === "square" ? Math.SQRT2 : 1) * (0.5 + RINGS_MAX);

/**
 * Random targets over the rectangle grown by the largest target: centres as the random dots, spaced so the smallest
 * target (RINGS_MIN bands) covers the plane, in placing order; RINGS_MIN to RINGS_MAX bands each, turned at random
 * (0 to 90°). "circle": concentric 96-gons; "square", "triangle": nested squares or equilateral triangles, the centre's
 * inradius 1/2; "spiral": a spiral of one band a turn, cut off at the circle of the same size, every other one
 * mirrored; "mixed": circles, squares and triangles at random.
 */
function randomTargets(hx: number, hy: number, seed: number, shape: Shape | "mixed"): Target[] {
  const s = STREAMS[shape], cover = 0.5 + RINGS_MIN;
  const grow = largest(shape);
  const centres = placeDiscs(box(hx + grow, hy + grow), 2 * cover, substream(seed, s));
  const bands = createRng(substream(seed, s + 1)), turns = createRng(substream(seed, s + 2)), kinds = createRng(substream(seed, s + 3));
  const SHAPES = ["circle", "square", "triangle"] as const;
  return centres.map(([x, y], i) => {
    const k = RINGS_MIN + Math.floor(bands() * (RINGS_MAX - RINGS_MIN + 1));
    const turn = turns() * 90;
    const kind = shape === "mixed" ? SHAPES[Math.floor(kinds() * 3)]! : shape;
    return target(x, y, kind, k, turn, kind === "spiral" && i % 2 === 1);
  });
}

/** Targets of WAVES_BANDS bands on a lattice, a row at a time down the page: each row hides the lower half of the row above. */
function waveTargets(hx: number, hy: number): Target[] {
  const big = 0.5 + WAVES_BANDS, out: Target[] = [];
  const j0 = Math.floor((-hy - big) / (big / 2)), j1 = Math.ceil((hy + big) / (big / 2));
  for (let j = j0; j <= j1; j++) {
    const shift = big * (((j % 2) + 2) % 2);
    for (let i = Math.floor((-hx - big - shift) / (2 * big)); i <= Math.ceil((hx + big - shift) / (2 * big)); i++) {
      out.push(target(2 * big * i + shift, (big / 2) * j, "circle", WAVES_BANDS));
    }
  }
  return out;
}

/**
 * Rings one band apart round random seeds (RIPPLES_GAP apart, as the random dots), each cut off at its seed's Voronoi
 * cell. Pieces under RIPPLE_SLIVER join the neighbouring piece of the same cell they share the longest edge with.
 */
const rippleCells: Cells = (wx, wy, seed) => {
  // A Voronoi cell reaches about RIPPLES_GAP from its seed, so a cell meeting the rectangle is inside this one. Seeds
  // are placed over at least the unit sample's rectangle, as for the random targets.
  const m = 3 * RIPPLES_GAP, hx = wx + m, hy = wy + m, grow = 2 * RIPPLES_GAP;
  const domain = box(Math.max(hx, SAMPLE_NEAR + m) + grow, Math.max(hy, SAMPLE_NEAR + m) + grow);
  const centres = placeDiscs(domain, 2 * RIPPLES_GAP, substream(seed, STREAMS.ripples));
  const pad = RIPPLES_GAP + 1, flat = centres.flat();
  const delaunay = new Delaunay(flat);
  const vor = delaunay.voronoi([domain.xMm - pad, domain.yMm - pad, domain.xMm + domain.widthMm + pad, domain.yMm + domain.heightMm + pad]);
  const curves: Curve[] = [];
  centres.forEach(([x, y], i) => {
    const cell = vor.cellPolygon(i);
    if (!cell) return;
    let poly = cell.slice(0, -1).map(([px, py]): Position => [px, py]);
    let lx = Infinity, ly = Infinity, ux = -Infinity, uy = -Infinity, far = 0, area = 0;
    for (let k = 0; k < poly.length; k++) {
      const [px, py] = poly[k]!, [qx, qy] = poly[(k + 1) % poly.length]!;
      lx = Math.min(lx, px);
      ux = Math.max(ux, px);
      ly = Math.min(ly, py);
      uy = Math.max(uy, py);
      far = Math.max(far, Math.hypot(px - x, py - y));
      area += px * qy - qx * py;
    }
    if (ux < -hx || lx > hx || uy < -hy || ly > hy) return;
    if (area < 0) poly = poly.reverse();
    curves.push({ points: poly, closed: true });
    // The cell as an outline to clip the rings to: its inradius round the seed lets most ring segments skip the clip.
    let inr = Infinity;
    for (let k = 0; k < poly.length; k++) {
      const [px, py] = poly[k]!, [qx, qy] = poly[(k + 1) % poly.length]!;
      inr = Math.min(inr, Math.abs((qx - px) * (y - py) - (qy - py) * (x - px)) / Math.hypot(qx - px, qy - py));
    }
    const cellT = { ...target(x, y, "circle", 0), inr, hull: poly };
    for (let b = 0; b < Math.ceil(far + 0.5); b++) emit(circle(x, y, 0.5 + b, CIRCLE_POINTS).points, true, cellT, [], curves);
  });
  const ring = target(0, 0, "circle", 0);
  let hint = 0;
  const site = (px: number, py: number) => (hint = delaunay.find(px, py, hint));
  const label = (px: number, py: number) => {
    const i = site(px, py);
    ring.x = centres[i]![0];
    ring.y = centres[i]![1];
    return i * STRIDE + Math.max(0, Math.ceil(gauge(ring, px, py) - 0.5));
  };
  const pieces = mergeByLabel(findRegions(curves, { frame: box(hx, hy), snapMm: SNAP }), (_, [px, py]) => label(px, py))
    .flatMap(splitHoles)
    .filter((p) => polygonArea(p) > 1e-12);
  const bySite = new Map<number, Region[]>();
  for (const p of pieces) {
    const [px, py] = interiorPoint({ outer: p, holes: [] });
    const i = site(px, py), group = bySite.get(i);
    if (group) group.push({ outer: p, holes: [] });
    else bySite.set(i, [{ outer: p, holes: [] }]);
  }
  return [...bySite.values()].flatMap((g) => mergeSmall(g, RIPPLE_SLIVER).flatMap(splitHoles));
};

/**
 * Cells covering the rectangle [−hx, hx] × [−hy, hy]; every cell that meets it is whole. (The plane is cut over a
 * larger rectangle, and the cells across that one's edge are cut short.)
 */
type Cells = (hx: number, hy: number, seed: number) => Position[][];

// Module-level cache: the unit area depends only on the family and seed; fitToFrame asks twice per call.
const units = new Map<string, number>();

/**
 * The mean area of the cells with their centroid within 40 of the centre, in one fixed sample, so the unit does not
 * depend on the frame.
 */
function unitOf(name: string, seed: number, cells: Cells): number {
  const key = `${name} ${seed}`;
  let unit = units.get(key);
  if (unit === undefined) {
    const near = cells(SAMPLE_NEAR, SAMPLE_NEAR, seed).filter((c) => Math.hypot(...polygonCentroid(c)) < SAMPLE_NEAR);
    unit = near.reduce((s, c) => s + polygonArea(c), 0) / near.length;
    if (units.size > 32) units.clear();
    units.set(key, unit);
  }
  return unit;
}

/** A builder from a cells function, covering the frame (or the square round the disc of radius `reach`). */
function stacked(name: string, cells: Cells): UnitBuilder {
  return (reach, seed, half): UnitBuild => {
    const [hx, hy] = half ?? [reach, reach];
    return { tiles: cells(hx, hy, seed), unitArea: unitOf(name, seed, cells) };
  };
}

/**
 * Stacked random targets of one shape. A cell is at most a target across, so the plane is cut that much wider than
 * asked. Targets are placed over at least the unit sample's rectangle, so a frame no bigger than the sample is cut
 * from the very targets its unit area was measured on: the cells then average the size asked for, give or take the
 * frame's edge, whatever the seed. (The paper's frame and sample are nearly the same draw too: its centres are placed
 * over a square scaled to each, from the same random numbers.)
 */
const randomStack = (shape: Shape | "mixed"): Cells => (wx, wy, seed) => {
  const m = 2 * largest(shape), hx = wx + m, hy = wy + m;
  return stack(randomTargets(Math.max(hx, SAMPLE_NEAR + m), Math.max(hy, SAMPLE_NEAR + m), seed, shape), hx, hy);
};

export const rings: UnitBuilder = stacked("rings", randomStack("circle"));

/** Wave cells over the rectangle: each row of targets is a copy of the one two rows up, so the pattern is periodic. */
const waveCells: Cells = (wx, wy) => {
  const m = 2 * (0.5 + WAVES_BANDS);
  return stack(waveTargets(wx + m, wy + m), wx + m, wy + m);
};
/** The waves' lattice: one target along a row, and on to the next row (half a target along, a quarter down). */
const WAVE_V1 = [2 * (0.5 + WAVES_BANDS), 0] as const, WAVE_V2 = [0.5 + WAVES_BANDS, (0.5 + WAVES_BANDS) / 2] as const;
// Module-level cache: the waves take no seed, so their faces and unit area are found once per process.
let waveFaces: Position[][] | null = null;

/**
 * Waves: the faces of one lattice cell, cut from a patch of the stack, copied across the lattice (the same cells as
 * cutting the whole frame, far quicker). The unit area is sampled as for the random stacks, as the paper does.
 */
export const waves: UnitBuilder = (reach) => {
  waveFaces ??= waveCells(4 * WAVE_V1[0], 4 * WAVE_V1[0], 0);
  return { tiles: repeatFaces(waveFaces, WAVE_V1, WAVE_V2, reach).tiles, unitArea: unitOf("waves", 0, waveCells) };
};
export const squares: UnitBuilder = stacked("squares", randomStack("square"));
export const triangles: UnitBuilder = stacked("triangles", randomStack("triangle"));
export const spirals: UnitBuilder = stacked("spirals", randomStack("spiral"));
export const mixed: UnitBuilder = stacked("mixed", randomStack("mixed"));
export const ripples: UnitBuilder = stacked("ripples", rippleCells);
