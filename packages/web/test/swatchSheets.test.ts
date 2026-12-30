import { describe, expect, it } from "vitest";
import { fitPen, hatchColour, hexOf, linearOf, loadRecipe, type Ink, type MeasuredPen, type Recipe } from "@plotlab/engine";
import { createRegistry } from "@plotlab/steps";
import { compareMethods } from "../src/cellPens.ts";
import { defaultRecipe } from "../src/defaults.ts";
import { addToPage, differs, editInk, editPen, entryFromInk, forgetMeasurement, measuredOf, mergePens, newPenEntry, parsePenFile, penFile, scanLooksOld, solidColor, updateFromLibrary, withMeasurement } from "../src/penLibrary.ts";
import { isoDate, makeSheets, recentSheets, rememberSheets, sheetFile, sheetFormats } from "../src/swatchSheets.ts";

const fit = (ink: string, w: number, paper = "Bristol") =>
  fitPen({ paper, paperColor: "#f4f1ea", solid: ink, lines: [0.6, 0.8, 1.2, 3].map((s) => ({ spacingMm: s, color: hexOf(hatchColour(linearOf(ink), linearOf("#f4f1ea"), w, s)) })) });
const scan = (w = 0.46, paper = "Bristol"): MeasuredPen => fit("#202020", w, paper).measured;
const entry = newPenEntry({ id: "p", name: "Sharpie", color: "#1a1a1a", widthMm: 0.4 }, 1);

describe("a scan in the library", () => {
  it("is kept beside the typed colour, and an exported library carries it", () => {
    const e = withMeasurement(entry, scan(), 2);
    expect(solidColor(e)).toBe("#1a1a1a");
    expect(measuredOf(e)).toEqual(scan());
    expect(e.pen.updatedAt).toBe(2);
    expect(measuredOf(parsePenFile(penFile([e]))[0]!)).toEqual(scan());
    expect(measuredOf(entry)).toBeUndefined();
  });
  it("replaces one on the same paper, the latest comes first, and forgetting shows the one before", () => {
    const a = withMeasurement(withMeasurement(entry, scan(0.4), 2), scan(0.5), 3);
    expect(a.swatches).toHaveLength(6);
    expect(measuredOf(a)!.widthMm).toBeCloseTo(0.5, 2);
    const b = withMeasurement(a, scan(0.3, "Kraft"), 4);
    expect(measuredOf(b)!.paper).toBe("Kraft");
    expect(measuredOf(forgetMeasurement(b, "Kraft", 5))!.paper).toBe("Bristol");
    expect(solidColor(forgetMeasurement(a, "Bristol", 5))).toBe("#1a1a1a");
  });
  it("survives importing a later edit of the pen that lacks it", () => {
    const mine = withMeasurement(entry, scan(), 2), theirs = editPen(entry, { notes: "x" }, 9);
    const [put] = mergePens([mine], [theirs]).put;
    expect([put!.pen.notes, measuredOf(put!)]).toEqual(["x", scan()]);
    expect(measuredOf(mergePens([mine], [withMeasurement(entry, scan(0.3), 9)]).put[0]!)!.widthMm).toBeCloseTo(0.3, 2);
  });
  it("is doubted when the pen is edited into another one", () => {
    const e = withMeasurement(entry, scan(), 2);
    expect([scanLooksOld(e), scanLooksOld(editPen(e, { color: "#2a2a2a", widthMm: 0.5 }, 3)), scanLooksOld(entry)]).toEqual([false, false, false]);
    expect([scanLooksOld(editPen(e, { color: "#ff0000" }, 3)), scanLooksOld(editPen(e, { widthMm: 1.2 }, 3))]).toEqual([true, true]);
  });
  it("typing a colour changes the typed one only, also in a file that had none", () => {
    const e = editPen(withMeasurement(entry, scan(), 2), { color: "#ff0000" }, 3);
    expect([solidColor(e), measuredOf(e)!.solid]).toEqual(["#ff0000", "#202020"]);
    const only = { ...e, swatches: e.swatches.filter((s) => s.source === "measured") };
    expect(solidColor(only)).toBe("#202020");
    expect(solidColor(editPen(only, { color: "#00ff00" }, 4))).toBe("#00ff00");
    expect(measuredOf(editPen(only, { color: "#00ff00" }, 4))!.solid).toBe("#202020");
    expect(solidColor(forgetMeasurement(only, "Bristol", 4))).toBe("#202020");
  });
});

