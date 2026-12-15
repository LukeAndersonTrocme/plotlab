import { createRng } from "@plotlab/engine";
import { defaultKernel, makeGrid, type Fields, type KernelId } from "./kernels.ts";

/**
 * Gray–Scott feed (F) and kill (k) rates for each pattern (Pearson 1993). The values are the
 * usual ones; only the length scale differs (see DU), which leaves the pattern types alone.
 */
export const PATTERNS = {
  spots: { label: "Spots", F: 0.0367, k: 0.0649 },
  mazes: { label: "Mazes", F: 0.029, k: 0.057 },
  holes: { label: "Holes", F: 0.039, k: 0.058 },
} as const;
export type PatternId = keyof typeof PATTERNS;

/**
 * Simulation cells from one spot or stripe to the next, measured for these presets with the
 * DU below (9.8 for spots, 10.7 for mazes and holes, by the peak of the power spectrum).
 */
export const PX_PER_FEATURE = 10;

/* Diffusion (DU, DV) and the time step (DT) live with the sweep kernels, in kernels.ts. */

export interface GrayScottOptions {
  /** Per-cell source lightness, 0 (dark) .. 1 (light), on the w × h simulation grid. */
  light: Float32Array;
  width: number;
  height: number;
  lightPattern: PatternId;
  darkPattern: PatternId;
  iterations: number;
  seed: number;
  progress?: (fraction: number) => void;
  /** Force a sweep kernel (tests). By default the fastest for this runtime; all agree bit for bit. */
  kernel?: KernelId;
}

/**
 * Run Gray–Scott on a w × h grid and return V (row-major, no border). The source tone sets
 * F and k per cell by interpolating between the dark and the light pattern. Edges reflect
 * (zero flux), so there is no seam.
 *
 * CPU reference (ADR 0006); the sweep runs on the fastest of three bit-identical kernels
 * (kernels.ts: WASM SIMD, sliding-window JS, plain JS). The GPU path (WebGL/WebGPU, one fragment pass per step) is
 * follow-up work and needed before this can run live; it must match this output in tests.
 * State is stored as float32, as a shader would, and the update is plain explicit Euler.
 */
export function grayScott(o: GrayScottOptions): Float32Array {
  const { width: w, height: h } = o;
  // Ghost-cell layout: one border cell all round, refreshed each iteration.
  const W = w + 2, N = W * (h + 2);
  const grid = makeGrid(o.kernel ?? defaultKernel(), N);
  startFields(o, grid);
  let { u, v, u2, v2 } = grid;

  const steps = Math.max(0, Math.round(o.iterations));
  const every = Math.max(1, Math.floor(steps / 50));
  for (let it = 0; it < steps; it++) {
    reflect(u, w, h);
    reflect(v, w, h);
    grid.sweep(u, v, u2, v2, w, 1, h + 1);
    [u, u2] = [u2, u];
    [v, v2] = [v2, v];
    if ((it + 1) % every === 0 && it + 1 < steps) o.progress?.((it + 1) / steps);
  }
  o.progress?.(1);

  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) out.set(v.subarray((y + 1) * W + 1, (y + 1) * W + 1 + w), y * w);
  return out;
}

/**
 * The starting state: U = 1, F and k from the source tone, and a seeded start (random blocks
 * of V about half a feature wide, with a little per-cell noise). Fields in the ghost-cell
 * layout, freshly zeroed.
 */
export function startFields(o: Pick<GrayScottOptions, "light" | "width" | "height" | "lightPattern" | "darkPattern" | "seed">, f: Fields): void {
  const { width: w, height: h } = o;
  const W = w + 2;
  const { u, v, feed, kill } = f;
  u.fill(1);
  const L = PATTERNS[o.lightPattern], D = PATTERNS[o.darkPattern];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = Math.min(1, Math.max(0, o.light[y * w + x]!));
      const i = (y + 1) * W + x + 1;
      feed[i] = D.F + t * (L.F - D.F);
      kill[i] = D.k + t * (L.k - D.k);
    }
  const rng = createRng(o.seed);
  const b = Math.max(2, PX_PER_FEATURE >> 1);
  for (let by = 0; by < h; by += b)
    for (let bx = 0; bx < w; bx += b) {
      if (rng() >= 0.25) continue;
      for (let y = by; y < Math.min(h, by + b); y++)
        for (let x = bx; x < Math.min(w, bx + b); x++) {
          const i = (y + 1) * W + x + 1;
          u[i] = 0.5;
          v[i] = 0.25;
        }
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y + 1) * W + x + 1;
      v[i] = v[i]! + 0.02 * rng();
    }
}

/** Copy the outermost real cells into the border (zero-flux edges). */
export function reflect(a: Float32Array, w: number, h: number): void {
  const W = w + 2;
  a.copyWithin(1, W + 1, W + 1 + w);
  a.copyWithin((h + 1) * W + 1, h * W + 1, h * W + 1 + w);
  for (let y = 0; y < h + 2; y++) {
    a[y * W] = a[y * W + 1]!;
    a[y * W + w + 1] = a[y * W + w]!;
  }
}
