import { describe, expect, it, vi } from "vitest";
import { defineStep, loadRecipe, Pipeline, placementKey, placeOnPaper, RecipeError, StepRegistry, type Layers, type RawImage } from "../src/index.ts";

const img: RawImage = { width: 1, height: 1, channels: 1, data: new Float32Array([0]) };

function makeRegistry(spy = vi.fn()) {
  const a = defineStep({
    id: "a", version: 2, title: "A", summary: "", input: "image", output: "image", cost: "live", help: "",
    params: { k: { type: "number", label: "k", help: "", min: 0, max: 10, default: 1 } },
    run: (i) => { spy("a"); return i; },
    migrate: (p) => ({ params: { k: p.oldK }, note: "renamed oldK → k" }),
  });
  const b = defineStep({
    id: "b", version: 1, title: "B", summary: "", input: "image", output: "layers", cost: "live", help: "", params: {},
    run: (i): Layers => { spy("b"); return { kind: "layers", width: i.width, height: i.height, layers: [], frame: i.frame }; },
  });
  return new StepRegistry([a, b]);
}

const base = { schemaVersion: 3, paper: { widthMm: 100, heightMm: 100 }, inks: [{ id: "p", widthMm: 0.5, color: "#000" }] };

describe("loadRecipe", () => {
  it("migrates old step versions with a warning", () => {
    const { recipe, warnings } = loadRecipe({ ...base, steps: [{ step: "a", version: 1, params: { oldK: 3 } }] }, makeRegistry());
    expect(recipe.steps[0]).toMatchObject({ step: "a", version: 2, params: { k: 3 } });
    expect(warnings[0]?.message).toMatch(/upgraded v1 → v2/);
  });
  it("tells migrate whether it is upgrading the step's params or a per-layer override", () => {
    const scopes: unknown[] = [];
    const c = defineStep({
      id: "c", version: 2, title: "C", summary: "", input: "image", output: "image", cost: "live", help: "",
      params: { k: { type: "number", label: "k", help: "", min: 0, max: 10, default: 1 }, n: { type: "number", label: "n", help: "", min: 0, max: 10, default: 5 } },
      run: (i) => i,
      migrate: (p, _v, scope) => { scopes.push(scope); return { params: scope === "layer" ? p : { ...p, n: 0 }, note: "adds n" }; },
    });
    const { recipe } = loadRecipe(
      { ...base, steps: [{ step: "c", version: 1, params: { k: 3 }, layerParams: { l1: { k: 2 }, l2: {} } }] },
      new StepRegistry([c]),
    );
    expect(scopes).toEqual(["step", "layer", "layer"]);
    expect(recipe.steps[0]!.params).toEqual({ k: 3, n: 0 });
    expect(recipe.steps[0]!.layerParams).toEqual({ l1: { k: 2 }, l2: {} });
  });
  it("rejects unknown steps, future versions and type mismatches", () => {
    const bad = { ...base, steps: [{ step: "zzz" }, { step: "a", version: 9 }, { step: "b" }, { step: "b" }] };
    try {
      loadRecipe(bad, makeRegistry());
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(RecipeError);
      const msgs = (e as RecipeError).issues.map((i) => i.message).join("\n");
      expect(msgs).toMatch(/unknown step "zzz"/);
      expect(msgs).toMatch(/newer than this build/);
      expect(msgs).toMatch(/b expects image but receives layers/);
    }
  });
  it("loads old recipes for an experimental step with a warning that names it experimental", () => {
    const x = defineStep({
      id: "x", version: 3, experimental: true, title: "X", summary: "", input: "image", output: "image", cost: "live", help: "",
      params: { k: { type: "number", label: "k", help: "", min: 0, max: 10, default: 1 } },
      run: (i) => i,
    });
    const { recipe, warnings } = loadRecipe({ ...base, steps: [{ step: "x", version: 1, params: { k: 2, gone: 1 } }] }, new StepRegistry([x]));
    expect(recipe.steps[0]).toMatchObject({ step: "x", version: 3, params: { k: 2 } });
    const msgs = warnings.map((w) => w.message).join("\n");
    expect(msgs).toMatch(/x is experimental/);
    expect(msgs).toMatch(/unknown parameter "gone"/);
  });
  it("rejects recipes from a newer schema", () => {
    expect(() => loadRecipe({ ...base, schemaVersion: 99, steps: [] }, makeRegistry())).toThrow(/newer/);
  });
});