describe("a scan on the page", () => {
  const e = withMeasurement(entry, scan(), 2), ink = addToPage([], e)[0]!;
  it("is copied when a pen is added or updated, and a rescan changes nothing until then", () => {
    expect(ink.measured).toEqual(scan());
    expect(differs(ink, e)).toBe(false);
    const again = withMeasurement(e, scan(0.55), 3);
    expect(ink.measured!.widthMm).toBeCloseTo(0.46, 2);
    expect(differs(ink, again)).toBe(true);
    expect(differs(updateFromLibrary(ink, again), again)).toBe(false);
    expect(updateFromLibrary(ink, entry)).not.toHaveProperty("measured");
  });
  it("goes when the colour, width or tip is changed, not with the name", () => {
    expect(editInk(ink, { name: "x", color: ink.color }).measured).toEqual(scan());
    for (const v of [{ color: "#ff0000" }, { widthMm: 1 }, { tip: { widthMm: 3, angleDeg: 0 } }]) expect(editInk(ink, v)).not.toHaveProperty("measured");
    const chisel: Ink = { ...ink, tip: { widthMm: 3, angleDeg: 0 } };
    expect(editInk(chisel, { tip: null })).not.toHaveProperty("tip");
  });
  it("comes back from a shared recipe with the pen", () => {
    const saved = entryFromInk(ink, 9);
    expect(differs(ink, saved)).toBe(false);
  });
});

describe("making sheets", () => {
  const pens = Array.from({ length: 12 }, (_, i) => newPenEntry({ id: `p${i}`, name: `Pen ${i}`, color: "#1a1a1a", widthMm: 0.4 }, 1));
  const now = new Date(2026, 11, 30, 23, 30), A4 = { widthMm: 210, heightMm: 297 };
  it("one file for one sheet, a zip for more or for a pen-by-pen plotter", () => {
    expect(isoDate(now)).toBe("2026-12-30");
    const one = makeSheets(pens.slice(0, 2), " Bristol 250 g ", A4, now), two = makeSheets(pens, "Bristol", A4, now);
    expect([one.length, two.length, one[0]!.paper]).toEqual([1, 2, "Bristol 250 g"]);
    expect(sheetFormats("gcc-expert-ii-24")[0]).toBe("hpgl");
    const svg = sheetFile(one, "svg", "generic");
    expect(svg.name).toBe("swatches-bristol-250-g-2026-12-30.svg");
    expect(String(svg.data)).toContain('width="210mm"');
    expect(sheetFile(two, "svg", "generic").name).toBe("swatches-bristol-2026-12-30.zip");
    expect(sheetFile(one, "hpgl", "gcc-expert-ii-24").type).toBe("application/zip");
  });
  it("are remembered newest first, up to 20, and blocked storage is said", () => {
    const kept = new Map<string, string>(), ls = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    for (let i = 0; i < 25; i++) expect(rememberSheets(ls, makeSheets(pens.slice(0, 1), `Paper ${i}`, A4, new Date(now.getTime() + i)))).toBe(true);
    expect(recentSheets(ls)).toHaveLength(20);
    expect(recentSheets(ls)[0]!.paper).toBe("Paper 24");
    expect(rememberSheets(undefined, [])).toBe(false);
    expect(recentSheets({ ...ls, getItem: () => "{broken" })).toEqual([]);
  });
});

describe("whether the method matters for the open picture", () => {
  const reg = createRegistry(), library = [entry];
  const recipe = (params: Record<string, unknown>): Recipe => loadRecipe({ ...defaultRecipe(), steps: [{ step: "cell-dither", params }, { step: "bands" }, { step: "fill" }, { step: "order" }] }, reg).recipe;
  it("asks only for a hatched Cell dither with pens", async () => {
    let asked = 0;
    const rank = async (_s: string, q: { pens: Array<{ id: string }> }) => (asked++, { ids: q.pens.map((p) => p.id), darker: 0 });
    expect(await compareMethods(recipe({ use: "one" }), library, [fit("#202020", 0.46)], ["p"], rank)).toBeNull();
    expect(asked).toBe(0);
    expect(await compareMethods(recipe({ use: "pens" }), library, [fit("#202020", 0.46)], ["p"], rank)).toMatch(/same pens for the open picture either way: Sharpie/);
    expect(asked).toBe(2);
    let n = 0;
    expect(await compareMethods(recipe({ use: "pens" }), library, [fit("#202020", 0.46)], ["p"], async () => ({ ids: n++ ? [] : ["p"], darker: 0 }))).toMatch(/choice matters.*would pick Sharpie by line width, and no pens between/);
  });
});
