import { describe, expect, it } from "vitest";
import { defaultParams, exportOutput, hexOf, loadRecipe, Pipeline, renderPlates, type GeoFeature, type Geometry, type Ink, type Layers, type Position, type RawImage, type Recipe } from "@plotlab/engine";
import { cellDither, createRegistry, fill, wholeCellMark, type FillParams } from "../src/index.ts";

// Pens on the page through Cell dither, Bands and Fill (#221, ADR 0019).
const reg = createRegistry();
const thin: Ink = { id: "thin", name: "Thin red", color: "#c02020", mix: "multiply", widthMm: 0.3 };
const wide: Ink = { id: "wide", name: "Wide blue", color: "#2040c0", mix: "multiply", widthMm: 0.8 };
const other: Ink = { id: "other", name: "Black", color: "#000000", mix: "multiply", widthMm: 0.5 };
const size = 80, side = 400;
/** Red on the left, blue on the right, fading to white at the bottom. */
const src: RawImage = {
  width: side, height: side, channels: 3,
  data: Float32Array.from({ length: side * side * 3 }, (_, i) => {
    const p = Math.floor(i / 3), x = p % side, fade = Math.floor(p / side) / side;
    const c = (x < side / 2 ? [0.75, 0.13, 0.13] : [0.13, 0.25, 0.75])[i % 3]!;
    return c + (1 - c) * fade;
  }),
};
type StepIn = { step: string; params?: Record<string, unknown>; layerParams?: Record<string, Record<string, unknown>>; enabled?: boolean };
const recipeOf = (steps: StepIn[], inks: Ink[] = [other, thin, wide], more: Record<string, unknown> = {}): Recipe =>
  loadRecipe({ schemaVersion: 5, target: { kind: "plotter" }, paper: { widthMm: size, heightMm: size }, layout: { marginMm: 0 }, inks, steps, ...more }, reg).recipe;
const cells = (params: Record<string, unknown> = {}): StepIn => ({ step: "cell-dither", params: { use: "pens", pens: ["thin", "wide"], family: "square", cellMm: 2, ...params } });
const run = async (recipe: Recipe) => new Pipeline(reg).run(src, recipe);
const area = (r: Position[]) => Math.abs(r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * y, 0)) / 2;
const polyArea = (f: GeoFeature) => (f.geometry.type === "Polygon" ? area(f.geometry.coordinates[0]!) - f.geometry.coordinates.slice(1).reduce((a, r) => a + area(r), 0) : 0);

