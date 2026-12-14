import { describe, expect, it } from "vitest";
import { createRng, type Position } from "@plotlab/engine";
import { applyStep, defaultParams, type Geometry, type Ink, type Plot, type StepContext, type StepWarning } from "@plotlab/engine";
import { orderPaths, singleStroke, travelLength } from "../src/order/sort.ts";
import { order } from "../src/index.ts";

function randomStrokes(n: number, size: number, seed = 1): Position[][] {
  const r = createRng(seed);
  return Array.from({ length: n }, () => {
    const x = r() * size, y = r() * size;
    return [[x, y], [x + r() * 6 - 3, y + r() * 6 - 3]] as Position[];
  });
}
const key = (p: Position[]) => {
  const f = JSON.stringify(p), b = JSON.stringify([...p].reverse());
  return f < b ? f : b;
};
const multiset = (ps: Position[][]) => ps.map(key).sort();

describe("orderPaths", () => {
  const strokes = randomStrokes(2000, 300);
  it("keeps every stroke exactly once", () => {
    expect(multiset(orderPaths(strokes, { allowReverse: true, improve: true }))).toEqual(multiset(strokes));
  });
  it("travels less than the traced order", () => {
    expect(travelLength(orderPaths(strokes, { allowReverse: true, improve: false }))).toBeLessThan(travelLength(strokes) / 5);
  });
  it("2-opt never makes travel worse", () => {
    // Counting the trip home, which the polish shortens along with the rest (#152).
    const greedy = travelLength(orderPaths(strokes, { allowReverse: true, improve: false }), true);
    const improved = travelLength(orderPaths(strokes, { allowReverse: true, improve: true }), true);
    expect(improved).toBeLessThanOrEqual(greedy);
    expect(improved).toBeLessThan(greedy * 0.99);
  });
  it("never reverses strokes when not allowed", () => {
    const allowed = new Set(strokes.map((p) => JSON.stringify(p)));
    for (const p of orderPaths(strokes, { allowReverse: false, improve: true })) expect(allowed.has(JSON.stringify(p))).toBe(true);
  });
  it("reverses a stroke when its far end is closer", () => {
    const out = orderPaths([[[50, 0], [100, 0]], [[10, 0], [1, 0]]], { allowReverse: true, improve: false });
    expect(out[0]).toEqual([[1, 0], [10, 0]]);
  });
  it("handles no strokes and empty strokes", () => {
    expect(orderPaths([], { allowReverse: true, improve: true })).toEqual([]);
    expect(orderPaths([[]], { allowReverse: true, improve: true })).toEqual([]);
  });
  // Budgets are loose: shared CI runners are 2-3x slower than a laptop. They only need to
  // catch the old quadratic behaviour (26 s), not small slowdowns.
  it("orders 50 000 strokes in well under the old 26 s", () => {
    const big = randomStrokes(50000, 300, 7);
    const t0 = performance.now();
    orderPaths(big, { allowReverse: true, improve: true });
    expect(performance.now() - t0).toBeLessThan(5000);
  });
  it("stays fast when every stroke lies on almost the same line", () => {
    const flat = Array.from({ length: 20000 }, (_, i) => [[i * 0.01, (i % 7) * 1e-10], [i * 0.01 + 0.005, (i % 5) * 1e-10]] as Position[]);
    const t0 = performance.now();
    expect(orderPaths(flat, { allowReverse: true, improve: true })).toHaveLength(20000);
    expect(performance.now() - t0).toBeLessThan(4000);
  });
});


