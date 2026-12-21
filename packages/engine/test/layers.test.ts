import { describe, expect, it } from "vitest";
import { describeLayers, defineStep, leftoverRasters, loadRecipe, Pipeline, StepError, StepRegistry, type GeoFeature, type Geometry, type Layer, type Layers, type Position, type RawImage } from "../src/index.ts";
import { centerline, threshold } from "../../steps/src/index.ts";

/** Test-only: splits the image into two identical tone layers "a" and "b". */
const split = defineStep({
  id: "split", version: 1, title: "Split", summary: "", input: "image", output: "layers", cost: "live", help: "", params: {},
  // Declares its layers, so a chain knows which are left once some are lines.
  layerInks: { a: { id: "ka", color: "#000" }, b: { id: "kb", color: "#000" } } as never,
  run: (img): Layers => {
    const data = new Float32Array(img.width * img.height).map((_, i) => (img.data[i * img.channels]! < 0.5 ? 1 : 0));
    const layer = (id: string): Layer => ({ id, name: id.toUpperCase(), values: { kind: "tone", data: data.slice() } });
    return { kind: "layers", width: img.width, height: img.height, frame: img.frame, layers: [layer("a"), layer("b")] };
  },
});
/** Test-only: blends each tone toward its inverse by `amount`. */
const invert = defineStep({
  id: "invert", version: 1, title: "Invert", summary: "", input: "layers", output: "layers", cost: "live", help: "",
  params: { amount: { type: "number", label: "Amount", help: "", min: 0, max: 1, default: 1 } },
  accepts: ["tone"],
  runLayer: (l, p): Layer => {
    if (l.values.kind !== "tone") throw new Error("unreachable");
    return { ...l, values: { kind: "tone", data: l.values.data.map((v) => p.amount * (1 - v) + (1 - p.amount) * v) } };
  },
});
/** Test-only: tone → 2 categories. */
const fakeLevels = defineStep({
  id: "fake-levels", version: 1, title: "Fake levels", summary: "", input: "layers", output: "layers", cost: "live", help: "", params: {},
  accepts: ["tone"],
  runLayer: (l): Layer => {
    if (l.values.kind !== "tone") throw new Error("unreachable");
    return { ...l, values: { kind: "categories", count: 2, data: Uint16Array.from(l.values.data, (v) => (v < 0.5 ? 1 : 2)) } };
  },
});

const reg = new StepRegistry([split, invert, fakeLevels, threshold, centerline]);
// 8×8 source: left half black, right half white.
const src: RawImage = { width: 8, height: 8, channels: 1, data: new Float32Array(64).map((_, i) => (i % 8 < 4 ? 0 : 1)) };
const run = (steps: unknown[]) =>
  new Pipeline(reg).run(
    src,
    loadRecipe({ schemaVersion: 2, paper: { widthMm: 8, heightMm: 8 }, layout: { marginMm: 0 }, workingMmPerPx: 1, inks: [{ id: "k", color: "#000" }], steps }, reg).recipe,
  );
const tone = (l: Layer | undefined) => (l?.values.kind === "tone" ? [...l.values.data] : null);

describe("layer selection", () => {
  it("transforms only the selected layers and passes the rest through untouched", async () => {
    const { output, results } = await run([{ step: "split" }, { step: "invert", layers: ["b"] }]);
    const out = output as Layers;
    const before = results[0]!.output as Layers;
    expect(tone(out.layers[0])).toEqual(tone(before.layers[0]));
    expect(out.layers[0]).toBe(before.layers[0]);
    expect(tone(out.layers[1])![0]).toBe(0);
    expect(tone(out.layers[1])![7]).toBe(1);
  });
  it("applies per-layer settings only to that layer", async () => {
    const { output } = await run([{ step: "split" }, { step: "invert", params: { amount: 1 }, layerParams: { b: { amount: 0 } } }]);
    const out = output as Layers;
    expect(tone(out.layers[0])![0]).toBe(0); // a inverted
    expect(tone(out.layers[1])![0]).toBe(1); // b untouched
  });
  it("clamps invalid per-layer settings with a warning", () => {
    const { recipe, warnings } = loadRecipe(
      { schemaVersion: 2, paper: { widthMm: 8, heightMm: 8 }, inks: [{ id: "k", color: "#000" }], steps: [{ step: "split" }, { step: "invert", layerParams: { b: { amount: 5 } } }] },
      reg,
    );
    expect(recipe.steps[1]!.layerParams).toEqual({ b: { amount: 1 } });
    expect(warnings.map((w) => w.message).join()).toMatch(/amount \(layer "b"\)/);
  });
  it("reports each step's output layers for the UI", async () => {
    const { results } = await run([{ step: "split" }, { step: "fake-levels", layers: ["a"] }, { step: "centerline", layers: ["b"] }]);
    expect(results[1]!.layers).toEqual([
      { id: "a", name: "A", kind: "categories" },
      { id: "b", name: "B", kind: "tone" },
    ]);
    expect(results[2]!.layers).toEqual([
      { id: "b", name: "B", kind: "lines" },
      { id: "a", name: "A", kind: "categories" },
    ]);
  });
});

