import { describe, expect, it } from "vitest";
import { barsOf, noneHidden, readBars, showBar, toggleAll, toggleBar, writeBars } from "../src/bars.ts";

describe("bars hidden per mode", () => {
  it("starts with every bar shown in every mode", () => {
    for (const m of ["design", "page", "plot"] as const) for (const b of barsOf(m)) expect(noneHidden[m][b]).toBe(false);
  });
  it("toggleBar changes one bar in one mode", () => {
    const s = toggleBar(noneHidden, "design", "side");
    expect(s.design.side).toBe(true);
    expect(s.page.side).toBe(false);
    expect(s.plot.side).toBe(false);
  });
  it("toggleAll hides everything if any bar shows, else shows everything", () => {
    const one = toggleBar(noneHidden, "design", "top");
    const all = toggleAll(one, "design", barsOf("design"));
    expect(all.design).toEqual({ top: true, side: true, strip: true });
    expect(toggleAll(all, "design", barsOf("design")).design).toEqual({ top: false, side: false, strip: false });
  });
  it("toggleAll ignores a bar that isn't on screen (Plot with no layers)", () => {
    const s = toggleAll(noneHidden, "plot", ["top", "side"]);
    expect(s.plot).toEqual({ top: true, side: true, strip: false });
    expect(toggleAll(s, "plot", ["top", "side"]).plot).toEqual({ top: false, side: false, strip: false });
  });
  it("toggleAll with no bars present changes nothing", () => {
    expect(toggleAll(noneHidden, "plot", [])).toBe(noneHidden);
  });
  it("each mode keeps its own state", () => {
    const s = toggleAll(noneHidden, "design", barsOf("design"));
    expect(s.page).toEqual(noneHidden.page);
  });
  it("reads back what it wrote", () => {
    const mem = new Map<string, string>();
    const kv = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const s = toggleBar(toggleBar(noneHidden, "plot", "strip"), "page", "top");
    writeBars(kv, s);
    expect(readBars(kv)).toEqual(s);
  });
  it.each(["{oops", "null", "[]", '{"design":{"top":"yes"}}', '{"page":{"top":true}}'])("falls back on broken storage: %s", (raw) => {
    const r = readBars({ getItem: () => raw, setItem: () => {} });
    // Only well-formed booleans survive; everything else reads as shown.
    expect(r.design).toEqual(noneHidden.design);
    expect(r.plot).toEqual(noneHidden.plot);
  });
  it("a partial record keeps what it does say", () => {
    expect(readBars({ getItem: () => '{"page":{"top":true}}', setItem: () => {} }).page.top).toBe(true);
  });
  it("survives storage that throws or is off", () => {
    expect(readBars(null)).toEqual(noneHidden);
    expect(readBars({ getItem: () => { throw new Error("blocked"); }, setItem: () => {} })).toEqual(noneHidden);
    expect(() => writeBars({ getItem: () => null, setItem: () => { throw new Error("full"); } }, noneHidden)).not.toThrow();
  });
  it("showBar shows one hidden bar and leaves a shown one (and the other modes) alone", () => {
    const hidden = toggleBar(toggleBar(noneHidden, "plot", "side"), "page", "side");
    const s = showBar(hidden, "plot", "side");
    expect(s.plot.side).toBe(false);
    expect(s.page.side).toBe(true);
    expect(showBar(s, "plot", "side")).toBe(s);
  });
});
