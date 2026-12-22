/**
 * Random dots (bosny's pattern): equal discs, each new centre outside every earlier disc, placed until no more fit,
 * later discs on top. A cell is one visible piece of a disc, slivers and all. `placeDiscs` also places the centres the
 * stacked patterns are built round.
 */
import { mergeByLabel, splitAllHoles } from "../../geometry/merge.ts";
import { PackedCurves } from "../../geometry/packed.ts";
import { findRegions } from "../../geometry/regions.ts";
import { createRng, substream } from "../../rng.ts";
import type { Frame, Position } from "../../types.ts";

const DOTS_D0 = 1.0; // calibration disc diameter (mm) ...
export const DOTS_A0 = 0.3432; // ... and the mean visible-piece area it gives on a 100 x 100 mm frame, seed 1
/** Points on a disc's outline, as the paper's `buffer(quad_segs=12)`. */
const CIRCLE_POINTS = 48;
/** The random dots' stream of the step seed (the stacked patterns use 16 to 39). */
const STREAM = 40;
/** Snap grid of the region finder, disc diameters. */
const SNAP = 1e-9;

/** Consecutive failed random tries before the lattice sweep. */
const GIVE_UP = 20_000;
/** Bucket offsets within two of a bucket, nearest first, as (di, dj) pairs. */
const NEAR = (() => {
  const o: [number, number][] = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) o.push([a, b]);
  return o.sort((p, q) => p[0] ** 2 + p[1] ** 2 - (q[0] ** 2 + q[1] ** 2)).flat();
})();

/**
 * Centres of equal discs of diameter `diameterMm`, each at least r = d/2 from every earlier one (so outside every
 * earlier disc), placed until no more fit, over the frame grown by r: dart throwing with a bucket grid until 20 000
 * consecutive misses, then a shuffled, jittered lattice sweep (step r/6) to fill every gap that still fits a centre.
 * As `_dots_discs` in the paper's `tilings.py`, with plotlab's random numbers.
 */
export function placeDiscs(frame: Frame, diameterMm: number, seed: number): Position[] {
  const r = diameterMm / 2, r2 = r * r, rng = createRng(seed);
  const x0 = frame.xMm - r, y0 = frame.yMm - r, x1 = frame.xMm + frame.widthMm + r, y1 = frame.yMm + frame.heightMm + r;
  const cs = r / Math.SQRT2; // a bucket this size holds at most one centre
  const nx = Math.max(1, Math.ceil((x1 - x0) / cs)), ny = Math.max(1, Math.ceil((y1 - y0) / cs));
  const grid = new Int32Array(nx * ny).fill(-1);
  const xs: number[] = [], ys: number[] = [];
  const bucket = (v: number, v0: number, n: number) => Math.min(n - 1, Math.floor((v - v0) / cs));

  const ok = (x: number, y: number) => {
    const i = bucket(x, x0, nx), j = bucket(y, y0, ny);
    // Nearest buckets first: most tries fail on one of them.
    for (let o = 0; o < NEAR.length; o += 2) {
      const a = i + NEAR[o]!, b = j + NEAR[o + 1]!;
      if (a < 0 || a >= nx || b < 0 || b >= ny) continue;
      const q = grid[a * ny + b]!;
      if (q >= 0 && (xs[q]! - x) ** 2 + (ys[q]! - y) ** 2 < r2) return false;
    }
    return true;
  };
  const add = (x: number, y: number) => {
    grid[bucket(x, x0, nx) * ny + bucket(y, y0, ny)] = xs.length;
    xs.push(x);
    ys.push(y);
  };

  for (let fails = 0; fails < GIVE_UP;) {
    const x = x0 + rng() * (x1 - x0), y = y0 + rng() * (y1 - y0);
    if (ok(x, y)) {
      add(x, y);
      fails = 0;
    } else fails++;
  }
  const step = r / 6;
  const gx = Math.ceil((x1 - x0) / step), gy = Math.ceil((y1 - y0) / step);
  const cand = new Float64Array(2 * gx * gy);
  for (let j = 0, k = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++, k += 2) {
      cand[k] = x0 + i * step + rng() * step;
      cand[k + 1] = y0 + j * step + rng() * step;
    }
  }
  const order = new Uint32Array(gx * gy);
  for (let i = 0; i < order.length; i++) order[i] = i;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  for (const k of order) {
    const x = cand[2 * k]!, y = cand[2 * k + 1]!;
    if (x >= x0 && x < x1 && y >= y0 && y < y1 && ok(x, y)) add(x, y);
  }
  return xs.map((x, i): Position => [x, ys[i]!]);
}

