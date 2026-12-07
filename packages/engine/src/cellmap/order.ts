import type { CellMap, ScanOrder } from "./types.ts";

/**
 * Visit order for diffusion: cells fall into bands of `bandMm` across the scan direction
 * (angle 0 = rows, left to right, top band first), and run along it within a band.
 * Serpentine reverses every odd band.
 */
export function scanOrder(map: CellMap, o: { angleDeg: number; bandMm: number; serpentine: boolean }): ScanOrder {
  const n = map.polygons.length, th = (o.angleDeg * Math.PI) / 180;
  const ux = Math.cos(th), uy = Math.sin(th), vx = -Math.sin(th), vy = Math.cos(th);
  const along = new Float64Array(n), across = new Float64Array(n);
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    const [x, y] = map.centroids[i]!;
    along[i] = x * ux + y * uy;
    across[i] = x * vx + y * vy;
    min = Math.min(min, across[i]!);
  }
  const band = new Int32Array(n);
  for (let i = 0; i < n; i++) band[i] = Math.round((across[i]! - min) / o.bandMm);
  const order = Int32Array.from({ length: n }, (_, i) => i);
  order.sort((a, b) => {
    if (band[a] !== band[b]) return band[a]! - band[b]!;
    const back = o.serpentine && band[a]! % 2 === 1;
    const d = back ? along[b]! - along[a]! : along[a]! - along[b]!;
    return d || a - b;
  });
  const reversed = new Uint8Array(n);
  if (o.serpentine) for (let i = 0; i < n; i++) reversed[i] = band[i]! % 2 === 1 ? 1 : 0;
  return { order, reversed };
}
