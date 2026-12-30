import { describe, expect, it } from "vitest";
import { loadRecipe, RECIPE_SCHEMA_VERSION } from "../src/index.ts";
import { createRegistry } from "../../steps/src/index.ts";

// Verbatim copy of golden/cases/shapes-centerline.recipe.json as it was at schema v1.
const v1 = {
  schemaVersion: 1,
  input: "image",
  paper: { widthMm: 210, heightMm: 148 },
  pens: [{ id: "black", widthMm: 0.5, color: "#111111" }],
  machine: "generic",
  steps: [
    { step: "threshold", version: 1, params: { mode: "fixed", level: 50 } },
    { step: "centerline", version: 1, params: { minLength: 4, smoothing: 1 } },
    { step: "plot", version: 1, params: { margin: 15, order: "nearest" } },
  ],
};

describe("schema v1 → v2 upgrade", () => {
  it("moves pens to inks, plot margin to layout, plot to order", () => {
    const { recipe, warnings } = loadRecipe(v1, createRegistry());
    expect(recipe.schemaVersion).toBe(RECIPE_SCHEMA_VERSION);
    expect(recipe.target).toEqual({ kind: "plotter" });
    expect(recipe.layout.marginMm).toBe(15);
    expect(recipe.inks[0]).toEqual({ id: "black", name: "black", color: "#111111", mix: "multiply", widthMm: 0.5 });
    expect(recipe.steps.map((s) => s.step)).toEqual(["threshold", "centerline", "order"]);
    expect(recipe.steps[2]!.params.method).toBe("nearest");
    expect(warnings.filter((w) => /schemaVersion 1 to 2/.test(w.message))).toHaveLength(1);
  });
});

