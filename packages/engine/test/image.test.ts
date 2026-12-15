import { describe, expect, it } from "vitest";
import { linearLuminance, luminance, srgbToLinear, type RawImage } from "@plotlab/engine";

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
