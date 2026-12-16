/** Random discs placed to saturation: the centres the random dots and the stacked patterns are built round. */
import { createRng } from "../../rng.ts";
import type { Frame, Position } from "../../types.ts";

/** Consecutive failed random tries before the lattice sweep. */
const GIVE_UP = 20_000;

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
    for (let a = Math.max(0, i - 2); a < Math.min(nx, i + 3); a++) {
      for (let b = Math.max(0, j - 2); b < Math.min(ny, j + 3); b++) {
        const q = grid[a * ny + b]!;
        if (q >= 0 && (xs[q]! - x) ** 2 + (ys[q]! - y) ** 2 < r2) return false;
      }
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
  const order = Uint32Array.from({ length: gx * gy }, (_, i) => i);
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
