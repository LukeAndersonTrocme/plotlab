import type { Grid } from "../step.ts";
import type { Frame } from "../types.ts";
import { diffuse, diffusePriority, monoQuantise } from "./diffuse.ts";
import { hexGrid, squareGrid, triangleGrid } from "./grids.ts";
import { geometricKernel, offsetKernel, type OffsetKernelName } from "./kernels.ts";
import { hilbertOrder, scanOrder } from "./order.ts";
import { sampleCells } from "./rasterise.ts";
import type { CellMap } from "./types.ts";
import { voronoiCells } from "./voronoi.ts";

export type CellFamily = "square" | "hex" | "triangle" | "voronoi";

/** The order cells are visited in: sweeping rows, along a Hilbert curve, or the most certain cells first. */
export type CellOrder = "scan" | "hilbert" | "priority";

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
  /** "scan" follows `angleDeg` and `serpentine`; the others ignore them and the offset kernels. */
  order: CellOrder;
}

export const MAX_CELLS = 250_000;

/** 250000 as "250 000", the way the help writes it. */
const spaced = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Cut the frame into cells of the chosen family, refusing sizes that would make too many. */
export function makeCellMap(frame: Frame, o: CellDitherOptions): CellMap {
  if (!Number.isFinite(o.cellMm) || !(o.cellMm > 0)) throw new Error(`Cell size ${o.cellMm} mm is not a size. Use a number above zero.`);
  const n = Math.ceil((frame.widthMm * frame.heightMm) / (o.cellMm * o.cellMm));
  if (n > MAX_CELLS) throw new Error(`Cell size ${o.cellMm} mm makes about ${spaced(n)} cells on this picture; the most is ${spaced(MAX_CELLS)}. Make the cell size bigger.`);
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
  if (o.order === "hilbert" || o.order === "priority") {
    // No scan direction to lean towards, and offset kernels assume rows: every family passes error on by shape.
    const kernel = geometricKernel(map, 0, { forwardBias: 0, strength: o.family === "square" ? 1 : o.spread });
    const start = Float64Array.from(target);
    const assignment = o.order === "hilbert"
      ? diffuse(map, start, 1, hilbertOrder(map, o.cellMm), kernel, monoQuantise)
      : diffusePriority(map, start, kernel, monoQuantise, o.seed);
    return { map, target, assignment };
  }
  // Offset kernels assume rows scanned left to right, so squares always scan at angle 0 and, with
  // "By shape", pass on all the error: a rotated scan would drop error onto cells already visited.
  const square = o.family === "square";
  const angleDeg = square ? 0 : o.angleDeg;
  const scan = scanOrder(map, { angleDeg, bandMm: map.rowPitchMm ?? o.cellMm, serpentine: o.serpentine });
  const kernel = square && o.kernel !== "geometric"
    ? offsetKernel(map, o.kernel)
    : geometricKernel(map, angleDeg, { strength: square ? 1 : o.spread });
  const assignment = diffuse(map, Float64Array.from(target), 1, scan, kernel, monoQuantise);
  return { map, target, assignment };
}
