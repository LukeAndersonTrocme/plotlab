import { describe, expect, it } from "vitest";
import type { Ink } from "@plotlab/engine";
import { addToPage, differs, editPen, entryFromInk, findSame, mergePens, newPenEntry, parsePenFile, parseWidthMm, penFile, solidColor, updateFromLibrary } from "../src/penLibrary.ts";
import type { Swatch } from "../src/storage/index.ts";

const black = newPenEntry({ name: "Sharpie", color: "#1A1A1A", widthMm: 0.4, notes: "light pressure" }, 100);

describe("pen library", () => {
  it("a new pen has one typed solid swatch, for any paper", () => {
    expect(black.swatches).toEqual([{ id: expect.any(String), penId: black.pen.id, paper: "", mark: "solid", color: "#1a1a1a", source: "typed" }]);
    expect(solidColor(black)).toBe("#1a1a1a");
  });
  it("adding to the page copies the pen, once", () => {
    const page: Ink[] = [{ id: "ink-2", name: "B", color: "#000000", mix: "multiply", widthMm: 0.5 }];
    const added = addToPage(page, black);
    expect(added[1]).toEqual({ id: expect.any(String), name: "Sharpie", color: "#1a1a1a", mix: "multiply", widthMm: 0.4, penId: black.pen.id });
    expect(new Set(added.map((i) => i.id)).size).toBe(2);
    expect(addToPage(added, black)).toBe(added);
  });
  it("notices a different colour, width or tip, not a different name or mix", () => {
    const ink = addToPage([], black)[0]!;
    expect(differs({ ...ink, name: "x", mix: "normal", color: "#1A1A1A" }, black)).toBe(false);
    expect(differs({ ...ink, widthMm: 0.5 }, black)).toBe(true);
    expect(differs({ ...ink, color: "#222222" }, black)).toBe(true);
    expect(differs({ ...ink, tip: { widthMm: 3, angleDeg: 45 } }, black)).toBe(true);
  });
  it("updating from the library keeps the page pen's id, name and mix, and drops a tip the library pen lacks", () => {
    const ink: Ink = { ...addToPage([], black)[0]!, id: "ink-9", name: "mine", mix: "normal", widthMm: 1, tip: { widthMm: 3, angleDeg: 45 } };
    expect(updateFromLibrary(ink, black)).toEqual({ id: "ink-9", name: "mine", mix: "normal", color: "#1a1a1a", widthMm: 0.4, penId: black.pen.id });
  });
  it("saving a page pen keeps a link it came with", () => {
    const ink: Ink = { id: "ink-1", name: "Red", color: "#c8102e", mix: "multiply", widthMm: 0.3, penId: "theirs" };
    expect(entryFromInk(ink, 5).pen).toMatchObject({ id: "theirs", name: "Red", widthMm: 0.3, updatedAt: 5 });
  });
  it("finds the library pen that is already just like this one, link or no link", () => {
    const { penId: _lost, ...ink } = addToPage([], black)[0]!;
    expect(findSame(ink, [black])).toBe(black);
    expect(findSame({ ...ink, name: " Sharpie " }, [black])).toBe(black);
    expect(findSame({ ...ink, name: "Sharpie 2" }, [black])).toBeUndefined();
    expect(findSame({ ...ink, widthMm: 0.5 }, [black])).toBeUndefined();
  });
  it("reads only usable widths", () => {
    expect(["0.4", "0,4", "", "0", "0.", "-1", "abc", "11"].map(parseWidthMm)).toEqual([0.4, 0.4, undefined, undefined, undefined, undefined, undefined, undefined]);
  });
  it("editing the colour changes the solid swatch and leaves measured lines alone", () => {
    const lines: Swatch = { id: "s2", penId: black.pen.id, paper: "Bristol", mark: "lines", spacingMm: 0.8, color: "#808080", source: "measured" };
    const e = editPen({ ...black, swatches: [...black.swatches, lines] }, { color: "#333333" }, 200);
    expect(solidColor(e)).toBe("#333333");
    expect(e.swatches[1]).toEqual(lines);
    expect(e.pen.updatedAt).toBe(200);
  });
  it("the export file round-trips", () => expect(parsePenFile(penFile([black]))).toEqual([black]));
  it.each([
    ["not json", "{", /isn't a pen library file/],
    ["a recipe", JSON.stringify({ schemaVersion: 5, steps: [] }), /isn't a pen library file/],
    ["a newer file", JSON.stringify({ kind: "pens", version: 2, pens: [] }), /newer version/],
    ["a pen without a width", JSON.stringify({ kind: "pens", version: 1, pens: [{ ...black, pen: { ...black.pen, widthMm: 0 } }] }), /Sharpie/],
    ["a pen without a solid colour", JSON.stringify({ kind: "pens", version: 1, pens: [{ ...black, swatches: [] }] }), /Sharpie/],
    ["the same pen twice", JSON.stringify({ kind: "pens", version: 1, pens: [black, black] }), /twice/],
  ])("refuses %s", (_n, text, message) => expect(() => parsePenFile(text)).toThrow(message));
  it("merging adds new pens and takes the newer copy; a tie keeps ours", () => {
    const newer = editPen(black, { name: "newer" }, 200), older = editPen(black, { name: "older" }, 50), tie = editPen(black, { name: "tie" }, 100);
    const other = newPenEntry({ name: "Red", color: "#c8102e", widthMm: 0.3 }, 1);
    expect(mergePens([black], [newer, other])).toEqual({ put: [newer, other], added: 1, updated: 1, kept: 0 });
    expect(mergePens([black], [older])).toEqual({ put: [], added: 0, updated: 0, kept: 1 });
    expect(mergePens([black], [tie]).put).toEqual([]);
  });
});
