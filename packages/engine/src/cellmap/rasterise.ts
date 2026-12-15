import type { Grid } from "../step.ts";
import { clipToRect, pointInPolygon, polygonArea } from "./geometry.ts";
import type { CellMap } from "./types.ts";

/**
 * Per cell, the coverage-weighted mean of each channel of `data` (interleaved, row-major).
 * Coverage is the area of the cell clipped to each pixel's square, so the result is exact for
 * piecewise-constant pixels and works for cells larger or smaller than a pixel.
 * Only the pixels in each cell's bounding box are visited.
 */
export function sampleCells(map: CellMap, data: ArrayLike<number>, channels: number, grid: Grid): Float64Array {
  const { width, height, frame } = grid;
  const pw = frame.widthMm / width;
  const ph = frame.heightMm / height;
  const n = map.polygons.length;
  const out = new Float64Array(n * channels);
  const acc = new Float64Array(channels);
  for (let i = 0; i < n; i++) {
    const ring = map.polygons[i]!;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const px0 = Math.max(0, Math.floor((minX - frame.xMm) / pw));
    const px1 = Math.min(width - 1, Math.ceil((maxX - frame.xMm) / pw) - 1);
    const py0 = Math.max(0, Math.floor((minY - frame.yMm) / ph));
    const py1 = Math.min(height - 1, Math.ceil((maxY - frame.yMm) / ph) - 1);
    acc.fill(0);
    let total = 0;
    for (let py = py0; py <= py1; py++) {
      const y0 = frame.yMm + py * ph;
      for (let px = px0; px <= px1; px++) {
        const x0 = frame.xMm + px * pw;
        const clipped = clipToRect(ring, x0, y0, x0 + pw, y0 + ph);
        if (clipped.length < 3) continue;
        const w = polygonArea(clipped);
        if (!(w > 0)) continue;
        total += w;
        const at = (py * width + px) * channels;
        for (let c = 0; c < channels; c++) acc[c]! += w * data[at + c]!;
      }
    }
    if (total > 0) for (let c = 0; c < channels; c++) out[i * channels + c] = acc[c]! / total;
  }
  return out;
}

/** Per pixel, the index of the cell containing the pixel centre, or -1. */
export function ownerRaster(map: CellMap, grid: Grid): Int32Array {
  const { width, height, frame } = grid;
  const pw = frame.widthMm / width;
  const ph = frame.heightMm / height;
  const out = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < map.polygons.length; i++) {
    const ring = map.polygons[i]!;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const px0 = Math.max(0, Math.floor((minX - frame.xMm) / pw - 0.5));
    const px1 = Math.min(width - 1, Math.ceil((maxX - frame.xMm) / pw - 0.5));
    const py0 = Math.max(0, Math.floor((minY - frame.yMm) / ph - 0.5));
    const py1 = Math.min(height - 1, Math.ceil((maxY - frame.yMm) / ph - 0.5));
    for (let py = py0; py <= py1; py++) {
      for (let px = px0; px <= px1; px++) {
        if (out[py * width + px]! >= 0) continue;
        if (pointInPolygon([frame.xMm + (px + 0.5) * pw, frame.yMm + (py + 0.5) * ph], ring)) out[py * width + px] = i;
      }
    }
  }
  return out;
}
