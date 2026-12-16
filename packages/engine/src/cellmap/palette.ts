import { linearToOklab, linearToSrgb, oklabToLinear, parseHex, srgbToLinear } from "../colour.ts";
import { createRng } from "../rng.ts";
import type { RawImage } from "../types.ts";
import type { Quantise } from "./types.ts";

export interface Paint {
  /** Lower-case `#rrggbb`. */
  hex: string;
  /** Defaults to `hex`. */
  name: string;
  /** Linear RGB, 0..1. */
  linear: [number, number, number];
  /** OKLab (used to suggest palettes; matching is in linear RGB). */
  lab: [number, number, number];
}

/** "#hex name, #hex name, ...": empty text gives no paints; otherwise at least two are required. */
export function parsePalette(text: string): Paint[] {
  const entries = text.split(",").map((e) => e.trim()).filter((e) => e !== "");
  if (entries.length === 0) return [];
  const paints = entries.map((entry): Paint => {
    const space = entry.search(/\s/);
    const token = space < 0 ? entry : entry.slice(0, space);
    const rgb = parseHex(token);
    if (!rgb) throw new Error(`Not a colour: ${token}`);
    const hex = "#" + rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
    const name = space < 0 ? "" : entry.slice(space).trim();
    const linear = rgb.map(srgbToLinear) as [number, number, number];
    return { hex, name: name || hex, linear, lab: linearToOklab(...linear) };
  });
  if (paints.length < 2) throw new Error("A palette needs at least two paints");
  return paints;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Squared distance in linear RGB from the running colour as it is (target plus error received, outside 0..1 included:
 * a channel driven below zero says the cell owes that channel, and the match must see it) to paint `p`. Matching is
 * in linear RGB, the space the error is measured and passed on in, so a cell never picks a paint the error rule then
 * fights: in OKLab, mid grey is nearest a saturated red, and in Hilbert and priority order the error ran away
 * (red took 6-44% of a flat grey). See ADR 0017.
 */
function dist2At(v: Float64Array, at: number, p: [number, number, number]): number {
  return (v[at]! - p[0]) ** 2 + (v[at + 1]! - p[1]) ** 2 + (v[at + 2]! - p[2]) ** 2;
}

/** Nearest paint in linear RGB over 3 linear-RGB channels; first paint wins ties. */
export function paletteQuantise(paints: Paint[]): Quantise {
  return (v, at, chosen) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < paints.length; i++) {
      const d = dist2At(v, at, paints[i]!.linear);
      if (d < bestD) { bestD = d; best = i; }
    }
    const p = paints[best]!.linear;
    chosen[0] = p[0]; chosen[1] = p[1]; chosen[2] = p[2];
    return best;
  };
}

/** Second-nearest minus nearest linear-RGB distance: small where the choice of paint is a toss-up. */
export function paintCertainty(paints: Paint[]): (v: Float64Array, at: number) => number {
  return (v, at) => {
    let d1 = Infinity;
    let d2 = Infinity;
    for (const p of paints) {
      const d = Math.sqrt(dist2At(v, at, p.linear));
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return d2 - d1;
  };
}

type Vec3 = [number, number, number];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const EPS = 1e-12;

/**
 * For these paints, a function writing to `out[at..at+2]` the nearest point to linear RGB `v[at..at+2]` among the
 * colours the paints can mix: the convex hull of their linear RGB, nearest by Euclidean distance. Exact, no iteration:
 * the hull's faces are found once; a point inside is kept, one outside goes to the nearest point on a face. A flat
 * or straight palette (e.g. two paints, or greys only) has no inside: every triangle, edge and paint is a candidate.
 * `out` may be `v`.
 */
export function paletteProjector(paints: Paint[]): (v: ArrayLike<number>, at: number, out: Float64Array) => void {
  const pts = paints.map((p) => p.linear as Vec3), k = pts.length;
  const faces: Array<{ a: Vec3; b: Vec3; c: Vec3; n: Vec3; d: number }> = [], triangles: Vec3[][] = [];
  let solid = false;
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) for (let l = j + 1; l < k; l++) {
    const a = pts[i]!, b = pts[j]!, c = pts[l]!, raw = cross(sub(b, a), sub(c, a)), len = Math.sqrt(dot(raw, raw));
    if (len < EPS) continue;
    triangles.push([a, b, c]);
    const n: Vec3 = [raw[0] / len, raw[1] / len, raw[2] / len], d = dot(n, a);
    let above = false, below = false;
    for (const p of pts) { const s = dot(n, p) - d; if (s > EPS) above = true; else if (s < -EPS) below = true; }
    if (above || below) solid = true;
    if (!above) faces.push({ a, b, c, n, d });
    else if (!below) faces.push({ a, b, c, n: [-n[0], -n[1], -n[2]], d: -d });
  }
  const edges: Array<[Vec3, Vec3]> = [];
  if (!solid) for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) edges.push([pts[i]!, pts[j]!]);
  return (v, at, out) => {
    const x: Vec3 = [v[at]!, v[at + 1]!, v[at + 2]!];
    if (solid && faces.every(({ n, d }) => dot(n, x) - d <= EPS)) { out[at] = x[0]; out[at + 1] = x[1]; out[at + 2] = x[2]; return; }
    let best: Vec3 = pts[0]!, bestD = Infinity;
    const consider = (y: Vec3) => { const e = sub(x, y), dd = dot(e, e); if (dd < bestD) { bestD = dd; best = y; } };
    if (solid) for (const { a, b, c } of faces) consider(nearestOnTriangle(x, a, b, c));
    else {
      for (const [a, b, c] of triangles) consider(nearestOnTriangle(x, a!, b!, c!));
      for (const [a, b] of edges) consider(nearestOnSegment(x, a, b));
      for (const p of pts) consider(p);
    }
    out[at] = best[0]; out[at + 1] = best[1]; out[at + 2] = best[2];
  };
}

