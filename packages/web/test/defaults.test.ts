import { loadRecipe } from "@plotlab/engine";
import { createRegistry } from "@plotlab/steps";
import { describe, expect, it } from "vitest";
import { defaultRecipe } from "../src/defaults.ts";

describe("defaultRecipe", () => {
  // The recipe is embedded in every export, so the app and the CLI must write the same JSON, key order included.
  it("is already what loadRecipe makes of it", () => {
    const loaded = loadRecipe(JSON.parse(JSON.stringify(defaultRecipe())), createRegistry()).recipe;
    expect(JSON.stringify(loaded)).toBe(JSON.stringify(defaultRecipe()));
  });
});
