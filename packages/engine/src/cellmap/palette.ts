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
