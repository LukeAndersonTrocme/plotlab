import type { CellMap, Kernel, Tap } from "./types.ts";

export type OffsetKernelName = "floyd-steinberg" | "atkinson" | "jarvis-judice-ninke" | "stucki" | "burkes" | "sierra" | "sierra-2" | "sierra-lite";

/** Taps as [dx, dy, numerator] rows over one divisor, so the table reads like the published kernels. */
function fixed(divisor: number, taps: ReadonlyArray<readonly [number, number, number]>): ReadonlyArray<readonly [number, number, number]> {
  return taps.map(([dx, dy, n]) => [dx, dy, n / divisor] as const);
}

/** Error-diffusion kernels: [dx, dy, weight] for a left-to-right scan. */
export const OFFSET_KERNELS: Record<OffsetKernelName, ReadonlyArray<readonly [dx: number, dy: number, w: number]>> = {
  "floyd-steinberg": [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  // Atkinson spreads only 6/8 of the error, which keeps highlights and shadows clean.
  atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
  "jarvis-judice-ninke": fixed(48, [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1]]),
  stucki: fixed(42, [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]]),
  burkes: fixed(32, [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2]]),
  sierra: fixed(32, [[1, 0, 5], [2, 0, 3], [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2], [-1, 2, 2], [0, 2, 3], [1, 2, 2]]),
  "sierra-2": fixed(16, [[1, 0, 4], [2, 0, 3], [-2, 1, 1], [-1, 1, 2], [0, 1, 3], [1, 1, 2], [2, 1, 1]]),
  "sierra-lite": fixed(4, [[1, 0, 2], [-1, 1, 1], [0, 1, 1]]),
};

/** A classic offset kernel on a square grid; dx is mirrored on reversed cells. Taps off the grid or on dropped cells vanish. */
export function offsetKernel(map: CellMap, name: OffsetKernelName): Kernel {
  const grid = map.grid;
  if (!grid) throw new Error("offset kernels need a square grid");
  const offsets = OFFSET_KERNELS[name];
  return {
    taps(i, reversed) {
      const col = grid.colRow[2 * i]!, row = grid.colRow[2 * i + 1]!;
      const out: Tap[] = [];
      for (const [dx, dy, w] of offsets) {
        const nc = reversed ? col - dx : col + dx, nr = row + dy;
        if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
        const j = grid.cellAt[nr * grid.cols + nc]!;
        if (j >= 0) out.push({ j, w });
      }
      return out;
    },
  };
}

export interface GeometricOptions {
  /** Length credited to a corner touch, as a multiple of √(smaller cell area). */
  vertexContact: number;
  /** 0 spreads evenly by contact length; larger favours cells along the scan direction. */
  forwardBias: number;
  /** Total share of the error passed on (1 = all of it). */
  strength: number;
  /** Multiply each weight by the receiving cell's area, so every receiver's value changes by the same amount. */
  areaWeighted: boolean;
}

export const GEOMETRIC_DEFAULTS: GeometricOptions = { vertexContact: 0.25, forwardBias: 0.5, strength: 1, areaWeighted: false };

/**
 * A kernel for any cell shape: each unvisited neighbour gets a weight from the length it shares
 * with the cell (corner touches count as `vertexContact`·√area), shrunk by distance and tilted
 * towards the scan direction `angleDeg` (mirrored on reversed cells). With `areaWeighted`, weights are also scaled by the receiver's area. Weights sum to `strength`.
 */
export function geometricKernel(map: CellMap, angleDeg: number, o: Partial<GeometricOptions> = {}): Kernel {
  const { vertexContact, forwardBias, strength, areaWeighted } = { ...GEOMETRIC_DEFAULTS, ...o };
  const ax = Math.cos((angleDeg * Math.PI) / 180), ay = Math.sin((angleDeg * Math.PI) / 180);
  return {
    taps(i, reversed, visited) {
      const sign = reversed ? -1 : 1, ci = map.centroids[i]!, out: Tap[] = [];
      let total = 0;
      for (const n of map.neighbours[i]!) {
        if (visited[n.j]) continue;
        const cj = map.centroids[n.j]!, dx = cj[0] - ci[0], dy = cj[1] - ci[1], r = Math.hypot(dx, dy);
        const len = n.vertexOnly ? vertexContact * Math.sqrt(Math.min(map.areas[i]!, map.areas[n.j]!)) : n.sharedMm;
        const raw = Math.max(0, (len / r) * (1 + (forwardBias * sign * (dx * ax + dy * ay)) / r)) * (areaWeighted ? map.areas[n.j]! : 1);
        out.push({ j: n.j, w: raw });
        total += raw;
      }
      if (total <= 0) return [];
      for (const t of out) t.w = (t.w / total) * strength;
      return out;
    },
  };
}

/** Alliez-style weights: each unvisited neighbour gets its shared edge length (corner-only contacts get none), summing to `strength`. */
export function edgeKernel(map: CellMap, o: { strength: number }): Kernel {
  return {
    taps(i, _reversed, visited) {
      const out: Tap[] = [];
      let total = 0;
      for (const n of map.neighbours[i]!) {
        if (visited[n.j] || n.vertexOnly || !(n.sharedMm > 0)) continue;
        out.push({ j: n.j, w: n.sharedMm });
        total += n.sharedMm;
      }
      if (total <= 0) return [];
      for (const t of out) t.w = (t.w / total) * o.strength;
      return out;
    },
  };
}

/**
 * Weights after Alexa & Kyprianidis 2015 (Eq. 3): each unvisited neighbour j, corner-only contacts
 * included, gets (aⱼ/aᵢ)·exp(−rᵢⱼ²/(2σ²)), r the centroid distance, normalised to sum to `strength`.
 */
export function akKernel(map: CellMap, o: { sigmaMm: number; strength: number }): Kernel {
  return {
    taps(i, _reversed, visited) {
      const ci = map.centroids[i]!, out: Tap[] = [];
      let total = 0;
      for (const n of map.neighbours[i]!) {
        if (visited[n.j]) continue;
        const cj = map.centroids[n.j]!, r = Math.hypot(cj[0] - ci[0], cj[1] - ci[1]);
        const raw = (map.areas[n.j]! / map.areas[i]!) * Math.exp(-(r * r) / (2 * o.sigmaMm * o.sigmaMm));
        out.push({ j: n.j, w: raw });
        total += raw;
      }
      if (!(total > 0)) return [];
      for (const t of out) t.w = (t.w / total) * o.strength;
      return out;
    },
  };
}
