import { createRng } from "../rng.ts";
import type { CellMap, Kernel, Quantise, ScanOrder, Tap } from "./types.ts";

/** Ink (index 1) when the running value reaches one half, else paper (index 0). */
export const monoQuantise: Quantise = (v, at, chosen) => {
  const index = v[at]! >= 0.5 ? 1 : 0;
  chosen[0] = index;
  return index;
};

/**
 * Error diffusion over cells: visit in scan order, quantise, and pass the error on to unvisited
 * tap cells. Error mass is conserved (scaled by area ratio when cell areas differ).
 * Returns a palette index per cell; `values` (cells × channels) is not modified.
 */
export function diffuse(map: CellMap, values: Float64Array, channels: number, scan: ScanOrder, kernel: Kernel, quantise: Quantise): Int32Array {
  const v = Float64Array.from(values), out = new Int32Array(map.polygons.length);
  const visited = new Uint8Array(out.length), chosen = new Float64Array(channels);
  for (const i of scan.order) {
    const at = i * channels, index = quantise(v, at, chosen);
    out[i] = index;
    visited[i] = 1;
    passError(map, v, channels, i, chosen, kernel.taps(i, scan.reversed[i] === 1, visited), visited);
  }
  return out;
}

/**
 * Hands cell i's quantisation error (its value minus `chosen`) to each unvisited tap cell. Error mass
 * is conserved: the share is scaled by aᵢ/aⱼ when the two cells' areas differ.
 */
function passError(map: CellMap, v: Float64Array, channels: number, i: number, chosen: Float64Array, taps: Tap[], visited: Uint8Array): void {
  const at = i * channels;
  for (const { j, w } of taps) {
    if (visited[j]) continue;
    const ai = map.areas[i]!, aj = map.areas[j]!;
    for (let c = 0; c < channels; c++) {
      const err = v[at + c]! - chosen[c]!;
      v[j * channels + c]! += ai === aj ? err * w : (err * ai * w) / aj;
    }
  }
}

/**
 * Mono error diffusion in "most decided first" order (Li & Mould 2010, dynamic priority): repeatedly
 * visit the unvisited cell whose current value (target plus error received so far) is farthest from ½,
 * quantise it, and pass its error on as `diffuse` does. Ties go to a random rank per cell drawn from
 * `seed` (scan-order ties leave patterns on flat greys), then to the lower index. Unlike Li & Mould,
 * values are not clamped and no residual is carried, so error mass is conserved exactly.
 * Returns a palette index per cell; `values` (one per cell) is not modified.
 */
export function diffusePriority(map: CellMap, values: Float64Array, kernel: Kernel, quantise: Quantise, seed: number): Int32Array {
  const n = map.polygons.length, v = Float64Array.from(values), out = new Int32Array(n);
  const visited = new Uint8Array(n), chosen = new Float64Array(1), rng = createRng(seed);
  const rank = new Float64Array(n);
  for (let i = 0; i < n; i++) rank[i] = rng();
  const keyOf = (i: number) => Math.abs(v[i]! - 0.5);
  const heap = new PriorityHeap((a, ka, b, kb) => ka !== kb ? ka > kb : rank[a] !== rank[b] ? rank[a]! < rank[b]! : a < b);
  for (let i = 0; i < n; i++) heap.push(i, keyOf(i));
  for (let left = n; left > 0;) {
    const [i, key] = heap.pop()!;
    if (visited[i] || key !== keyOf(i)) continue; // stale: the cell was visited or its value changed since
    out[i] = quantise(v, i, chosen);
    visited[i] = 1;
    left--;
    const taps = kernel.taps(i, false, visited);
    passError(map, v, 1, i, chosen, taps, visited);
    for (const { j } of taps) if (!visited[j]) heap.push(j, keyOf(j));
  }
  return out;
}

/** Binary heap of (cell, key) with a custom "a comes before b" test; stale entries are left for the caller to skip. */
class PriorityHeap {
  private cells: number[] = [];
  private keys: number[] = [];
  constructor(private readonly before: (a: number, ka: number, b: number, kb: number) => boolean) {}

  push(cell: number, key: number): void {
    const { cells, keys } = this;
    let at = cells.length;
    cells.push(cell);
    keys.push(key);
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (!this.before(cell, key, cells[up]!, keys[up]!)) break;
      cells[at] = cells[up]!;
      keys[at] = keys[up]!;
      at = up;
    }
    cells[at] = cell;
    keys[at] = key;
  }

  pop(): [cell: number, key: number] | undefined {
    const { cells, keys } = this;
    if (cells.length === 0) return undefined;
    const top: [number, number] = [cells[0]!, keys[0]!];
    const cell = cells.pop()!, key = keys.pop()!, size = cells.length;
    if (size === 0) return top;
    let at = 0;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= size) break;
      if (child + 1 < size && this.before(cells[child + 1]!, keys[child + 1]!, cells[child]!, keys[child]!)) child++;
      if (!this.before(cells[child]!, keys[child]!, cell, key)) break;
      cells[at] = cells[child]!;
      keys[at] = keys[child]!;
      at = child;
    }
    cells[at] = cell;
    keys[at] = key;
    return top;
  }
}
