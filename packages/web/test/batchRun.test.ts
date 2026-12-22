import type { ExportFormat, RawImage, Recipe, Source } from "@plotlab/engine";
import { defaultParams, parseSvg, retarget } from "@plotlab/engine";
import { createRegistry } from "@plotlab/steps";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { FromBatch } from "../src/batchProtocol.ts";
import { batchZipName, runBatch } from "../src/batchRun.ts";
import { BatchZip, ZIP_TOO_BIG } from "../src/batchZip.ts";
import { defaultRecipe } from "../src/defaults.ts";

const registry = createRegistry();

function picture(): RawImage {
  const width = 48;
  const height = 32;
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = Math.hypot(x - 24, y - 16) < 8 ? 0 : x / (width - 1);
  return { width, height, channels: 1, data };
}

const TEXT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M0 0L50 50"/><text x="1" y="1">hi</text></svg>';

const decode = async (f: { name: string }, warn: (m: string) => void): Promise<Source> => {
  if (f.name.endsWith(".svg")) {
    const { geometry, warnings } = parseSvg(TEXT_SVG);
    warnings.forEach(warn);
    return geometry;
  }
  if (f.name === "broken.png") throw new Error("bad bytes");
  return picture();
};

const fast = (): Recipe => ({ ...defaultRecipe(), steps: defaultRecipe().steps.map((s) => (s.step === "order" ? { ...s, enabled: false } : s)) });
const single = (): Recipe => ({ ...defaultRecipe(), steps: defaultRecipe().steps.map((s) => (s.step === "order" ? { ...s, params: { ...s.params, method: "single", polish: 0.5 } } : s)) });
const named = (...names: string[]) => names.map((name) => ({ name }));

async function run(names: string[], recipe: Recipe = fast(), format: ExportFormat = "svg", shown: string[] = names) {
  const posts: FromBatch[] = [];
  let t = 0;
  const r = await runBatch(named(...names), shown, recipe, format, { decode, post: (m) => posts.push(m), now: () => (t += 10), registry });
  const bytes = new Uint8Array(await r.zip.arrayBuffer());
  return { ...r, posts, bytes, entries: unzipSync(bytes) };
}

