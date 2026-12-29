import { describe, expect, it } from "vitest";
import { defaultRecipe } from "../src/defaults.ts";
import { labelOnlyChange, markEdited, renamed, titleLine } from "../src/title.ts";

const fromPreset = { ...defaultRecipe(), title: "Pixel hatching", preset: "pixel-bands" };

describe("work title (#108)", () => {
  it("any change after a preset marks the recipe edited", () => {
    const next = { ...fromPreset, paper: { widthMm: 300, heightMm: 300 } };
    expect(markEdited(fromPreset, next).edited).toBe(true);
  });

  it("renaming isn't an edit", () => {
    const renamed = { ...fromPreset, title: "Mona, hatched" };
    expect(markEdited(fromPreset, renamed).edited).toBeUndefined();
  });

  it("linking a pen to the library isn't an edit, changing its width is (#221)", () => {
    const inks = fromPreset.inks.map((i) => ({ ...i, penId: "pen-x" }));
    expect(markEdited(fromPreset, { ...fromPreset, inks }).edited).toBeUndefined();
    expect(labelOnlyChange(fromPreset, { ...fromPreset, inks })).toBe(true);
    expect(markEdited(fromPreset, { ...fromPreset, inks: inks.map((i) => ({ ...i, widthMm: 9 })) }).edited).toBe(true);
  });

  it("picking another preset starts clean", () => {
    const other = { ...fromPreset, edited: false, preset: "turing", title: "Turing pattern", steps: [] };
    expect(markEdited({ ...fromPreset, edited: true }, other).edited).toBe(false);
  });

  it("picking the same preset again after changes starts clean", () => {
    const again = { ...fromPreset, edited: false };
    const changed = { ...fromPreset, edited: true, paper: { widthMm: 300, heightMm: 300 } };
    expect(markEdited(changed, again).edited).toBe(false);
  });

  it("without a preset nothing is marked", () => {
    const plain = defaultRecipe();
    expect(markEdited(plain, { ...plain, machine: "x" }).edited).toBeUndefined();
  });

  it("the title line: the title, '· edited' after a change, Untitled without one", () => {
    expect(titleLine(fromPreset)).toEqual({ title: "Pixel hatching", edited: false });
    expect(titleLine({ ...fromPreset, edited: true })).toEqual({ title: "Pixel hatching", edited: true });
    expect(titleLine(defaultRecipe())).toEqual({ title: "Untitled", edited: false });
  });
});

describe("renaming", () => {
  it("sets, trims and clears the title; a rename alone runs nothing again", () => {
    const r = renamed(fromPreset, "  Mona, hatched ");
    expect(r.title).toBe("Mona, hatched");
    expect("title" in renamed(fromPreset, "  ")).toBe(false);
    expect(renamed(fromPreset, "Pixel hatching")).toBe(fromPreset);
    expect(labelOnlyChange(fromPreset, r)).toBe(true);
    expect(labelOnlyChange(fromPreset, { ...fromPreset, machine: "x" })).toBe(false);
  });
});