describe("value kinds", () => {
  it("explains when a step gets the wrong kind of layer", async () => {
    const err = await run([{ step: "split" }, { step: "fake-levels" }, { step: "centerline" }]).catch((e) => e);
    expect(err).toBeInstanceOf(StepError);
    expect(err.index).toBe(2);
    expect(err.message).toMatch(/Centerline traces tone layers, but "A" holds categories/);
  });
});

describe("layers that stop early", () => {
  it("unselected layers ride along as raster layers when others become lines", async () => {
    const { output, plot } = await run([{ step: "split" }, { step: "centerline", layers: ["a"], params: { minLength: 0 } }]);
    expect(output.kind).toBe("geometry");
    if (output.kind !== "geometry") return;
    expect(output.layers.map((l) => l.id)).toEqual(["a"]);
    expect(output.rasterLayers?.layers.map((l) => l.id)).toEqual(["b"]);
    expect(plot?.rasterLayers?.layers.map((l) => l.id)).toEqual(["b"]);
  });
  it("a recipe ending at layers has no plot; selecting nothing gives an empty plot", async () => {
    expect((await run([{ step: "threshold" }])).plot).toBeNull();
    const { plot } = await run([{ step: "split" }, { step: "centerline", layers: [] }]);
    expect(plot?.layers).toEqual([]);
    expect(plot?.rasterLayers?.layers).toHaveLength(2);
  });
});

