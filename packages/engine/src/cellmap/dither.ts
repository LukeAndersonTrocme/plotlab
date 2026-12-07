import type { Grid } from "../step.ts";
import type { Frame } from "../types.ts";
import { diffuse, monoQuantise } from "./diffuse.ts";
import { hexGrid, squareGrid, triangleGrid } from "./grids.ts";
import { geometricKernel, offsetKernel, type OffsetKernelName } from "./kernels.ts";
import { scanOrder } from "./order.ts";
import { sampleCells } from "./rasterise.ts";
import type { CellMap } from "./types.ts";
import { voronoiCells } from "./voronoi.ts";

export type CellFamily = "square" | "hex" | "triangle" | "voronoi";

export interface CellDitherOptions {
  family: CellFamily;
  /** Side of the square with the same area as one cell, mm. */
  cellMm: number;
  relax: number;
  seed: number;
  /** Offset kernels apply to square grids only; every other family uses the geometric kernel. */
  kernel: "geometric" | OffsetKernelName;
  /** 0..1: share of the error passed on by the geometric kernel. */
  spread: number;
  angleDeg: number;
  serpentine: boolean;
}

export const MAX_CELLS = 250_000;

/** Cut the frame into cells of the chosen family, refusing sizes that would make too many. */
export function makeCellMap(frame: Frame, o: CellDitherOptions): CellMap {
  if (!Number.isFinite(o.cellMm) || !(o.cellMm > 0)) throw new Error(`Cell size ${o.cellMm} mm is not a size. Use a number above zero.`);
  const n = Math.ceil((frame.widthMm * frame.heightMm) / (o.cellMm * o.cellMm));
  if (n > MAX_CELLS) throw new Error(`Cell size ${o.cellMm} mm makes about ${n} cells on this picture; the most is 250 000. Make the cell size bigger.`);
  switch (o.family) {
    case "square": return squareGrid(frame, o.cellMm);
    case "hex": return hexGrid(frame, o.cellMm);
    case "triangle": return triangleGrid(frame, o.cellMm);
    case "voronoi": return voronoiCells(frame, o.cellMm, { relax: o.relax, seed: o.seed });
  }
}

/** Dither ink densities (0..1, one per pixel of `grid`) over cells: 1 = full ink, 0 = bare paper per cell. */
export function cellDitherMono(ink: ArrayLike<number>, grid: Grid, o: CellDitherOptions): { map: CellMap; target: Float64Array; assignment: Int32Array } {
  const map = makeCellMap(grid.frame, o);
  const target = sampleCells(map, ink, 1, grid);
  const scan = scanOrder(map, { angleDeg: o.angleDeg, bandMm: o.cellMm, serpentine: o.serpentine });
  const kernel = o.family === "square" && o.kernel !== "geometric"
    ? offsetKernel(map, o.kernel)
    : geometricKernel(map, o.angleDeg, { strength: o.spread });
  const assignment = diffuse(map, Float64Array.from(target), 1, scan, kernel, monoQuantise);
  return { map, target, assignment };
}
