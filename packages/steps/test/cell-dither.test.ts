import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyStep, cellDitherMono, isVisible, linearLuminance, loadRecipe, luminance, defaultParams, diffuse, geometricKernel, monoQuantise, resolveParams, scanOrder, type Image, type Ink, type Layers, type RawImage, type StepContext } from "@plotlab/engine";
import { PATTERNS, TILINGS } from "@plotlab/engine";
import { cellDither, createRegistry, dither } from "../src/index.ts";
import { cellDitherInk, cellDitherOptions } from "../src/cell-dither/index.ts";

const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 };
const ctx: StepContext = { paper: { widthMm: 100, heightMm: 100 }, target: { kind: "raster", dpi: 300 }, inks: [ink], inkFor: () => ink, passOrder: "light-to-dark" };
const families = ["square", "hex", "triangle", "voronoi"] as const;

/** A grey image where `inkAt(x, y)` is the ink density (1 = black). 1 mm per pixel. */
function inkImage(w: number, h: number, inkAt: (x: number, y: number) => number, frame = { xMm: 3, yMm: 4, widthMm: w, heightMm: h }): Image {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = 1 - inkAt(x, y);
  return { kind: "image", width: w, height: h, channels: 1, data, frame };
}
async function runStep(step: typeof cellDither | typeof dither, img: Image, params: Record<string, unknown>): Promise<Layers> {
  return (await applyStep(step as never, img, { params: { ...defaultParams(step.params), ...params } }, ctx)) as Layers;
}
async function run(img: Image, params: Record<string, unknown> = {}): Promise<Float32Array> {
  const out = await runStep(cellDither, img, params);
  const v = out.layers[0]!.values;
  if (v.kind !== "tone") throw new Error("expected a tone layer");
  return v.data;
}