describe("Cell dither with pens on the page", () => {
  it("makes one layer of whole cells per ticked pen, in page order, and none for paper", async () => {
    const out = (await run(recipeOf([cells({ pens: ["wide", "thin", "gone"] })]))).output as Layers;
    expect(out.layers.map((l) => [l.id, l.name, l.inkId, l.values.kind])).toEqual([["pen-thin", "Thin red", "thin", "categories"], ["pen-wide", "Wide blue", "wide", "categories"]]);
    const n = [0, 0, 0];
    for (let i = 0; i < out.width * out.height; i++) {
      const on = out.layers.filter((l) => l.values.data[i] === 2).length;
      expect(on).toBeLessThan(2);
      n[on]!++;
    }
    expect(n[0]).toBeGreaterThan(0); // some paper
    expect(n[1]).toBeGreaterThan(0);
  });
  it("without paper, every cell gets a pen", async () => {
    const out = (await run(recipeOf([cells({ paper: false })]))).output as Layers;
    for (let i = 0; i < out.width * out.height; i++) expect(out.layers.some((l) => l.values.data[i] === 2)).toBe(true);
  });
  it("hatched cells are matched by the hatch's colour, so more of them are needed than solid ones", async () => {
    const inked = async (p: Record<string, unknown>) => {
      const out = (await run(recipeOf([cells(p)]))).output as Layers;
      return out.layers.reduce((a, l) => a + (l.values.data as Uint16Array).reduce((n, v) => n + (v ? 1 : 0), 0), 0);
    };
    expect(await inked({ cells: "hatched", hatchMm: 1.2 })).toBeGreaterThan(1.1 * (await inked({ cells: "solid" })));
  });
  it("asks for another pen when there is nothing to choose between, whatever the old palette says", async () => {
    const palette = "#ffffff white, #000000 black";
    await expect(run(recipeOf([cells({ pens: ["gone"], palette })]))).rejects.toThrow(/Tick a pen/);
    await expect(run(recipeOf([cells({ pens: ["thin"], paper: false, palette })]))).rejects.toThrow(/Tick another pen/);
    await expect(run(recipeOf([cells({ pens: ["thin"] })]))).resolves.toBeTruthy();
  });
  it("runs again when a ticked pen changes, and only then", async () => {
    const p = new Pipeline(reg), base = recipeOf([cells({ cells: "hatched" })]);
    const cached = async (r: Recipe) => (await p.run(src, r)).results[0]!.cached;
    const withInk = (id: string, patch: Partial<Ink>): Recipe => ({ ...base, inks: base.inks.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
    await p.run(src, base);
    expect(await cached(base)).toBe(true);
    expect(await cached(withInk("other", { color: "#00ff00" }))).toBe(true);
    expect(await cached(withInk("thin", { color: "#ff0000" }))).toBe(false);
    expect(await cached(withInk("wide", { widthMm: 0.4 }))).toBe(false);
    const one = recipeOf([{ step: "cell-dither", params: { cellMm: 2 } }]);
    await p.run(src, one);
    expect(await cached({ ...one, inks: one.inks.map((i) => ({ ...i, color: "#123456" })) })).toBe(true);
  });
});

describe("each pen follows its cells to the plot and the files", () => {
  const chain = (kind: string) => recipeOf([cells(), { step: "bands" }, { step: "fill", params: { kind } }, { step: "order" }], [other, thin, wide], { layerInks: { "pen-thin": "other" } });
  for (const kind of ["lines", "solid"])
    it(`${kind}: every pass has its own pen's colour and width`, async () => {
      const recipe = chain(kind), { plot, output, results } = await run(recipe);
      expect(plot!.layers.map((l) => [l.id, l.ink.id, l.ink.color, l.ink.widthMm]).sort()).toEqual([["pen-thin", "thin", "#c02020", 0.3], ["pen-wide", "wide", "#2040c0", 0.8]]);
      expect(plot!.layers.every((l) => l.paths.length > 0)).toBe(true);
      expect(results.every((r) => r.layers.every((l) => l.inkId === l.id.replace("pen-", "")))).toBe(true);
      const file = (f: "svg" | "pdf") => exportOutput(output, plot, recipe, f, "x").files.map((x) => (typeof x.data === "string" ? x.data : new TextDecoder("latin1").decode(x.data))).join();
      expect(file("svg")).toMatch(/stroke="#c02020" stroke-width="0.3"/);
      expect(file("svg")).toMatch(/stroke="#2040c0" stroke-width="0.8"/);
      const plates = renderPlates(output, plot, { paper: recipe.paper, inks: recipe.inks, inkFor: () => other, passOrder: recipe.passOrder, target: recipe.target }, 50).plates;
      expect(plates.map((p) => p.ink.id).sort()).toEqual(["thin", "wide"]);
    });
  it("Solid draws at each pen's own width", async () => {
    // Lines a pen's width apart: the wide pen needs fewer for its area.
    const { results } = await run(chain("solid"));
    const [bands, filled] = [results[1]!.output as Geometry, results[2]!.output as Geometry];
    const perArea = [0, 1].map((k) => filled.layers[k]!.features.features.length / bands.layers[k]!.features.features.reduce((a, f) => a + polyArea(f), 0));
    expect(perArea[0]).toBeGreaterThan(0);
    const length = (k: number) => filled.layers[k]!.features.features.reduce((a, f) => a + (f.geometry.type === "LineString" ? f.geometry.coordinates.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - (f.geometry.coordinates[i] as Position)[0], p[1] - (f.geometry.coordinates[i] as Position)[1]), 0) : 0), 0);
    const spacing = [0, 1].map((k) => bands.layers[k]!.features.features.reduce((a, f) => a + polyArea(f), 0) / length(k));
    expect(spacing[1]! / spacing[0]!).toBeGreaterThan(1.8);
  });
  it("cells that stop as cells are plated in their own pens too", async () => {
    const recipe = recipeOf([cells()], [other, thin, wide], { target: { kind: "print", dpi: 600, mode: "bitmap", halftone: null, negative: false } });
    const { output, plot } = await run(recipe);
    const { inkFor } = await import("@plotlab/engine");
    const plates = renderPlates(output, plot, { paper: recipe.paper, inks: recipe.inks, inkFor: (id, inkId) => inkFor(recipe, id, inkId), passOrder: recipe.passOrder, target: recipe.target }, 50).plates;
    expect(plates.map((p) => p.ink.id).sort()).toEqual(["thin", "wide"]);
  });
});

