import { describe, expect, it } from "vitest";
import { menuStep, recentProjects } from "../src/menu.ts";
import { SAMPLE_NAME } from "../src/session.ts";
import { memoryLibrary } from "../src/storage/index.ts";

const source = (name: string, byte: number) => ({ name, type: "image/png", bytes: new Uint8Array([byte]) });

describe("main menu", () => {
  it("recentProjects: newest saved first, current left out, no recipe last", async () => {
    const lib = memoryLibrary();
    const a = await lib.createProject(source("a.png", 1));
    const b = await lib.createProject(source("b.png", 2));
    const c = await lib.createProject(source("c.png", 3));
    await (await lib.openProject(a.id))!.setRecipe({ recipe: {}, savedAt: 100 });
    await (await lib.openProject(b.id))!.setRecipe({ recipe: {}, savedAt: 300 });
    expect((await recentProjects(lib, a.id)).map((p) => p.id)).toEqual([b.id, c.id]);
    expect(await recentProjects(lib, null)).toEqual([
      { id: b.id, name: "b.png", savedAt: 300 },
      { id: a.id, name: "a.png", savedAt: 100 },
      { id: c.id, name: "c.png", savedAt: 0 },
    ]);
  });

  it("recentProjects: limit, and an empty library", async () => {
    const lib = memoryLibrary();
    await lib.createProject(source("a.png", 1));
    await lib.createProject(source("b.png", 2));
    expect(await recentProjects(lib, null, 1)).toHaveLength(1);
    expect(await recentProjects(memoryLibrary(), null)).toEqual([]);
  });

  it("recentProjects names the sample 'Sample picture'", async () => {
    const lib = memoryLibrary();
    const s = await lib.createProject(source(SAMPLE_NAME, 9));
    expect(await recentProjects(lib, null)).toEqual([{ id: s.id, name: "Sample picture", savedAt: 0 }]);
  });

  it("menuStep wraps and starts at the ends", () => {
    expect(menuStep(5, 4, "ArrowDown")).toBe(0);
    expect(menuStep(5, 0, "ArrowUp")).toBe(4);
    expect(menuStep(5, -1, "ArrowDown")).toBe(0);
    expect(menuStep(5, -1, "ArrowUp")).toBe(4);
    expect(menuStep(5, 2, "Home")).toBe(0);
    expect(menuStep(5, 2, "End")).toBe(4);
    expect(menuStep(5, 2, "ArrowDown")).toBe(3);
    expect(menuStep(5, 2, "ArrowUp")).toBe(1);
  });
});
