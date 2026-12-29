import { describe, expect, it } from "vitest";
import { chiselWidth, loadRecipe, StepRegistry, sweptQuads } from "../src/index.ts";

const round = (ps: number[][][]) => ps.map((q) => q.map(([x, y]) => [+x!.toFixed(6) + 0, +y!.toFixed(6) + 0]));

describe("chisel-tip pens (#122)", () => {
  const tip = { widthMm: 3, angleDeg: 0 };

  it("a stroke along the tip's edge is as thin as the pen; across it, as wide as the tip", () => {
    expect(chiselWidth(tip, 0.4, 0)).toBe(0.4);
    expect(chiselWidth(tip, 0.4, 180)).toBe(0.4);
    expect(chiselWidth(tip, 0.4, 90)).toBeCloseTo(3);
    expect(chiselWidth(tip, 0.4, 45)).toBeCloseTo(3 * Math.SQRT1_2);
  });

  it("turning the tip turns which directions are wide", () => {
    expect(chiselWidth({ widthMm: 3, angleDeg: 90 }, 0.4, 0)).toBeCloseTo(3);
    expect(chiselWidth({ widthMm: 3, angleDeg: 90 }, 0.4, 90)).toBe(0.4);
  });

  it("each segment sweeps a parallelogram: the segment, moved along the tip both ways", () => {
    // A horizontal stroke with the tip upright (90°): a 10 × 3 rectangle around the line.
    expect(round(sweptQuads([[0, 0], [10, 0]], { widthMm: 3, angleDeg: 90 }))).toEqual([
      [[0, -1.5], [10, -1.5], [10, 1.5], [0, 1.5]],
    ]);
    // Along the tip's edge the parallelogram is flat (the pen's own width covers it).
    const flat = sweptQuads([[0, 0], [10, 0]], { widthMm: 3, angleDeg: 0 })[0]!;
    expect(Math.max(...flat.map(([, y]) => Math.abs(y!)))).toBeCloseTo(0);
  });

  it("one parallelogram per segment; a single point is just the tip", () => {
    expect(sweptQuads([[0, 0], [1, 0], [1, 1]], tip)).toHaveLength(2);
    expect(round(sweptQuads([[2, 2]], tip))).toEqual([[[0.5, 2], [0.5, 2], [3.5, 2], [3.5, 2]]]);
  });

  it("the tip angle is on the paper, y down: 45° points down and to the right", () => {
    const [q] = sweptQuads([[0, 0], [0, 0]], { widthMm: 2, angleDeg: 45 });
    const h = Math.SQRT1_2;
    expect(round([q!])[0]![0]).toEqual([+(-h).toFixed(6), +(-h).toFixed(6)]);
  });
});

describe("chisel tips in recipes", () => {
  const base = { schemaVersion: 3, paper: { widthMm: 100, heightMm: 100 }, steps: [] };
  const ink = { id: "k", color: "#000", widthMm: 0.4 };

  it("a pen's tip loads with the recipe", () => {
    const { recipe } = loadRecipe({ ...base, inks: [{ ...ink, tip: { widthMm: 3, angleDeg: 30 } }] }, new StepRegistry([]));
    expect(recipe.inks[0]!.tip).toEqual({ widthMm: 3, angleDeg: 30 });
  });

  it("a pen without a tip, or with a broken one, is round", () => {
    const reg = new StepRegistry([]);
    expect(loadRecipe({ ...base, inks: [ink] }, reg).recipe.inks[0]!.tip).toBeUndefined();
    expect(loadRecipe({ ...base, inks: [{ ...ink, tip: { widthMm: -1, angleDeg: 30 } }] }, reg).recipe.inks[0]!.tip).toBeUndefined();
    expect(loadRecipe({ ...base, inks: [{ ...ink, tip: "wide" }] }, reg).recipe.inks[0]!.tip).toBeUndefined();
  });

  it("the angle is kept within 0..180 (a tip turned half a turn is the same tip)", () => {
    const { recipe } = loadRecipe({ ...base, inks: [{ ...ink, tip: { widthMm: 3, angleDeg: 225 } }] }, new StepRegistry([]));
    expect(recipe.inks[0]!.tip!.angleDeg).toBe(45);
  });
});

describe("a tip is only the preview", () => {
  it("changing a pen's tip doesn't run the plot steps again (a slow Stroke order stays done)", async () => {
    const { defineStep, Pipeline } = await import("../src/index.ts");
    let runs = 0;
    const plotStep = defineStep({
      id: "p", version: 1, title: "P", summary: "", input: "image", output: "plot", cost: "on-demand", help: "", params: {},
      run: (_i, _p, ctx) => (runs++, { kind: "plot", paper: ctx.paper, layers: [], ordered: true }),
    });
    const reg = new StepRegistry([plotStep]);
    const img = { width: 1, height: 1, channels: 1 as const, data: new Float32Array([0]) };
    const make = (angleDeg: number) => loadRecipe({ schemaVersion: 3, paper: { widthMm: 10, heightMm: 10 }, inks: [{ id: "k", color: "#000", widthMm: 0.4, tip: { widthMm: 3, angleDeg } }], steps: [{ step: "p" }] }, reg).recipe;
    const pipe = new Pipeline(reg);
    await pipe.run(img, make(30));
    const again = await pipe.run(img, make(60), { runOnDemand: false });
    expect(runs).toBe(1);
    expect(again.stale).toEqual([]);
  });
  it("linking a pen to the library keeps the plot step done", async () => {
    const { defineStep, Pipeline } = await import("../src/index.ts");
    let runs = 0;
    const plotStep = defineStep({
      id: "p", version: 1, title: "P", summary: "", input: "image", output: "plot", cost: "on-demand", help: "", params: {},
      run: (_i, _p, ctx) => (runs++, { kind: "plot", paper: ctx.paper, layers: [], ordered: true }),
    });
    const reg = new StepRegistry([plotStep]);
    const img = { width: 1, height: 1, channels: 1 as const, data: new Float32Array([0]) };
    const make = (penId?: string) => loadRecipe({ schemaVersion: 5, paper: { widthMm: 10, heightMm: 10 }, inks: [{ id: "k", color: "#000", widthMm: 0.4, penId }], steps: [{ step: "p" }] }, reg).recipe;
    const pipe = new Pipeline(reg);
    await pipe.run(img, make());
    const again = await pipe.run(img, make("pen-x"), { runOnDemand: false });
    expect(runs).toBe(1);
    expect(again.stale).toEqual([]);
  });
});