describe("schema v2 → v3: stable step ids", () => {
  const v2 = {
    schemaVersion: 2,
    input: "image",
    paper: { widthMm: 210, heightMm: 148 },
    inks: [{ id: "black", color: "#111111" }],
    steps: [{ step: "tone" }, { step: "levels" }, { step: "bands" }, { step: "fill" }, { step: "fill", enabled: false }, { step: "order" }],
  };
  it("gives every step an id, unique within the recipe, without a warning (nothing is lost, nothing to act on)", () => {
    const { recipe, warnings } = loadRecipe(v2, createRegistry());
    expect(recipe.schemaVersion).toBe(RECIPE_SCHEMA_VERSION);
    const ids = recipe.steps.map((s) => s.id);
    expect(ids.every((id) => typeof id === "string" && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(warnings).toEqual([]);
  });
  it("is deterministic: the same recipe gets the same ids", () => {
    const a = loadRecipe(v2, createRegistry()).recipe.steps.map((s) => s.id);
    const b = loadRecipe(structuredClone(v2), createRegistry()).recipe.steps.map((s) => s.id);
    expect(a).toEqual(b);
    expect(a).toEqual(["tone", "levels", "bands", "fill", "fill-2", "order"]);
  });
  it("a v1 recipe goes all the way up and gets ids too", () => {
    const { recipe } = loadRecipe(v1, createRegistry());
    expect(recipe.steps.map((s) => s.id)).toEqual(["threshold", "centerline", "order"]);
    // The v1 → v2 upgrade still warns; v2 → v3 doesn't.
    expect(loadRecipe(v1, createRegistry()).warnings.filter((w) => /schemaVersion/.test(w.message)).map((w) => w.message)).toEqual(["upgraded recipe from schemaVersion 1 to 2"]);
  });
});

describe("step ids in a current recipe", () => {
  const base = { schemaVersion: 3, input: "image", paper: { widthMm: 100, heightMm: 100 }, inks: [{ id: "k", color: "#000" }] };
  it("keeps the ids it has, through a save and load", () => {
    const { recipe, warnings } = loadRecipe({ ...base, steps: [{ step: "threshold", id: "a" }, { step: "centerline", id: "b" }] }, createRegistry());
    expect(warnings).toEqual([]);
    expect(recipe.steps.map((s) => s.id)).toEqual(["a", "b"]);
    expect(loadRecipe(JSON.parse(JSON.stringify(recipe)), createRegistry()).recipe.steps.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("fills in missing ids without clashing with the ids that are there", () => {
    const { recipe, warnings } = loadRecipe({ ...base, steps: [{ step: "threshold" }, { step: "centerline", id: "threshold" }] }, createRegistry());
    expect(warnings).toEqual([]);
    expect(recipe.steps.map((s) => s.id)).toEqual(["threshold-2", "threshold"]);
  });
  it("replaces a repeated id, with a warning", () => {
    const { recipe, warnings } = loadRecipe({ ...base, steps: [{ step: "threshold", id: "x" }, { step: "centerline", id: "x" }] }, createRegistry());
    expect(recipe.steps.map((s) => s.id)).toEqual(["x", "centerline"]);
    expect(warnings).toEqual([{ index: 1, message: expect.stringMatching(/id "x" is used twice/) }]);
  });
});

const v3 = {
  schemaVersion: 3,
  input: "image",
  paper: { widthMm: 210, heightMm: 148 },
  inks: [{ id: "black", color: "#111111" }],
  steps: [{ id: "cmyk", step: "cmyk" }, { id: "levels", step: "levels" }, { id: "bands", step: "bands" }, { id: "fill", step: "fill" }],
};

describe("schema v3 → v4: print screen angles", () => {
  it("older recipes upgrade with the switch off, so their output doesn't change, and nothing to tell", () => {
    const { recipe, warnings } = loadRecipe(v3, createRegistry());
    expect(recipe.schemaVersion).toBe(RECIPE_SCHEMA_VERSION);
    expect(recipe.screenAngles).toBe(false);
    expect(warnings).toEqual([]);
  });
  it("a v4 recipe keeps its switch", () => {
    expect(loadRecipe({ ...v3, schemaVersion: 4, screenAngles: true }, createRegistry()).recipe.screenAngles).toBe(true);
    expect(loadRecipe({ ...v3, schemaVersion: 4 }, createRegistry()).recipe.screenAngles).toBe(false);
  });
});

describe("schema v4 → v5: a pen's link to the library", () => {
  const v4 = { ...v3, schemaVersion: 4 };
  it("older recipes upgrade silently, with no link", () => {
    const { recipe, warnings } = loadRecipe(v4, createRegistry());
    expect(recipe.schemaVersion).toBe(RECIPE_SCHEMA_VERSION);
    expect(recipe.inks[0]).not.toHaveProperty("penId");
    expect(warnings).toEqual([]);
  });
  it("keeps a link to a pen this library may not have, without a warning", () => {
    const raw = { ...v4, schemaVersion: 5, inks: [{ id: "a", color: "#111111", penId: "pen-x" }, { id: "b", color: "#222222", penId: 7 }] };
    const { recipe, warnings } = loadRecipe(raw, createRegistry());
    expect(recipe.inks[0]!.penId).toBe("pen-x");
    expect(recipe.inks[1]).not.toHaveProperty("penId");
    expect(warnings).toEqual([]);
  });
});

describe("schema v5 → v6: a pen's measurement", () => {
  const v5 = { ...v3, schemaVersion: 5 };
  const measured = { paper: "Bristol", paperColor: "#f4f1ea", solid: "#202020", lines: [{ spacingMm: 0.8, color: "#8a8884" }], widthMm: 0.46, method: "width" };
  it("older recipes upgrade silently, with none", () => {
    const { recipe, warnings } = loadRecipe(v5, createRegistry());
    expect(recipe.schemaVersion).toBe(RECIPE_SCHEMA_VERSION);
    expect(recipe.inks[0]).not.toHaveProperty("measured");
    expect(warnings).toEqual([]);
  });
  it("is kept whole, and a damaged one is dropped", () => {
    const raw = { ...v5, schemaVersion: 6, inks: [{ id: "a", color: "#111111", measured }, { id: "b", color: "#222222", measured: { ...measured, solid: 3 } }] };
    const { recipe } = loadRecipe(raw, createRegistry());
    expect(recipe.inks[0]!.measured).toEqual(measured);
    expect(recipe.inks[1]).not.toHaveProperty("measured");
  });
});
