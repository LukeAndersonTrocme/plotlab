import { describe, expect, it } from "vitest";
import {
  addDrawing, cutStroke, defineStep, loadRecipe, maskWeight, newMask, opposable, Pipeline, removeDrawing, resolveMask, setMask, StepRegistry, switchDrawing,
  type FadeMask, type Geometry, type Layers, type Mask, type Position, type RawImage, type Recipe, type ToneMask,
} from "../src/index.ts";

const frame = { xMm: 10, yMm: 10, widthMm: 80, heightMm: 80 };
const fade = (o: Partial<FadeMask> = {}): FadeMask => ({ ...(newMask("fade") as FadeMask), ...o });
const tone = (o: Partial<ToneMask> = {}): ToneMask => ({ ...(newMask("tone") as ToneMask), ...o });
const w = (m: FadeMask) => maskWeight(m, frame, null)!;
const len = (ps: Position[][]) => ps.reduce((s, p) => s + p.reduce((t, b, k) => (k ? t + Math.hypot(b[0] - p[k - 1]![0], b[1] - p[k - 1]![1]) : 0), 0), 0);

// Dark left half, light right half.
const img: RawImage = { width: 40, height: 40, channels: 1, data: new Float32Array(1600).map((_, i) => (i % 40 < 20 ? 0 : 1)) };
const toTone = defineStep({
  id: "tone", version: 1, title: "Tone", summary: "", input: "image", output: "layers", cost: "live", help: "", params: {},
  run: (i): Layers => ({ kind: "layers", width: i.width, height: i.height, frame: i.frame, layers: [{ id: "k", name: "K", values: { kind: "tone", data: i.data.map(() => 1) } }] }),
});
/** 200 level lines across the whole picture. */
const hatch = defineStep({
  id: "hatch", version: 1, title: "Hatch", summary: "", input: "layers", output: "geometry", cost: "live", help: "", params: {},
  run: (_l, _p, ctx): Geometry => ({
    kind: "geometry", paper: ctx.paper,
    layers: [{ id: "k", name: "K", features: { type: "FeatureCollection", features: Array.from({ length: 200 }, (_, i) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: [[10, 10 + i * 0.4], [90, 10 + i * 0.4]] as Position[] } })) } }],
  }),
});
const registry = new StepRegistry([toTone, hatch]);
const inks = [{ id: "k", name: "Black", color: "#000000", mix: "multiply", widthMm: 0.5 }];
const load = (o: object = {}): Recipe => loadRecipe({ schemaVersion: 8, paper: { widthMm: 100, heightMm: 100 }, layout: { fit: "fit", marginMm: 10 }, inks, steps: [{ step: "tone" }, { step: "hatch" }], ...o }, registry).recipe;
const chain = (mask?: Mask) => ({ steps: load().steps, layerInks: {}, screenAngles: false, ...(mask && { mask }) });
const run = (r: Recipe, o = {}) => new Pipeline(registry).run(img, r, o);

describe("mask weights", () => {
  it("a fade goes from 0 to 1 towards its side, and its opposite adds up to 1 with it", () => {
    for (const [direction, out, into] of [[0, [10, 50], [90, 50]], [90, [50, 10], [50, 90]], [180, [90, 50], [10, 50]], [270, [50, 90], [50, 10]]] as const) {
      const at = w(fade({ direction })), not = w(fade({ direction, invert: true }));
      expect(at(out[0], out[1])).toBeCloseTo(0, 6);
      expect(at(into[0], into[1])).toBeCloseTo(1, 6);
      expect(at(50, 50)).toBeCloseTo(0.5, 6);
      expect(at(43, 47) + not(43, 47)).toBeCloseTo(1, 9);
    }
  });

  it("by tone covers the dark or the light parts", () => {
    const image = { ...img, kind: "image" as const, frame };
    const dark = maskWeight(tone(), frame, image)!, light = maskWeight(tone({ keep: "light" }), frame, image)!;
    expect([dark(20, 50), dark(80, 50), light(20, 50), light(80, 50)]).toEqual([1, 0, 0, 1]);
    expect(maskWeight(tone(), frame, null)).toBeNull();
  });
});

