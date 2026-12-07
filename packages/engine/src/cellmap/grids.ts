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
      if (ring.length < 3 || polygonArea(ring) < 1e-9 * cellMm * cellMm) continue;
      cellAt[r * cols + c] = polygons.length;
      colRow.push(c, r);
      polygons.push(ring);
    }
  }
  const map = buildCellMap(polygons, frame, { tolMm: 1e-6 * cellMm, grid: { cols, rows, cellAt, colRow: Int32Array.from(colRow) } });
  map.rowPitchMm = cellMm;
  return map;
}

/** Clip candidate rings to the frame, drop slivers, and build the map. */
function clippedMap(frame: Frame, cellMm: number, rowPitchMm: number, rings: Iterable<Position[]>): CellMap {
  const x1 = frame.xMm + frame.widthMm, y1 = frame.yMm + frame.heightMm;
  const polygons: Position[][] = [];
  for (const raw of rings) {
    const ring = clipToRect(raw, frame.xMm, frame.yMm, x1, y1);
    if (ring.length < 3 || polygonArea(ring) < 1e-9 * cellMm * cellMm) continue;
    polygons.push(ring);
  }
  const map = buildCellMap(polygons, frame, { tolMm: 1e-6 * cellMm });
  map.rowPitchMm = rowPitchMm;
  return map;
}

/**
 * Pointy-top regular hexagons of the same area as a `cellMm` square (side s = cellMm·√(2 / (3√3))),
 * one centred at paper (0, 0). Rows are 1.5·s apart; odd rows (by absolute row index) shift by half a hexagon.
 */
export function hexGrid(frame: Frame, cellMm: number): CellMap {
  const s = cellMm * Math.sqrt(2 / (3 * Math.sqrt(3))), w = Math.sqrt(3) * s;
  const x1 = frame.xMm + frame.widthMm, y1 = frame.yMm + frame.heightMm;
  const r0 = Math.floor(frame.yMm / (1.5 * s)) - 1, r1 = Math.ceil(y1 / (1.5 * s)) + 1;
  const c0 = Math.floor(frame.xMm / w) - 1, c1 = Math.ceil(x1 / w) + 1;
  // Exact offsets from sqrt only: Math.cos / Math.sin differ in the last bits between JS engines.
  const hx = (s * Math.sqrt(3)) / 2;
  const offsets: Array<[number, number]> = [[0, -s], [hx, -s / 2], [hx, s / 2], [0, s], [-hx, s / 2], [-hx, -s / 2]];
  function* rings(): Generator<Position[]> {
    for (let r = r0; r <= r1; r++) {
      const shift = Math.abs(r % 2) === 1 ? w / 2 : 0;
      for (let c = c0; c <= c1; c++) {
        const cx = c * w + shift, cy = r * 1.5 * s;
        yield offsets.map(([dx, dy]): Position => [cx + dx, cy + dy]);
      }
    }
  }
  return clippedMap(frame, cellMm, 1.5 * s, rings());
}

/**
 * Equilateral triangles of the same area as a `cellMm` square (side t = cellMm·√(4 / √3)), with a
 * vertex at paper (0, 0). Rows are t·√3 / 2 tall and alternate up- and down-pointing triangles.
 */
export function triangleGrid(frame: Frame, cellMm: number): CellMap {
  const t = cellMm * Math.sqrt(4 / Math.sqrt(3)), h = (t * Math.sqrt(3)) / 2;
  const x1 = frame.xMm + frame.widthMm, y1 = frame.yMm + frame.heightMm;
  const r0 = Math.floor(frame.yMm / h) - 1, r1 = Math.ceil(y1 / h) + 1;
  const c0 = Math.floor(frame.xMm / t) - 1, c1 = Math.ceil(x1 / t) + 1;
  function* rings(): Generator<Position[]> {
    for (let r = r0; r <= r1; r++) {
      const yt = r * h, yb = (r + 1) * h;
      const top = Math.abs(r % 2) === 1 ? t / 2 : 0, bottom = Math.abs((r + 1) % 2) === 1 ? t / 2 : 0;
      for (let c = c0; c <= c1; c++) {
        // Down-pointing: base on the top line, apex below. Up-pointing: base on the bottom line, apex above.
        const xt = c * t + top, xb = c * t + bottom;
        yield [[xt, yt], [xt + t, yt], [xt + t / 2, yb]];
        yield [[xb + t / 2, yt], [xb + t, yb], [xb, yb]];
      }
    }
  }
  return clippedMap(frame, cellMm, h, rings());
}
