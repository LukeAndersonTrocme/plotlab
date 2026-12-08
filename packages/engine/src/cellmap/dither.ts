import type { Grid } from "../step.ts";
import type { Frame } from "../types.ts";
import { diffuse, diffusePriority, monoQuantise } from "./diffuse.ts";
import { hexGrid, squareGrid, triangleGrid } from "./grids.ts";
import { geometricKernel, offsetKernel, type OffsetKernelName } from "./kernels.ts";
import { CellIndex } from "./nearest.ts";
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
  /** Geometric kernel only: scale each neighbour's share of the error by its area. */
  shareByArea: boolean;
}

export const MAX_CELLS = 250_000;

/** 250000 as "250 000", the way the help writes it. */
export const spacedThousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Cut the frame into cells of the chosen family, refusing sizes that would make too many. */
export function makeCellMap(frame: Frame, o: CellDitherOptions): CellMap {
  if (!Number.isFinite(o.cellMm) || !(o.cellMm > 0)) throw new Error(`Cell size ${o.cellMm} mm is not a size. Use a number above zero.`);
  const n = Math.ceil((frame.widthMm * frame.heightMm) / (o.cellMm * o.cellMm));
  if (n > MAX_CELLS) throw new Error(`Cell size ${o.cellMm} mm makes about ${spacedThousands(n)} cells on this picture; the most is ${spacedThousands(MAX_CELLS)}. Make the cell size bigger.`);
  switch (o.family) {
    case "square": return squareGrid(frame, o.cellMm);
    case "hex": return hexGrid(frame, o.cellMm);
    case "triangle": return triangleGrid(frame, o.cellMm);
    case "voronoi": return voronoiCells(frame, o.cellMm, { relax: o.relax, seed: o.seed });
  }
}

/**
 * Whether these options use the geometric kernel (every family but square, squares "By shape", and the
 * Hilbert and priority orders). Only geometric runs use the nearest-cells fallback; the offset kernels
 * (Floyd–Steinberg, Atkinson) keep their classic edge losses.
 */
export function usesGeometricKernel(o: Pick<CellMapDitherOptions, "family" | "kernel" | "order">): boolean {
  return o.order !== "scan" || o.family !== "square" || o.kernel === "geometric";
}

/**
 * Options for dithering a map that is already made. Family "custom" is a map from elsewhere (e.g. polygons
 * from a file): it is dithered like the non-square families, and its cell size is √(mean cell area).
 */
export type CellMapDitherOptions = Omit<CellDitherOptions, "family"> & { family: CellFamily | "custom" };

/** Side of the square with a cell's mean area, mm. */
function meanCellMm(map: CellMap): number {
  let sum = 0;
  for (const a of map.areas) sum += a;
  return Math.sqrt(sum / map.areas.length);
}

/** Dither ink densities (0..1, one per pixel of `grid`) over cells: 1 = full ink, 0 = bare paper per cell. */
export function cellDitherMono(ink: ArrayLike<number>, grid: Grid, o: CellDitherOptions): { map: CellMap; target: Float64Array; assignment: Int32Array } {
  return cellDitherMonoOnMap(ink, grid, makeCellMap(grid.frame, o), o);
}

/** `cellDitherMono` over a given map; `map.frame` should be `grid.frame`. */
export function cellDitherMonoOnMap(ink: ArrayLike<number>, grid: Grid, map: CellMap, o: CellMapDitherOptions): { map: CellMap; target: Float64Array; assignment: Int32Array } {
  const target = sampleCells(map, ink, 1, grid);
  const square = o.family === "square";
  const cellMm = o.family === "custom" ? meanCellMm(map) : o.cellMm;
  if (o.order === "hilbert" || o.order === "priority") {
    // No scan direction to lean towards, and offset kernels assume rows: every family passes error on by shape.
    const kernel = geometricKernel(map, 0, { forwardBias: 0, strength: square ? 1 : o.spread, areaWeighted: o.shareByArea });
    const start = Float64Array.from(target), opts = { fallback: new CellIndex(map), fallbackStrength: square ? 1 : o.spread };
    const assignment = o.order === "hilbert"
      ? diffuse(map, start, 1, hilbertOrder(map, cellMm), kernel, monoQuantise, opts)
      : diffusePriority(map, start, kernel, monoQuantise, o.seed, opts);
    return { map, target, assignment };
  }
  // Offset kernels assume rows scanned left to right, so squares always scan at angle 0 and, with
  // "By shape", pass on all the error: a rotated scan would drop error onto cells already visited.
  const angleDeg = square ? 0 : o.angleDeg;
  const scan = scanOrder(map, { angleDeg, bandMm: map.rowPitchMm ?? meanCellMm(map), serpentine: o.serpentine });
  if (o.kernel !== "geometric" && !usesGeometricKernel(o)) {
    // Offset kernels get no fallback, so square + Floyd–Steinberg stays identical to Dither, edge losses included.
    const assignment = diffuse(map, Float64Array.from(target), 1, scan, offsetKernel(map, o.kernel), monoQuantise);
    return { map, target, assignment };
  }
  const kernel = geometricKernel(map, angleDeg, { strength: square ? 1 : o.spread, areaWeighted: o.shareByArea });
  const assignment = diffuse(map, Float64Array.from(target), 1, scan, kernel, monoQuantise, { fallback: new CellIndex(map), fallbackStrength: square ? 1 : o.spread });
  return { map, target, assignment };
}
