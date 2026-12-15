import { createRng } from "../rng.ts";
import { CellIndex } from "./nearest.ts";
import type { CellMap, CellTransfer, Kernel, Quantise, ScanOrder, Tap } from "./types.ts";

/** Opt-in: error with no touching unvisited cell goes to the nearest unvisited cells by centroid distance. */
export interface DiffuseOptions {
  fallback?: CellIndex;
  /** 0..1: share of the error a fallback hand-off passes on, like the kernel's strength for ordinary neighbours. Default 1. */
  fallbackStrength?: number;
  /** "mass" (default) scales each share by the area ratio; "tone" adds e·w to the receiver whatever its area. */
  transfer?: CellTransfer;
  /** 0..1 (default 0): share of the error sent to the next cell in visit order, before the rest goes through the taps. Scan and Hilbert orders only. */
  zeta?: number;
  /** Cells with no tap keep their error: no fallback and no ring search in the priority order (weights "none"). */
  noHandoff?: boolean;
}

/** How many nearest cells share a fallback hand-off. */
const FALLBACK_CELLS = 6;

/** Ink (index 1) when the running value reaches one half, else paper (index 0). */
export const monoQuantise: Quantise = (v, at, chosen) => {
  const index = v[at]! >= 0.5 ? 1 : 0;
  chosen[0] = index;
  return index;
};

/**
 * Error diffusion over cells: visit in scan order, quantise, and pass the error on to unvisited
 * tap cells. Error mass is conserved (scaled by area ratio when cell areas differ).
 * With `opts.fallback`, a cell none of whose taps is unvisited sends its error to the 6 nearest unvisited
 * cells instead of dropping it. Returns a palette index per cell; `values` (cells × channels) is not modified.
 */
export function diffuse(map: CellMap, values: Float64Array, channels: number, scan: ScanOrder, kernel: Kernel, quantise: Quantise, opts: DiffuseOptions = {}): Int32Array {
  const v = Float64Array.from(values), out = new Int32Array(map.polygons.length);
  const visited = new Uint8Array(out.length), chosen = new Float64Array(channels);
  const transfer = opts.transfer ?? "mass", zeta = opts.zeta ?? 0;
  for (let k = 0; k < scan.order.length; k++) {
    const i = scan.order[k]!, at = i * channels, index = quantise(v, at, chosen);
    out[i] = index;
    visited[i] = 1;
    let rest = 1;
    if (zeta > 0 && k + 1 < scan.order.length && !visited[scan.order[k + 1]!]) {
      const next = scan.order[k + 1]!, ai = map.areas[i]!, an = map.areas[next]!;
      for (let c = 0; c < channels; c++) {
        const err = v[at + c]! - chosen[c]!;
        v[next * channels + c]! += transfer === "tone" || ai === an ? zeta * err : (zeta * err * ai) / an;
      }
      rest = 1 - zeta;
    }
    const taps = kernel.taps(i, scan.reversed[i] === 1, visited);
    if (opts.fallback && !taps.some(({ j }) => !visited[j])) {
      const near = nearestTaps(map, opts.fallback, i, visited, opts.fallbackStrength ?? 1);
      if (near.length > 0) { passError(map, v, channels, i, chosen, near, visited, transfer, rest); continue; }
    }
    passError(map, v, channels, i, chosen, taps, visited, transfer, rest);
  }
  return out;
}

/** The nearest unvisited cells to cell i as taps weighted 1/r, summing to `strength`. Empty when none remain. */
function nearestTaps(map: CellMap, index: CellIndex, i: number, visited: Uint8Array, strength: number): Tap[] {
  const near = index.nearestUnvisited(i, visited, FALLBACK_CELLS), [px, py] = map.centroids[i]!;
  const raw = near.map((j) => 1 / Math.max(Math.hypot(map.centroids[j]![0] - px, map.centroids[j]![1] - py), 1e-9));
  let sum = 0;
  for (const w of raw) sum += w;
  return near.map((j, t) => ({ j, w: (raw[t]! / sum) * strength }));
}

/**
 * Hands cell i's quantisation error (its value minus `chosen`) to each unvisited tap cell. Error mass
 * is conserved: the share is scaled by aᵢ/aⱼ when the two cells' areas differ.
 */
function passError(map: CellMap, v: Float64Array, channels: number, i: number, chosen: Float64Array, taps: Tap[], visited: Uint8Array, transfer: CellTransfer = "mass", scale = 1): void {
  const at = i * channels;
  for (const { j, w } of taps) {
    if (visited[j]) continue;
    const ai = map.areas[i]!, aj = map.areas[j]!;
    for (let c = 0; c < channels; c++) {
      const err = scale === 1 ? v[at + c]! - chosen[c]! : (v[at + c]! - chosen[c]!) * scale;
      v[j * channels + c]! += transfer === "tone" || ai === aj ? err * w : (err * ai * w) / aj;
    }
  }
}

