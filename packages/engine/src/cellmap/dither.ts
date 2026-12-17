import type { Grid } from "../step.ts";
import type { Frame } from "../types.ts";
import { diffuse, diffusePriority, monoQuantise } from "./diffuse.ts";
import { hexGrid, squareGrid, triangleGrid } from "./grids.ts";
import { akKernel, edgeKernel, GEOMETRIC_DEFAULTS, geometricKernel, offsetKernel, type OffsetKernelName } from "./kernels.ts";
import { CellIndex } from "./nearest.ts";
import { hilbertOrder, scanOrder, warnsdorffOrder } from "./order.ts";
import { paintCertainty, paletteProjector, paletteQuantise, type Paint } from "./palette.ts";
import { sampleCells } from "./rasterise.ts";
import type { CellMap, CellTransfer, Kernel, Quantise } from "./types.ts";
import { voronoiCells } from "./voronoi.ts";
import { familyCells, moireMap, type MoireOptions, type PatternName, type TilingName } from "./families/index.ts";

export type CellFamily = "square" | "hex" | "triangle" | "voronoi" | "tiling" | "pattern" | "moire" | "dots";

/** The order cells are visited in: sweeping rows, along a Hilbert curve, the most certain cells first, or Warnsdorff's rule (experimental). */
export type CellOrder = "scan" | "hilbert" | "priority" | "warnsdorff";

/** How neighbours share a cell's error: by shape (default), shared edge length (Alliez et al. 2003), Gaussian distance × area ratio (Alexa & Kyprianidis 2015, Eq. 3), or not at all (plain threshold). Experimental. */
export type CellWeights = "shape" | "edge" | "ak" | "none";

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
  /** Experimental. Default "shape". Anything else always uses cells, never an offset kernel. */
  weights?: CellWeights;
  /** Experimental. Default "mass". */
  transfer?: CellTransfer;
  /** Experimental, 0..1, default 0: share of the error sent to the next cell in visit order (scan, Hilbert or Warnsdorff; priority has no next cell), the rest going to the neighbours. */
  zeta?: number;
  /** Family "tiling" only: which tiling. Default "3-6-3-6"; an unknown name gets the default. */
  tiling?: TilingName;
  /** Family "pattern" only: which pattern. Default "diamonds"; an unknown name gets the default. */
  pattern?: PatternName;
  /** Family "moire" only: centres, spacing and the rest, over `DEFAULT_MOIRE`. The ring spacing sets the cell size: `cellMm` is not used. */
  moire?: Partial<MoireOptions>;
}

export const MAX_CELLS = 250_000;

/** 250000 as "250 000", the way the help writes it. */
export const spacedThousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Cut the frame into cells of the chosen family, refusing sizes that would make too many. */
export function makeCellMap(frame: Frame, o: CellDitherOptions): CellMap {
  if (o.family === "moire") return moireMap(frame, o.moire);
  if (!Number.isFinite(o.cellMm) || !(o.cellMm > 0)) throw new Error(`Cell size ${o.cellMm} mm is not a size. Use a number above zero.`);
  const n = Math.ceil((frame.widthMm * frame.heightMm) / (o.cellMm * o.cellMm));
  if (n > MAX_CELLS) throw new Error(`Cell size ${o.cellMm} mm makes about ${spacedThousands(n)} cells on this picture; the most is ${spacedThousands(MAX_CELLS)}. Make the cell size bigger.`);
  switch (o.family) {
    case "square": return squareGrid(frame, o.cellMm);
    case "hex": return hexGrid(frame, o.cellMm);
    case "triangle": return triangleGrid(frame, o.cellMm);
    case "voronoi": return voronoiCells(frame, o.cellMm, { relax: o.relax, seed: o.seed });
    default: return familyCells(frame, o);
  }
}

/**
 * Whether these options pass error on by cell shape rather than with an offset kernel: every family but
 * square, squares "By shape", every order but scan, and any `weights` other than "shape". Only these runs
 * use the nearest-cells fallback (unless `weights` is "none"); the offset kernels (Floyd–Steinberg,
 * Atkinson) keep their classic edge losses.
 */
export function usesGeometricKernel(o: Pick<CellMapDitherOptions, "family" | "kernel" | "order" | "weights">): boolean {
  // "edge" (the default since cell-dither v7) and "shape" leave squares with Floyd–Steinberg or Atkinson in row order on
  // their classic kernel, so choosing those kernels still means them; only "ak" and "none" replace it.
  const w = o.weights ?? "shape";
  return (w !== "shape" && w !== "edge") || o.order !== "scan" || o.family !== "square" || o.kernel === "geometric";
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
  return { map, target, assignment: ditherTarget(map, target, o, 1, monoQuantise) };
}

