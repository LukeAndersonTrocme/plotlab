import { describe, expect, it } from "vitest";
import { linearToOklab, linearToSrgb, parseHex, srgbToLinear } from "../src/colour.ts";

describe("colour maths", () => {
  it("converts sRGB to linear", () => {
    expect(srgbToLinear(0.5)).toBeCloseTo(0.21404, 5);
  });
  it("round trips sRGB", () => {
    for (let i = 0; i <= 100; i++) {
      const c = i / 100;
      expect(Math.abs(linearToSrgb(srgbToLinear(c)) - c)).toBeLessThan(1e-12);
    }
  });
  it("maps white and black in OKLab", () => {
    const w = linearToOklab(1, 1, 1);
    expect(w[0]).toBeCloseTo(1, 4);
    expect(w[1]).toBeCloseTo(0, 4);
    expect(w[2]).toBeCloseTo(0, 4);
    expect(linearToOklab(0, 0, 0)).toEqual([0, 0, 0]);
  });
  it("parses hex", () => {
    expect(parseHex("#FFF")).toEqual([1, 1, 1]);
    const c = parseHex("#c8102e")!;
    expect(c[0]).toBeCloseTo(200 / 255, 10);
    expect(c[1]).toBeCloseTo(16 / 255, 10);
    expect(c[2]).toBeCloseTo(46 / 255, 10);
    expect(parseHex("c8102e")).toBeNull();
    expect(parseHex("#12345")).toBeNull();
  });
});