describe("masked strokes", () => {
  const cut = w(fade({ softness: 0 }));
  it("a clean cut ends lines on the edge, and joins a loop that starts inside", () => {
    const [a] = cutStroke([[10, 20], [90, 20]], 3, cut);
    expect(a![0]![0]).toBeCloseTo(50, 1);
    expect(a![1]).toEqual([90, 20]);
    const loop: Position[] = [[70, 30], [70, 70], [30, 70], [30, 30], [70, 30]];
    expect(cutStroke(loop, 0, cut)).toHaveLength(1);
    expect(len(cutStroke(loop, 0, cut))).toBeCloseTo(80, 0);
  });

  it("a dot is drawn whole or not at all", () => {
    const ring = (cx: number): Position[] => Array.from({ length: 17 }, (_, i) => [cx + 2 * Math.cos((i * Math.PI) / 8), 50 + 2 * Math.sin((i * Math.PI) / 8)]);
    expect(cutStroke(ring(51), 0, cut)).toEqual([ring(51)]);
    expect(cutStroke(ring(49), 0, cut)).toEqual([]);
    expect(cutStroke([[60, 50], [60, 50]], 0, cut)).toHaveLength(1);
    // A big dot filled with rings, across the cut.
    const big = Array.from({ length: 400 }, (_, i): Position => [52 + (i / 40) * Math.cos(i / 4), 50 + (i / 40) * Math.sin(i / 4)]);
    expect(cutStroke(big, 0, cut)).toEqual([big]);
  });

  it("in a fade, the ink drawn follows the weight and the line ends are spread out", async () => {
    const { plot } = await run(load({ mask: fade({ softness: 100 }) }));
    const weight = w(fade({ softness: 100 }));
    for (const x of [30, 50, 70]) {
      const share = plot!.layers[0]!.paths.filter((p) => p[0]![0] <= x && p.at(-1)![0] >= x).length / 200;
      expect(Math.abs(share - weight(x, 50))).toBeLessThan(0.03);
    }
    expect(new Set(plot!.layers[0]!.paths.map((p) => Math.round(p[0]![0]))).size).toBeGreaterThan(30);
  });

  it("a page drawn in one line fades too", () => {
    // A zigzag over the whole picture, 1 mm apart, going across the fade's direction and back.
    const one: Position[] = [];
    for (let i = 0; i <= 80; i++) one.push(...((i % 2 ? [[10 + i, 90], [10 + i, 10]] : [[10 + i, 10], [10 + i, 90]]) as Position[]));
    const weight = w(fade({ softness: 100 })), parts = cutStroke(one, 0, weight);
    for (const x of [30, 50, 70]) {
      const near = parts.map((p) => p.filter((q, k) => k && q[0] === p[k - 1]![0] && Math.abs(q[0] - x) <= 8).reduce((s, q) => s + Math.abs(q[1] - p[p.indexOf(q) - 1]![1]), 0)).reduce((a, b) => a + b, 0);
      expect(Math.abs(near / (17 * 80) - weight(x, 50))).toBeLessThan(0.2);
    }
  });

  it("the strokes of one small mark stay together on a round-number grid", () => {
    const half = () => 0.5;
    for (let i = 0; i < 2000; i++) {
      const c = 0.75 + i * 1.5, box = (r: number): Position[] => [[c - r, c - r], [c + r, c - r], [c + r, c + r], [c - r, c + r], [c - r, c - r]];
      expect(cutStroke(box(0.6), i, half).length).toBe(cutStroke(box(0.35), i + 7, half).length);
    }
  });
});