/** `paletteProjector(paints)` applied once; build the projector yourself to project many points. */
export function projectToPalette(paints: Paint[], v: ArrayLike<number>, at: number, out: Float64Array): void {
  paletteProjector(paints)(v, at, out);
}

function nearestOnSegment(x: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a), len2 = dot(ab, ab);
  const t = len2 > 0 ? Math.min(1, Math.max(0, dot(sub(x, a), ab) / len2)) : 0;
  return [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]];
}

/** Nearest point on a (non-degenerate) triangle, by Voronoi regions (Ericson, Real-Time Collision Detection, 5.1.5). */
function nearestOnTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return nearestOnSegment(p, a, b);
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return nearestOnSegment(p, a, c);
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return nearestOnSegment(p, b, c);
  const denom = 1 / (va + vb + vc), v = vb * denom, w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

const SUGGEST_PIXELS = 20000, SUGGEST_ITERATIONS = 30;

/**
 * Up to `n` (2..16) paints that stand for the picture: k-means in OKLab over at most 20 000 pixels taken at a fixed
 * stride, seeded k-means++ from `createRng(seed)`, at most 30 rounds. Duplicate colours merge; light to dark.
 */
export function suggestPalette(img: RawImage, n: number, seed: number): Paint[] {
  if (!Number.isInteger(n) || n < 2 || n > 16) throw new Error("Ask for 2 to 16 paints");
  const { channels, data } = img, total = img.width * img.height;
  if (total === 0) throw new Error("The picture is empty");
  const stride = Math.ceil(total / SUGGEST_PIXELS), count = Math.ceil(total / stride);
  const pts = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const at = i * stride * channels;
    const c = (k: number) => srgbToLinear(data[at + (channels === 1 ? 0 : k)]!);
    pts.set(linearToOklab(c(0), c(1), c(2)), i * 3);
  }
  const rng = createRng(seed), centres = new Float64Array(n * 3), d2 = new Float64Array(count).fill(Infinity);
  const distTo = (i: number, c: number): number =>
    (pts[i * 3]! - centres[c * 3]!) ** 2 + (pts[i * 3 + 1]! - centres[c * 3 + 1]!) ** 2 + (pts[i * 3 + 2]! - centres[c * 3 + 2]!) ** 2;
  let pick = Math.floor(rng() * count);
  for (let c = 0; c < n; c++) {
    centres.set(pts.subarray(pick * 3, pick * 3 + 3), c * 3);
    let sum = 0;
    for (let i = 0; i < count; i++) { d2[i] = Math.min(d2[i]!, distTo(i, c)); sum += d2[i]!; }
    if (sum === 0) pick = Math.floor(rng() * count);
    else {
      let r = rng() * sum;
      pick = count - 1;
      for (let i = 0; i < count; i++) { r -= d2[i]!; if (r < 0) { pick = i; break; } }
    }
  }
  const owner = new Int32Array(count).fill(-1);
  for (let iter = 0; iter < SUGGEST_ITERATIONS; iter++) {
    let moved = false;
    for (let i = 0; i < count; i++) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < n; c++) { const d = distTo(i, c); if (d < bestD) { bestD = d; best = c; } }
      if (owner[i] !== best) { owner[i] = best; moved = true; }
    }
    if (!moved) break;
    const sums = new Float64Array(n * 3), sizes = new Int32Array(n);
    for (let i = 0; i < count; i++) {
      const c = owner[i]!;
      sizes[c]!++;
      for (let k = 0; k < 3; k++) sums[c * 3 + k]! += pts[i * 3 + k]!;
    }
    for (let c = 0; c < n; c++) if (sizes[c]! > 0) for (let k = 0; k < 3; k++) centres[c * 3 + k] = sums[c * 3 + k]! / sizes[c]!;
  }
  const hexes = new Set<string>();
  for (let c = 0; c < n; c++) {
    const lin = oklabToLinear(centres[c * 3]!, centres[c * 3 + 1]!, centres[c * 3 + 2]!);
    hexes.add("#" + lin.map((v) => Math.round(clamp01(linearToSrgb(clamp01(v))) * 255).toString(16).padStart(2, "0")).join(""));
  }
  const paints = [...hexes].map((hex): Paint => {
    const linear = parseHex(hex)!.map(srgbToLinear) as [number, number, number];
    return { hex, name: hex, linear, lab: linearToOklab(...linear) };
  });
  return paints.sort((a, b) => b.lab[0] - a.lab[0]);
}