// Module-level cache of the last few disc placings: a frame and seed built again (or a unit sample) places once.
const placed = new Map<string, Position[]>();
/** `placeDiscs`, remembered per frame, diameter and seed. */
export function discs(frame: Frame, d: number, seed: number): Position[] {
  const key = `${frame.xMm} ${frame.yMm} ${frame.widthMm} ${frame.heightMm} ${d} ${seed}`;
  let c = placed.get(key);
  if (!c) {
    c = placeDiscs(frame, d, seed);
    if (placed.size >= 8) placed.delete(placed.keys().next().value!);
    placed.set(key, c);
  }
  return c;
}

const STEP = (2 * Math.PI) / CIRCLE_POINTS, COS_HALF = Math.cos(Math.PI / CIRCLE_POINTS);
/** Outline points of a disc of radius 1/2 round the origin, the first at angle 0. */
const OUTLINE: readonly Position[] = Array.from({ length: CIRCLE_POINTS }, (_, i): Position => [Math.cos(i * STEP) / 2, Math.sin(i * STEP) / 2]);

/** (Inradius of the outline polygon)² and (circumradius)², disc diameters. */
const IN2 = (COS_HALF / 2) ** 2, OUT2 = 1 / 4;

/** Whether (dx, dy) from a disc's centre is strictly inside its outline polygon. */
function inDisc(dx: number, dy: number): boolean {
  const r2 = dx * dx + dy * dy;
  if (r2 < IN2) return true;
  if (r2 >= OUT2) return false;
  const a = Math.atan2(dy, dx);
  return 2 * Math.sqrt(r2) * Math.cos(a - (Math.floor(a / STEP) + 0.5) * STEP) < COS_HALF;
}

/**
 * The random-dots cells of the frame, cells about `cellMm` square on average, in mm: the visible pieces of discs of
 * diameter √(cellMm² / DOTS_A0), placed with `placeDiscs` on the seed's own stream, later discs on top.
 *
 * Each disc's whole outline is drawn, bar the stretches inside a later disc: a segment with both ends inside one later
 * disc is left out, while one that crosses into it is kept whole, so the cut runs on past the outline that hides it
 * and crosses it properly (the loose end is pruned). The region finder cuts the frame, each face takes the topmost
 * disc over it, and neighbouring faces with the same disc are merged. No piece is dropped. The few specks no disc's
 * outline polygon covers (where the placing left a gap a hair under its radius, or between the polygons' corners)
 * take the nearest disc, so the cells cover the frame.
 */