/**
 * Mono error diffusion in "most decided first" order (Li & Mould 2010, dynamic priority): repeatedly
 * visit the unvisited cell whose current value (target plus error received so far) is farthest from ½,
 * quantise it, and pass its error on as `diffuse` does. Ties go to a random rank per cell drawn from
 * `seed` (scan-order ties leave patterns on flat greys), then to the lower index. In this order a cell
 * is often visited after all its neighbours; its error then goes to the nearest cells not yet visited
 * (see `passToNearestUnvisited`), where Li & Mould carry it to the next pixel processed. Values are not
 * clamped, so error mass is conserved exactly, except for the last cell's error, which has nowhere to go.
 * With `opts.fallback`, error the ring search cannot place (it finds no unvisited cell through `neighbours`,
 * e.g. isolated islands) goes to the 6 nearest unvisited cells by centroid distance.
 * Returns a palette index per cell; `values` (cells × channels) is not modified. The order key is
 * `certainty(v, at)` (higher first; default |v − ½| for one channel); `quantise` is called with `at = cell × channels`.
 */
export function diffusePriority(map: CellMap, values: Float64Array, kernel: Kernel, quantise: Quantise, seed: number, opts: DiffuseOptions = {}, channels = 1, certainty?: (v: Float64Array, at: number) => number): Int32Array {
  const n = map.polygons.length;
  if (values.length !== n * channels) throw new Error(`diffusePriority: ${values.length} values for ${n} cells${channels > 1 ? ` of ${channels} channels` : ""}`);
  for (let k = 0; k < values.length; k++) if (!Number.isFinite(values[k])) throw new Error(`diffusePriority: value ${values[k]} at cell ${Math.floor(k / channels)} is not finite`);
  const v = Float64Array.from(values), out = new Int32Array(n);
  const visited = new Uint8Array(n), chosen = new Float64Array(channels), rng = createRng(seed);
  const rank = new Float64Array(n);
  for (let i = 0; i < n; i++) rank[i] = rng();
  const keyOf = (i: number) => certainty ? certainty(v, i * channels) : Math.abs(v[i]! - 0.5);
  const heap = new PriorityHeap((a, ka, b, kb) => ka !== kb ? ka > kb : rank[a] !== rank[b] ? rank[a]! < rank[b]! : a < b);
  for (let i = 0; i < n; i++) heap.push(i, keyOf(i));
  for (let left = n; left > 0;) {
    const [i, key] = heap.pop()!;
    if (visited[i] || key !== keyOf(i)) continue; // stale: the cell was visited or its value changed since
    out[i] = quantise(v, i * channels, chosen);
    visited[i] = 1;
    left--;
    const taps = kernel.taps(i, false, visited).filter(({ j }) => !visited[j]);
    const changed = taps.length > 0
      ? (passError(map, v, channels, i, chosen, taps, visited, opts.transfer ?? "mass"), taps.map(({ j }) => j))
      : opts.noHandoff ? [] : passToNearestUnvisited(map, v, channels, i, chosen, visited, opts.fallback, opts.fallbackStrength ?? 1, opts.transfer ?? "mass");
    for (const j of changed) heap.push(j, keyOf(j));
  }
  return out;
}

/**
 * For a visited cell i whose error no tap can take: search outwards through visited cells, ring by ring
 * over `map.neighbours`, and stop at the first ring R holding any unvisited cells. Each j in R gets
 * err·aᵢ/A (per channel, err = value − chosen) with A = Σ_{j∈R} aⱼ, so Σ aⱼ·(err·aᵢ/A) = err·aᵢ and mass is conserved. Returns the cells
 * changed (none when err is zero or no unvisited cell is reachable). Under "tone" the same weights apply without the aᵢ/aⱼ factor: each j in R gets err·aⱼ/A.
 */
function passToNearestUnvisited(map: CellMap, v: Float64Array, channels: number, i: number, chosen: Float64Array, visited: Uint8Array, fallback: CellIndex | undefined, strength: number, transfer: CellTransfer = "mass"): number[] {
  const at = i * channels;
  const err = new Float64Array(channels);
  let any = false;
  for (let c = 0; c < channels; c++) if ((err[c] = v[at + c]! - chosen[c]!) !== 0) any = true;
  if (!any) return [];
  const seen = new Set([i]);
  for (let ring = [i]; ring.length > 0;) {
    const next: number[] = [];
    for (const c of ring) for (const { j } of map.neighbours[c]!) if (!seen.has(j)) (seen.add(j), next.push(j));
    const reached = next.filter((j) => !visited[j]);
    if (reached.length > 0) {
      let area = 0;
      for (const j of reached) area += map.areas[j]!;
      for (let c = 0; c < channels; c++) {
        const share = (err[c]! * map.areas[i]!) / area;
        for (const j of reached) v[j * channels + c]! += transfer === "tone" ? (err[c]! * map.areas[j]!) / area : share;
      }
      return reached;
    }
    ring = next;
  }
  if (!fallback) return [];
  const near = nearestTaps(map, fallback, i, visited, strength);
  const ai = map.areas[i]!;
  for (const { j, w } of near) {
    const aj = map.areas[j]!;
    for (let c = 0; c < channels; c++) v[j * channels + c]! += transfer === "tone" || ai === aj ? err[c]! * w : (err[c]! * ai * w) / aj;
  }
  return near.map(({ j }) => j);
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
