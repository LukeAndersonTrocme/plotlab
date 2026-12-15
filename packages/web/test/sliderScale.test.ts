import { describe, expect, it } from "vitest";
import type { NumberParam } from "@plotlab/engine";
import { fromSlider, SLIDER_STEPS, toSlider, typedValue } from "../src/sliderScale.ts";

const dot: NumberParam = { type: "number", label: "Dot size", help: "", min: 0.1, max: 10, step: 0.1, default: 0.5, unit: "mm", scale: "log" };
const lin: NumberParam = { type: "number", label: "Width", help: "", min: 0, max: 10, step: 0.5, default: 2, unit: "mm" };

describe("slider scale", () => {
  it("a linear slider maps straight through", () => {
    expect(toSlider(lin, 5)).toBe(SLIDER_STEPS / 2);
    expect(fromSlider(lin, SLIDER_STEPS / 2)).toBe(5);
    expect(fromSlider(lin, 0.26 * SLIDER_STEPS)).toBe(2.5);
  });

  it("a log slider gives the small values room: 0.1 to 1 mm is half the travel", () => {
    expect(toSlider(dot, 0.1)).toBe(0);
    expect(toSlider(dot, 1)).toBeCloseTo(SLIDER_STEPS / 2);
    expect(toSlider(dot, 10)).toBe(SLIDER_STEPS);
    expect(fromSlider(dot, SLIDER_STEPS / 2)).toBe(1);
  });

  it("slider values land on the step, without float noise, inside the limits", () => {
    for (let pos = 0; pos <= SLIDER_STEPS; pos += 7) {
      const v = fromSlider(dot, pos);
      expect(v).toBeGreaterThanOrEqual(0.1);
      expect(v).toBeLessThanOrEqual(10);
      expect(String(v)).toMatch(/^\d+(\.\d)?$/);
    }
  });

  it("round-trips any value on the step to the same value", () => {
    for (const v of [0.1, 0.3, 0.7, 1.2, 4.5, 10]) expect(fromSlider(dot, toSlider(dot, v))).toBe(v);
  });
});

describe("a log slider with a focus range", () => {
  // Turing's Feature size: 0.5–30 mm, with 2–4 mm (the favourite range) on 40% of the slider.
  const size: NumberParam = { type: "number", label: "Feature size", help: "", min: 0.5, max: 30, step: 0.1, default: 4, unit: "mm", scale: "log", focus: { from: 2, to: 4, share: 0.4 } };

  it("gives the focus range its share of the travel", () => {
    expect((toSlider(size, 4) - toSlider(size, 2)) / SLIDER_STEPS).toBeCloseTo(0.4);
  });

  it("splits the rest as a log slider would: below and above in proportion to their log spans", () => {
    const below = toSlider(size, 2) / SLIDER_STEPS;
    const above = 1 - toSlider(size, 4) / SLIDER_STEPS;
    expect(below + above).toBeCloseTo(0.6);
    expect(below / above).toBeCloseTo(Math.log(2 / 0.5) / Math.log(30 / 4));
    // Each part is log inside: 1 mm sits halfway (in log) between 0.5 and 2 mm.
    expect(toSlider(size, 1)).toBeCloseTo(toSlider(size, 2) / 2);
  });

  it("still runs from min to max, is monotonic, and round-trips values on the step", () => {
    expect(toSlider(size, 0.5)).toBe(0);
    expect(toSlider(size, 30)).toBe(SLIDER_STEPS);
    expect(fromSlider(size, 0)).toBe(0.5);
    expect(fromSlider(size, SLIDER_STEPS)).toBe(30);
    let last = -Infinity;
    for (let pos = 0; pos <= SLIDER_STEPS; pos += 5) {
      const v = fromSlider(size, pos);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    for (const v of [0.5, 0.8, 2, 2.5, 3.3, 4, 12, 30]) expect(fromSlider(size, toSlider(size, v))).toBe(v);
  });

  it("ignores a focus that doesn't fit inside the range", () => {
    const bad = { ...size, focus: { from: 0.1, to: 4, share: 0.4 } };
    expect(toSlider(bad, 4)).toBeCloseTo(toSlider({ ...size, focus: undefined }, 4));
  });
});

describe("typed numbers", () => {
  it("a half-typed number waits; a finished one inside the limits counts", () => {
    expect(typedValue(dot, "0", false)).toBeNull();
    expect(typedValue(dot, "0.", false)).toBeNull();
    expect(typedValue(dot, "0.3", false)).toBe(0.3);
    expect(typedValue(dot, "", false)).toBeNull();
    expect(typedValue(dot, "12", false)).toBeNull();
  });

  it("on leaving the field (or Enter) the value is clamped to the limits", () => {
    expect(typedValue(dot, "0", true)).toBe(0.1);
    expect(typedValue(dot, "12", true)).toBe(10);
    expect(typedValue(dot, "abc", true)).toBeNull();
  });

  it("typed values aren't forced onto the slider's step", () => {
    expect(typedValue(dot, "0.25", false)).toBe(0.25);
  });
});
