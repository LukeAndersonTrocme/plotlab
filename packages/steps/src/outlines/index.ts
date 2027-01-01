import { defineStep, type GeometryLayer } from "@plotlab/engine";
import { centerlineMask } from "../centerline/index.ts";
import { help } from "../help.generated.ts";

/** A line once started is followed down to this share of Minimum contrast, so it doesn't break up where it fades. */
const FOLLOW = 0.43;

/** Gaussian blur; past the picture's border the border pixel repeats, so the border itself is no outline. */
export function blur(src: ArrayLike<number>, w: number, h: number, sigma: number): Float32Array {
  const out = Float32Array.from(src);
  if (!(sigma > 0)) return out;
  const r = Math.ceil(3 * sigma);
  const k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const pass = (n: number, lines: number, at: (line: number, i: number) => number) => {
    const row = new Float32Array(n + 2 * r);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < row.length; i++) row[i] = out[at(l, Math.min(n - 1, Math.max(0, i - r)))]!;
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let j = 0; j < k.length; j++) s += k[j]! * row[i + j]!;
        out[at(l, i)] = s / sum;
      }
    }
  };
  pass(w, h, (y, x) => y * w + x);
  pass(h, w, (x, y) => y * w + x);
  return out;
}

/**
 * The edges of a tone picture (Canny's method): blur, take the slope, keep the pixels where it
 * is steepest across the edge, and keep a run of them when some part is at least `minContrast`.
 * The slope is scaled so that a clean step between two tones measures their difference, whatever
 * the blur. 1 = on an edge.
 */
export function edgeMask(tone: ArrayLike<number>, w: number, h: number, sigmaPx: number, minContrast: number): Uint8Array {
  // Under about a pixel, the blur no longer hides the pixel grid.
  const sigma = Math.max(0.7, sigmaPx);
  const b = blur(tone, w, h, sigma);
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), m = new Float32Array(w * h);
  const scale = sigma * Math.sqrt(2 * Math.PI);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      gx[i] = ((b[y * w + Math.min(w - 1, x + 1)]! - b[y * w + Math.max(0, x - 1)]!) / 2) * scale;
      gy[i] = ((b[Math.min(h - 1, y + 1) * w + x]! - b[Math.max(0, y - 1) * w + x]!) / 2) * scale;
      m[i] = Math.hypot(gx[i]!, gy[i]!);
    }
  }
  const at = (x: number, y: number) => {
    const cx = Math.min(w - 1, Math.max(0, x)), cy = Math.min(h - 1, Math.max(0, y));
    const x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const fx = cx - x0, fy = cy - y0;
    return (m[y0 * w + x0]! * (1 - fx) + m[y0 * w + x1]! * fx) * (1 - fy) + (m[y1 * w + x0]! * (1 - fx) + m[y1 * w + x1]! * fx) * fy;
  };
  const low = Math.max(1e-6, minContrast * FOLLOW);
  const out = new Uint8Array(w * h), ridge = new Uint8Array(w * h);
  const todo: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, g = m[i]!;
      if (g < low) continue;
      const ux = gx[i]! / g, uy = gy[i]! / g;
      if (!(g >= at(x + ux, y + uy) && g > at(x - ux, y - uy))) continue;
      ridge[i] = 1;
      if (g >= minContrast) (out[i] = 1), todo.push(i);
    }
  }
  while (todo.length) {
    const i = todo.pop()!, x = i % w, y = (i - x) / w;
    for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
      for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
        const j = yy * w + xx;
        if (ridge[j] && !out[j]) (out[j] = 1), todo.push(j);
      }
  }
  return out;
}

export const outlines = defineStep({
  id: "outlines",
  version: 1,
  title: "Outlines",
  summary: "Draw a line wherever the picture turns quickly from light to dark, like the edges of things.",
  input: "layers",
  output: "geometry",
  cost: "live",
  params: {
    detail: {
      type: "number",
      label: "Ignore detail under",
      help: "Texture smaller than about this is smoothed away first. Higher = fewer, calmer lines around the big shapes; lower = more small edges.",
      min: 0,
      max: 10,
      step: 0.1,
      default: 1.5,
      unit: "mm",
    },
    contrast: {
      type: "number",
      label: "Minimum contrast",
      help: "How different the two sides of an edge must be. Lower = fainter edges are drawn too.",
      min: 1,
      max: 100,
      step: 1,
      default: 18,
      unit: "%",
    },
    minLength: {
      type: "number",
      label: "Minimum length",
      help: "Drop lines shorter than this.",
      min: 0,
      max: 50,
      step: 0.5,
      default: 4,
      unit: "mm",
    },
    smoothing: {
      type: "number",
      label: "Simplify",
      help: "Straighten small wiggles. Higher = fewer, straighter segments.",
      min: 0,
      max: 5,
      step: 0.05,
      default: 0.15,
      unit: "mm",
    },
  },
  help: help.outlines ?? "",
  accepts: ["tone"],
  runLayer(layer, p, _ctx, grid): GeometryLayer {
    const { width, height, frame } = grid;
    const mask = edgeMask(layer.values.data, width, height, p.detail / (frame.widthMm / width), p.contrast / 100);
    return { id: layer.id, name: layer.name, features: { type: "FeatureCollection", features: centerlineMask(mask, width, height, frame, p.minLength, p.smoothing, 1) } };
  },
});
