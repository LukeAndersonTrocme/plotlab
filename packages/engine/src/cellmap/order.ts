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

/** Hilbert index of cell (x, y) on a 2^k × 2^k lattice (standard iterative xy2d). Plain doubles: d reaches 2^30 at k = 15. */
export function hilbertIndex(k: number, px: number, py: number): number {
  let x = px, y = py, d = 0;
  const n = 2 ** k;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) { x = n - 1 - x; y = n - 1 - y; }
      const t = x; x = y; y = t;
    }
  }
  return d;
}

/** Inverse of `hilbertIndex`: the cell (x, y) at distance `d` along the curve on a 2^k × 2^k lattice (standard iterative d2xy). */
export function hilbertD2xy(k: number, d: number): [number, number] {
  let x = 0, y = 0, t = d;
  for (let s = 1; s < 2 ** k; s *= 2) {
    const rx = 1 & (t / 2), ry = 1 & ((t % 2) ^ rx);
    if (ry === 0) {
      if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
      const u = x; x = y; y = u;
    }
    x += s * rx;
    y += s * ry;
    t = Math.floor(t / 4);
  }
  return [x, y];
}

/**
 * Hilbert visit order: cells are visited along a Hilbert curve laid over the square of side
 * max(frame width, height) anchored at the frame's top-left corner, at least two curve cells per tile side.
 * This is a visit order only (error still goes to unvisited neighbours through the kernel);
 * it is not Riemersma's error queue. `reversed` is all 0.
 */
export function hilbertOrder(map: CellMap, cellMm: number): ScanOrder {
  const n = map.polygons.length, { xMm, yMm, widthMm, heightMm } = map.frame;
  const S = Math.max(widthMm, heightMm);
  let k = 0;
  while (k < 15 && 2 ** k < (2 * S) / cellMm) k++;
  const side = 2 ** k, max = side - 1;
  const q = (v: number) => Math.min(max, Math.max(0, Math.floor((v / S) * side)));
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = map.centroids[i]!;
    d[i] = hilbertIndex(k, q(x - xMm), q(y - yMm));
  }
  const order = Int32Array.from({ length: n }, (_, i) => i);
  order.sort((a, b) => d[a]! - d[b]! || a - b);
  return { order, reversed: new Uint8Array(n) };
}

/**
 * Warnsdorff visit order (Alexa & Kyprianidis 2015, Algorithm 2 with unit coefficients): start at cell 0 and
 * step to the unvisited neighbour with the fewest unvisited neighbours of its own. Ties go to the smaller sum of
 * those neighbours' unvisited counts (Pohl), then the lower index. Corner contacts count as neighbours.
 * With no unvisited neighbour left it restarts at the lowest unvisited index.
 */
export function warnsdorffOrder(map: CellMap): ScanOrder {
  const n = map.polygons.length, order = new Int32Array(n), visited = new Uint8Array(n);
  const live = Int32Array.from(map.neighbours, (nb) => nb.length);
  let next = 0, cur = -1;
  for (let k = 0; k < n; k++) {
    let pick = -1, bestCount = Infinity, bestSum = Infinity;
    if (cur >= 0) {
      for (const { j } of map.neighbours[cur]!) {
        if (visited[j]) continue;
        let sum = 0;
        for (const m of map.neighbours[j]!) if (!visited[m.j]) sum += live[m.j]!;
        if (live[j]! < bestCount || (live[j] === bestCount && (sum < bestSum || (sum === bestSum && j < pick)))) (pick = j, bestCount = live[j]!, bestSum = sum);
      }
    }
    if (pick < 0) {
      while (visited[next]) next++;
      pick = next;
    }
    visited[pick] = 1;
    order[k] = pick;
    for (const { j } of map.neighbours[pick]!) live[j]!--;
    cur = pick;
  }
  return { order, reversed: new Uint8Array(n) };
}
