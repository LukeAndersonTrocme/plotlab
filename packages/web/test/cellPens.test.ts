import { describe, expect, it } from "vitest";
import { defaultParams, loadRecipe, Pipeline, type Ink, type RawImage, type Recipe } from "@plotlab/engine";
import { cellDither, createRegistry } from "@plotlab/steps";
import { applySuggested, dropInk, drawWithOneInk, drawWithPens, fillAfter, fillNote, matchFill, penRequest, pictureColours, turnIntoPens } from "../src/cellPens.ts";
import { newPenEntry } from "../src/penLibrary.ts";
import { isShown } from "../src/settings.ts";
import { rankPens } from "../src/suggest.ts";

const reg = createRegistry();
const ink = (id: string, color: string, more: Partial<Ink> = {}): Ink => ({ id, name: id, color, mix: "multiply", widthMm: 0.4, ...more });
type StepIn = Record<string, unknown> & { step: string };
const recipeOf = (steps: StepIn[], inks = [ink("a", "#000000"), ink("b", "#c02020")]): Recipe =>
  loadRecipe({ schemaVersion: 5, target: { kind: "plotter" }, paper: { widthMm: 60, heightMm: 60 }, layout: { marginMm: 0 }, inks, steps: steps.map((s, i) => ({ id: `s${i}`, ...s })) }, reg).recipe;
const CHAIN: StepIn[] = [{ step: "cell-dither" }, { step: "levels" }, { step: "bands" }, { step: "fill" }];
const pensOf = (r: Recipe, at = 0) => r.steps[at]!.params;

describe("drawing cells with the page's pens", () => {
  it("ticks every pen the first time, follows Fill, and switches Levels off", () => {
    const { recipe, notice } = drawWithPens(recipeOf(CHAIN), 0, reg);
    expect(pensOf(recipe)).toMatchObject({ use: "pens", pens: ["a", "b"], cells: "hatched", hatchMm: 0.6 });
    expect(recipe.steps.map((s) => s.enabled !== false)).toEqual([true, false, true, true]);
    expect(notice).toMatch(/Levels was switched off/);
  });
  it("keeps the ticks there were, and leaves a Levels before it or after the lines alone", () => {
    const { recipe, notice } = drawWithPens(recipeOf([{ step: "cell-dither", params: { pens: ["b"] } }, { step: "bands" }, { step: "fill", params: { kind: "solid" } }]), 0, reg);
    expect(pensOf(recipe)).toMatchObject({ pens: ["b"], cells: "solid" });
    expect(notice).toBeUndefined();
  });
  it("the result runs", async () => {
    const { recipe } = drawWithPens(recipeOf(CHAIN), 0, reg);
    const img: RawImage = { width: 60, height: 60, channels: 1, data: new Float32Array(3600).fill(0.4) };
    const { plot } = await new Pipeline(reg).run(img, recipe);
    expect(plot!.layers.length).toBe(2);
  });
});

describe("what Fill will draw", () => {
  const at = (fill: StepIn[], params = {}) => recipeOf([{ step: "cell-dither", params: { use: "pens", pens: ["a", "b"], ...params } }, { step: "bands" }, ...fill]);
  it("is read per pen, from the Fill that takes its layer", () => {
    expect(fillAfter(at([{ step: "fill" }]), 0, ["a", "b"])).toEqual({ kind: "lines", spacingMm: 0.6 });
    expect(fillAfter(at([]), 0, ["a", "b"])).toEqual({ kind: "solid" });
    expect(fillAfter(at([{ step: "fill", enabled: false }]), 0, ["a"])).toEqual({ kind: "solid" });
    const own = at([{ step: "fill", layerParams: { "pen-b": { minSpacing: 1 } } }]);
    expect(fillAfter(own, 0, ["a", "b"])).toEqual({ kind: "mixed" });
    expect(fillAfter(own, 0, ["b"])).toEqual({ kind: "lines", spacingMm: 1 });
  });
  it("a note with a fix when the two disagree, one without when nothing can be predicted, none when they agree", () => {
    const off = at([{ step: "fill" }], { cells: "hatched", hatchMm: 0.8 });
    expect(fillNote(off, 0)).toEqual({ text: "The cells are matched as hatched every 0.8 mm, but they will be drawn hatched every 0.6 mm.", fix: "Use Fill's spacing (0.6 mm)" });
    expect(fillNote(matchFill(off, 0), 0)).toBeNull();
    expect(fillNote(at([{ step: "fill", params: { kind: "solid" } }], { cells: "hatched" }), 0)!.fix).toBe("Match as solid");
    const dots = at([{ step: "fill", params: { kind: "dots" } }], { cells: "hatched", hatchMm: 0.8 });
    expect(fillNote(dots, 0)).toMatchObject({ text: expect.stringMatching(/no colour prediction.*dots/) });
    expect(fillNote(dots, 0)!.fix).toBeUndefined();
    expect(matchFill(dots, 0)).toBe(dots);
    expect(fillNote(at([{ step: "fill", layerParams: { "pen-b": { minSpacing: 1 } } }]), 0)!.text).toMatch(/different ways/);
  });
});

