import { describe, expect, it } from "vitest";
import { loadRecipe } from "../src/index.ts";
import { createRegistry } from "../../steps/src/index.ts";

const reg = createRegistry();
const base = { schemaVersion: 4, paper: { widthMm: 100, heightMm: 100 }, inks: [{ id: "k", color: "#000" }], steps: [] };

describe("recipe title and preset (#108)", () => {
  it("keeps the title, the preset it started from and whether it was edited", () => {
    const r = loadRecipe({ ...base, title: "My hatch", preset: "pixel-bands", edited: true }, reg).recipe;
    expect(r).toMatchObject({ title: "My hatch", preset: "pixel-bands", edited: true });
    expect(loadRecipe(JSON.parse(JSON.stringify(r)), reg).recipe).toEqual(r);
  });

  it("writes none of them when absent, so older recipes and their exports don't change", () => {
    const r = loadRecipe(base, reg).recipe;
    expect("title" in r || "preset" in r || "edited" in r).toBe(false);
  });

  it("ignores values of the wrong type", () => {
    const r = loadRecipe({ ...base, title: 3, preset: null, edited: "yes" }, reg).recipe;
    expect("title" in r || "preset" in r || "edited" in r).toBe(false);
  });
});
