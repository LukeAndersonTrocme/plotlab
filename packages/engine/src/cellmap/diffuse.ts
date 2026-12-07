import type { CellMap, Kernel, Quantise, ScanOrder } from "./types.ts";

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
    for (const { j, w } of kernel.taps(i, scan.reversed[i] === 1, visited)) {
      if (visited[j]) continue;
      const ai = map.areas[i]!, aj = map.areas[j]!;
      for (let c = 0; c < channels; c++) {
        const err = v[at + c]! - chosen[c]!;
        v[j * channels + c]! += ai === aj ? err * w : (err * ai * w) / aj;
      }
    }
  }
  return out;
}