describe("pens leaving and arriving", () => {
  it("a removed pen is unticked and off its layers", () => {
    const r = { ...recipeOf([{ step: "cell-dither", params: { use: "pens", pens: ["a", "b"] } }]), layerInks: { x: "b", y: "a" } };
    const next = dropInk(r, "b");
    expect([next.inks.map((i) => i.id), next.layerInks, pensOf(next).pens]).toEqual([["a"], { y: "a" }, ["a"]]);
  });
  it("a typed palette becomes pens; near-white becomes the paper and a colour already there is reused", () => {
    const { recipe, notice } = turnIntoPens(recipeOf([{ step: "cell-dither", params: { palette: "#f4f1ea white, #000000 black, #2040c0 blue" } }]), 0, reg);
    expect(recipe.inks.map((i) => [i.name, i.color, i.widthMm])).toEqual([["a", "#000000", 0.4], ["b", "#c02020", 0.4], ["blue", "#2040c0", 0.4]]);
    expect(pensOf(recipe)).toMatchObject({ use: "pens", palette: "", pens: ["a", recipe.inks[2]!.id], paper: true, paperColour: "#f4f1ea" });
    expect(notice).toMatch(/white became the paper colour/);
  });
  it("a palette with no near-white leaves no cell bare; one that can't be read says why", () => {
    const p = (palette: string) => recipeOf([{ step: "cell-dither", params: { palette } }]);
    expect(pensOf(turnIntoPens(p("#f0d020 yellow, #000000 black"), 0, reg).recipe).paper).toBe(false);
    expect(() => turnIntoPens(p("#f0d020 yellow, nope"), 0, reg)).toThrow(/Not a colour/);
  });
  it("the picture's colours are added as pens, with paper", () => {
    const { recipe } = pictureColours(recipeOf([{ step: "cell-dither", params: { use: "pens", pens: ["a"], paper: false } }]), 0, "#fafafa, #2040c0", reg);
    expect(pensOf(recipe)).toMatchObject({ pens: [recipe.inks[2]!.id], paper: true, paperColour: "#fafafa" });
  });
});

