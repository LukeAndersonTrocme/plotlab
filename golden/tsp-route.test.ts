/**
 * The one-line stipple route on a real picture: the Mona Lisa fixture on A4 at about 30k
 * dots (spike #125). Kept here, not in packages/steps, because it runs the whole chain on a
 * fixture like the golden cases do.
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { featurePaths, loadRecipe, Pipeline, type Geometry, type Position } from "@plotlab/engine";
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

describe("one-line stipple route on the Mona Lisa", () => {
  it("at about 30k dots visits every dot once, with no crossings and no pen move over 5 mm", async () => {
    const raw = JSON.parse(readFileSync(join(root, "cases", "mona-tsp-line.recipe.json"), "utf8"));
    const { fixture, preset, ...json } = raw;
    const registry = createRegistry();
    const loaded = loadRecipe({ ...json, paper: { widthMm: 210, heightMm: 297 } }, registry).recipe;
    const base = applyPreset(loaded, preset);
    const recipe = { ...base, steps: base.steps.map((s) => (s.step === "stipple" ? { ...s, params: { ...s.params, spacing: 0.895 } } : s)) };
    const { results, plot } = await new Pipeline(registry).run(readSource(join(root, "fixtures", fixture)), recipe);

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
