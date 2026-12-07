import { Delaunay } from "d3-delaunay";
import { createRng } from "../rng.ts";
import type { Frame, Position } from "../types.ts";
import { buildCellMap } from "./build.ts";
import { polygonCentroid } from "./geometry.ts";
import type { CellMap } from "./types.ts";

/** Voronoi cells of `points`, clipped to the frame; one ring per point (closing point dropped). */
function cellsOf(points: Float64Array, frame: Frame): Position[][] {
  const bounds: [number, number, number, number] = [frame.xMm, frame.yMm, frame.xMm + frame.widthMm, frame.yMm + frame.heightMm];
  const vor = Delaunay.from({ length: points.length / 2 }, (_, i) => points[2 * i]!, (_, i) => points[2 * i + 1]!).voronoi(bounds);
  const rings: Position[][] = [];
  for (let i = 0; i < points.length / 2; i++) {
    const cell = vor.cellPolygon(i);
    if (!cell) throw new Error(`voronoiCells: degenerate cell for site ${i}`);
    rings.push(cell.slice(0, -1).map(([x, y]) => [x, y] as Position));
  }
  return rings;
}

/**
 * Voronoi cells with about the area of `cellMm` squares. The start is a jittered grid (one random point
 * per stratum, so the cell count is exactly gx·gy); each Lloyd round then moves every site to the
 * centroid of its cell, which evens out the cell sizes.
 */
export function voronoiCells(frame: Frame, cellMm: number, o: { relax: number; seed: number }): CellMap {
  const gx = Math.max(1, Math.round(frame.widthMm / cellMm)), gy = Math.max(1, Math.round(frame.heightMm / cellMm));
  const rng = createRng(o.seed);
  const sw = frame.widthMm / gx, sh = frame.heightMm / gy;
  let points = new Float64Array(2 * gx * gy);
  for (let r = 0; r < gy; r++) {
    for (let c = 0; c < gx; c++) {
      const k = r * gx + c;
      points[2 * k] = frame.xMm + (c + rng()) * sw;
      points[2 * k + 1] = frame.yMm + (r + rng()) * sh;
    }
  }
  let rings = cellsOf(points, frame);
  for (let round = 0; round < o.relax; round++) {
    const next = new Float64Array(points.length);
    rings.forEach((ring, i) => {
      const [x, y] = polygonCentroid(ring);
      next[2 * i] = x;
      next[2 * i + 1] = y;
    });
    points = next;
    rings = cellsOf(points, frame);
  }
  const map = buildCellMap(rings, frame, { tolMm: 1e-6 * cellMm });
  map.rowPitchMm = cellMm;
  return map;
}