describe("Suggest from my pens", () => {
  const lib = [newPenEntry({ id: "black", name: "Black", color: "#000000", widthMm: 0.4 }, 1), newPenEntry({ id: "grey", name: "Grey", color: "#bcbcbc", widthMm: 0.4 }, 1)];
  const chisel = newPenEntry({ id: "chisel", name: "Chisel", color: "#808080", widthMm: 0.4, tip: { widthMm: 3, angleDeg: 45 } }, 1);
  const chain = (spacing: number | null): Recipe =>
    recipeOf([{ step: "cell-dither", params: { use: "pens", pens: ["a"], penCount: 1 } }, { step: "bands" }, { step: "fill", params: spacing === null ? { kind: "solid" } : { minSpacing: spacing } }]);
  const flat: RawImage = { width: 40, height: 40, channels: 1, data: new Float32Array(1600).fill(0.7354) }; // 0.50 in linear light
  const pick = async (r: Recipe, library = lib) => {
    const asked = penRequest(r, 0, library);
    const choice = await rankPens(new Pipeline(reg), { source: flat, key: "k" }, { recipe: r, step: "s0", pens: asked.pens, paper: asked.paper, n: 1 });
    return { asked, choice, ...applySuggested(r, 0, library, choice, asked, reg) };
  };
  it("picks by the hatch Fill will draw: grey for solid cells, black at 0.8 mm", async () => {
    expect((await pick(chain(null))).choice.ids).toEqual(["grey"]);
    const hatched = await pick(chain(0.8));
    expect(hatched.choice.ids).toEqual(["black"]);
    expect(pensOf(hatched.recipe)).toMatchObject({ cells: "hatched", hatchMm: 0.8, paper: true });
    expect(hatched.notice).toMatch(/^Picked Black for cells that are hatched every 0.8 mm/);
  });
  it("adds the pen to the page once, ticks it and unticks the rest", async () => {
    const once = await pick(chain(null));
    expect(once.recipe.inks.map((i) => i.penId)).toEqual([undefined, undefined, "grey"]);
    expect(pensOf(once.recipe).pens).toEqual([once.recipe.inks[2]!.id]);
    expect((await pick(once.recipe)).recipe.inks).toEqual(once.recipe.inks);
  });
  it("ranks a pen that is on the page by the page's colour", () => {
    const r = chain(null), mine = { ...r, inks: [...r.inks, ink("g", "#102030", { penId: "grey" })] };
    expect(penRequest(mine, 0, lib).pens.find((p) => p.id === "grey")!.paint.hex).toBe("#102030");
  });
  it("leaves chisel pens out of a hatch and says so, and takes them for solid cells", async () => {
    const hatched = await pick(chain(0.8), [...lib, chisel]);
    expect(hatched.asked.pens.map((p) => p.id)).toEqual(["black", "grey"]);
    expect(hatched.notice).toMatch(/A chisel pen was left out/);
    expect(penRequest(chain(null), 0, [...lib, chisel]).pens).toHaveLength(3);
  });
  it("sees the picture as it reaches the step, and keeps the steps after it ready", async () => {
    const r = recipeOf([{ step: "adjust", params: { brightness: 100 } }, { step: "cell-dither", params: { use: "pens", pens: ["a"] } }]);
    const p = new Pipeline(reg), asked = penRequest(r, 1, lib), src = { source: flat, key: "k" };
    await p.run(flat, r, { sourceKey: "k" });
    const ask = { recipe: r, step: "s1", pens: asked.pens, paper: asked.paper, n: 2 };
    const bright = await rankPens(p, src, ask);
    const plain = await rankPens(new Pipeline(reg), src, { ...ask, recipe: { ...r, steps: [{ ...r.steps[0]!, enabled: false }, r.steps[1]!] } });
    expect(bright).not.toEqual(plain);
    expect((await p.run(flat, r, { sourceKey: "k" })).results.every((x) => x.cached)).toBe(true);
  });
  it("says what the pens can't reach, and when none helps", () => {
    const r = chain(0.8), asked = penRequest(r, 0, lib);
    expect(applySuggested(r, 0, lib, { ids: ["grey"], darker: 0.123 }, asked, reg).notice).toMatch(/About 12% of the picture is darker.*closer lines/);
    const none = applySuggested(r, 0, lib, { ids: [], darker: 0 }, asked, reg);
    expect(none.recipe).toBe(r);
    expect(none.notice).toMatch(/None of your pens/);
  });
});

describe("later steps that were kept to some layers", () => {
  const typed = (more: Record<string, unknown>) =>
    recipeOf([{ step: "cell-dither", params: { palette: "#ffffff white, #000000 black, #2040c0 blue", cellMm: 3 } }, { step: "bands", ...more }, { step: "fill", ...more }]);
  const img: RawImage = { width: 60, height: 60, channels: 3, data: Float32Array.from({ length: 10800 }, (_, i) => (i < 5400 ? [0.1, 0.1, 0.1] : [0.13, 0.25, 0.75])[i % 3]!) }; // black, then blue
  const passes = async (r: Recipe) => (await new Pipeline(reg).run(img, r)).plot!.layers.filter((l) => l.paths.length).length;
  it("still draw every pen after Turn into pens", async () => {
    const { recipe } = turnIntoPens(typed({ layers: ["paint-2", "paint-3"] }), 0, reg);
    expect(recipe.steps.slice(1).map((s) => s.layers)).toEqual(["all", "all"]);
    expect(await passes(recipe)).toBe(2);
  });
  it("a choice of one paint and its settings go to that paint's pen", () => {
    const { recipe } = turnIntoPens(typed({ layers: ["paint-3"], layerParams: { "paint-3": {}, "paint-1": {} } }), 0, reg);
    const blue = `pen-${recipe.inks.find((i) => i.color === "#2040c0")!.id}`;
    expect(recipe.steps[2]!.layers).toEqual([blue]);
    expect(Object.keys(recipe.steps[2]!.layerParams!)).toEqual([blue]);
  });
  it("draw with pens after one ink, and with one ink after pens", async () => {
    const one = recipeOf([{ step: "cell-dither", params: { cellMm: 3 } }, { step: "bands", layers: ["cell-dither"] }, { step: "fill", layers: ["cell-dither"] }]);
    const pens = drawWithPens(one, 0, reg).recipe;
    expect(pens.steps.slice(1).map((s) => s.layers)).toEqual(["all", "all"]);
    expect(await passes(pens)).toBeGreaterThan(0);
    const some = { ...pens, steps: pens.steps.map((s, i) => (i ? { ...s, layers: ["pen-a"] } : s)) };
    expect(drawWithOneInk(some, 0).recipe.steps.map((s) => s.layers)[2]).toBe("all");
  });
  it("take suggested pens too, and say so", () => {
    const base = drawWithPens(recipeOf(CHAIN), 0, reg).recipe, r = { ...base, steps: base.steps.map((s, i) => (i === 3 ? { ...s, layers: ["pen-a"] } : s)) };
    const lib = [newPenEntry({ id: "g", name: "Green", color: "#208040", widthMm: 0.4 }, 1)];
    const next = applySuggested(r, 0, lib, { ids: ["g"], darker: 0 }, penRequest(r, 0, lib), reg);
    expect(next.recipe.steps[3]!.layers).toBe("all");
    expect(next.notice).toMatch(/Fill now applies to every pen/);
  });
});