describe("Pipeline", () => {
  it("only recomputes steps after the one that changed", async () => {
    const spy = vi.fn();
    const reg = makeRegistry(spy);
    const p = new Pipeline(reg);
    const r1 = loadRecipe({ ...base, steps: [{ step: "a", params: { k: 1 } }, { step: "b" }] }, reg).recipe;
    await p.run(img, r1);
    expect(spy.mock.calls.flat()).toEqual(["a", "b"]);
    spy.mockClear();
    await p.run(img, r1);
    expect(spy).not.toHaveBeenCalled();
    const r2 = loadRecipe({ ...base, steps: [{ step: "a", params: { k: 2 } }, { step: "b" }] }, reg).recipe;
    await p.run(img, r2);
    expect(spy.mock.calls.flat()).toEqual(["a", "b"]);
  });
  it("places the source on paper before step 1, at full or proxy resolution", async () => {
    const seen: Array<{ width: number; frame: unknown }> = [];
    const probe = defineStep({
      id: "probe", version: 1, title: "Probe", summary: "", input: "image", output: "image", cost: "live", help: "", params: {},
      run: (i) => { seen.push({ width: i.width, frame: i.frame }); return i; },
    });
    const reg = new StepRegistry([probe]);
    const big: RawImage = { width: 400, height: 200, channels: 1, data: new Float32Array(400 * 200) };
    const recipe = loadRecipe({ ...base, workingMmPerPx: 0.1, steps: [{ step: "probe" }] }, reg).recipe;
    const { placed } = await new Pipeline(reg).run(big, recipe);
    const expected = placeOnPaper(big, recipe.paper, recipe.layout).frame;
    expect(seen[0]!.frame).toEqual(expected);
    expect(placed.width).toBe(400);
    const proxied = await new Pipeline(reg).run(big, recipe, { maxSidePx: 100 });
    expect(proxied.placed.width).toBeLessThanOrEqual(100);
    expect(proxied.placed.frame).toEqual(expected);
  });
  it("holds back stale on-demand steps when asked, reusing them when still fresh", async () => {
    const spy = vi.fn();
    const slow = defineStep({
      id: "slow", version: 1, title: "Slow", summary: "", input: "image", output: "image", cost: "on-demand", help: "",
      params: { k: { type: "number", label: "k", help: "", min: 0, max: 10, default: 1 } },
      run: (i) => { spy("slow"); return i; },
    });
    const reg = new StepRegistry([slow]);
    const p = new Pipeline(reg);
    const r = loadRecipe({ ...base, steps: [{ step: "slow" }] }, reg).recipe;
    const held = await p.run(img, r, { runOnDemand: false });
    expect(spy).not.toHaveBeenCalled();
    expect(held.stale).toEqual([0]);
    expect(held.output.kind).toBe("image");
    await p.run(img, r); // the person presses Run
    expect(spy).toHaveBeenCalledTimes(1);
    const again = await p.run(img, r, { runOnDemand: false });
    expect(again.stale).toEqual([]);
    expect(again.results[0]!.cached).toBe(true);
  });
  it("a time-budget change keeps every step cached, including on-demand results", async () => {
    const spy = vi.fn();
    const slow = defineStep({
      id: "slow", version: 1, title: "Slow", summary: "", input: "image", output: "image", cost: "on-demand", help: "", params: {},
      run: (i) => { spy("slow"); return i; },
    });
    const reg = new StepRegistry([...makeRegistry(spy).list(), slow]);
    const p = new Pipeline(reg);
    const load = (target: object) => loadRecipe({ ...base, target, steps: [{ step: "a" }, { step: "slow" }] }, reg).recipe;
    await p.run(img, load({ kind: "plotter" })); // the person presses Run
    spy.mockClear();
    const after = await p.run(img, load({ kind: "plotter", budgetMin: 5 }), { runOnDemand: false });
    expect(spy).not.toHaveBeenCalled();
    expect(after.stale).toEqual([]);
    expect(after.results.map((r) => r.cached)).toEqual([true, true]);
  });
});

describe("progress from slow steps (#114)", () => {
  it("a step's progress reaches the run's onProgress, with the step's place in the chain", async () => {
    const fast = defineStep({ id: "fast", version: 1, title: "F", summary: "", input: "image", output: "image", cost: "live", help: "", params: {}, run: (i) => i });
    const slow = defineStep({
      id: "slow", version: 1, title: "S", summary: "", input: "image", output: "image", cost: "on-demand", help: "", params: {},
      run: (i, _p, ctx) => {
        ctx.progress?.(0.25);
        ctx.progress?.(1);
        return i;
      },
    });
    const { recipe } = loadRecipe({ ...base, steps: [{ step: "fast" }, { step: "slow" }] }, new StepRegistry([fast, slow]));
    const seen: Array<[number, number]> = [];
    await new Pipeline(new StepRegistry([fast, slow])).run(img, recipe, { onProgress: (index, f) => seen.push([index, f]) });
    expect(seen).toEqual([[1, 0.25], [1, 1]]);
  });

  it("without onProgress a step's progress calls are harmless", async () => {
    const slow = defineStep({ id: "slow", version: 1, title: "S", summary: "", input: "image", output: "image", cost: "live", help: "", params: {}, run: (i, _p, ctx) => (ctx.progress?.(0.5), i) });
    const { recipe } = loadRecipe({ ...base, steps: [{ step: "slow" }] }, new StepRegistry([slow]));
    await expect(new Pipeline(new StepRegistry([slow])).run(img, recipe)).resolves.toBeTruthy();
  });
  it("a step that draws at the pen's width reruns when a pen width changes; others stay cached (#117)", async () => {
    const spy = vi.fn();
    const pen = defineStep({
      id: "pen", version: 1, title: "Pen", summary: "", input: "image", output: "image", cost: "live", help: "", params: {},
      usesInkWidths: true,
      run: (i) => { spy("pen"); return i; },
    });
    const reg = new StepRegistry([...makeRegistry(spy).list(), pen]);
    const p = new Pipeline(reg);
    // A fixed working resolution, so the width change doesn't rerun everything by itself.
    const load = (widthMm: number, color = "#000") =>
      loadRecipe({ ...base, workingMmPerPx: 0.2, inks: [{ id: "p", widthMm, color }], steps: [{ step: "a" }, { step: "pen" }] }, reg).recipe;
    await p.run(img, load(0.3));
    const wider = await p.run(img, load(1));
    expect(wider.results.map((r) => r.cached)).toEqual([true, false]);
    const recoloured = await p.run(img, load(1, "#f00"));
    expect(recoloured.results.map((r) => r.cached)).toEqual([true, true]);
  });
});