/**
 * Dither linear RGB (3 per pixel of `grid`, row-major) over cells: each cell gets one of `paints`, the
 * nearest in linear RGB, and passes on its error in linear RGB. Each cell's mean is first moved to the nearest colour the
 * paints can mix (error the paints cannot absorb would otherwise grow without bound). `target` is the raw mean linear
 * RGB, 3 per cell, so the colour lost to the palette can be measured.
 */
export function cellDitherColour(rgb: ArrayLike<number>, grid: Grid, o: CellDitherOptions, paints: Paint[]): { map: CellMap; target: Float64Array; assignment: Int32Array } {
  return cellDitherColourOnMap(rgb, grid, makeCellMap(grid.frame, o), o, paints);
}

/** `cellDitherColour` over a given map; `map.frame` should be `grid.frame`. */
export function cellDitherColourOnMap(rgb: ArrayLike<number>, grid: Grid, map: CellMap, o: CellMapDitherOptions, paints: Paint[]): { map: CellMap; target: Float64Array; assignment: Int32Array } {
  const target = sampleCells(map, rgb, 3, grid), reachable = new Float64Array(target.length), project = paletteProjector(paints);
  for (let at = 0; at < target.length; at += 3) project(target, at, reachable);
  return { map, target, assignment: ditherTarget(map, reachable, o, 3, paletteQuantise(paints), paintCertainty(paints)) };
}

/** The kernel for `weights` (never "none") over `map`; "shape" is the geometric kernel leaning along `angleDeg`. */
function weightedKernel(map: CellMap, o: CellMapDitherOptions, angleDeg: number, forwardBias: number): Kernel {
  const strength = o.family === "square" ? 1 : o.spread;
  switch (o.weights ?? "shape") {
    case "edge": return edgeKernel(map, { strength });
    case "ak": return akKernel(map, { sigmaMm: meanCellMm(map), strength });
    default: return geometricKernel(map, angleDeg, { forwardBias, strength, areaWeighted: o.shareByArea });
  }
}

/** Diffuse `target` (cells × channels) over `map` in the order and with the kernel `o` asks for. */
function ditherTarget(map: CellMap, target: Float64Array, o: CellMapDitherOptions, channels: number, quantise: Quantise, certainty?: (v: Float64Array, at: number) => number): Int32Array {
  const square = o.family === "square", none = o.weights === "none";
  // Custom maps have no cell size, and moiré's comes from its ring spacing, so both take the mean cell size.
  const cellMm = o.family === "custom" || o.family === "moire" ? meanCellMm(map) : o.cellMm;
  const transfer = o.transfer ?? "mass", zeta = none ? 0 : o.zeta ?? 0;
  const noTaps: Kernel = { taps: () => [] };
  if (o.order === "hilbert" || o.order === "priority" || o.order === "warnsdorff") {
    // No scan direction to lean towards, and offset kernels assume rows: every family passes error on by shape.
    const kernel = none ? noTaps : weightedKernel(map, o, 0, 0);
    const start = Float64Array.from(target), opts = { fallback: none ? undefined : new CellIndex(map), fallbackStrength: square ? 1 : o.spread, transfer, zeta, noHandoff: none };
    if (o.order === "hilbert") return diffuse(map, start, channels, hilbertOrder(map, cellMm), kernel, quantise, opts);
    if (o.order === "warnsdorff") return diffuse(map, start, channels, warnsdorffOrder(map), kernel, quantise, opts);
    return diffusePriority(map, start, kernel, quantise, o.seed, opts, channels, certainty);
  }
  // Offset kernels assume rows scanned left to right, so squares always scan at angle 0 and, with
  // "By shape", pass on all the error: a rotated scan would drop error onto cells already visited.
  const angleDeg = square ? 0 : o.angleDeg;
  const scan = scanOrder(map, { angleDeg, bandMm: map.rowPitchMm ?? meanCellMm(map), serpentine: o.serpentine });
  if (o.kernel !== "geometric" && !usesGeometricKernel(o)) {
    // Offset kernels get no fallback, so square + Floyd–Steinberg stays identical to Dither, edge losses included.
    return diffuse(map, Float64Array.from(target), channels, scan, offsetKernel(map, o.kernel), quantise, { transfer, zeta });
  }
  const kernel = none ? noTaps : weightedKernel(map, o, angleDeg, GEOMETRIC_DEFAULTS.forwardBias);
  return diffuse(map, Float64Array.from(target), channels, scan, kernel, quantise, { fallback: none ? undefined : new CellIndex(map), fallbackStrength: square ? 1 : o.spread, transfer, zeta, noHandoff: none });
}
