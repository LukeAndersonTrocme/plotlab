import { linearToOklab, parseHex, srgbToLinear } from "../colour.ts";
import type { Quantise } from "./types.ts";

export interface Paint {
  /** Lower-case `#rrggbb`. */
  hex: string;
  /** Defaults to `hex`. */
  name: string;
  /** Linear RGB, 0..1. */
  linear: [number, number, number];
  /** OKLab. */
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

function labAt(v: Float64Array, at: number): [number, number, number] {
  return linearToOklab(clamp01(v[at]!), clamp01(v[at + 1]!), clamp01(v[at + 2]!));
}

const dist2 = (a: [number, number, number], b: [number, number, number]): number =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** Nearest paint in OKLab over 3 linear-RGB channels; first paint wins ties. */
export function paletteQuantise(paints: Paint[]): Quantise {
  return (v, at, chosen) => {
    const lab = labAt(v, at);
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < paints.length; i++) {
      const d = dist2(lab, paints[i]!.lab);
      if (d < bestD) { bestD = d; best = i; }
    }
    const p = paints[best]!.linear;
    chosen[0] = p[0]; chosen[1] = p[1]; chosen[2] = p[2];
    return best;
  };
}

/** Second-nearest minus nearest OKLab distance: small where the choice of paint is a toss-up. */
export function paintCertainty(paints: Paint[]): (v: Float64Array, at: number) => number {
  return (v, at) => {
    const lab = labAt(v, at);
    let d1 = Infinity;
    let d2 = Infinity;
    for (const p of paints) {
      const d = Math.sqrt(dist2(lab, p.lab));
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