describe("whole cells through Bands and Fill at their defaults", () => {
  it("keeps the cells' area, blanks none, and hatches all of it at one spacing", async () => {
    const { results } = await run(recipeOf([cells(), { step: "bands" }, { step: "fill" }]));
    const [ls, geo, filled] = [results[0]!.output as Layers, results[1]!.output as Geometry, results[2]!.output as Geometry];
    const px = (ls.frame.widthMm * ls.frame.heightMm) / (ls.width * ls.height);
    ls.layers.forEach((l, k) => {
      const cellsMm2 = px * (l.values.data as Uint16Array).reduce((n, v) => n + (v ? 1 : 0), 0);
      const polys = geo.layers[k]!.features.features;
      const mm2 = polys.reduce((a, f) => a + polyArea(f), 0);
      // Bands' own Simplify (0.2 mm) nips the corners of square cells; without it nothing is lost (below).
      expect(Math.abs(mm2 / cellsMm2 - 1)).toBeLessThan(0.015);
      expect(polys.every((f) => f.properties.level === 2)).toBe(true);
      // Area over line length is the spacing drawn.
      const len = filled.layers[k]!.features.features.reduce((a, f) => a + (f.geometry.type === "LineString" ? Math.hypot(f.geometry.coordinates[1]![0] - f.geometry.coordinates[0]![0], f.geometry.coordinates[1]![1] - f.geometry.coordinates[0]![1]) : 0), 0);
      expect(mm2 / len).toBeCloseTo(0.6, 1);
    });
  });
  it("with Simplify at 0, the traced area is the cells' area", async () => {
    const { results } = await run(recipeOf([cells(), { step: "bands", params: { simplify: 0 } }]));
    const ls = results[0]!.output as Layers, geo = results[1]!.output as Geometry, px = (ls.frame.widthMm * ls.frame.heightMm) / (ls.width * ls.height);
    ls.layers.forEach((l, k) => {
      const ratio = geo.layers[k]!.features.features.reduce((a, f) => a + polyArea(f), 0) / (px * (l.values.data as Uint16Array).reduce((n, v) => n + (v ? 1 : 0), 0));
      expect(Math.abs(ratio - 1)).toBeLessThan(0.001);
    });
  });
  it("Levels, Centerline and Stipple say to use Bands and Fill", async () => {
    for (const step of ["levels", "centerline", "stipple"]) await expect(run(recipeOf([cells(), { step }]))).rejects.toThrow(/whole cells.*Use Bands and then Fill/);
  });
});

describe("wholeCellMark: what Fill will draw in whole cells", () => {
  const P = defaultParams(fill.params) as unknown as FillParams;
  it("follows Fill's own settings", () => {
    expect(wholeCellMark(P)).toEqual({ kind: "lines", spacingMm: 0.6 });
    expect(wholeCellMark({ ...P, minSpacing: 0.8 })).toEqual({ kind: "lines", spacingMm: 0.8 });
    expect(wholeCellMark({ ...P, overrides: { "2": { spacing: 1.5 } } })).toEqual({ kind: "lines", spacingMm: 1.5 });
    expect(wholeCellMark({ ...P, kind: "solid" })).toEqual({ kind: "solid" });
    expect(wholeCellMark({ ...P, kind: "dots" })).toEqual({ kind: "other", texture: "dots" });
    expect(wholeCellMark({ ...P, kind: "mixed" })).toEqual({ kind: "solid" });
  });
  it("is what Fill draws, Cycle and cross-hatch included", async () => {
    for (const params of [{ mapping: "cycle" }, { mapping: "cycle", skipLightest: false }, { cumulative: true }, { overrides: { "2": { spacing: 1.5 } } }]) {
      const mark = wholeCellMark({ ...P, ...params } as FillParams);
      const { results } = await run(recipeOf([cells({ cellMm: 10 }), { step: "bands" }, { step: "fill", params }]));
      const polys = (results[1]!.output as Geometry).layers[0]!.features.features, lines = (results[2]!.output as Geometry).layers[0]!.features.features;
      const len = lines.reduce((a, f) => a + (f.geometry.type === "LineString" ? Math.hypot(f.geometry.coordinates[1]![0] - f.geometry.coordinates[0]![0], f.geometry.coordinates[1]![1] - f.geometry.coordinates[0]![1]) : 0), 0);
      const drawn = polys.reduce((a, f) => a + polyArea(f), 0) / len;
      expect(mark.kind).toBe("lines");
      expect(Math.abs(drawn / (mark as { spacingMm: number }).spacingMm - 1), JSON.stringify(params)).toBeLessThan(0.1);
    }
  });
});

describe("recipes from before pens on the page", () => {
  it("a v7 recipe keeps its typed palette and its shares, and draws one of its paints per cell", async () => {
    const { recipe } = loadRecipe({ ...recipeOf([]), steps: [{ step: "cell-dither", version: 7, params: { palette: `${hexOf([1, 1, 1])} white, #000000 black` } }] }, reg);
    expect(recipe.steps[0]!.params).toMatchObject({ use: "one", weights: "edge" });
    const out = (await run(recipe)).output as Layers;
    expect(out.layers.map((l) => [l.id, l.values.kind, l.inkId])).toEqual([["paint-1", "tone", undefined], ["paint-2", "tone", undefined]]);
    expect(cellDither.inkKey!(recipe.steps[0]!.params as never, recipe.inks)).toBeUndefined();
  });
});
