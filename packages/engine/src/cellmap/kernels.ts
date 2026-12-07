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
