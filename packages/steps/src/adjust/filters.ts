import { blurPlane } from "@plotlab/engine";

/**
 * Adjust's filters. Each works on one plane of values in 0..1, never writes into its
 * input, and takes sizes in working pixels (the step converts from mm).
 */

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Guided-filter ε: where values nearby spread by more than about √ε = 0.1, it's an edge and is kept. */
export const EDGE_EPS = 0.01;

/** Below this lightness, scaling the colours would divide by almost nothing: add instead. */
const NEAR_BLACK = 1e-3;

/**
 * The tone curve: Brightness (%), then Contrast (%), then Gamma. A setting that does
 * nothing is skipped, so at 0, 0 and 1 the very same number comes back.
 */
export function toneCurve(brightness: number, contrast: number, gamma: number): (v: number) => number {
  const shift = brightness / 100, steepness = 2 ** (contrast / 50), power = 1 / gamma;
  return (v) => {
    let t = v;
    if (brightness !== 0) t = clamp01(t + shift);
    if (contrast !== 0) t = clamp01((t - 0.5) * steepness + 0.5);
    if (gamma !== 1) t = t ** power;
    return t;
  };
}

/** Edge-preserving smoothing: a guided filter guided by the plane itself (He et al. 2010). */
export function guidedFilter(p: Float32Array, w: number, h: number, sigmaPx: number, eps = EDGE_EPS): Float32Array {
  const n = p.length;
  const squares = new Float32Array(n);
  for (let i = 0; i < n; i++) squares[i] = p[i]! * p[i]!;
  const m = blurPlane(p, w, h, sigmaPx);
  const mm = blurPlane(squares, w, h, sigmaPx);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const variance = Math.max(0, mm[i]! - m[i]! * m[i]!);
    a[i] = variance / (variance + eps);
    b[i] = m[i]! - a[i]! * m[i]!;
  }
  const ba = blurPlane(a, w, h, sigmaPx), bb = blurPlane(b, w, h, sigmaPx);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = ba[i]! * p[i]! + bb[i]!;
  return out;
}

/** Unsharp mask: push each value away from the blurred plane. `amount` 1 = 100 %. */
export function unsharp(p: Float32Array, w: number, h: number, sigmaPx: number, amount: number): Float32Array {
  const blurred = blurPlane(p, w, h, sigmaPx);
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = clamp01(p[i]! + amount * (p[i]! - blurred[i]!));
  return out;
}

/**
 * Splits lightness into broad tones (edges kept, so no halos) and the detail on top, and
 * makes the detail up to three times stronger (`amount` 1).
 */
export function localContrast(L: Float32Array, w: number, h: number, sigmaPx: number, amount: number): Float32Array {
  const base = guidedFilter(L, w, h, sigmaPx);
  const out = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) out[i] = clamp01(base[i]! + (1 + 2 * amount) * (L[i]! - base[i]!));
  return out;
}

/** Interleaved pixels whose lightness goes from `L` to `L2`: the colours scale with it, alpha is copied. */
export function applyLightness(data: Float32Array, channels: 1 | 3 | 4, L: Float32Array, L2: Float32Array): Float32Array {
  if (channels === 1) return Float32Array.from(L2);
  const out = Float32Array.from(data);
  for (let i = 0; i < L.length; i++) {
    const from = L[i]!, to = L2[i]!;
    for (let k = i * channels; k < i * channels + 3; k++) {
      out[k] = clamp01(from >= NEAR_BLACK ? data[k]! * (to / from) : data[k]! + (to - from));
    }
  }
  return out;
}