export function dotsCells(frame: Frame, cellMm: number, seed: number): Position[][] {
  const d = DOTS_D0 * Math.sqrt((cellMm * cellMm) / DOTS_A0);
  const centres = discs(frame, d, substream(seed, STREAM));
  const n = centres.length;
  // Work in disc diameters round the frame's centre, as the region finder's snap grid is scale-free.
  const cx = frame.xMm + frame.widthMm / 2, cy = frame.yMm + frame.heightMm / 2, hx = frame.widthMm / 2 / d, hy = frame.heightMm / 2 / d;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  centres.forEach(([x, y], i) => {
    xs[i] = (x - cx) / d;
    ys[i] = (y - cy) / d;
  });
  // Buckets one diameter wide: discs that overlap are in neighbouring buckets.
  const bx = Math.ceil(hx) + 1, by = Math.ceil(hy) + 1, nbx = 2 * bx + 1, nby = 2 * by + 1;
  const head = new Int32Array(nbx * nby).fill(-1), next = new Int32Array(n);
  const bucket = (x: number, y: number) => (Math.floor(x) + bx) * nby + Math.floor(y) + by;
  // Pushed in placing order, so each bucket's list runs latest first.
  for (let i = 0; i < n; i++) {
    const b = bucket(xs[i]!, ys[i]!);
    next[i] = head[b]!;
    head[b] = i;
  }
  const near = (x: number, y: number, f: (j: number) => void) => {
    const i0 = Math.floor(x) + bx, j0 = Math.floor(y) + by;
    for (let a = Math.max(0, i0 - 1); a <= Math.min(nbx - 1, i0 + 1); a++) {
      for (let b = Math.max(0, j0 - 1); b <= Math.min(nby - 1, j0 + 1); b++) for (let j = head[a * nby + b]!; j >= 0; j = next[j]!) f(j);
    }
  };

  const curves = new PackedCurves();
  const ox = new Float64Array(CIRCLE_POINTS), oy = new Float64Array(CIRCLE_POINTS), hidden = new Uint8Array(CIRCLE_POINTS);
  const inside = new Uint8Array(CIRCLE_POINTS);
  for (let i = 0; i < n; i++) {
    const x = xs[i]!, y = ys[i]!;
    if (Math.abs(x) - 0.5 >= hx || Math.abs(y) - 0.5 >= hy) continue;
    for (let k = 0; k < CIRCLE_POINTS; k++) {
      ox[k] = x + OUTLINE[k]![0];
      oy[k] = y + OUTLINE[k]![1];
    }
    hidden.fill(0);
    near(x, y, (j) => {
      if (j <= i || (xs[j]! - x) ** 2 + (ys[j]! - y) ** 2 >= 1) return;
      for (let k = 0; k < CIRCLE_POINTS; k++) inside[k] = inDisc(ox[k]! - xs[j]!, oy[k]! - ys[j]!) ? 1 : 0;
      for (let k = 0; k < CIRCLE_POINTS; k++) if (inside[k] && inside[(k + 1) % CIRCLE_POINTS]) hidden[k] = 1;
    });
    // Segment k runs from point k to point k + 1.
    const start = hidden.indexOf(1);
    if (start < 0) {
      curves.push({ points: Array.from({ length: CIRCLE_POINTS }, (_, k): Position => [ox[k]!, oy[k]!]), closed: true });
      continue;
    }
    // Runs of shown segments, starting after a hidden one so no run wraps.
    let run: Position[] | null = null;
    for (let s = 1; s <= CIRCLE_POINTS; s++) {
      const k = (start + s) % CIRCLE_POINTS;
      if (hidden[k]) {
        if (run) curves.push({ points: run, closed: false });
        run = null;
        continue;
      }
      run ??= [[ox[k]!, oy[k]!]];
      const k1 = (k + 1) % CIRCLE_POINTS;
      run.push([ox[k1]!, oy[k1]!]);
    }
    if (run) curves.push({ points: run, closed: false });
  }

  const regions = findRegions(curves, { frame: { xMm: -hx, yMm: -hy, widthMm: 2 * hx, heightMm: 2 * hy }, snapMm: SNAP });
  const merged = mergeByLabel(regions, (_, [x, y]) => {
    let top = -1, nearest = -1, best = Infinity;
    near(x, y, (j) => {
      const dx = x - xs[j]!, dy = y - ys[j]!;
      if (j > top && inDisc(dx, dy)) top = j;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) {
        best = d2;
        nearest = j;
      }
    });
    return top >= 0 ? top : nearest;
  });
  // Points the region finder put on the frame's edges land on them exactly in mm too.
  const x0 = frame.xMm, y0 = frame.yMm, x1 = x0 + frame.widthMm, y1 = y0 + frame.heightMm, edge = 1e-6 * d;
  const toMm = (v: number, c: number, lo: number, hi: number) => {
    const m = v * d + c;
    return Math.abs(m - lo) <= edge ? lo : Math.abs(m - hi) <= edge ? hi : m;
  };
  // Every ring and point here is new (from the region finder or the merge), so they are moved in place (#183).
  const cells = splitAllHoles(merged);
  for (const ring of cells) {
    for (const p of ring) {
      p[0] = toMm(p[0], cx, x0, x1);
      p[1] = toMm(p[1], cy, y0, y1);
    }
  }
  return cells;
}
