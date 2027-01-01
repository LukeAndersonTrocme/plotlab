import { describe, expect, it, vi } from "vitest";
import {
  activeDrawing, addDrawing, defineStep, enterAt, exportOutput, followLayer, hideDrawing, loadRecipe, Pipeline, removeDrawing, renameDrawing, StepRegistry, switchDrawing,
  type Geometry, type Layers, type RawImage, type Recipe,
} from "../src/index.ts";

const img: RawImage = { width: 2, height: 2, channels: 1, data: new Float32Array([0, 1, 0, 1]) };
const spy = vi.fn();
const tone = defineStep({
  id: "tone", version: 1, title: "Tone", summary: "", input: "image", output: "layers", cost: "live", help: "", params: {},
  run: (i): Layers => ({ kind: "layers", width: i.width, height: i.height, frame: i.frame, layers: [{ id: "k", name: "K", values: { kind: "tone", data: i.data } }] }),
});
const line = defineStep({
  id: "line", version: 1, title: "Line", summary: "", input: "layers", output: "geometry", cost: "live", help: "",
  params: { y: { type: "number", label: "y", help: "", min: 0, max: 100, default: 1 } },
  run: (_l, p, ctx): Geometry => {
    spy(p.y);
    if (p.y === 99) throw new Error("too low");
    return { kind: "geometry", paper: ctx.paper, layers: [{ id: "k", name: "K", features: { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[0, p.y], [10, p.y]] } }] } }] };
  },
});
const slow = defineStep({ id: "slow", version: 1, title: "Slow", summary: "", input: "geometry", output: "geometry", cost: "on-demand", help: "", params: {}, run: (g) => g });
const registry = new StepRegistry([tone, line, slow]);
const inks = [{ id: "black", name: "Black", color: "#000000", mix: "multiply", widthMm: 0.5 }, { id: "grey", name: "Grey", color: "#999999", mix: "multiply", widthMm: 0.5 }];
const steps = (y: number, ...more: string[]) => [{ step: "tone" }, { step: "line", params: { y } }, ...more.map((step) => ({ step }))];
const load = (o: object = {}) => loadRecipe({ schemaVersion: 8, paper: { widthMm: 100, heightMm: 100 }, inks, steps: steps(1), ...o }, registry).recipe;
const chain = (y: number, layerInks: Record<string, string> = {}, ...more: string[]) => ({ steps: load({ steps: steps(y, ...more) }).steps, layerInks });
const run = (r: Recipe, p = new Pipeline(registry), o = {}) => p.run(img, r, o);
const ys = (r: { plot: { layers: Array<{ paths: number[][][] }> } | null }) => r.plot!.layers.map((l) => l.paths[0]![0]![1]);

