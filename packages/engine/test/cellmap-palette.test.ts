import { describe, expect, it } from "vitest";
import { paintCertainty, paletteQuantise, parsePalette } from "../src/cellmap/index.ts";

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
