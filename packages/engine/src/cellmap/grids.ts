import type { Frame, Position } from "../types.ts";
import { buildCellMap } from "./build.ts";
import { clipToRect, polygonArea } from "./geometry.ts";
import type { CellMap } from "./types.ts";

/**
 * Squares of side `cellMm` with a corner at paper (0, 0), clipped to the frame. Cells the frame
 * misses are dropped; the rest are numbered row-major, and `grid` maps (col, row) to cell index.
 */
export function squareGrid(frame: Frame, cellMm: number): CellMap {
  const x1 = frame.xMm + frame.widthMm, y1 = frame.yMm + frame.heightMm;
  const c0 = Math.floor(frame.xMm / cellMm), c1 = Math.ceil(x1 / cellMm);
  const r0 = Math.floor(frame.yMm / cellMm), r1 = Math.ceil(y1 / cellMm);
  const cols = Math.max(0, c1 - c0), rows = Math.max(0, r1 - r0);
  const cellAt = new Int32Array(cols * rows).fill(-1);
  const polygons: Position[][] = [];
  const colRow: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const xa = (c0 + c) * cellMm, ya = (r0 + r) * cellMm;
      const ring = clipToRect([[xa, ya], [xa + cellMm, ya], [xa + cellMm, ya + cellMm], [xa, ya + cellMm]], frame.xMm, frame.yMm, x1, y1);
      if (ring.length < 3 || polygonArea(ring) <= 0) continue;
      cellAt[r * cols + c] = polygons.length;
      colRow.push(c, r);
      polygons.push(ring);
    }
  }
  return buildCellMap(polygons, frame, { tolMm: 1e-6 * cellMm, grid: { cols, rows, cellAt, colRow: Int32Array.from(colRow) } });
}