describe("drawings on one page (ADR 0021)", () => {
  it("puts every drawing on the page, each with its own pen, light to dark", async () => {
    const r = addDrawing(load(), chain(2, { k: "grey" }));
    const out = await run(r);
    expect(out.plot!.layers.map((l) => [l.id, l.name, l.ink.id])).toEqual([["k", "Drawing 2", "grey"], ["d1/k", "Drawing 1", "black"]]);
    expect(ys(out)).toEqual([2, 1]);
    expect(ys(out.others!)).toEqual([1]);
    expect(out.results.map((x) => x.step)).toEqual(["tone", "line"]);
  });

  it("draws the same page whichever drawing is being worked on, also with a hand-made pass order", async () => {
    const two = addDrawing(load(), chain(2, { k: "grey" }));
    for (const passOrder of ["light-to-dark" as const, ["d1/k", "k"]]) {
      const r = { ...two, passOrder };
      const back = switchDrawing(r, "d1");
      expect(back.steps[1]!.params.y).toBe(1);
      expect(ys(await run(back))).toEqual(ys(await run(r)));
      expect(switchDrawing(back, "d2")).toEqual(r);
    }
  });

  it("runs nothing again when switching drawings", async () => {
    const p = new Pipeline(registry);
    const r = addDrawing(load(), chain(2));
    await run(r, p);
    spy.mockClear();
    await run(switchDrawing(r, "d1"), p);
    expect(spy).not.toHaveBeenCalled();
  });

  it("a preview takes the other drawings' lines from the full-size run", async () => {
    const full = new Pipeline(registry);
    const r = addDrawing(load(), chain(2));
    await run(r, full);
    spy.mockClear();
    const out = await run(r, new Pipeline(registry), { maxSidePx: 1, finished: full });
    expect(spy.mock.calls).toEqual([[2]]);
    expect(ys(out)).toHaveLength(2);
  });

  it("leaves a hidden drawing out, and shows it again when it's worked on", async () => {
    const r = hideDrawing(addDrawing(load(), chain(2)), "d1", true);
    expect(ys(await run(r))).toEqual([2]);
    expect(activeDrawing(switchDrawing(r, "d1"))).toEqual({ id: "d1", name: "Drawing 1", chain: null });
    expect(hideDrawing(r, "d2", true)).toBe(r);
  });

  it("removing drawings ends in an ordinary recipe", () => {
    const one = load();
    const two = addDrawing(one, chain(2));
    expect(removeDrawing(two, "d2")).toEqual(one);
    const left = removeDrawing({ ...two, passOrder: ["d1/k", "k"] }, "d1");
    expect(left.drawings).toBeUndefined();
    expect(left.steps[1]!.params.y).toBe(2);
    expect(left.passOrder).toEqual(["k"]);
  });

  it("survives save and load, checking the other drawings' steps too", () => {
    const r = renameDrawing(hideDrawing(addDrawing(load(), chain(2, { k: "grey" }), "Outlines"), "d1", true), "d1", "Dots");
    const again = load(JSON.parse(JSON.stringify(r)));
    expect(again.drawings!.map((d) => [d.id, d.name, d.hidden, d.chain?.steps.length])).toEqual([["d1", "Dots", true, 2], ["d2", "Outlines", undefined, undefined]]);
    const broken = JSON.parse(JSON.stringify(r));
    broken.drawings[0].chain.steps[1].step = "zzz";
    expect(() => load(broken)).toThrow(/Dots: unknown step "zzz"/);
    broken.drawings[0].chain = null;
    expect(() => load(broken)).toThrow(/exactly one/);
  });

  it("says which drawing failed, and which has a slow step still to run", async () => {
    const bad = addDrawing(load({ steps: steps(99) }), chain(2));
    await expect(run(bad)).rejects.toThrow("“Drawing 1” can't be drawn: too low");
    const waiting = addDrawing(load({ steps: steps(1, "slow") }), chain(2));
    const shown = await run(waiting, undefined, { runOnDemand: false });
    expect(ys(shown)).toHaveLength(2);
    expect(shown.warnings.join()).toMatch(/“Drawing 1” has a slow step/);
    expect((await run(waiting)).warnings).toEqual([]);
  });

  it("a drawing that is still a layer keeps its pen and stays out of the plotter file, with a note", async () => {
    const r = addDrawing(load({ steps: [{ step: "tone" }], layerInks: { k: "grey" } }), chain(2));
    const out = await run(r);
    expect(out.plot!.rasterLayers!.layers).toMatchObject([{ id: "d1/k", name: "Drawing 1", inkId: "grey" }]);
    const { files, notes } = exportOutput(out.output, out.plot, r, "svg", "x");
    expect(String(files[0]!.data).match(/<path/g)).toHaveLength(1);
    expect(notes.join()).toMatch(/Drawing 1/);
  });

  it("fits every drawing to a source that enters later", () => {
    const r = enterAt(addDrawing(load(), chain(2)), "layers", registry).recipe;
    expect(r.steps[0]!.enabled).toBe(false);
    expect(r.drawings![0]!.chain!.steps[0]!.enabled).toBe(false);
  });

  it("switching drawings never moves a pass, even between passes in the same pen", async () => {
    const r = addDrawing(load(), chain(2));
    expect(ys(await run(r))).toEqual([1, 2]);
    expect(ys(await run(switchDrawing(r, "d1")))).toEqual([1, 2]);
  });

  it("slow steps stay done when a page goes down to one drawing and back up", async () => {
    const p = new Pipeline(registry);
    const r = addDrawing(load({ steps: steps(1, "slow") }), chain(2, {}, "slow"));
    await run(r, p, { runOnDemand: true });
    const left = removeDrawing(r, "d1");
    expect((await run(left, p, { runOnDemand: false })).stale).toEqual([]);
    const again = addDrawing(left, chain(3));
    const out = await run(again, p, { runOnDemand: false });
    expect(out.warnings).toEqual([]);
    expect((await run(switchDrawing(again, "d1"), p, { runOnDemand: false })).stale).toEqual([]);
  });

  it("follows a layer's id through switching, adding and removing", () => {
    const one = load(), two = addDrawing(one, chain(2)), back = switchDrawing(two, "d1");
    expect(followLayer(one, two, "k")).toBe("d1/k");
    expect(followLayer(two, back, "k")).toBe("d2/k");
    expect(followLayer(two, back, "d1/k")).toBe("k");
    expect(followLayer(two, removeDrawing(two, "d1"), "d1/k", "d1")).toBeNull();
    expect(followLayer(two, removeDrawing(two, "d2"), "d1/k", "d2")).toBe("k");
  });
});