describe("masks on drawings", () => {
  const left = fade({ direction: 180 });
  const two = () => addDrawing(load({ mask: left }), chain({ kind: "opposite", of: "d1" }));

  it("a drawing and its opposite share the page between them", async () => {
    const { plot } = await run(two());
    const [a, b] = plot!.layers.map((l) => len(l.paths));
    expect((a! + b!) / (200 * 80)).toBeCloseTo(1, 1);
    expect(a! / b!).toBeCloseTo(1, 1);
  });

  it("each drawing keeps its own mask through switching and saving", () => {
    const r = two(), back = switchDrawing(r, "d1");
    expect(back.mask).toEqual(left);
    expect(switchDrawing(back, "d2").mask).toEqual({ kind: "opposite", of: "d1" });
    expect(addDrawing(back, chain()).mask).toBeUndefined();
    expect(loadRecipe(JSON.parse(JSON.stringify(back)), registry).recipe).toEqual(back);
  });

  it("switching changes nothing on the page, also in a drag's low-res run", async () => {
    const r = two(), full = new Pipeline(registry);
    const a = await full.run(img, r), b = await full.run(img, switchDrawing(r, "d1"));
    expect(b.plot!.layers.map((l) => l.paths)).toEqual(a.plot!.layers.map((l) => l.paths));
    const moved = setMask(switchDrawing(r, "d1"), fade({ direction: 180, position: 20 }));
    const c = await new Pipeline(registry).run(img, moved, { finished: full, maxSidePx: 20 });
    expect(c.plot!.layers.map((l) => len(l.paths))).not.toEqual(a.plot!.layers.map((l) => len(l.paths)));
    expect(len(c.plot!.layers.flatMap((l) => l.paths)) / (200 * 80)).toBeCloseTo(1, 1);
  });

  it("taking away the drawing it is the opposite of keeps the mask as it was", async () => {
    const r = two();
    const before = (await run(r)).plot!.layers[1]!.paths;
    const alone = removeDrawing(r, "d1");
    expect(alone.mask).toEqual({ ...left, invert: true });
    expect((await run(alone)).plot!.layers[0]!.paths).toEqual(before);
    expect(removeDrawing(switchDrawing(r, "d1"), "d1").mask).toEqual({ ...left, invert: true });
  });

  it("the opposite of a drawing without a mask, or of each other, is drawn everywhere and says so", async () => {
    const r = addDrawing(load(), chain({ kind: "opposite", of: "d1" }));
    const out = await run(r);
    expect(len(out.plot!.layers[1]!.paths)).toBeCloseTo(200 * 80, 0);
    expect(out.warnings.join()).toMatch(/has no mask/);
    const round = setMask(switchDrawing(r, "d1"), { kind: "opposite", of: "d2" });
    expect(resolveMask(round, "d1").mask).toBeNull();
    expect(opposable(round, "d1")).toEqual([]);
    expect(opposable(two(), "d2").map((d) => d.id)).toEqual(["d1"]);
    expect(opposable(two(), "d1")).toEqual([]);
  });

  it("the steps' own results stay whole, and layers that stay pixels fade", async () => {
    const r = await run(load({ mask: left }));
    expect((r.results[1]!.output as Geometry).layers[0]!.features.features).toHaveLength(200);
    const px = (await run(load({ steps: [{ step: "tone" }], mask: left }))).output as Layers;
    const row = Array.from(px.layers[0]!.values.data.slice(0, px.width));
    expect(row[0]).toBeCloseTo(1, 1);
    expect(row.at(-1)).toBeCloseTo(0, 1);
  });

  it("a mask that can't be read is left out with a warning", () => {
    const { recipe, warnings } = loadRecipe({ ...load(), mask: { kind: "star" } }, registry);
    expect(recipe.mask).toBeUndefined();
    expect(warnings).toHaveLength(1);
  });

  it("a fade over an SVG runs across its lines, and follows them when the paper changes", async () => {
    const svg = { kind: "geometry" as const, widthMm: 20, heightMm: 100, layers: [{ id: "k", name: "K", features: { type: "FeatureCollection" as const, features: Array.from({ length: 100 }, (_, i) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: [[i / 5, 0], [i / 5, 100]] as Position[] } })) } }] };
    const r = { ...load({ mask: fade({ softness: 0, position: 75 }) }), input: "geometry" as const, steps: [] };
    const p = new Pipeline(registry);
    expect((await p.run(svg, r)).plot!.layers[0]!.paths).toHaveLength(25);
    const wide = { ...r, paper: { widthMm: 300, heightMm: 100 }, layout: { ...r.layout, position: [0, 0.5] as [number, number] } };
    expect((await p.run(svg, wide)).plot!.layers[0]!.paths).toHaveLength(25);
  });
});
