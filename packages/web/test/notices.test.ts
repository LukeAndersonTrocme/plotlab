import { describe, expect, it } from "vitest";
import { canvasNotices } from "../src/notices.ts";

describe("canvasNotices", () => {
  it("over-budget first, then warnings, not-lines, the notice; only the notice dismisses", () => {
    const n = canvasNotices({ budget: { over: true, message: "about 2× the 30 min budget; …" }, warnings: ["w1"], notLines: "2 layers aren't lines yet", notice: "Saved" });
    expect(n.map((x) => [x.kind, x.dismissable])).toEqual([["alert", false], ["warning", false], ["warning", false], ["notice", true]]);
    expect(n[0]!.text).toBe("⚠ Over budget: about 2× the 30 min budget; …");
  });
  it("within budget, no warnings, no notice: nothing", () => {
    expect(canvasNotices({ budget: { over: false, message: "within" }, warnings: [], notLines: null, notice: null })).toEqual([]);
  });
  it("keys stay distinct for repeated warnings text", () => {
    expect(canvasNotices({ budget: null, warnings: ["a", "a"], notLines: null, notice: null })).toHaveLength(1);
  });
});
