import { describe, expect, it } from "vitest";
import { checkChain, hideDrawing, inkFor, loadRecipe, Pipeline, renameDrawing, switchDrawing, type Recipe } from "@plotlab/engine";
import { applyPreset, createRegistry } from "@plotlab/steps";
import { defaultRecipe } from "../src/defaults.ts";
import { activeId, addCopy, addFresh, addFromCheckpoint } from "../src/drawings.ts";
import { pickPreset } from "../src/gallery.ts";
import { dropInk } from "../src/cellPens.ts";
import { estimatePlot, getMachine } from "@plotlab/machines";
import { slowSteps } from "../src/batch.ts";
import { commit, createHistory } from "../src/history.ts";
import { buildTimeline } from "../src/liveplot.ts";
import { movePass } from "../src/plotmode.ts";
import { markSplit, splitIntoCmyk, undoSplit } from "../src/split.ts";

const registry = createRegistry();
const fit = (r: Recipe) => ({ recipe: r, note: null });

describe("drawings in the app (ADR 0021)", () => {
  it("a fresh drawing starts from Ink density, and what was there waits unchanged", () => {
    const one = applyPreset(defaultRecipe(), "topo-hatch");
    const two = addFresh(one, registry);
    expect(two.steps.map((s) => s.step)).toEqual(["tone"]);
    expect(two.drawings![0]!.chain!.steps).toEqual(one.steps);
    expect(loadRecipe(JSON.parse(JSON.stringify(two)), registry).recipe).toEqual(two);
  });

  it("a fresh drawing also fits an SVG, whose lines need no Ink density", () => {
    const svg = { ...defaultRecipe(), input: "geometry" as const, steps: [] };
    const two = addFresh(svg, registry);
    expect(checkChain("geometry", two.steps, registry)).toEqual([]);
  });

  it("a copy shares nothing with the original", () => {
    const two = addCopy(defaultRecipe());
    two.steps[0]!.params.level = 1;
    expect(two.drawings![0]!.chain!.steps[0]!.params.level).not.toBe(1);
  });

  it("a checkpoint brings its pens, reusing the ones the page has", () => {
    const black = defaultRecipe().inks[0]!;
    const saved: Recipe = { ...defaultRecipe(), inks: [{ ...black, id: "k" }, { ...black, id: "ink-1", name: "Red", color: "#ff0000" }], layerInks: { a: "k", b: "ink-1" } };
    const two = addFromCheckpoint(defaultRecipe(), saved, "Lines");
    expect(two.inks.map((i) => [i.id, i.name])).toEqual([["ink-1", "Black"], ["ink-1-2", "Red"]]);
    expect(two.layerInks).toEqual({ a: "ink-1", b: "ink-1-2" });
    expect(two.drawings!.find((d) => d.id === activeId(two))!.name).toBe("Lines");
  });

  it("a preset replaces only the drawing being worked on, and names it; the page keeps its title", async () => {
    const page = addFresh({ ...defaultRecipe(), title: "Blackberry" }, registry);
    const { recipe } = await pickPreset(null, page, "contours", fit);
    expect(recipe.title).toBe("Blackberry");
    expect(recipe.drawings!.map((d) => d.name)).toEqual(["Drawing 1", "Contour map"]);
    expect(recipe.drawings![0]!.chain).toEqual(page.drawings![0]!.chain);
  });

  it("taking a pen off the page takes it out of every drawing", () => {
    const r = addCopy({ ...defaultRecipe(), layerInks: { threshold: "ink-9" } });
    expect(dropInk(r, "ink-9").drawings![0]!.chain!.layerInks).toEqual({});
  });

  it("a checkpoint whose layers go by its first pen keeps that pen", () => {
    const red = { ...defaultRecipe().inks[0]!, name: "Red", color: "#ff0000" };
    const two = addFromCheckpoint(defaultRecipe(), { ...defaultRecipe(), inks: [red], layerInks: {} }, "Red");
    expect(inkFor(two, "threshold").name).toBe("Red");
    expect(inkFor(switchDrawing(two, "d1"), "threshold").name).toBe("Black");
    expect(loadRecipe(JSON.parse(JSON.stringify(two)), registry).recipe).toEqual(two);
  });

  it("a checkpoint's settings for a pen's layer follow the pen to its new id", () => {
    const red = { ...defaultRecipe().inks[0]!, name: "Red", color: "#ff0000" };
    const old = `pen-${red.id}`;
    const saved = loadRecipe({ ...defaultRecipe(), inks: [red], steps: [{ step: "cell-dither", params: { use: "pens", pens: [red.id] } }, { step: "bands" }, { step: "fill", layers: [old], layerParams: { [old]: {} } }] }, registry).recipe;
    const two = addFromCheckpoint(defaultRecipe(), saved, "Cells");
    const now = `pen-${(two.steps[0]!.params.pens as string[])[0]}`;
    expect(now).not.toBe(old);
    expect(two.steps[2]!.layers).toEqual([now]);
    expect(Object.keys(two.steps[2]!.layerParams ?? {})).toEqual([now]);
  });

  it("another preset renames the drawing; a name of your own stays", async () => {
    const page = addFresh(defaultRecipe(), registry);
    const a = (await pickPreset(null, page, "contours", fit)).recipe;
    const b = (await pickPreset(null, a, "topo-hatch", fit)).recipe;
    expect(b.drawings![1]!.name).not.toBe("Contour map");
    const mine = renameDrawing(a, "d2", "Leaves");
    expect((await pickPreset(null, mine, "topo-hatch", fit)).recipe.drawings![1]!.name).toBe("Leaves");
  });

  it("Undo the split puts back this drawing only", async () => {
    const one = defaultRecipe();
    const s = await splitIntoCmyk(null, one, registry);
    if ("reason" in s) throw new Error(s.reason);
    let h = createHistory(one);
    const mark = markSplit(h);
    h = commit(h, s.recipe);
    h = commit(h, addFresh(h.present, registry));
    const back = switchDrawing(h.present, "d1");
    h = { ...h, present: back, base: back };
    const u = await undoSplit(null, null, h, (x) => loadRecipe(x, registry) as never, registry, mark);
    if ("reason" in u) throw new Error(u.reason);
    expect(u.recipe.steps).toEqual(one.steps);
    expect(u.recipe.drawings!.map((d) => d.id)).toEqual(["d1", "d2"]);
  });

  it("the live plot's clock matches the estimate when two drawings share a pen", async () => {
    const data = new Float32Array(400).map((_, i) => (i % 20) / 20);
    const { plot } = await new Pipeline(registry).run({ width: 20, height: 20, channels: 1, data }, addCopy({ ...defaultRecipe(), workingMmPerPx: 2 }));
    const m = getMachine("generic")!;
    expect(plot!.layers).toHaveLength(2);
    expect(buildTimeline(plot!, m).totalS).toBeCloseTo(estimatePlot(plot!, m).totalS, 6);
  });

  it("moving a pass keeps a hidden drawing's place in the order", () => {
    const pass = (id: string) => ({ id, name: id, ink: defaultRecipe().inks[0]!, paths: [] });
    const plot = { kind: "plot" as const, paper: defaultRecipe().paper, layers: [pass("b"), pass("c")], ordered: true };
    expect(movePass(plot, ["a", "b", "c"], 0, 1)).toEqual(["a", "c", "b"]);
  });

  it("slow steps in every shown drawing are counted", () => {
    const slow = loadRecipe({ ...defaultRecipe(), steps: [...defaultRecipe().steps.filter((s) => s.step !== "order"), { step: "order" }] }, registry).recipe;
    const r = addFresh(slow, registry);
    expect(slowSteps(r, registry)).toEqual(["Stroke order"]);
    expect(slowSteps(hideDrawing(r, "d1", true), registry)).toEqual([]);
  });
});
