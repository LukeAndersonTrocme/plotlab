import { describe, expect, it } from "vitest";
import type { Recipe } from "@plotlab/engine";
import { getMachine } from "@plotlab/machines";
import { defaultRecipe } from "../src/defaults.ts";
import { fitsBed, fmtTime, maxMarginMm, paperName, parsePaperMm, setupSummary, withPaperSize } from "../src/setup.ts";

const recipe = (patch: Partial<Recipe> = {}): Recipe => ({ ...defaultRecipe(), ...patch });

describe("setup chip summary", () => {
  it("names the paper, pens, machine profile and time estimate for a plotter", () => {
    const s = setupSummary(recipe(), { totalS: 754 });
    expect(s.paper).toBe("A4");
    expect(s.orientation).toBe("landscape");
    expect(s.pens).toBe("1 pen");
    expect(s.colors).toEqual(["#1a1a1a"]);
    expect(s.machine).toBe(getMachine("generic").name);
    expect(s.time).toBe("~13 min");
  });

  it("leaves the time out until there is an estimate", () => {
    expect(setupSummary(recipe(), null).time).toBeNull();
  });

  it("says inks and the output target when it isn't a plotter, with no time", () => {
    const r = recipe({
      target: { kind: "raster", dpi: 300 },
      paper: { widthMm: 210, heightMm: 297 },
      inks: [
        { id: "a", name: "Red", color: "#c00", mix: "multiply", widthMm: 0.5 },
        { id: "b", name: "Blue", color: "#00c", mix: "multiply", widthMm: 0.5 },
      ],
    });
    const s = setupSummary(r, { totalS: 60 });
    expect(s.paper).toBe("A4");
    expect(s.orientation).toBe("portrait");
    expect(s.pens).toBe("2 inks");
    expect(s.machine).toBe("Digital image");
    expect(s.time).toBeNull();
  });

  it("gives custom paper in mm", () => {
    expect(paperName({ widthMm: 200, heightMm: 200 })).toBeNull();
    const s = setupSummary(recipe({ paper: { widthMm: 200, heightMm: 300 } }), null);
    expect(s.paper).toBe("200 × 300 mm");
    expect(s.orientation).toBeNull();
  });

  it("formats times as seconds, minutes, then hours", () => {
    expect(fmtTime(42)).toBe("42 s");
    expect(fmtTime(600)).toBe("10 min");
    expect(fmtTime(3900)).toBe("1 h 5 min");
  });
});

describe("custom paper size (#185)", () => {
  it("names the large shikishi in either orientation", () => {
    expect(paperName({ widthMm: 273, heightMm: 242 })).toBe("Shikishi");
    expect(paperName({ widthMm: 242, heightMm: 273 })).toBe("Shikishi");
  });

  it("reads a typed size in mm, refusing blanks, junk and sizes out of range", () => {
    expect(parsePaperMm("273")).toBe(273);
    expect(parsePaperMm(" 215.9 ")).toBe(215.9);
    for (const t of ["", "abc", "0", "-5", "5", "5000"]) expect(parsePaperMm(t), t).toBeUndefined();
  });

  it("sets the paper and pulls the margin in when the paper gets too small for it", () => {
    const r = recipe({ layout: { ...defaultRecipe().layout, marginMm: 60 } });
    const small = withPaperSize(r, { widthMm: 100, heightMm: 80 });
    expect(small.paper).toEqual({ widthMm: 100, heightMm: 80 });
    expect(small.layout.marginMm).toBe(maxMarginMm(small.paper));
    expect(maxMarginMm({ widthMm: 100, heightMm: 80 })).toBe(39);
    const big = withPaperSize(r, { widthMm: 273, heightMm: 242 });
    expect(big.layout.marginMm).toBe(60);
  });

  it("checks the paper against a plotter's bed in either orientation", () => {
    const bed = getMachine("nextdraw-1117").bed;
    expect(fitsBed({ widthMm: 273, heightMm: 242 }, bed)).toBe(true);
    expect(fitsBed({ widthMm: 297, heightMm: 420 }, bed)).toBe(true);
    expect(fitsBed({ widthMm: 500, heightMm: 300 }, bed)).toBe(false);
  });
});
