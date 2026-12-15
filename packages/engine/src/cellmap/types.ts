import type { Frame, Position } from "../types.ts";

export interface Neighbour { j: number; sharedMm: number; vertexOnly: boolean }

export interface CellMap {
  /** The region the cells cover, paper mm. */
  frame: Frame;
  /** One closed ring per cell (first point not repeated), paper mm. */
  polygons: Position[][];
  centroids: Position[];
  /** mm². */
  areas: Float64Array;
  /** Symmetric: j in neighbours[i] ⇔ i in neighbours[j]. */
  neighbours: Neighbour[][];
  /**
   * Distance between successive rows of cells along y, mm: the band width a left-to-right scan should use.
   * Square `cellMm`, hexagon 1.5·s, triangle t·√3/2, Voronoi `cellMm`. Absent: use the cell size.
   */
  rowPitchMm?: number;
  /** Square grids only: cellAt[row * cols + col] = cell index or -1; colRow[2i], colRow[2i+1] = cell i's col, row. */
  grid?: { cols: number; rows: number; cellAt: Int32Array; colRow: Int32Array };
}

export interface ScanOrder { order: Int32Array; reversed: Uint8Array }
export interface Tap { j: number; w: number }
export interface Kernel { taps(i: number, reversed: boolean, visited: Uint8Array): Tap[] }
/** Picks a palette entry for cell values v[at .. at+channels), writes its colour into `chosen`, returns its index. */
export type Quantise = (v: Float64Array, at: number, chosen: Float64Array) => number;

/** How a cell hands error on: "mass" keeps ink mass (scaled by area ratio); "tone" adds e·w to the receiver whatever its area. */
export type CellTransfer = "mass" | "tone";
