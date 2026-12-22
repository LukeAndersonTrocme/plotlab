import { parseSvg, Pipeline, retarget, type ExportFormat, type RawImage, type Recipe } from "@plotlab/engine";
import { createRegistry } from "@plotlab/steps";
import { describe, expect, it } from "vitest";
import { batchImage, pickImages, slowSteps, slowWarning, stemOf, timeLeft, uniqueStems, zipEntries } from "../src/batch.ts";
import { defaultRecipe } from "../src/defaults.ts";
import { exportRun } from "../src/exportRun.ts";

const registry = createRegistry();

/** A 48x32 horizontal gradient with a dark disc, so there is something to trace. */
function picture(): RawImage {
  const width = 48;
  const height = 32;
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = Math.hypot(x - 24, y - 16) < 8 ? 0 : x / (width - 1);
  return { width, height, channels: 1, data };
}

const bytes = (d: Uint8Array | string) => (typeof d === "string" ? new TextEncoder().encode(d) : d);

describe("batch helpers", () => {
  it("stemOf drops only the last extension", () => {
    expect(stemOf("a.b.png")).toBe("a.b");
    expect(stemOf("plain")).toBe("plain");
  });
  it("uniqueStems never lets two images share a name, whatever the case", () => {
    expect(uniqueStems(["photo.jpg", "photo.png", "Photo.PNG", "photo-2.jpg", "a.b.png"])).toEqual(["photo", "photo-2", "Photo-3", "photo-2-2", "a.b"]);
  });
  it("pickImages drops hidden files, counts other files, sorts like the CLI", () => {
    const f = (name: string, type = "") => ({ name, type });
    const r = pickImages([f("img10.png"), f(".DS_Store"), f("notes.txt", "text/plain"), f("img2.JPG"), f("recipe.json", "application/json"), f("scan.tif")]);
    expect(r.images.map((x) => x.name)).toEqual(["img2.JPG", "img10.png", "scan.tif"]);
    expect(r.leftOut).toBe(2);
  });
  it("zipEntries: one file at the root, several in a folder named after the image", () => {
    const one = zipEntries("a", [{ name: "a.svg", type: "image/svg+xml", data: "<svg/>" }]);
    expect(one.map((e) => e.path)).toEqual(["a.svg"]);
    const many = zipEntries("a", [
      { name: "a-1-Black.tif", type: "image/tiff", data: new Uint8Array(1) },
      { name: "a-proof.png", type: "image/png", data: new Uint8Array(1) },
    ]);
    expect(many.map((e) => e.path)).toEqual(["a/a-1-Black.tif", "a/a-proof.png"]);
  });
  it("slowSteps names only switched-on slow steps", () => {
    const r = defaultRecipe();
    expect(slowSteps(r, registry)).toEqual(["Stroke order"]);
    expect(slowSteps({ ...r, steps: r.steps.map((s) => (s.step === "order" ? { ...s, enabled: false } : s)) }, registry)).toEqual([]);
  });
  it("slowWarning", () => {
    expect(slowWarning([])).toBeNull();
    expect(slowWarning(["Stroke order"])).toBe("This recipe has a slow step (Stroke order). Each image may take a few minutes.");
    expect(slowWarning(["Stroke order", "Cell dither"])).toBe("This recipe has slow steps (Stroke order and Cell dither). Each image may take a few minutes.");
  });
  it("timeLeft", () => {
    expect(timeLeft([], 5, 0)).toBeNull();
    expect(timeLeft([60_000], 4, 0)).toBe("about 4 min left");
    expect(timeLeft([20_000], 2, 5_000)).toBe("less than a minute left");
    expect(timeLeft([600_000, 600_000], 9, 0)).toBe("about 1 h 30 min left");
    expect(timeLeft([60_000], 1, 90_000)).toBe("less than a minute left");
  });
  it("timeLeft rounds to whole minutes before splitting, so 60 min never shows", () => {
    expect(timeLeft([59.6 * 60_000], 1, 0)).toBe("about 1 h 0 min left");
    expect(timeLeft([119.6 * 60_000], 1, 0)).toBe("about 2 h 0 min left");
  });
});

describe("batchImage", () => {
  it("lets go of the results once the image is made", async () => {
    const pipeline = new Pipeline(registry);
    const source = picture();
    const r = await batchImage(pipeline, source, { key: "k", name: "a.png", stem: "a", recipe: defaultRecipe(), format: "svg", registry });
    expect(r.ok).toBe(true);
    const again = await pipeline.run(source, defaultRecipe(), { sourceKey: "k", runOnDemand: false });
    expect(again.results.some((x) => x.cached)).toBe(false);
  });

  it.each<[string, ExportFormat, (r: Recipe) => Recipe, string[]]>([
    ["plotter svg", "svg", (r) => r, ["gradient.svg"]],
    ["raster png", "png", (r) => ({ ...r, target: retarget(r.target, { kind: "raster" }) }), ["gradient.png"]],
    ["print plates", "plates", (r) => ({ ...r, paper: { widthMm: 60, heightMm: 40 }, target: retarget(r.target, { kind: "print" }) }), ["gradient/gradient-1-Black.tif", "gradient/gradient-proof.png"]],
  ])("parity: batch bytes equal the editor's export bytes (%s)", async (_label, format, shape, paths) => {
    const recipe = shape(defaultRecipe());
    const source = picture();
    // The editor: a live run first (as the canvas does), then the export on the same pipeline.
    const editor = new Pipeline(registry);
    await editor.run(source, recipe, { sourceKey: "k", runOnDemand: false });
    const manual = await exportRun(editor, source, "k", recipe, format, "gradient");
    const r = await batchImage(new Pipeline(registry), source, { key: "k", name: "gradient.png", stem: "gradient", recipe, format, registry });
    if (!r.ok) throw new Error(r.reason);
    expect(r.entries.map((e) => e.path)).toEqual(paths);
    expect(r.entries).toHaveLength(manual.files.length);
    r.entries.forEach((e, i) => expect(bytes(e.data)).toEqual(bytes(manual.files[i]!.data)));
  });

  it("an image the recipe can't take is skipped, with the entry note as the reason", async () => {
    const recipe = defaultRecipe();
    const r = await batchImage(new Pipeline(registry), picture(), {
      key: "k",
      name: "x.png",
      stem: "x",
      recipe: { ...recipe, steps: recipe.steps.map((s) => (s.step === "threshold" ? { ...s, enabled: false } : s)) },
      format: "svg",
      registry,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("The recipe doesn't fit yet");
  });

  it("an SVG into the default recipe goes through: image steps switched off, said in notes", async () => {
    const { geometry } = parseSvg('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M0 0L50 50"/></svg>');
    const r = await batchImage(new Pipeline(registry), geometry, { key: "k", name: "a.svg", stem: "a", recipe: defaultRecipe(), format: "svg", registry });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.notes[0]).toContain("enters as lines");
  });
});
