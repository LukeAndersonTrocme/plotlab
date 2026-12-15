/**
 * The one-line stipple route on a real picture: the Mona Lisa fixture on A4 at about 30k
 * dots (spike #125). Kept here, not in packages/steps, because it runs the whole chain on a
 * fixture like the golden cases do.
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { featurePaths, loadRecipe, Pipeline, type Geometry, type Layers, type Position } from "@plotlab/engine";
import { applyPreset, createRegistry } from "@plotlab/steps";
import { readSource } from "../packages/cli/src/io.ts";

const root = dirname(fileURLToPath(import.meta.url));

/** Proper crossings between non-adjacent segments of a polyline, found with a uniform grid. */
function crossings(line: Position[]): number {
  const n = line.length - 1;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of line) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const cell = 2, gw = Math.ceil((maxX - minX) / cell) + 1, gh = Math.ceil((maxY - minY) / cell) + 1;
  const cells: number[][] = Array.from({ length: gw * gh }, () => []);
  for (let s = 0; s < n; s++) {
    const [a, b] = [line[s]!, line[s + 1]!];
    const x0 = Math.floor((Math.min(a[0], b[0]) - minX) / cell), x1 = Math.floor((Math.max(a[0], b[0]) - minX) / cell);
    const y0 = Math.floor((Math.min(a[1], b[1]) - minY) / cell), y1 = Math.floor((Math.max(a[1], b[1]) - minY) / cell);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * gw + x]!.push(s);
  }
  const orient = (p: Position, q: Position, r: Position) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const seen = new Set<string>();
  for (const list of cells) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const s = Math.min(list[i]!, list[j]!), t = Math.max(list[i]!, list[j]!);
      if (t - s < 2) continue;
      const [a, b, c, d] = [line[s]!, line[s + 1]!, line[t]!, line[t + 1]!];
      if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) seen.add(`${s},${t}`);
    }
  }
  return seen.size;
}

/**
 * How well a line's ink follows the tone (spike #125's measure): ink (mm of line per mm²) per
 * 4 mm cell against the mean tone there, and the power g in ink ∝ tone^g that correlates best.
 */
function inkExponent(line: Position[], tone: Layers): number {
  const { frame, width: w, height: h } = tone;
  const data = tone.layers[0]!.values.data as Float32Array;
  const cell = 4, gw = Math.ceil(frame.widthMm / cell), gh = Math.ceil(frame.heightMm / cell);
  const at = (x: number, y: number) => {
    const i = Math.floor((x - frame.xMm) / cell), j = Math.floor((y - frame.yMm) / cell);
    return i < 0 || j < 0 || i >= gw || j >= gh ? -1 : j * gw + i;
  };
  const t = new Float64Array(gw * gh), n = new Float64Array(gw * gh), ink = new Float64Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(frame.xMm + ((x + 0.5) / w) * frame.widthMm, frame.yMm + ((y + 0.5) / h) * frame.heightMm);
    if (c >= 0) { t[c] = t[c]! + data[y * w + x]!; n[c] = n[c]! + 1; }
  }
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1]!, line[k]!];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(L / 0.25));
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps, c = at(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]));
      if (c >= 0) ink[c] = ink[c]! + L / steps;
    }
  }
  const cells = [...t.keys()].filter((c) => n[c]! > 0);
  const r = (g: number) => {
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (const c of cells) { const x = Math.pow(t[c]! / n[c]!, g), y = ink[c]!; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }
    const m = cells.length;
    return (sxy / m - (sx / m) * (sy / m)) / Math.sqrt((sxx / m - (sx / m) ** 2) * (syy / m - (sy / m) ** 2));
  };
  let best = 1;
  for (let g = 0.2; g <= 1.5001; g += 0.05) if (r(g) > r(best)) best = g;
  return best;
}

/** The tsp-line preset on A4, with changes to its Stipple step. */
async function runPreset(stipple: Record<string, unknown> = {}) {
  const raw = JSON.parse(readFileSync(join(root, "cases", "mona-tsp-line.recipe.json"), "utf8"));
  const { fixture, preset, ...json } = raw;
  const registry = createRegistry();
  const loaded = loadRecipe({ ...json, paper: { widthMm: 210, heightMm: 297 } }, registry).recipe;
  const base = applyPreset(loaded, preset);
  const recipe = { ...base, steps: base.steps.map((s) => (s.step === "stipple" ? { ...s, params: { ...s.params, ...stipple } } : s)) };
  return new Pipeline(registry).run(readSource(join(root, "fixtures", fixture)), recipe);
}

describe("one-line stipple tone on the Mona Lisa", () => {
  it("the preset's line inks in proportion to the tone; with dots that follow the tone it would not", async () => {
    const exponent = async (stipple: Record<string, unknown>) => {
      const { results, plot } = await runPreset(stipple);
      return inkExponent(plot!.layers[0]!.paths[0]!, results.find((r) => r.step === "tone")!.output as Layers);
    };
    const preset = await exponent({});
    expect(preset).toBeGreaterThanOrEqual(0.8);
    expect(preset).toBeLessThanOrEqual(1.2);
    expect(await exponent({ curve: 1 })).toBeLessThan(0.6);
  }, 60000);
});

describe("one-line stipple route on the Mona Lisa", () => {
  it("at about 30k dots visits every dot once, with no crossings and no pen move over 5 mm", async () => {
    // Dots that follow the tone (curve 1), so no gap in the light areas is wider than 5 mm:
    // this checks the route, not the placement.
    const { results, plot } = await runPreset({ spacing: 0.895, curve: 1 });

    const dots = (results.find((r) => r.step === "stipple")!.output as Geometry).layers[0]!.features.features.flatMap(featurePaths).map((p) => p[0]!);
    expect(dots.length).toBeGreaterThan(28000);
    expect(dots.length).toBeLessThan(32000);
    const paths = plot!.layers[0]!.paths;
    expect(paths).toHaveLength(1);
    const line = paths[0]!;

    // A permutation of the dots: same count, same points.
    const key = (p: Position) => `${p[0]},${p[1]}`;
    expect(line).toHaveLength(dots.length);
    expect(new Set(line.map(key))).toEqual(new Set(dots.map(key)));

    let longest = 0;
    for (let i = 1; i < line.length; i++) longest = Math.max(longest, Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
    expect(longest).toBeLessThanOrEqual(5);
    expect(crossings(line)).toBe(0);
  }, 60000);
});