describe("StepContext.preview", () => {
  it("is set only when a drag preview really runs at a lower resolution", async () => {
    const seen: Array<boolean | undefined> = [];
    const spy = defineStep({ id: "spy", version: 1, title: "Spy", summary: "Records the context.", input: "image", output: "image", cost: "live", params: {}, help: "", run: (img, _p, ctx) => (seen.push(ctx.preview), img) });
    const reg = new StepRegistry([spy]);
    const { recipe } = loadRecipe({ schemaVersion: 3, paper: { widthMm: 100, heightMm: 100 }, inks: [{ id: "k", color: "#000" }], steps: [{ step: "spy" }] }, reg);
    const img: RawImage = { width: 50, height: 50, channels: 1, data: new Float32Array(2500) };
    for (const maxSidePx of [undefined, 20, 4000]) await new Pipeline(reg).run(img, recipe, { maxSidePx });
    expect(seen).toEqual([undefined, true, undefined]);
  });
});

describe("running from a picture that's already on the paper (#223)", () => {
  const previews: Array<boolean | undefined> = [];
  const double = defineStep({
    id: "double", version: 1, title: "Double", summary: "", input: "image", output: "image", cost: "live", params: {}, help: "",
    run: (i, _p, ctx) => (previews.push(ctx.preview), { ...i, data: i.data.map((v) => v * 2) }),
  });
  const reg = new StepRegistry([...makeRegistry().list(), double]);
  const src: RawImage = { width: 40, height: 40, channels: 1, data: Float32Array.from({ length: 1600 }, (_, i) => ((i * 7919) % 101) / 101) };
  const recipe = loadRecipe({ ...base, steps: [{ step: "double" }, { step: "b" }] }, reg).recipe;

  it("runs from a placed picture exactly as it runs from the source", async () => {
    const opts = { sourceKey: "s", maxSidePx: 20 };
    const whole = await new Pipeline(reg).run(src, recipe, opts);
    const placed = new Pipeline(reg).placeStage(src, recipe, opts);
    previews.length = 0;
    const from = await new Pipeline(reg).runFrom(placed, recipe);
    expect(from.results.map((r) => r.output)).toEqual(whole.results.map((r) => r.output));
    expect(from.output).toEqual(whole.output);
    expect(from.placed).toBe(placed.data);
    expect(placed.preview).toBe(true);
    expect(previews).toEqual([true]);
  });
  it("refuses a recipe that starts at another stage, like run does", async () => {
    const placed = new Pipeline(reg).placeStage(src, recipe);
    await expect(new Pipeline(reg).runFrom(placed, { ...recipe, input: "layers" })).rejects.toThrow(/Set the recipe's "input" to "image"/);
  });
  it("before(): false ends the run ahead of that step, and it's told what's cached", async () => {
    const asked: Array<[number, boolean]> = [];
    const p = new Pipeline(reg);
    const r = await p.run(src, recipe, { before: (i, cached) => (asked.push([i, cached]), i < 1) });
    expect(asked).toEqual([[0, false], [1, false]]);
    expect(r.results.map((x) => x.index)).toEqual([0]);
    expect(r.output.kind).toBe("image");
    asked.length = 0;
    await p.run(src, recipe, { before: (i, cached) => (asked.push([i, cached]), true) });
    expect(asked).toEqual([[0, true], [1, false]]);
  });
  it("placementKey changes with paper, layout and pen width, not with a step's settings", () => {
    const k = placementKey(recipe);
    const bare = { ...recipe, steps: [] };
    expect(placementKey(bare)).toBe(k);
    expect(placementKey({ ...recipe, layout: { ...recipe.layout, marginMm: recipe.layout.marginMm + 3 } })).not.toBe(k);
    expect(placementKey({ ...recipe, paper: { widthMm: 90, heightMm: 100 } })).not.toBe(k);
    expect(placementKey({ ...recipe, inks: [{ ...recipe.inks[0]!, widthMm: 1 }] })).not.toBe(k);
  });
});
