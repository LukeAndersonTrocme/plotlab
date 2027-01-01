import { describe, expect, it } from "vitest";
import type { Plot, Position, Recipe } from "@plotlab/engine";
import { getMachine, type PlotEstimate } from "@plotlab/machines";
import { defaultRecipe } from "../src/defaults.ts";
import { estimateDetails, fitsBed, fmtMetres, fmtTime, maxMarginMm, paperName, parsePaperMm, setupSummary, tracedNote, withPaperSize } from "../src/setup.ts";

const recipe = (patch: Partial<Recipe> = {}): Recipe => ({ ...defaultRecipe(), ...patch });

const p: Position[] = [[0, 0], [1, 1]];
/** A plot with one layer per list of strokes. */
const plotOf = (layers: Position[][][]): Plot => ({
  kind: "plot",
  paper: { widthMm: 297, heightMm: 210 },
  ordered: true,
  layers: layers.map((paths, i) => ({ id: `l${i}`, name: `L${i}`, ink: defaultRecipe().inks[0]!, paths })),
});
const est = (totalS: number) => ({ passes: [], penChanges: 0, penChangeS: 0, totalS }) as PlotEstimate;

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

describe("setup chip details", () => {
  it("setupSummary counts strokes across layers, singular for one, null without a plot", () => {
    expect(setupSummary(recipe(), null, plotOf([[p, p], [p]])).strokes).toBe("3 strokes");
    expect(setupSummary(recipe(), null, plotOf([[p]])).strokes).toBe("1 stroke");
    expect(setupSummary(recipe(), null, plotOf([Array(2345).fill(p)])).strokes).toBe("2,345 strokes");
    expect(setupSummary(recipe(), null).strokes).toBeNull();
  });
  it("fmtMetres: one decimal", () => {
    expect(fmtMetres(12345)).toBe("12.3 m");
    expect(fmtMetres(0)).toBe("0.0 m");
  });
  it("estimateDetails: time, caveat, pen changes, metres", () => {
    const e = { passes: [{ drawLengthMm: 1000, travelLengthMm: 500 }, { drawLengthMm: 2000, travelLengthMm: 0 }], penChanges: 1, penChangeS: 30, totalS: 754 };
    expect(estimateDetails(recipe(), { ...plotOf([[p]]), ordered: false }, e as unknown as PlotEstimate)).toEqual({
      time: "~13 min", traced: "Traced order: Stroke order hasn't run yet. Press Run stroke order in Design", penChanges: 1, drawn: "3.0 m", travel: "0.5 m", budget: null,
    });
  });
  describe("tracedNote: what to do about strokes still in traced order", () => {
    const step = (id: string, enabled = true) => ({ id, step: id, version: 1, params: {}, enabled });
    const chain = (...steps: Recipe["steps"]) => ({ steps, layerInks: {} });
    it("no Stroke order: add it", () => {
      expect(tracedNote(recipe({ steps: [step("fill")] }))).toBe("Traced order: add Stroke order in Design");
    });
    it("there, but not run yet: run it", () => {
      expect(tracedNote(recipe({ steps: [step("fill"), step("order")] }))).toBe("Traced order: Stroke order hasn't run yet. Press Run stroke order in Design");
    });
    it("there, but switched off: switch it on", () => {
      expect(tracedNote(recipe({ steps: [step("fill"), step("order", false)] }))).toBe("Traced order: Stroke order is switched off. Switch it on in Design");
    });
    it("names the drawing when it's another one that has none", () => {
      const r = recipe({
        steps: [step("fill"), step("order")],
        drawings: [{ id: "d1", name: "Hatching", chain: null }, { id: "d2", name: "Waves", chain: chain(step("fill")) }, { id: "d3", name: "Off", hidden: true, chain: chain(step("fill")) }],
      });
      expect(tracedNote(r)).toBe("Traced order: add Stroke order to “Waves” in Design");
    });
    it("this drawing's has run and another's hasn't: there is no Run button here, so it says where", () => {
      const r = recipe({
        steps: [step("fill"), step("order")],
        drawings: [{ id: "d1", name: "Hatching", chain: null }, { id: "d2", name: "Waves", chain: chain(step("fill"), step("order")) }],
      });
      expect(tracedNote(r, [{ id: "fill" }])).toBe("Traced order: Stroke order hasn't run yet. Press Run stroke order in Design");
      expect(tracedNote(r, [{ id: "fill" }, { id: "order" }])).toBe("Traced order: Stroke order hasn't run yet in another drawing. Open that drawing in Design and press Run stroke order");
    });
  });
  it("estimateDetails: budget message when the target has one, over or within", () => {
    const over = estimateDetails(recipe({ target: { kind: "plotter", budgetMin: 5 } }), plotOf([[p]]), est(754));
    expect(over?.budget?.over).toBe(true);
    expect(estimateDetails(recipe({ target: { kind: "plotter", budgetMin: 60 } }), plotOf([[p]]), est(754))?.budget?.over).toBe(false);
  });
  it("estimateDetails: null for other targets, or without a plot or estimate", () => {
    expect(estimateDetails(recipe({ target: { kind: "raster", dpi: 300 } }), plotOf([[p]]), est(60))).toBeNull();
    expect(estimateDetails(recipe(), null, est(60))).toBeNull();
    expect(estimateDetails(recipe(), plotOf([[p]]), null)).toBeNull();
  });
});