describe("answers and notes that must stay true", () => {
  const lib = [newPenEntry({ id: "g", name: "Green", color: "#208040", widthMm: 0.4 }, 1)];
  const pens = (fill: Record<string, unknown>, params = {}) => recipeOf([{ step: "cell-dither", params: { use: "pens", pens: ["a"], ...params } }, { step: "bands" }, { step: "fill", ...fill }]);
  it("a late answer isn't used once Fill's spacing has changed", () => {
    const asked = penRequest(pens({}), 0, lib), now = pens({ params: { minSpacing: 1.5 } });
    const next = applySuggested(now, 0, lib, { ids: ["g"], darker: 0 }, asked, reg);
    expect(next.recipe).toBe(now);
    expect(next.notice).toMatch(/Suggest again/);
  });
  it("pens are ranked for what Fill draws for every pen, not for one pen's own setting", () => {
    expect(penRequest(pens({ layerParams: { "pen-a": { minSpacing: 2 } } }), 0, lib).mark).toEqual({ kind: "lines", spacingMm: 0.6 });
  });
  it("a tick for a pen that is gone doesn't stop the fix", () => {
    const r = pens({ layerParams: { "pen-gone": { minSpacing: 2 } } }, { pens: ["a", "gone"] });
    expect(fillNote(r, 0)!.fix).toBeDefined();
    expect(fillNote(matchFill(r, 0), 0)).toBeNull();
  });
  it("Grid cells and paper have their own notes", () => {
    const grid = recipeOf([{ step: "cell-dither", params: { use: "pens", pens: ["a"] } }, { step: "cells" }, { step: "fill" }]);
    expect(fillNote(grid, 0)!.text).toMatch(/Grid cells/);
    expect(fillNote(pens({ params: { overrides: { "2": { texture: "paper" } } } }), 0)!.text).toMatch(/nothing will be drawn/);
  });
  it("Suggest from picture keeps to Pens to use", () => {
    const { recipe } = pictureColours(pens({}, { penCount: 1 }), 0, "#e0a020, #2040c0", reg);
    expect(recipe.steps[0]!.params.pens).toHaveLength(1);
  });
});

describe("settings kept for older recipes", () => {
  it("the palette shows only while there is one, and never with pens", () => {
    const d = cellDither.params, base = defaultParams(d);
    for (const name of ["palette", "suggestColours"]) {
      expect(isShown(d, name, base)).toBe(false);
      expect(isShown(d, name, { ...base, palette: "#000 k, #fff w" })).toBe(true);
      expect(isShown(d, name, { ...base, palette: "#000 k, #fff w", use: "pens" })).toBe(false);
    }
    expect(isShown(d, "invert", base)).toBe(true);
    expect(isShown(d, "hatchMm", { ...base, cells: "hatched" })).toBe(false);
    expect(isShown(d, "hatchMm", { ...base, cells: "hatched", use: "pens" })).toBe(true);
  });
});
