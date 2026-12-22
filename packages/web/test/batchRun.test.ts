import type { ExportFormat, RawImage, Recipe, Source } from "@plotlab/engine";
import { retarget } from "@plotlab/engine";
import { createRegistry } from "@plotlab/steps";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { FromBatch } from "../src/batchProtocol.ts";
import { batchZipName, runBatch } from "../src/batchRun.ts";
import { defaultRecipe } from "../src/defaults.ts";

const registry = createRegistry();

function picture(): RawImage {
  const width = 48;
  const height = 32;
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = Math.hypot(x - 24, y - 16) < 8 ? 0 : x / (width - 1);
  return { width, height, channels: 1, data };
}

const decode = async (f: { name: string }): Promise<Source> => {
  if (f.name === "broken.png") throw new Error("bad bytes");
  return picture();
};

const fast = (): Recipe => ({ ...defaultRecipe(), steps: defaultRecipe().steps.map((s) => (s.step === "order" ? { ...s, enabled: false } : s)) });
const single = (): Recipe => ({ ...defaultRecipe(), steps: defaultRecipe().steps.map((s) => (s.step === "order" ? { ...s, params: { ...s.params, method: "single", polish: 0.5 } } : s)) });
const named = (...names: string[]) => names.map((name) => ({ name }));

async function run(names: string[], recipe: Recipe = fast(), format: ExportFormat = "svg") {
  const posts: FromBatch[] = [];
  let t = 0;
  const r = await runBatch(named(...names), recipe, format, { decode, post: (m) => posts.push(m), now: () => (t += 10), registry });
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

  it("same input, same zip bytes", async () => {
    const a = await run(["a.png", "b.png"]);
    const b = await run(["a.png", "b.png"]);
    expect(a.bytes).toEqual(b.bytes);
  });
});
