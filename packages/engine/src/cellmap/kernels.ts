import type { CellMap, Kernel, Tap } from "./types.ts";

export type OffsetKernelName = "floyd-steinberg" | "atkinson";

/** Error-diffusion kernels: [dx, dy, weight] for a left-to-right scan. */
export const OFFSET_KERNELS: Record<OffsetKernelName, ReadonlyArray<readonly [dx: number, dy: number, w: number]>> = {
  "floyd-steinberg": [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  // Atkinson spreads only 6/8 of the error, which keeps highlights and shadows clean.
  atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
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