describe("single stroke", () => {
  const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.3 };
  const ctx: StepContext = { paper: { widthMm: 300, heightMm: 300 }, target: { kind: "plotter" }, inks: [ink], inkFor: () => ink, passOrder: ["a", "b"] };
  const taps = Array.from({ length: 300 }, (_, i) => { const r = createRng(i + 1); const p: Position = [r() * 200, r() * 200]; return [p, p]; });
  const lines = randomStrokes(200, 200, 3);
  const geo: Geometry = {
    kind: "geometry",
    paper: ctx.paper,
    layers: [
      { id: "a", name: "Dots", features: { type: "FeatureCollection", features: taps.map((coordinates) => ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: {} })) } },
      { id: "b", name: "Lines", features: { type: "FeatureCollection", features: lines.map((coordinates) => ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: {} })) } },
    ],
  };
  const run = async (params: Record<string, unknown>) => (await applyStep(order, geo, { params: { allowReverse: true, improve: true, ...params } }, ctx)) as Plot;
  const pts = (ps: Position[][]) => new Set(ps.flat().map((q) => `${q[0]},${q[1]}`));

  it("joins each layer into exactly one stroke that visits every point", async () => {
    const out = await run({ method: "single" });
    expect(out.layers.map((l) => l.paths.length)).toEqual([1, 1]);
    expect(pts(out.layers[0]!.paths)).toEqual(pts(taps));
    expect(pts(out.layers[1]!.paths)).toEqual(pts(lines));
  });
  it("draws every original stroke as an unbroken run (forwards or backwards)", () => {
    const one = singleStroke(lines)[0]!;
    const s = JSON.stringify(one).slice(1, -1);
    for (const p of lines) {
      const f = JSON.stringify(p).slice(1, -1), b = JSON.stringify([...p].reverse()).slice(1, -1);
      expect(s.includes(f) || s.includes(b)).toBe(true);
    }
  });
  it("merges a pen tap into the line instead of repeating its point", () => {
    expect(singleStroke([[[0, 0], [0, 0]], [[1, 0], [1, 0]]])).toEqual([[[0, 0], [1, 0]]]);
  });
  it("reports progress across the layers while routing, ending at 1", async () => {
    const seen: number[] = [];
    await applyStep(order, geo, { params: { ...defaultParams(order.params), method: "single" } }, { ...ctx, progress: (f) => seen.push(f) });
    expect(seen.length).toBeGreaterThan(1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(seen[seen.length - 1]).toBe(1);
  });
  it("upgrading an older recipe says whether its drawing changes", () => {
    expect(order.version).toBe(4);
    expect(order.migrate!({ method: "single" }, 2).note).toMatch(/Single stroke now routes dots/);
    expect(order.migrate!({ method: "nearest" }, 3).note).toMatch(/Nearest first now looks across the whole page/);
    expect(order.migrate!({ method: "nearest", improve: false }, 3).note).toBe("The order of this drawing is the same.");
    expect(order.migrate!({ method: "as-traced" }, 3).note).toBe("The order of this drawing is the same.");
    expect(order.migrate!({ method: "single" }, 3).note).toMatch(/Single stroke through lines/);
    expect(order.migrate!({ method: "nearest" }, 1).note).toMatch(/Polish the order/);
  });
  it("has a 'Polish for up to' budget for Single stroke, 2 s by default", () => {
    const b = order.params.polish;
    expect(b).toMatchObject({ type: "number", label: "Polish for up to", min: 0.5, max: 10, default: 2, unit: "s" });
    expect(b.visibleWhen).toEqual({ param: "method", equals: ["single"] });
    expect(order.migrate!({ method: "single" }, 2).params.polish).toBe(2);
  });
  it("says when the budget stops the polish, with what is left, and is quiet otherwise", async () => {
    const params = { ...defaultParams(order.params), method: "single" };
    const quiet: StepWarning[] = [];
    await applyStep(order, geo, { params }, ctx, quiet);
    expect(quiet).toEqual([]);
    // A step that allows a zero budget, so the polish stops at once.
    const hasty = { ...order, params: { ...order.params, polish: { ...order.params.polish, min: 0 } } };
    const warned: StepWarning[] = [];
    await applyStep(hasty, geo, { params: { ...params, polish: 0 } }, ctx, warned);
    expect(warned).toHaveLength(1);
    expect(warned[0]!.message).toMatch(/^Dots: polish stopped at 0 s with \d+ crossings? left/);
    expect(warned[0]!.message).toMatch(/line \d+(\.\d)? m/);
    expect(warned[0]!.message).toMatch(/longest pen move \d+(\.\d)? mm/);
    expect(warned[0]!.message).toMatch(/Polish for up to/);
  });
  it("empty layers stay empty", () => {
    expect(singleStroke([])).toEqual([]);
  });
  it("default (nearest) mode: a pinned order on a small input", async () => {
    const strokes: Position[][] = [[[10, 0], [20, 0]], [[1, 0], [5, 0]], [[30, 0], [25, 0]], [[0, 10], [0, 20]], [[3, 3], [4, 4]]];
    const small: Geometry = { ...geo, layers: [{ id: "a", name: "a", features: { type: "FeatureCollection", features: strokes.map((coordinates) => ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: {} })) } }] };
    const out = (await applyStep(order, small, { params: defaultParams(order.params) }, ctx)) as Plot;
    // Recorded at version 4 (#152); must never change without a version bump. Version 3 drew
    // [3,3]-[4,4] before [0,10]-[0,20]: 44.9 mm of travel, 64.9 mm with the trip home. This
    // order is 54.3 mm, 58.5 mm with the trip home.
    expect(order.version).toBe(4);
    expect(out.layers[0]!.paths).toEqual([[[1, 0], [5, 0]], [[10, 0], [20, 0]], [[25, 0], [30, 0]], [[0, 20], [0, 10]], [[4, 4], [3, 3]]]);
    expect(order.params.method.default).toBe("nearest");
  });
});