describe("cell-dither", () => {
  it("is experimental", () => expect(cellDither.experimental).toBe(true));

  for (const family of families) {
    describe(family, () => {
      it("gives only 0 or 1; white gives no ink, black all ink", async () => {
        const white = await run(inkImage(24, 24, () => 0), { family, cellMm: 1.5 });
        const black = await run(inkImage(24, 24, () => 1), { family, cellMm: 1.5 });
        const mid = await run(inkImage(24, 24, (x) => x / 23), { family, cellMm: 1.5 });
        expect([...white].every((v) => v === 0)).toBe(true);
        expect([...black].every((v) => v === 1)).toBe(true);
        expect([...mid].every((v) => v === 0 || v === 1)).toBe(true);
      });
      it("puts more ink where the tone is darker, strip by strip", async () => {
        const strips = 8, sw = 16, h = 64;
        const img = inkImage(strips * sw, h, (x) => (Math.floor(x / sw) + 0.5) / strips);
        const d = await run(img, { family, cellMm: 1 });
        const fr: number[] = [];
        for (let s = 0; s < strips; s++) {
          let n = 0;
          for (let y = 0; y < h; y++) for (let x = s * sw; x < (s + 1) * sw; x++) n += d[y * img.width + x]!;
          fr.push(n / (sw * h));
        }
        for (let s = 1; s < strips; s++) expect(fr[s]!, `strip ${s}: ${fr.join(", ")}`).toBeGreaterThan(fr[s - 1]!);
      });
      it("keeps the input's size and frame, as one tone layer", async () => {
        const img = inkImage(13, 7, (x) => x / 12);
        const out = await runStep(cellDither, img, { family });
        expect([out.width, out.height]).toEqual([13, 7]);
        expect(out.frame).toEqual(img.frame);
        expect(out.layers).toHaveLength(1);
        expect(out.layers[0]!.values.kind).toBe("tone");
        expect(out.layers[0]!.values.data).toHaveLength(13 * 7);
      });
      it("works on an offset frame: no NaN, only 0 or 1", async () => {
        const img = inkImage(40, 30, (x) => x / 39, { xMm: 3.3, yMm: 4.7, widthMm: 20, heightMm: 15 });
        const d = await run(img, { family, cellMm: 1 });
        expect([...d].every((v) => v === 0 || v === 1)).toBe(true);
      });
      it("copes when the image is smaller than one cell", async () => {
        const d = await run(inkImage(8, 8, () => 0.5), { family, cellMm: 20 });
        expect(d).toHaveLength(64);
        expect([...d].every((v) => v === 0 || v === 1)).toBe(true);
      });
    });
  }

  it("square + Floyd–Steinberg at 1 mm on 1 mm pixels equals Dither", async () => {
    let s = 12345;
    const noise = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 0.1;
    const img = inkImage(48, 32, (x, y) => Math.min(1, Math.max(0, x / 47 + noise())), { xMm: 0, yMm: 0, widthMm: 48, heightMm: 32 });
    const a = await run(img, { family: "square", cellMm: 1, squareKernel: "floyd-steinberg", serpentine: true, weights: "shape" });
    const outB = await runStep(dither, img, { method: "floyd-steinberg", dotMm: 1, serpentine: true });
    const b = outB.layers[0]!.values.data as Float32Array;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) throw new Error(`first difference at pixel ${i} (x ${i % 48}, y ${Math.floor(i / 48)}): ${a[i]} vs ${b[i]}`);
    expect(a).toEqual(b);
  });

  for (const squareKernel of ["jarvis-judice-ninke", "stucki", "burkes", "sierra", "sierra-2", "sierra-lite"]) {
    it(`square + ${squareKernel} on 50% grey gives 47-53% ink`, async () => {
      const d = await run(inkImage(48, 48, () => 0.5, { xMm: 0, yMm: 0, widthMm: 48, heightMm: 48 }), { family: "square", cellMm: 1, squareKernel, weights: "shape" });
      const ratio = d.reduce((a, v) => a + (1 - v), 0) / d.length;
      expect(ratio).toBeGreaterThan(0.47);
      expect(ratio).toBeLessThan(0.53);
    });
  }

  it("too many cells: a clear error", async () => {
    await expect(run(inkImage(200, 200, () => 0.5), { cellMm: 0.2 })).rejects.toThrow(/cell size/i);
  });

  it("Voronoi: same seed same output, other seed other output", async () => {
    const img = inkImage(40, 40, (x) => x / 39);
    const a = await run(img, { family: "voronoi", seed: 1 });
    expect(await run(img, { family: "voronoi", seed: 1 })).toEqual(a);
    expect(await run(img, { family: "voronoi", seed: 2 })).not.toEqual(a);
  });

  it("order defaults to scan and leaves output unchanged", async () => {
    const img = inkImage(48, 32, (x) => x / 47);
    for (const family of families) {
      expect(await run(img, { family, order: "scan" })).toEqual(await run(img, { family }));
    }
  });

  for (const order of ["hilbert", "priority"]) {
    it(`${order} gives valid 1-bit layers in every family`, async () => {
      const img = inkImage(40, 40, () => 0.3, { xMm: 0, yMm: 0, widthMm: 40, heightMm: 40 });
      for (const family of families) {
        const d = await run(img, { family, order, cellMm: 2 });
        expect([...d].every((v) => v === 0 || v === 1), `${family} ${order}`).toBe(true);
        let n = 0, count = 0;
        for (let y = 8; y < 32; y++) for (let x = 8; x < 32; x++) { n += d[y * 40 + x]!; count++; }
        expect(Math.abs(n / count - 0.3), `${family} ${order} ink ${n / count}`).toBeLessThan(0.03);
      }
    });
  }

  it("hilbert and priority each differ from scan on hexagons", async () => {
    const img = inkImage(48, 32, (x) => x / 47);
    const scan = await run(img, { family: "hex", order: "scan" });
    for (const order of ["hilbert", "priority"]) expect(await run(img, { family: "hex", order }), order).not.toEqual(scan);
  });

  it("squares ignore squareKernel when order is not scan", async () => {
    const img = inkImage(40, 40, (x) => x / 39);
    for (const order of ["hilbert", "priority"]) {
      const a = await run(img, { family: "square", order, cellMm: 2, squareKernel: "floyd-steinberg" });
      const b = await run(img, { family: "square", order, cellMm: 2, squareKernel: "geometric" });
      expect(a).toEqual(b);
    }
  });
  it("is version 6", () => expect(cellDither.version).toBe(7));

  it("hex output changes only slightly from version 1", () => {
    // Hex flat 0.3 on 40×40 mm, default settings. Version 1 is the same scan and kernel with no nearest-cells fallback.
    const img = inkImage(40, 40, () => 0.3, { xMm: 0, yMm: 0, widthMm: 40, heightMm: 40 });
    const o = cellDitherOptions(resolveParams(cellDither.params, { family: "hex" }).values);
    const grid = { width: 40, height: 40, frame: img.frame };
    const ink = cellDitherInk(img, false);
    const { map, target, assignment: v2 } = cellDitherMono(ink, grid, o);
    const scan = scanOrder(map, { angleDeg: o.angleDeg, bandMm: map.rowPitchMm ?? o.cellMm, serpentine: o.serpentine });
    const v1 = diffuse(map, target, 1, scan, geometricKernel(map, o.angleDeg, { strength: o.spread }), monoQuantise);
    // Area-weighted tone of each assignment. Changes can cascade, so no cell count is asserted.
    const tone = (a: Int32Array) => {
      let inked = 0, area = 0;
      for (let i = 0; i < map.areas.length; i++) { inked += map.areas[i]! * a[i]!; area += map.areas[i]!; }
      return inked / area;
    };
    expect(Math.abs(tone(v2) - tone(v1)), `v1 ${tone(v1)} v2 ${tone(v2)}`).toBeLessThan(0.002);
  });

  describe("cellDitherInk tone option", () => {
    // A 3-channel colour gradient: every pixel distinct, so each tone path is exercised.
    const colour: RawImage = {
      width: 16, height: 4, channels: 3,
      data: Float32Array.from({ length: 16 * 4 * 3 }, (_, i) => ((i * 37) % 256) / 255),
    };

    it("with linear gives 1 - linearLuminance", () => {
      const ink = cellDitherInk(colour, false, true);
      const lin = linearLuminance(colour);
      for (let i = 0; i < ink.length; i++) expect(ink[i]).toBeCloseTo(1 - lin[i]!, 12);
    });

    it("with linear and invert gives linearLuminance itself", () => {
      const ink = cellDitherInk(colour, true, true);
      const lin = linearLuminance(colour);
      for (let i = 0; i < ink.length; i++) expect(ink[i]).toBeCloseTo(lin[i]!, 12);
    });

    it("default is unchanged: same as linear = false and as 1 - luminance", () => {
      const def = cellDitherInk(colour, false);
      expect(def).toEqual(cellDitherInk(colour, false, false));
      const enc = luminance(colour);
      for (let i = 0; i < def.length; i++) expect(def[i]).toBeCloseTo(1 - enc[i]!, 12);
    });
  });

  it("shareByArea reaches the kernel", async () => {
    const img = inkImage(40, 40, (x) => x / 39);
    const a = await run(img, { family: "voronoi", relax: 0, shareByArea: false, weights: "shape" });
    expect(await run(img, { family: "voronoi", relax: 0, shareByArea: true, weights: "shape" })).not.toEqual(a);
  });

  it("version-1 params still resolve, with shareByArea off", () => {
    const v1 = { family: "hex", cellMm: 1, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false };
    const { values, issues } = resolveParams(cellDither.params, v1);
    expect(issues).toEqual([]);
    expect(values.shareByArea).toBe(false);
    expect(cellDitherOptions(values).shareByArea).toBe(false);
  });

  it("a version-1 recipe (no shareByArea) loads with a warning and runs", async () => {
    const raw = {
      schemaVersion: 2, input: "image", target: { kind: "raster", dpi: 150 }, paper: { widthMm: 100, heightMm: 100 },
      inks: [{ id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 }],
      steps: [{ step: "cell-dither", version: 1, params: { family: "hex", cellMm: 2, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false } }],
    };
    const { recipe, warnings } = loadRecipe(raw, createRegistry());
    const step = recipe.steps[0]!;
    expect(step.version).toBe(7);
    expect(step.params.shareByArea).toBe(false);
    expect(warnings.some((w) => w.index === 0 && w.message.includes("cell-dither") && w.message.includes("v1"))).toBe(true);
    // v2 turned the nearest-cells fallback on, so a v1 picture may change: the note must not say otherwise.
    const note = warnings.find((w) => w.index === 0 && w.message.includes("cell-dither"))!.message;
    expect(note).toMatch(/output may differ/);
    expect(note).not.toMatch(/unchanged/);
    const out = await run(inkImage(24, 24, (x) => x / 23), step.params as Record<string, unknown>);
    expect([...out].every((v) => v === 0 || v === 1)).toBe(true);
    expect(out.some((v) => v === 1)).toBe(true);
  });

  describe("palette", () => {
    const PALETTE = "#f4f1ea white, #1d1d1b black, #c8102e red";
    /** Left half red, right half near-white, with a dark band across the middle. 3 channels, 1 mm per pixel. */
    function colourImage(w = 30, h = 30): Image {
      const data = new Float32Array(w * h * 3);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const rgb = Math.abs(y - h / 2) < 3 ? [0.1, 0.1, 0.1] : x < w / 2 ? [0.8, 0.1, 0.15] : [0.95, 0.94, 0.9];
        for (let k = 0; k < 3; k++) data[(y * w + x) * 3 + k] = rgb[k]!;
      }
      return { kind: "image", width: w, height: h, channels: 3, data, frame: { xMm: 0, yMm: 0, widthMm: w, heightMm: h } };
    }
    const tones = (out: Layers) => out.layers.map((l) => { if (l.values.kind !== "tone") throw new Error("tone"); return l.values.data; });

    it("empty palette is today's output", async () => {
      const fixture = JSON.parse(readFileSync(new URL("./fixtures/cell-dither-v2.json", import.meta.url), "utf8")) as Record<string, string>;
      const w = 24, data = new Float32Array(w * w);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data[y * w + x] = 1 - (x / 23) * 0.8 - (y / 23) * 0.1;
      const img: Image = { kind: "image", width: w, height: w, channels: 1, data, frame: { xMm: 3, yMm: 4, widthMm: w, heightMm: w } };
      for (const family of families) {
        const out = await runStep(cellDither, img, { family, cellMm: 1.5, palette: "", weights: "shape" });
        expect(out.layers.map((l) => l.id)).toEqual(["cell-dither"]);
        expect(out.layers[0]!.ink).toBeUndefined();
        expect(tones(out)[0]!.join(""), family).toBe(fixture[family]);
      }
    });

    for (const family of families) {
      it(`${family}: one layer per paint, every pixel in exactly one layer, ids follow palette order`, async () => {
        const img = colourImage();
        const out = await runStep(cellDither, img, { family, cellMm: 1.5, palette: PALETTE });
        expect(out.layers.map((l) => l.id)).toEqual(["paint-1", "paint-2", "paint-3"]);
        expect(out.layers.map((l) => l.name)).toEqual(["white", "black", "red"]);
        expect(out.layers.map((l) => l.ink)).toEqual([
          { id: "paint-1", name: "white", color: "#f4f1ea", mix: "normal", widthMm: 0.3 },
          { id: "paint-2", name: "black", color: "#1d1d1b", mix: "normal", widthMm: 0.3 },
          { id: "paint-3", name: "red", color: "#c8102e", mix: "normal", widthMm: 0.3 },
        ]);
        const d = tones(out);
        let covered = 0;
        for (let i = 0; i < img.width * img.height; i++) {
          const n = d.reduce((a, l) => a + l[i]!, 0);
          expect(n === 0 || n === 1, `pixel ${i}`).toBe(true);
          covered += n;
        }
        expect(covered).toBeGreaterThan(img.width * img.height * 0.9);
        for (const l of d) expect(l.some((v) => v === 1)).toBe(true);
      });
    }

    it("reordered palette swaps colours between ids", async () => {
      const img = colourImage();
      const a = await runStep(cellDither, img, { palette: PALETTE });
      const b = await runStep(cellDither, img, { palette: "#c8102e red, #1d1d1b black, #f4f1ea white" });
      expect(a.layers[0]!.ink!.color).toBe("#f4f1ea");
      expect(b.layers[0]!.ink!.color).toBe("#c8102e");
      expect(b.layers[2]!.ink!.color).toBe("#f4f1ea");
      expect(tones(b)[0]).toEqual(tones(a)[2]);
      expect(tones(b)[2]).toEqual(tones(a)[0]);
    });

    it("bad palette text reports an error", async () => {
      await expect(runStep(cellDither, colourImage(), { palette: "#f4f1ea white, notacolour" })).rejects.toThrow(/Not a colour/);
      await expect(runStep(cellDither, colourImage(), { palette: "#f4f1ea white" })).rejects.toThrow(/at least two/);
    });

    it("invert is hidden while there is a palette", () => {
      expect(isVisible(cellDither.params, "invert", { ...defaultParams(cellDither.params), palette: "" })).toBe(true);
      expect(isVisible(cellDither.params, "invert", { ...defaultParams(cellDither.params), palette: PALETTE })).toBe(false);
    });

    it("invert is ignored with a palette", async () => {
      const img = colourImage();
      expect(tones(await runStep(cellDither, img, { palette: PALETTE, invert: true }))).toEqual(tones(await runStep(cellDither, img, { palette: PALETTE })));
    });

    it("suggestColours is a 2..16 setting, default 6", () => {
      const p = cellDither.params.suggestColours;
      expect([p.default, p.min, p.max]).toEqual([6, 2, 16]);
    });

    it("a version-2 recipe loads with an empty palette and gives the same picture", async () => {
      const params = { family: "hex", cellMm: 2, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false, shareByArea: false };
      const raw = {
        schemaVersion: 2, input: "image", target: { kind: "raster", dpi: 150 }, paper: { widthMm: 100, heightMm: 100 },
        inks: [{ id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 }],
        steps: [{ step: "cell-dither", version: 2, params }],
      };
      const { recipe, warnings } = loadRecipe(raw, createRegistry());
      expect(recipe.steps[0]!.version).toBe(7);
      expect(recipe.steps[0]!.params.palette).toBe("");
      expect(warnings.some((w) => w.index === 0 && w.message.includes("v2") && w.message.includes("output is unchanged"))).toBe(true);
      const img = inkImage(24, 24, (x) => x / 23);
      expect(await run(img, recipe.steps[0]!.params as Record<string, unknown>)).toEqual(await run(img, { ...params, weights: "shape" }));
    });
  });

  describe("tilings family", () => {
    const v4params = { family: "hex", cellMm: 2, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false, shareByArea: false, palette: "", suggestColours: 6, weights: "shape", transfer: "mass", zeta: 0, linear: false };
    it("a v4 recipe migrates to v7 with the same options", async () => {
      const raw = {
        schemaVersion: 2, input: "image", target: { kind: "raster", dpi: 150 }, paper: { widthMm: 100, heightMm: 100 },
        inks: [{ id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 }],
        steps: [{ step: "cell-dither", version: 4, params: v4params }],
      };
      const { recipe } = loadRecipe(raw, createRegistry());
      expect(recipe.steps[0]!.version).toBe(7);
      const img = inkImage(24, 24, (x) => x / 23);
      expect(await run(img, recipe.steps[0]!.params as Record<string, unknown>)).toEqual(await run(img, v4params));
      expect(cellDitherOptions(resolveParams(cellDither.params, recipe.steps[0]!.params as never).values).family).toBe("hex");
    });
    it("tiling is a visible-when-tiling enum built from TILINGS, default 3-6-3-6", () => {
      const p = cellDither.params.tiling;
      expect(p.default).toBe("3-6-3-6");
      expect(p.options.map((o) => o.value)).toEqual(TILINGS.map((t) => t.name));
      expect(isVisible(cellDither.params, "tiling", { family: "tiling" })).toBe(true);
      expect(isVisible(cellDither.params, "tiling", { family: "hex" })).toBe(false);
    });
    it("an unknown tiling value falls back to 3-6-3-6", () => {
      const o = cellDitherOptions({ ...defaultParams(cellDither.params), family: "tiling", tiling: "nonsense" } as never);
      expect(o.tiling).toBe("3-6-3-6");
    });
    it("an unknown family still falls back to hex", () => {
      expect(cellDitherOptions({ ...defaultParams(cellDither.params), family: "nonsense" } as never).family).toBe("hex");
    });
    it("family=tiling runs and returns one tone layer", async () => {
      const out = await runStep(cellDither, inkImage(30, 30, (x) => x / 29), { family: "tiling", tiling: "cairo", cellMm: 3 });
      expect(out.layers.length).toBe(1);
      expect(out.layers[0]!.values.kind).toBe("tone");
      const d = (out.layers[0]!.values as { data: Float32Array }).data;
      expect(d.some((v) => v === 1)).toBe(true);
    });
  });

  describe("patterns, moiré and dots", () => {
    const v5params = { family: "tiling", tiling: "cairo", cellMm: 3, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false, shareByArea: false, palette: "", suggestColours: 6, weights: "shape", transfer: "mass", zeta: 0, linear: false };
    const moireKeys = ["moireAx", "moireAy", "moireBx", "moireBy", "moireThird", "moireCross", "moireSpacing", "moireSpacingB", "moireRings"] as const;

    it("a v5 recipe migrates to v7 with the same params and picture, and a note", async () => {
      const raw = {
        schemaVersion: 2, input: "image", target: { kind: "raster", dpi: 150 }, paper: { widthMm: 100, heightMm: 100 },
        inks: [{ id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 }],
        steps: [{ step: "cell-dither", version: 5, params: v5params }],
      };
      const { recipe, warnings } = loadRecipe(raw, createRegistry());
      expect(recipe.steps[0]!.version).toBe(7);
      for (const [k, v] of Object.entries(v5params)) expect(recipe.steps[0]!.params[k], k).toEqual(v);
      expect(warnings.some((w) => w.index === 0 && w.message.includes("Pattern") && w.message.includes("output is unchanged"))).toBe(true);
      const img = inkImage(24, 24, (x) => x / 23);
      expect(await run(img, recipe.steps[0]!.params as Record<string, unknown>)).toEqual(await run(img, v5params));
    });
    it("family offers Pattern, Moiré and Random dots; the default stays hex", () => {
      const p = cellDither.params.family;
      expect(p.default).toBe("hex");
      const labels = Object.fromEntries(p.options.map((o) => [o.value, o.label]));
      expect([labels.pattern, labels.moire, labels.dots]).toEqual(["Pattern", "Moiré", "Random dots"]);
    });
    it("pattern is a visible-when-pattern enum built from PATTERNS, bosny's first and labelled so", () => {
      const p = cellDither.params.pattern;
      expect(p.default).toBe("diamonds");
      expect(new Set(p.options.map((o) => o.value))).toEqual(new Set(PATTERNS.map((t) => t.name)));
      expect(p.options.length).toBe(PATTERNS.length);
      const bosny = PATTERNS.filter((t) => t.by === "bosny");
      expect(p.options.slice(0, bosny.length).map((o) => o.value)).toEqual(bosny.map((t) => t.name));
      expect(p.options.find((o) => o.value === "diamonds")!.label).toBe("bosny: Nested diamonds");
      for (const o of p.options.slice(bosny.length)) expect(o.label.startsWith("bosny")).toBe(false);
      expect(isVisible(cellDither.params, "pattern", { family: "pattern" })).toBe(true);
      expect(isVisible(cellDither.params, "pattern", { family: "tiling" })).toBe(false);
    });
    it("moiré settings show only for moiré; the third centre only when it is on; cell size hides for moiré", () => {
      for (const k of moireKeys) {
        expect(isVisible(cellDither.params, k, { family: "moire" }), k).toBe(true);
        expect(isVisible(cellDither.params, k, { family: "hex" }), k).toBe(false);
      }
      for (const k of ["moireCx", "moireCy"]) {
        expect(isVisible(cellDither.params, k, { family: "moire", moireThird: true }), k).toBe(true);
        expect(isVisible(cellDither.params, k, { family: "moire", moireThird: false }), k).toBe(false);
        expect(isVisible(cellDither.params, k, { family: "hex", moireThird: true }), k).toBe(false);
      }
      expect(isVisible(cellDither.params, "cellMm", { family: "moire" })).toBe(false);
      for (const f of ["square", "hex", "triangle", "voronoi", "tiling", "pattern", "dots"]) expect(isVisible(cellDither.params, "cellMm", { family: f }), f).toBe(true);
    });
    it("moiré settings have the brief's ranges and defaults", () => {
      const P = cellDither.params;
      for (const k of ["moireAx", "moireAy", "moireBx", "moireBy", "moireCx", "moireCy"] as const) expect([P[k].min, P[k].max, P[k].unit], k).toEqual([0, 100, "%"]);
      expect([P.moireAx.default, P.moireAy.default, P.moireBx.default, P.moireBy.default]).toEqual([33, 50, 67, 50]);
      expect(P.moireThird.default).toBe(false);
      expect(P.moireCross.options.map((o) => o.value)).toEqual(["rings", "lines"]);
      expect(P.moireCross.default).toBe("rings");
      expect([P.moireSpacing.min, P.moireSpacing.max, P.moireSpacing.default, P.moireSpacing.unit]).toEqual([0.2, 20, 1, "mm"]);
      expect([P.moireSpacingB.min, P.moireSpacingB.default, P.moireSpacingB.unit]).toEqual([0, 0, "mm"]);
      expect([P.moireRings.min, P.moireRings.default]).toEqual([0, 0]);
    });
    it("the kernel settings show for the new families too", () => {
      for (const k of ["spread", "angle"]) for (const f of ["pattern", "moire", "dots"]) expect(isVisible(cellDither.params, k, { family: f }), `${k} ${f}`).toBe(true);
    });
    it("cellDitherOptions passes pattern and moiré through; 0 and off mean unset", () => {
      const d = defaultParams(cellDither.params);
      const o = cellDitherOptions({ ...d, family: "moire", moireAx: 10, moireAy: 20, moireBx: 80, moireBy: 70, moireCross: "lines", moireSpacing: 2 } as never);
      expect(o.family).toBe("moire");
      expect(o.moire).toEqual({ a: [10, 20], b: [80, 70], cross: "lines", spacingMm: 2 });
      const full = cellDitherOptions({ ...d, family: "moire", moireThird: true, moireCx: 50, moireCy: 25, moireSpacingB: 1.5, moireRings: 12 } as never);
      expect(full.moire).toEqual({ a: [33, 50], b: [67, 50], c: [50, 25], cross: "rings", spacingMm: 1, spacingBMm: 1.5, rings: 12 });
      expect(cellDitherOptions({ ...d, family: "pattern", pattern: "ripples" } as never).pattern).toBe("ripples");
      expect(cellDitherOptions({ ...d, family: "pattern", pattern: "nonsense" } as never).pattern).toBe("diamonds");
    });
    it("pattern, moire and dots run and return one tone layer", async () => {
      // Each must reach its own family, not fall back to hexagons.
      const hex = await run(inkImage(30, 30, (x) => x / 29), { family: "hex", cellMm: 3 });
      for (const params of [{ family: "pattern", pattern: "glass", cellMm: 3 }, { family: "moire", moireSpacing: 2 }, { family: "moire", moireSpacing: 2, moireCross: "lines", moireThird: true }, { family: "dots", cellMm: 3 }]) {
        const out = await runStep(cellDither, inkImage(30, 30, (x) => x / 29), params);
        expect(out.layers.length, JSON.stringify(params)).toBe(1);
        expect(out.layers[0]!.values.kind).toBe("tone");
        const d = (out.layers[0]!.values as { data: Float32Array }).data;
        expect([...d].every((v) => v === 0 || v === 1)).toBe(true);
        expect(d.some((v) => v === 1), JSON.stringify(params)).toBe(true);
        expect(d, JSON.stringify(params)).not.toEqual(hex);
      }
    });
    it("moving the moiré centres moves the picture", async () => {
      const img = inkImage(30, 30, () => 0.5);
      expect(await run(img, { family: "moire", moireSpacing: 2 })).not.toEqual(await run(img, { family: "moire", moireSpacing: 2, moireAx: 10, moireBx: 90 }));
    });
    it("seed help names random dots and the random patterns; new settings say experimental", () => {
      const h = cellDither.params.seed.help.toLowerCase();
      expect(h).toContain("random dots");
      expect(h).toContain("pattern");
      for (const k of ["pattern", ...moireKeys, "moireCx", "moireCy"] as const) expect(cellDither.params[k].help.toLowerCase(), k).toContain("experimental");
    });
  });

  describe("ablation params (experimental)", () => {
    it("a version-3 recipe migrates to v7 with the output-unchanged note and the same picture", async () => {
      const params = { family: "hex", cellMm: 2, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false, shareByArea: false, palette: "", suggestColours: 6 };
      const raw = {
        schemaVersion: 2, input: "image", target: { kind: "raster", dpi: 150 }, paper: { widthMm: 100, heightMm: 100 },
        inks: [{ id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 }],
        steps: [{ step: "cell-dither", version: 3, params }],
      };
      const { recipe, warnings } = loadRecipe(raw, createRegistry());
      expect(recipe.steps[0]!.version).toBe(7);
      expect(warnings.some((w) => w.index === 0 && w.message.includes("v3") && w.message.includes("experimental weights, transfer, zeta and linear tone") && w.message.includes("output is unchanged"))).toBe(true);
      const img = inkImage(24, 24, (x) => x / 23);
      expect(await run(img, recipe.steps[0]!.params as Record<string, unknown>)).toEqual(await run(img, { ...params, weights: "shape" }));
    });
    it("cellDitherOptions maps zeta percent to a fraction and passes the rest through", () => {
      const o = cellDitherOptions({ ...defaultParams(cellDither.params), zeta: 50, weights: "ak", transfer: "tone", order: "warnsdorff", linear: true } as never);
      expect(o.zeta).toBe(0.5);
      expect(o.weights).toBe("ak");
      expect(o.transfer).toBe("tone");
      expect(o.order).toBe("warnsdorff");
    });
    it("defaults are edge, mass, zeta 0, linear off", () => {
      const d = defaultParams(cellDither.params) as Record<string, unknown>;
      expect([d.weights, d.transfer, d.zeta, d.linear]).toEqual(["edge", "mass", 0, false]);
    });
    it("warnsdorff order runs through the step", async () => {
      const out = await run(inkImage(24, 24, (x) => x / 23), { family: "hex", cellMm: 2, order: "warnsdorff" });
      expect([...out].every((v) => v === 0 || v === 1)).toBe(true);
      expect(out.some((v) => v === 1)).toBe(true);
      // A different visit order must reach the engine: the result differs from Hilbert's on the same picture.
      expect(out).not.toEqual(await run(inkImage(24, 24, (x) => x / 23), { family: "hex", cellMm: 2, order: "hilbert" }));
    });
    it("linear changes ink density for colour images; step run uses it", async () => {
      const rgb: RawImage = { width: 4, height: 1, channels: 3, data: new Float32Array([0.5, 0.5, 0.5, 1, 0, 0, 0, 1, 0, 0, 0, 1]) };
      expect(cellDitherInk(rgb, false, true)).not.toEqual(cellDitherInk(rgb, false));
      // Flat grey pixel value 0.5 (ink 0.5) becomes linear 0.21 (ink 0.79): the step must reach cellDitherInk with linear on.
      const g = inkImage(24, 24, () => 0.5);
      const a = await run(g, { family: "hex", cellMm: 2 }), b = await run(g, { family: "hex", cellMm: 2, linear: true });
      const sum = (d: Float32Array) => d.reduce((x, y) => x + y, 0);
      expect(sum(b)).toBeGreaterThan(sum(a));
    });
    it("each new param's help says experimental", () => {
      for (const k of ["weights", "transfer", "zeta", "linear"] as const) expect(cellDither.params[k].help.toLowerCase()).toContain("experimental");
    });
  });
  describe("v7: error shares default to the shared edge", () => {
    const base = { family: "hex", cellMm: 2, relax: 8, seed: 1, squareKernel: "floyd-steinberg", spread: 100, angle: 0, order: "scan", serpentine: true, invert: false, shareByArea: false, palette: "", suggestColours: 6, transfer: "mass", zeta: 0, linear: false };
    const raw = (step: Record<string, unknown>) => ({
      schemaVersion: 2, input: "image", target: { kind: "raster", dpi: 150 }, paper: { widthMm: 100, heightMm: 100 },
      inks: [{ id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 }],
      steps: [{ step: "cell-dither", ...step }],
    });
    it("the step is v7 and weights default to edge", () => {
      expect(cellDither.version).toBe(7);
      expect(cellDither.params.weights.default).toBe("edge");
      expect(cellDither.params.weights.help).toContain("'By shared edge' is the default");
    });
    it("a v6 recipe with no weights loads as 'shape', keeps its picture, and says so", async () => {
      const { recipe, warnings } = loadRecipe(raw({ version: 6, params: base }), createRegistry());
      expect(recipe.steps[0]!.version).toBe(7);
      expect(recipe.steps[0]!.params.weights).toBe("shape");
      expect(warnings.some((w) => w.index === 0 && w.message.includes("By shape") && w.message.includes("shared edge"))).toBe(true);
      const img = inkImage(24, 24, (x) => x / 23);
      expect(await run(img, recipe.steps[0]!.params as Record<string, unknown>)).toEqual(await run(img, { ...base, weights: "shape" }));
    });
    it("a v6 recipe with an explicit weights value keeps it", () => {
      for (const w of ["edge", "ak", "none", "shape"]) {
        const { recipe } = loadRecipe(raw({ version: 6, params: { ...base, weights: w } }), createRegistry());
        expect(recipe.steps[0]!.params.weights).toBe(w);
      }
    });
    it("a recipe with no version is current and gets the new default, 'edge'", () => {
      const { recipe, warnings } = loadRecipe(raw({ params: base }), createRegistry());
      expect(recipe.steps[0]!.version).toBe(7);
      expect(warnings).toEqual([]);
      expect(resolveParams(cellDither.params, recipe.steps[0]!.params as never).values.weights).toBe("edge");
    });
    it("migrate sets weights for the step but never for layer params", () => {
      expect(cellDither.migrate!({ ...base }, 6, "step").params.weights).toBe("shape");
      expect(cellDither.migrate!({ ...base, weights: "ak" }, 6, "step").params.weights).toBe("ak");
      expect(cellDither.migrate!({ cellMm: 3 }, 6, "layer").params).toEqual({ cellMm: 3 });
      const { recipe } = loadRecipe(raw({ version: 6, params: base, layerParams: { l1: { cellMm: 3 }, l2: {} } }), createRegistry());
      expect(recipe.steps[0]!.layerParams).toEqual({ l1: { cellMm: 3 }, l2: {} });
    });
  });
});
