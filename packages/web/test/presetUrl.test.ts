import { describe, expect, it } from "vitest";
import { presetFromUrl } from "../src/presetUrl.ts";

describe("presetFromUrl", () => {
  it("finds a known preset", () => {
    expect(presetFromUrl("?preset=stipple", ["stipple"])).toEqual({ id: "stipple", unknown: null, rest: "" });
  });
  it("reports an unknown preset and keeps the other params", () => {
    expect(presetFromUrl("?a=1&preset=nope", ["stipple"])).toEqual({ id: null, unknown: "nope", rest: "?a=1" });
  });
  it("returns nothing for an empty search", () => {
    expect(presetFromUrl("", ["stipple"])).toEqual({ id: null, unknown: null, rest: "" });
  });
  it("decodes the unknown id", () => {
    expect(presetFromUrl("?preset=%3Cb%3E", ["stipple"]).unknown).toBe("<b>");
  });
});