describe("a second line step for the layers the first one left (one ink each)", () => {
  it("transforms and traces the layers that are still layers, and keeps the lines already made", async () => {
    const { output, plot } = await run([
      { step: "split" },
      { step: "centerline", layers: ["a"], params: { minLength: 0 } },
      { step: "invert", layers: ["b"], params: { amount: 0 } },
      { step: "centerline", layers: ["b"], params: { minLength: 0 } },
    ]);
    expect(output.kind).toBe("geometry");
    if (output.kind !== "geometry") return;
    expect(output.layers.map((l) => l.id)).toEqual(["a", "b"]);
    expect(output.rasterLayers).toBeUndefined();
    expect(output.layers.every((l) => l.features.features.length > 0)).toBe(true);
    expect(plot?.layers.map((l) => l.id).sort()).toEqual(["a", "b"]);
  });
  it("a later line step's lines come after the lines already made (the plot orders passes by passOrder)", async () => {
    const { output, plot } = await run([
      { step: "split" },
      { step: "centerline", layers: ["b"], params: { minLength: 0 } },
      { step: "centerline", layers: ["a"], params: { minLength: 0 } },
    ]);
    if (output.kind !== "geometry") throw new Error("expected lines");
    expect(output.layers.map((l) => l.id)).toEqual(["b", "a"]);
    // Both inks are black here, so light-to-dark keeps the lines' order; a named order wins.
    expect(plot?.layers.map((l) => l.id)).toEqual(["b", "a"]);
    const named = await new Pipeline(reg).run(
      src,
      loadRecipe({ schemaVersion: 2, paper: { widthMm: 8, heightMm: 8 }, layout: { marginMm: 0 }, workingMmPerPx: 1, inks: [{ id: "k", color: "#000" }], passOrder: ["a", "b"], steps: [{ step: "split" }, { step: "centerline", layers: ["b"] }, { step: "centerline", layers: ["a"] }] }, reg).recipe,
    );
    expect(named.plot?.layers.map((l) => l.id)).toEqual(["a", "b"]);
  });
  it("a layer step after the lines changes only the layers still riding along", async () => {
    const { output, results } = await run([{ step: "split" }, { step: "centerline", layers: ["a"] }, { step: "invert", layers: ["b"] }]);
    if (output.kind !== "geometry") throw new Error("expected lines");
    expect(output.layers.map((l) => l.id)).toEqual(["a"]);
    expect(tone(output.rasterLayers?.layers[0])?.slice(0, 8)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(results[2]!.layers).toEqual([
      { id: "a", name: "A", kind: "lines" },
      { id: "b", name: "B", kind: "tone" },
    ]);
  });
});

describe("leftoverRasters (what the result view composites besides lines)", () => {
  it("a chain ending at layers shows those layers", async () => {
    const { output } = await run([{ step: "split" }]);
    expect(leftoverRasters(output).layers?.layers.map((l) => l.id)).toEqual(["a", "b"]);
    expect(leftoverRasters(output).image).toBeNull();
  });
  it("a chain with no steps shows the placed image", async () => {
    const { output } = await run([]);
    expect(leftoverRasters(output).image?.kind).toBe("image");
  });
  it("lines carry their stopped layers", async () => {
    const { output } = await run([{ step: "split" }, { step: "centerline", layers: ["a"] }]);
    expect(leftoverRasters(output).layers?.layers.map((l) => l.id)).toEqual(["b"]);
  });
});


describe("band tone ranges on LayerInfo (for the Mixed by tone strip)", () => {
  const paper = { widthMm: 40, heightMm: 40 };
  const square: Position[][] = [[[0, 0], [1, 0], [1, 1], [0, 1]]];
  const polygon = (properties: Record<string, unknown>): GeoFeature => ({ type: "Feature", geometry: { type: "Polygon", coordinates: square }, properties });
  const line = (properties: Record<string, unknown>): GeoFeature => ({ type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] }, properties });
  const geometry = (features: GeoFeature[]): Geometry => ({ kind: "geometry", paper, layers: [{ id: "g", name: "G", features: { type: "FeatureCollection", features } }] });

  it("a band layer's info carries each band's tone range, index i for band i + 1", () => {
    const info = describeLayers(geometry([
      polygon({ level: 1, toneLo: 0, toneHi: 0.3 }),
      polygon({ level: 2, toneLo: 0.3, toneHi: 0.7 }),
      polygon({ level: 3, toneLo: 0.7, toneHi: 1 }),
    ]));
    expect(info[0]!.bands).toEqual([{ lo: 0, hi: 0.3 }, { lo: 0.3, hi: 0.7 }, { lo: 0.7, hi: 1 }]);
  });

  it("takes the first range seen for each level", () => {
    const info = describeLayers(geometry([
      polygon({ level: 1, toneLo: 0, toneHi: 0.4 }),
      polygon({ level: 1, toneLo: 0.1, toneHi: 0.5 }),
    ]));
    expect(info[0]!.bands).toEqual([{ lo: 0, hi: 0.4 }]);
  });

  it("a level with no polygon gets NaN ends, and the list runs to the highest level", () => {
    const info = describeLayers(geometry([
      polygon({ level: 1, toneLo: 0, toneHi: 0.5 }),
      polygon({ level: 3, toneLo: 0.5, toneHi: 1 }),
    ]));
    const bands = info[0]!.bands!;
    expect(bands).toHaveLength(3);
    expect(bands[0]).toEqual({ lo: 0, hi: 0.5 });
    expect(bands[1]!.lo).toBeNaN();
    expect(bands[1]!.hi).toBeNaN();
    expect(bands[2]).toEqual({ lo: 0.5, hi: 1 });
  });

  it("a layer of LineStrings (Fill output) has no bands key", () => {
    const info = describeLayers(geometry([line({ level: 1 }), line({ level: 2 })]));
    expect("bands" in info[0]!).toBe(false);
  });

  it("a layer of polygons without toneLo (Grid cells) has no bands key", () => {
    const info = describeLayers(geometry([polygon({ tone: 0.2 }), polygon({ tone: 0.9 })]));
    expect("bands" in info[0]!).toBe(false);
  });
});
