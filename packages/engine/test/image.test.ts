import { describe, expect, it } from "vitest";
import { blurPlane, linearLuminance, luminance, MIN_BLUR_SIGMA_PX, srgbToLinear, type RawImage } from "@plotlab/engine";

const grey128: RawImage = { width: 1, height: 1, channels: 3, data: Float32Array.of(128 / 255, 128 / 255, 128 / 255) };

describe("linearLuminance", () => {
  it("of sRGB 128 grey is 0.21586", () => {
    expect(linearLuminance(grey128)[0]).toBeCloseTo(0.21586, 5);
  });

  it("decodes sRGB before weighting, so it differs from the encoded luminance()", () => {
    const enc = luminance(grey128)[0]!;
    expect(enc).toBeCloseTo(128 / 255, 5);
    expect(linearLuminance(grey128)[0]).toBeCloseTo(srgbToLinear(128 / 255), 5);
  });

  it("uses Rec. 709 weights on the decoded channels", () => {
    const red: RawImage = { width: 1, height: 1, channels: 3, data: Float32Array.of(1, 0, 0) };
    const green: RawImage = { width: 1, height: 1, channels: 3, data: Float32Array.of(0, 1, 0) };
    const blue: RawImage = { width: 1, height: 1, channels: 3, data: Float32Array.of(0, 0, 1) };
    expect(linearLuminance(red)[0]).toBeCloseTo(0.2126, 6);
    expect(linearLuminance(green)[0]).toBeCloseTo(0.7152, 6);
    expect(linearLuminance(blue)[0]).toBeCloseTo(0.0722, 6);
  });

  it("treats a 1-channel image as grey and decodes it", () => {
    const one: RawImage = { width: 2, height: 1, channels: 1, data: Float32Array.of(128 / 255, 1) };
    const out = linearLuminance(one);
    expect(out[0]).toBeCloseTo(0.21586, 5);
    expect(out[1]).toBeCloseTo(1, 6);
  });

  it("gives one value per pixel for a 4-channel image, ignoring alpha", () => {
    const rgba: RawImage = { width: 1, height: 1, channels: 4, data: Float32Array.of(128 / 255, 128 / 255, 128 / 255, 0.2) };
    expect(linearLuminance(rgba)).toHaveLength(1);
    expect(linearLuminance(rgba)[0]).toBeCloseTo(0.21586, 5);
  });
});

describe("blurPlane", () => {
  const stripes = () => Float32Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 1 : 0));

  it("keeps the mean", () => {
    const d = stripes();
    const b = blurPlane(d, 10, 10, 2);
    const mean = (a: Float32Array) => a.reduce((s, x) => s + x, 0) / a.length;
    expect(mean(b)).toBeCloseTo(mean(d), 2);
  });

  it("does nothing below MIN_BLUR_SIGMA_PX, and blurs just above it", () => {
    const d = stripes();
    expect(blurPlane(d, 10, 10, MIN_BLUR_SIGMA_PX - 0.01)).toBe(d);
    const b = blurPlane(d, 10, 10, MIN_BLUR_SIGMA_PX + 0.01);
    expect(b).not.toBe(d);
    expect([...b]).not.toEqual([...d]);
  });

  it("a flat plane stays flat", () => {
    for (const v of blurPlane(new Float32Array(400).fill(0.3), 20, 20, 5)) expect(Math.abs(v - 0.3)).toBeLessThan(1e-6);
  });
});