describe("runBatch", () => {
  it("names the zip after the format", () => expect(batchZipName("svg")).toBe("batch-svg.zip"));

  it("one zip: each image by name, recipe.json beside them", async () => {
    const r = await run(["b.png", "a.png"]);
    expect(Object.keys(r.entries).sort()).toEqual(["a.svg", "b.svg", "recipe.json"]);
    expect(r.done).toBe(2);
    expect(r.skipped).toBe(0);
  });

  it("a broken image is skipped, noted, and the rest still made", async () => {
    const r = await run(["a.png", "broken.png", "c.png"]);
    expect(Object.keys(r.entries).sort()).toEqual(["a.svg", "c.svg", "notes.txt", "recipe.json"]);
    expect(new TextDecoder().decode(r.entries["notes.txt"])).toBe("broken.png: skipped: couldn't read it (bad bytes)\n");
    expect(r.skipped).toBe(1);
    expect(r.posts).toContainEqual(expect.objectContaining({ type: "image-done", index: 1, skipped: "couldn't read it (bad bytes)" }));
  });

  it("same names get their own files", async () => {
    const r = await run(["photo.jpg", "photo.png"]);
    expect(Object.keys(r.entries)).toEqual(expect.arrayContaining(["photo.svg", "photo-2.svg"]));
  });

  it("plates go in a folder per image", async () => {
    const recipe = { ...fast(), paper: { widthMm: 60, heightMm: 40 }, target: retarget(fast().target, { kind: "print" }) };
    const r = await run(["a.png"], recipe, "plates");
    const images = Object.keys(r.entries).filter((p) => p !== "recipe.json" && p !== "notes.txt");
    expect(images.length).toBeGreaterThan(0);
    expect(images.every((p) => p.startsWith("a/"))).toBe(true);
  });

  it("messages come in order, with progress for a slow step", async () => {
    const r = await run(["a.png", "b.png"], single());
    const types = (i: number) => r.posts.filter((m) => "index" in m && m.index === i).map((m) => m.type);
    for (const i of [0, 1]) {
      const t = types(i);
      expect(t[0]).toBe("image-start");
      expect(t.at(-1)).toBe("image-done");
      expect(t.filter((x) => x === "progress").length).toBeGreaterThanOrEqual(1);
    }
    expect(r.posts.findIndex((m) => m.type === "image-done" && m.index === 0)).toBeLessThan(r.posts.findIndex((m) => m.type === "image-start" && m.index === 1));
    expect(r.posts.filter((m) => m.type === "image-done").every((m) => m.type === "image-done" && m.ms === 10)).toBe(true);
  });

  const notesOf = (r: Awaited<ReturnType<typeof run>>) => new TextDecoder().decode(r.entries["notes.txt"]).trimEnd().split("\n");

  it("no notes.txt when every image is made cleanly", async () => {
    const r = await run(["a.png"]);
    expect(r.hasNotes).toBe(false);
    expect(Object.keys(r.entries)).not.toContain("notes.txt");
  });

  it("what an SVG had to leave out is noted, before the entry note", async () => {
    const r = await run(["words.svg"]);
    const lines = notesOf(r);
    expect(r).toMatchObject({ done: 1, skipped: 0, hasNotes: true });
    expect(lines[0]).toMatch(/^words\.svg: Skipped 1 <text> element: /);
    expect(lines[1]).toContain("enters as lines");
  });

  it("a step's warning is noted with the step's title", async () => {
    const recipe = fast();
    const adjust = registry.get("adjust")!;
    recipe.steps = [{ id: "adj", step: "adjust", version: adjust.version, enabled: true, params: { ...defaultParams(adjust.params), smooth: 0.05 } }, ...recipe.steps];
    const r = await run(["a.png"], recipe);
    expect(notesOf(r)).toEqual([expect.stringMatching(/^a\.png: Adjust: Smooth \(0\.05 mm\) is too fine/)]);
    expect(r).toMatchObject({ skipped: 0, hasNotes: true });
  });

  it("the same line is noted once per image", async () => {
    const twice = async (f: { name: string }, warn: (m: string) => void) => (warn("odd"), warn("odd"), decode(f, warn));
    const r = await runBatch(named("a.png", "b.png"), ["a.png", "b.png"], fast(), "svg", { decode: twice, post: () => {}, now: () => 0, registry });
    const entries = unzipSync(new Uint8Array(await r.zip.arrayBuffer()));
    expect(new TextDecoder().decode(entries["notes.txt"])).toBe("a.png: odd\nb.png: odd\n");
  });

  it("notes use the names shown; files are still named after the picture", async () => {
    const r = await run(["broken.png", "a.png", "broken.png"], fast(), "svg", ["one/broken.png", "one/a.png", "two/broken.png"]);
    expect(notesOf(r).map((l) => l.split(":")[0])).toEqual(["one/broken.png", "two/broken.png"]);
    expect(Object.keys(r.entries)).toContain("a.svg");
  });

  it("a zip that would be too big stops the batch at once, not one image", async () => {
    const posts: FromBatch[] = [];
    const go = runBatch(named("a.png", "b.png"), ["a.png", "b.png"], fast(), "svg", { decode, post: (m) => posts.push(m), now: () => 0, registry, zipLimits: { bytes: 200 } });
    await expect(go).rejects.toThrow(ZIP_TOO_BIG);
    expect(posts.filter((m) => m.type === "image-done")).toEqual([]);
    expect(posts.filter((m) => m.type === "image-start")).toHaveLength(1);
  });

  it("same input, same zip bytes", async () => {
    const a = await run(["a.png", "b.png"]);
    const b = await run(["a.png", "b.png"]);
    expect(a.bytes).toEqual(b.bytes);
  });
});

describe("BatchZip limits", () => {
  const data = new Uint8Array(100);
  const sizeOf = () => {
    const z = new BatchZip();
    z.add("é.bin", data);
    z.add("b.bin", data);
    return z.finish().size;
  };

  it("counts every byte, directory included: the exact size fits, one byte less doesn't", () => {
    const size = sizeOf();
    const fits = new BatchZip({ bytes: size });
    fits.add("é.bin", data);
    fits.add("b.bin", data);
    expect(fits.finish().size).toBe(size);
    const over = new BatchZip({ bytes: size - 1 });
    over.add("é.bin", data);
    expect(() => over.add("b.bin", data)).toThrow("These files are too big for one .zip. Try fewer images at a time.");
  });

  it("too many files", () => {
    const z = new BatchZip({ entries: 1 });
    z.add("a", data);
    expect(() => z.add("b", data)).toThrow(ZIP_TOO_BIG);
  });
});
