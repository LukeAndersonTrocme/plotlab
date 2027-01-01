import { describe, expect, it } from "vitest";
import { enterAt, type Recipe } from "@plotlab/engine";
import { applyPreset, createRegistry, presets } from "@plotlab/steps";
import { defaultRecipe } from "../src/defaults.ts";
import { BUILD_OWN, GalleryCache, galleryItems, pickPreset, presetChange } from "../src/gallery.ts";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { listForProject } from "../src/checkpoints.ts";
import { memoryLibrary, type ProjectStore } from "../src/storage/index.ts";

const registry = createRegistry();
const fitImage = (r: Recipe) => ({ recipe: enterAt(r, "image", registry).recipe, note: null });
async function project(): Promise<ProjectStore> {
  const lib = memoryLibrary();
  return (await lib.openProject((await lib.createProject({ bytes: new Uint8Array([1]), name: "mona-lisa.jpg", type: "image/jpeg" })).id))!;
}
const title = (id: string) => presets.find((p) => p.id === id)!.title;

describe("preset gallery", () => {
  it("has one picture per preset, each the preset's recipe fitted to your picture and page", () => {
    const current = { ...defaultRecipe(), paper: { widthMm: 210, heightMm: 297 } };
    const items = galleryItems(current, fitImage).slice(1);
    expect(items.map((i) => i.id)).toEqual(presets.map((p) => p.id));
    for (const i of items) {
      expect(i.recipe.steps.map((s) => s.step)).toEqual(presets.find((p) => p.id === i.id)!.steps.map((s) => s.step));
      // Drawn on your page, not a stock one.
      expect(i.recipe.paper).toEqual(current.paper);
    }
  });

  it("starts with Build your own: just the source and Ink density (#110)", () => {
    const [first] = galleryItems(defaultRecipe(), fitImage);
    expect(first).toMatchObject({ id: BUILD_OWN, title: "Build your own", change: null });
    expect(first!.recipe.steps.map((s) => s.step)).toEqual(["tone"]);
    expect(first!.example).toBeUndefined();
  });

  it("lists the everyday looks first; the single-line trace, dotted bands and experiments after (#110)", () => {
    expect(presets.map((p) => p.id)).toEqual(["topo-hatch", "contours", "outlines", "pixel-bands", "vector-mosaic", "halftone", "filled-mosaic", "mixed-bands", "dithered-mosaic", "cmyk-print", "atkinson-print", "centerline", "topo-dots", "turing", "turing-print", "stipple", "tsp-line"]);
  });

  it("a preset with a slow step shows an example picture of the real result, which exists (#110)", () => {
    // The gallery skips slow (on-demand) steps on your picture, so these would look like the source.
    const slow = new Set(["reaction", "stipple"]);
    for (const i of galleryItems(defaultRecipe(), fitImage).slice(1)) {
      const needs = i.recipe.steps.some((s) => slow.has(s.step));
      expect(i.example, i.id).toBe(needs ? `presets/${i.id}.png` : undefined);
      if (needs) expect(existsSync(fileURLToPath(new URL(`../public/${i.example}`, import.meta.url))), i.example).toBe(true);
    }
  });

  it("says which presets also change the output", () => {
    const items = galleryItems(defaultRecipe(), fitImage);
    expect(items.find((i) => i.id === "atkinson-print")!.change).toBe("Switches the output to Print prep");
    expect(items.find((i) => i.id === "topo-hatch")!.change).toBeNull();
  });

  it("describes a target change in plain words", () => {
    const plotter = defaultRecipe();
    const print = applyPreset(plotter, "atkinson-print");
    expect(presetChange(plotter, plotter)).toBeNull();
    expect(presetChange(plotter, print)).toBe("Switches the output to Print prep");
    const otherPrint = { ...print, target: { ...print.target, dpi: 1200 } } as Recipe;
    expect(presetChange(otherPrint, print)).toBe("Changes the Print prep settings");
  });
});

