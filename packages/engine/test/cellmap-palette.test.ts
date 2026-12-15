import { describe, expect, it } from "vitest";
import { paintCertainty, paletteQuantise, parsePalette, projectToPalette, suggestPalette, type Paint } from "../src/cellmap/index.ts";
import type { RawImage } from "../src/types.ts";

describe("parsePalette", () => {
  it("returns [] for empty text", () => {
    expect(parsePalette("")).toEqual([]);
    expect(parsePalette("  ")).toEqual([]);
  });
  it("parses hexes and names, ignoring a trailing comma", () => {
    const p = parsePalette("#FFF white, #1d1d1b black,");
    expect(p.map((x) => x.hex)).toEqual(["#ffffff", "#1d1d1b"]);
    expect(p.map((x) => x.name)).toEqual(["white", "black"]);
  });
  it("defaults the name to the hex", () => {
    const p = parsePalette("#c8102e signal red, #000");
    expect(p.map((x) => x.name)).toEqual(["signal red", "#000000"]);
  });
  it("rejects too few or bad entries", () => {
    expect(() => parsePalette("#fff")).toThrow(/at least two paints/);
    expect(() => parsePalette("#fff, #12g")).toThrow(/#12g/);
  });
});

describe("paletteQuantise", () => {
  const paints = parsePalette("#000, #fff, #000");
  const q = paletteQuantise(paints);
  it("picks the nearest paint, first wins ties", () => {
    const chosen = new Float64Array(3);
    expect(q(Float64Array.of(0.9, 0.9, 0.9), 0, chosen)).toBe(1);
    expect(Array.from(chosen)).toEqual([1, 1, 1]);
    expect(q(Float64Array.of(0, 0, 0), 0, chosen)).toBe(0);
  });
  it("clamps out-of-range values", () => {
    const chosen = new Float64Array(3);
    const i = q(Float64Array.of(1.4, -0.2, 0.5), 0, chosen);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(3);
  });
  it("reads at an offset", () => {
    const chosen = new Float64Array(3);
    expect(q(Float64Array.of(0, 0, 0, 1, 1, 1), 3, chosen)).toBe(1);
  });
});

describe("paintCertainty", () => {
  it("is lower mid-way between paints", () => {
    const c = paintCertainty(parsePalette("#000, #fff"));
    const mid = c(Float64Array.of(0.214, 0.214, 0.214), 0);
    const dark = c(Float64Array.of(0.02, 0.02, 0.02), 0);
    expect(mid).toBeGreaterThanOrEqual(0);
    expect(dark).toBeGreaterThanOrEqual(0);
    expect(mid).toBeLessThan(dark);
  });
});

describe("projectToPalette", () => {
  const project = (paints: Paint[], x: number[]) => {
    const out = new Float64Array(3);
    projectToPalette(paints, Float64Array.from(x), 0, out);
    return Array.from(out);
  };
  /** The nearest point y of a convex hull: (x − y)·(p − y) ≤ 0 for every paint p. */
  const expectNearest = (paints: Paint[], x: number[], y: number[]) => {
    for (const p of paints) {
      let dot = 0;
      for (let c = 0; c < 3; c++) dot += (x[c]! - y[c]!) * (p.linear[c]! - y[c]!);
      expect(dot, p.hex).toBeLessThan(1e-9);
    }
  };
  const close = (got: number[], want: number[]) => got.forEach((g, c) => expect(g).toBeCloseTo(want[c]!, 9));
  const wkrgb = parsePalette("#fff, #000, #f00, #0f0, #00f");

  it("leaves a point inside the hull unchanged", () => {
    close(project(wkrgb, [0.3, 0.2, 0.1]), [0.3, 0.2, 0.1]);
  });
  it("projects onto the segment between two paints", () => {
    close(project(parsePalette("#ff0000, #000000"), [0.5, 0.1, 0.1]), [0.5, 0, 0]);
  });
  it("puts cyan on the hull of white, black, red, green and blue", () => {
    const y = project(wkrgb, [0, 1, 1]);
    y.forEach((c) => expect(Number.isFinite(c)).toBe(true));
    expect(Math.hypot(y[0]!, y[1]! - 1, y[2]! - 1)).toBeGreaterThan(0.1);
    expectNearest(wkrgb, [0, 1, 1], y);
  });
  it("projects onto a flat palette (three paints span a triangle, no inside)", () => {
    const rgb = parsePalette("#f00, #0f0, #00f");
    close(project(rgb, [0, 0, 0]), [1 / 3, 1 / 3, 1 / 3]);
    close(project(rgb, [0.5, 0.25, 0.25]), [0.5, 0.25, 0.25]);
    close(project(rgb, [2, 0, 0]), [1, 0, 0]);
  });
  it("copes with duplicate paints", () => {
    close(project(parsePalette("#ff0000, #ff0000, #000000, #000"), [0.5, 0.1, 0.1]), [0.5, 0, 0]);
  });
  it("finds the nearest point for out-of-range values and a real palette", () => {
    const paints = parsePalette("#f4f1ea, #1d1d1b, #c8102e, #1f5aa6, #e8b33a");
    for (const x of [[1.4, -0.2, 0.5], [0, 1, 0], [-3, 2, 7], [0.2, 0.2, 0.2]]) expectNearest(paints, x, project(paints, x));
  });
  it("reads and writes at an offset", () => {
    const out = new Float64Array(6);
    projectToPalette(parsePalette("#ff0000, #000000"), Float64Array.of(9, 9, 9, 0.5, 0.1, 0.1), 3, out);
    close(Array.from(out), [0, 0, 0, 0.5, 0, 0]);
  });
});

describe("suggestPalette", () => {
  const flat = (): RawImage => {
    const colours = [[1, 0, 0], [0, 0.5, 0], [0, 0, 1]];
    const width = 30, height = 10, data = new Float32Array(width * height * 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      data.set(colours[Math.floor(x / 10)]!, (y * width + x) * 3);
    }
    return { width, height, channels: 3, data };
  };
  it("same image and seed give the same palette", () => {
    const img = flat();
    expect(suggestPalette(img, 4, 7)).toEqual(suggestPalette(img, 4, 7));
  });
  it("a picture of three flat colours, asked for 6, returns those 3", () => {
    const got = suggestPalette(flat(), 6, 1).map((p) => p.hex);
    const expected = [[1, 0, 0], [0, 0.5, 0], [0, 0, 1]].map((c) => c.map((v) => v * 255));
    expect(got).toHaveLength(3);
    const lab = (hex: string) => parsePalette(hex + ", #000")[0]!.lab[0];
    const sorted = [...got].sort((a, b) => lab(b) - lab(a));
    expect(got).toEqual(sorted);
    for (const e of expected) {
      const near = got.some((h) => [1, 3, 5].every((i, k) => Math.abs(parseInt(h.slice(i, i + 2), 16) - e[k]!) <= 1));
      expect(near).toBe(true);
    }
  });
  it("n out of range throws", () => {
    expect(() => suggestPalette(flat(), 1, 1)).toThrow();
    expect(() => suggestPalette(flat(), 17, 1)).toThrow();
  });
});
