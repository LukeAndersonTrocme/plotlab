import { describe, expect, it } from "vitest";
import { createRng } from "@plotlab/engine";
import { applyLightness, guidedFilter, localContrast, toneCurve, unsharp } from "../src/adjust/filters.ts";

const plane = (w: number, h: number, f: (x: number, y: number) => number) => Float32Array.from({ length: w * h }, (_, i) => f(i % w, Math.floor(i / w)));
const mean = (a: Float32Array) => a.reduce((s, v) => s + v, 0) / a.length;
const std = (a: Float32Array) => {
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};
const maxDiff = (a: Float32Array, b: Float32Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);

describe("toneCurve", () => {
  it("brightness adds, contrast stretches around middle grey, gamma above 1 lightens", () => {
    expect(toneCurve(20, 0, 1)(0.5)).toBeCloseTo(0.7, 6);
    expect(toneCurve(0, 50, 1)(0.6)).toBeCloseTo(0.7, 6);
    expect(toneCurve(0, 0, 2)(0.25)).toBeCloseTo(0.5, 6);
  });

  it("applies brightness before contrast", () => expect(toneCurve(10, 50, 1)(0.5)).toBeCloseTo(0.7, 6));

  it("stays in 0..1", () => {
    expect(toneCurve(100, 0, 1)(0.5)).toBe(1);
    expect(toneCurve(-100, 0, 1)(0.5)).toBe(0);
  });

  it("gives back exactly the same number at the defaults", () => {
    for (const v of [0, 0.123456789, 1]) expect(toneCurve(0, 0, 1)(v)).toBe(v);
  });
});

describe("guidedFilter", () => {
  it("leaves a flat plane flat", () => {
    const p = new Float32Array(400).fill(0.4);
    expect(maxDiff(guidedFilter(p, 20, 20, 3), p)).toBeLessThan(1e-5);
  });

  it("flattens grain at least three times", () => {
    const rng = createRng(1);
    const p = plane(40, 40, () => 0.5 + (rng() - 0.5) * 0.06);
    expect(std(guidedFilter(p, 40, 40, 3))).toBeLessThan(std(p) / 3);
  });

  it("keeps a strong edge", () => {
    const out = guidedFilter(plane(40, 40, (x) => (x < 20 ? 0 : 1)), 40, 40, 3);
    for (let y = 0; y < 40; y++) {
      expect(out[y * 40 + 17]!).toBeLessThanOrEqual(0.1);
      expect(out[y * 40 + 22]!).toBeGreaterThanOrEqual(0.9);
    }
  });
});

describe("unsharp", () => {
  const soft = plane(40, 10, (x) => 0.2 + 0.6 * Math.min(1, Math.max(0, (x - 16) / 8)));

  it("amount 0 changes nothing", () => expect(maxDiff(unsharp(soft, 40, 10, 2, 0), soft)).toBe(0));

  it("darkens the dark side of a soft edge and lightens the light side", () => {
    const out = unsharp(soft, 40, 10, 2, 1);
    const at = 5 * 40;
    expect(out[at + 15]!).toBeLessThan(soft[at + 15]! - 0.005);
    expect(out[at + 25]!).toBeGreaterThan(soft[at + 25]! + 0.005);
  });

  it("leaves a flat plane flat, and stays in 0..1", () => {
    const flat = new Float32Array(400).fill(0.4);
    expect(maxDiff(unsharp(flat, 20, 20, 3, 3), flat)).toBeLessThan(1e-5);
    for (const v of unsharp(plane(40, 40, (x) => (x < 20 ? 0 : 1)), 40, 40, 3, 3)) expect(v >= 0 && v <= 1).toBe(true);
  });
});

describe("localContrast", () => {
  const checker = plane(80, 80, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? 0.55 : 0.45);

  it("amount 0 changes nothing", () => expect(maxDiff(localContrast(checker, 80, 80, 20, 0), checker)).toBeLessThan(1e-6));

  it("at full amount at least doubles faint detail and keeps the mean", () => {
    const out = localContrast(checker, 80, 80, 20, 1);
    expect(std(out)).toBeGreaterThanOrEqual(2 * std(checker));
    expect(Math.abs(mean(out) - mean(checker))).toBeLessThan(0.01);
  });
});

describe("applyLightness", () => {
  const f = (...v: number[]) => Float32Array.of(...v);
  const near = (got: Float32Array, want: number[]) => {
    expect(got).toHaveLength(want.length);
    want.forEach((v, i) => expect(got[i]!).toBeCloseTo(v, 6));
  };

  it("scales the colours with the lightness", () => near(applyLightness(f(0.4, 0.2, 0.1), 3, f(0.25), f(0.5)), [0.8, 0.4, 0.2]));
  it("near black adds instead of dividing by almost nothing", () => {
    near(applyLightness(f(0, 0, 0), 3, f(0), f(0.05)), [0.05, 0.05, 0.05]);
    near(applyLightness(f(0.0005, 0.0005, 0.0005), 3, f(0.0005), f(0.9)), [0.9, 0.9, 0.9]);
  });
  it("keeps alpha exactly", () => expect(applyLightness(f(0.4, 0.2, 0.1, 0.37), 4, f(0.25), f(0.5))[3]).toBe(Math.fround(0.37)));
  it("a grey picture takes the new lightness", () => near(applyLightness(f(0.2, 0.3), 1, f(0.2, 0.3), f(0.4, 0.5)), [0.4, 0.5]));
});