describe("picking a preset", () => {
  it("saves the current recipe as a checkpoint first, then replaces the steps", async () => {
    const p = await project();
    const current = defaultRecipe();
    const r = await pickPreset(p, current, "topo-hatch", fitImage, 10);
    expect(r.recipe.steps.map((s) => s.step)).toEqual(presets.find((x) => x.id === "topo-hatch")!.steps.map((s) => s.step));
    const saved = await listForProject(p);
    expect(saved.length).toBe(1);
    expect(saved[0]).toMatchObject({ recipe: current, name: `Before “${title("topo-hatch")}”`, createdAt: 10 });
    expect(r.saved?.checkpoint.id).toBe(saved[0]!.id);
    expect(r.message).toBe(`Applied “${title("topo-hatch")}”. Your previous settings are saved as a checkpoint.`);
  });

  it("the work takes the preset's title and remembers the preset, not yet edited (#108)", async () => {
    const r = await pickPreset(null, { ...defaultRecipe(), title: "Old", edited: true }, "topo-hatch", fitImage);
    expect(r.recipe).toMatchObject({ title: title("topo-hatch"), preset: "topo-hatch", edited: false });
  });

  it("Build your own starts over from Ink density, untitled, after saving a checkpoint (#110)", async () => {
    const p = await project();
    const current = { ...applyPreset(defaultRecipe(), "topo-hatch"), title: "Topographic hatching", preset: "topo-hatch", edited: true };
    const r = await pickPreset(p, current, BUILD_OWN, fitImage);
    expect(r.recipe.steps.map((s) => s.step)).toEqual(["tone"]);
    expect(r.recipe.title).toBeUndefined();
    expect(r.recipe.preset).toBeUndefined();
    expect(r.recipe.edited).toBeUndefined();
    expect((await listForProject(p))[0]!.name).toBe("Before “Build your own”");
    expect(r.message).toBe("Started over with just Ink density: add the steps you want with +. Your previous settings are saved as a checkpoint.");
  });

  it("a preset with a target keeps you on it, and says so", async () => {
    const r = await pickPreset(await project(), defaultRecipe(), "atkinson-print", fitImage);
    expect(r.recipe.target.kind).toBe("print");
    expect(r.message).toBe(`Applied “${title("atkinson-print")}” and switched the output to Print prep. Your previous settings are saved as a checkpoint.`);
  });

  it("doesn't save the same recipe twice (picking presets one after another)", async () => {
    const p = await project();
    const a = await pickPreset(p, defaultRecipe(), "topo-hatch", fitImage);
    await pickPreset(p, defaultRecipe(), "contours", fitImage);
    expect((await listForProject(p)).length).toBe(1);
    const b = await pickPreset(p, a.recipe, "contours", fitImage);
    expect((await listForProject(p)).length).toBe(2);
    expect(b.saved?.created).toBe(true);
  });

  it("says what the source changed, after the rest", async () => {
    const fit = (r: Recipe) => ({ recipe: r, note: "An SVG enters as lines." });
    const r = await pickPreset(await project(), defaultRecipe(), "topo-hatch", fit);
    expect(r.message).toBe(`Applied “${title("topo-hatch")}”. Your previous settings are saved as a checkpoint.\nAn SVG enters as lines.`);
  });

  it("without storage, applies anyway and says Back undoes it", async () => {
    const r = await pickPreset(null, defaultRecipe(), "topo-hatch", fitImage);
    expect(r.saved).toBeNull();
    expect(r.message).toBe(`Applied “${title("topo-hatch")}”. Checkpoints are off, so it wasn't saved first: Back undoes this.`);
  });

  it("if saving first fails, the preset isn't applied", async () => {
    const p = await project();
    const broken: ProjectStore = { ...p, putCheckpoint: async () => Promise.reject(new Error("disk full")) };
    await expect(pickPreset(broken, defaultRecipe(), "topo-hatch", fitImage)).rejects.toThrow("disk full");
  });
});

describe("GalleryCache", () => {
  const a = new Blob(["a"]);
  const b = new Blob(["b"]);
  it("recalls what it remembered for the same image", () => {
    const c = new GalleryCache();
    c.remember("img1", "p1", a);
    expect(c.recall("img1")).toEqual({ p1: a });
  });
  it("cache misses on another image, and holds one image at a time", () => {
    const c = new GalleryCache();
    c.remember("img1", "p1", a);
    c.remember("img2", "p2", b);
    expect(c.recall("img1")).toEqual({});
    expect(c.recall("img2")).toEqual({ p2: b });
  });
  it("recall returns a copy", () => {
    const c = new GalleryCache();
    c.remember("img1", "p1", a);
    c.recall("img1").p9 = b;
    expect(c.recall("img1")).toEqual({ p1: a });
  });
});
