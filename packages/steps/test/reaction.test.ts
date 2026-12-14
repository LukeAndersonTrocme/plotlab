import { describe, expect, it } from "vitest";
import { applyStep, checkChain, defaultParams, type Image, type Ink, type StepContext, type StepWarning } from "@plotlab/engine";
import { createRegistry, presetSteps, reaction } from "../src/index.ts";
import { CELL_BUDGET, cellBudget, grayScott, simGrid } from "../src/reaction/index.ts";
import { pickKernel } from "../src/reaction/kernels.ts";
import { grayScottStrips, stripMain, type StripWorker } from "../src/reaction/strips.ts";
import { generate as generateWasm } from "../scripts/gen-wasm.ts";
import { readFileSync } from "node:fs";

const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 };
const ctx: StepContext = { paper: { widthMm: 100, heightMm: 100 }, target: { kind: "plotter" }, inks: [ink], inkFor: () => ink, passOrder: "light-to-dark" };

/** A grey image of w × h pixels covering w·mmPerPx × h·mmPerPx on the paper. */
function gray(w: number, h: number, mmPerPx: number, f: (x: number, y: number) => number): Image {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = f(x, y);
  return { kind: "image", width: w, height: h, channels: 1, data, frame: { xMm: 5, yMm: 7, widthMm: w * mmPerPx, heightMm: h * mmPerPx } };
}

const run = async (img: Image, params: Record<string, unknown> = {}, c: StepContext = ctx) =>
  (await applyStep(reaction, img, { params: { ...defaultParams(reaction.params), ...params } }, c)) as Image;

const stats = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0, s2 = 0;
  for (let i = from; i < to; i++) (s += a[i]!), (s2 += a[i]! * a[i]!);
  const n = to - from, mean = s / n;
  return { mean, variance: s2 / n - mean * mean };
};

// Small and quick: 40 × 40 mm at 0.5 mm per pixel, coarse features, few iterations.
const quick = { scale: 4, iterations: 1500 };

describe("reaction (Gray–Scott)", () => {
  it("is experimental, on-demand and seeded", () => {
    expect(reaction.experimental).toBe(true);
    expect(reaction.cost).toBe("on-demand");
    expect(reaction.input).toBe("image");
    expect(reaction.output).toBe("image");
    expect(reaction.params.seed.seed).toBe(true);
  });

  it("keeps the dimensions and frame, makes one grey channel in 0..1", async () => {
    const img = gray(80, 60, 0.5, (x) => x / 79);
    const out = await run(img, quick);
    expect(out.kind).toBe("image");
    expect([out.width, out.height, out.channels]).toEqual([80, 60, 1]);
    expect(out.frame).toEqual(img.frame);
    expect(out.data.length).toBe(80 * 60);
    for (const v of out.data) expect(v >= 0 && v <= 1 && !Number.isNaN(v)).toBe(true);
  });

  it("the same seed gives identical output; another seed gives a different one", async () => {
    const img = gray(60, 60, 0.5, () => 0.5);
    const a = await run(img, { ...quick, seed: 3 });
    const b = await run(img, { ...quick, seed: 3 });
    const c = await run(img, { ...quick, seed: 4 });
    expect([...a.data]).toEqual([...b.data]);
    expect([...a.data]).not.toEqual([...c.data]);
  });

  it("with uniform tone a pattern forms and holds instead of fading to flat", async () => {
    const img = gray(80, 80, 0.5, () => 0.5);
    const early = stats((await run(img, { ...quick, iterations: 2000 })).data);
    const late = stats((await run(img, { ...quick, iterations: 4000 })).data);
    expect(early.variance).toBeGreaterThan(0.02);
    expect(late.variance).toBeGreaterThan(0.02);
    expect(late.variance).toBeGreaterThan(early.variance * 0.5);
  });

  it("tone sets the pattern: a light half and a dark half come out measurably different", async () => {
    const w = 80, h = 80;
    const img = gray(w, h, 0.5, (x) => (x < w / 2 ? 0.95 : 0.05));
    const out = await run(img, { ...quick, iterations: 3000 });
    // Mean grey of each half, keeping clear of the seam.
    let light = 0, dark = 0, nl = 0, nd = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = out.data[y * w + x]!;
        if (x < w / 2 - 8) (light += v), nl++;
        else if (x >= w / 2 + 8) (dark += v), nd++;
      }
    // Light source → sparse ink (light output); dark source → dense ink.
    expect(light / nl - dark / nd).toBeGreaterThan(0.1);
  });

  it("feature size is in mm, so a proxy at lower resolution shows the same pattern scale", async () => {
    const fine = await run(gray(80, 80, 0.5, () => 0.5), quick);
    const coarse = await run(gray(40, 40, 1, () => 0.5), quick);
    // Sample the fine result at the coarse pixel centres: close to the coarse result.
    let diff = 0;
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) diff += Math.abs(coarse.data[y * 40 + x]! - (fine.data[(2 * y) * 80 + 2 * x]! + fine.data[(2 * y + 1) * 80 + 2 * x + 1]!) / 2);
    expect(diff / 1600).toBeLessThan(0.15);
  });

  it("the cell budget depends on the output: pen lines get less than pixels", () => {
    expect(cellBudget({ kind: "plotter" })).toBe(CELL_BUDGET.lines);
    expect(cellBudget({ kind: "vector" })).toBe(CELL_BUDGET.lines);
    expect(cellBudget({ kind: "raster", dpi: 300 })).toBe(CELL_BUDGET.pixels);
    expect(cellBudget({ kind: "print", dpi: 600, mode: "bitmap", halftone: null } as never)).toBe(CELL_BUDGET.pixels);
    // A4 landscape inside 15 mm margins: 2 mm fits a plotter's budget, 1 mm only a print's.
    const a4 = { xMm: 0, yMm: 0, widthMm: 267, heightMm: 180 };
    const cells = (g: { width: number; height: number }) => g.width * g.height;
    expect(cells(simGrid(a4, 2, CELL_BUDGET.lines))).toBe(1335 * 900);
    expect(cells(simGrid(a4, 1, CELL_BUDGET.lines))).toBeLessThan(2670 * 1800);
    expect(cells(simGrid(a4, 1, CELL_BUDGET.pixels))).toBe(2670 * 1800);
  });

  it("never goes over the budget: the largest paper at the smallest features stays within it", () => {
    const { scale } = reaction.params;
    for (const budget of [CELL_BUDGET.lines, CELL_BUDGET.pixels])
      for (const [wMm, hMm] of [[1000, 1000], [297, 420], [180, 180], [5000, 20]] as const) {
        const g = simGrid({ xMm: 0, yMm: 0, widthMm: wMm, heightMm: hMm }, scale.min, budget);
        expect(g.width * g.height, `${wMm}×${hMm}`).toBeLessThanOrEqual(budget);
      }
    // Below the cap the feature size is honoured: 10 cells per feature.
    expect(simGrid({ xMm: 0, yMm: 0, widthMm: 100, heightMm: 50 }, 4, CELL_BUDGET.lines)).toEqual({ width: 250, height: 125 });
  });

  it("the Feature size slider reaches below 2 mm and gives 2–4 mm a bigger share", () => {
    const { scale } = reaction.params;
    expect(scale.min).toBeLessThan(2);
    expect(scale.focus).toMatchObject({ from: 2, to: 4 });
    expect(scale.focus!.share).toBeGreaterThan(Math.log(2) / Math.log(scale.max / 2));
  });

  it("reports progress up to 1", async () => {
    const seen: number[] = [];
    await run(gray(40, 40, 0.5, () => 0.5), { ...quick, iterations: 500 }, { ...ctx, progress: (f) => seen.push(f) });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.at(-1)).toBe(1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
  });

  it("the Turing preset chains cleanly from an image to a plot", () => {
    const steps = presetSteps("turing");
    expect(steps[0]!.step).toBe("reaction");
    expect(checkChain("image", steps, createRegistry())).toEqual([]);
    expect(createRegistry().get(steps.at(-1)!.step)!.output).toBe("plot");
  });

  it("warns when the paper is too big for the feature size, so features come out larger", async () => {
    // 400 × 400 mm at 2 mm features would need 4 million cells; a plotter gets 1.5 million.
    const img = gray(800, 800, 0.5, () => 0.5);
    const warnings: StepWarning[] = [];
    await applyStep(reaction, img, { params: { ...defaultParams(reaction.params), scale: 2, iterations: 10 } }, ctx, warnings);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toMatch(/about 3\.3 mm/);
    expect(warnings[0]!.message).toMatch(/Feature size/);
    expect(warnings[0]!.message).toMatch(/Digital image and Print prep/);
  });

  it("a print target gets the bigger budget, so the same page doesn't warn", async () => {
    const warnings: StepWarning[] = [];
    const print: StepContext = { ...ctx, target: { kind: "raster", dpi: 300 } };
    await applyStep(reaction, gray(800, 800, 0.5, () => 0.5), { params: { ...defaultParams(reaction.params), scale: 2, iterations: 10 } }, print, warnings);
    expect(warnings).toEqual([]);
  });

  it("warns when features are too small for the working detail to show", async () => {
    // 1 mm features on 0.5 mm pixels: two pixels per feature, which blurs.
    const warnings: StepWarning[] = [];
    await applyStep(reaction, gray(40, 40, 0.5, () => 0.5), { params: { ...defaultParams(reaction.params), scale: 1, iterations: 10 } }, ctx, warnings);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toMatch(/Working detail/);
    expect(warnings[0]!.message).toMatch(/2 mm/);
  });

  it("does not warn when the grid fits", async () => {
    const warnings: StepWarning[] = [];
    await applyStep(reaction, gray(40, 40, 1, () => 0.5), { params: { ...defaultParams(reaction.params), scale: 4, iterations: 100 } }, ctx, warnings);
    expect(warnings).toEqual([]);
  });
});

describe("Gray–Scott kernels", () => {
  // Odd width, so the two-cells-at-a-time WASM kernel has a lone cell at the end of each row.
  const w = 37, h = 29;
  const light = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) light[y * w + x] = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 3) * Math.cos((y / h) * Math.PI * 2);
  const run = (kernel: "plain" | "slide" | "wasm") =>
    new Uint32Array(grayScott({ light, width: w, height: h, lightPattern: "spots", darkPattern: "holes", iterations: 1500, seed: 7, kernel }).buffer);

  it("WASM SIMD, the sliding-window JS and the plain kernel agree bit for bit", () => {
    const plain = run("plain");
    expect(run("slide")).toEqual(plain);
    expect(run("wasm")).toEqual(plain);
  });

  it("the committed WASM kernel matches its generator", async () => {
    const { wat, ts } = await generateWasm();
    expect(readFileSync(new URL("../src/reaction/kernel-wasm.generated.ts", import.meta.url), "utf8"), "run pnpm --filter @plotlab/steps gen:wasm").toBe(ts);
    expect(readFileSync(new URL("../src/reaction/gray-scott.wat", import.meta.url), "utf8"), "run pnpm --filter @plotlab/steps gen:wasm").toBe(wat);
  });

  it("picks WASM only where it exists and is faster, else the sliding-window JS", () => {
    expect(pickKernel({ wasm: undefined })).toBe("slide");
    // A clock that makes every WASM trial look slow.
    let t = 0, inWasm = false;
    const clock = () => (t += inWasm ? 100 : 1);
    expect(pickKernel({ wasm: WebAssembly, now: clock, onTrial: (k) => { inWasm = k === "wasm"; } })).toBe("slide");
    expect(pickKernel({ wasm: WebAssembly })).toMatch(/^(wasm|slide)$/);
  });
});

describe("Gray–Scott over several workers (halo exchange)", () => {
  // Strips in this thread, talking over real MessageChannels: the same messages as workers.
  const live = new Set<StripWorker>();
  const inProcess = (): StripWorker => {
    const ch = new MessageChannel();
    stripMain(ch.port2 as never);
    const wk: StripWorker = { port: ch.port1 as never, terminate: () => { ch.port1.close(); ch.port2.close(); live.delete(wk); } };
    live.add(wk);
    return wk;
  };
  // 67 rows split 1–4 ways; 301 steps, so the last block of 8 is a short one.
  const w = 41, h = 67;
  const light = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) light[y * w + x] = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 3) * Math.cos((y / h) * Math.PI * 2);
  const opts = { light, width: w, height: h, lightPattern: "spots", darkPattern: "mazes", iterations: 301, seed: 3 } as const;

  it("gives the same pattern on 1, 2, 3 and 4 workers as on one thread, bit for bit", async () => {
    const one = new Uint32Array(grayScott({ ...opts, kernel: "plain" }).buffer);
    for (const n of [1, 2, 3, 4]) {
      for (const kernel of ["slide", "wasm"] as const) {
        const got = await grayScottStrips({ ...opts, kernel }, { strips: n, spawn: inProcess });
        expect(new Uint32Array(got.buffer), `${n} workers, ${kernel}`).toEqual(one);
      }
    }
    expect(live.size, "every worker is stopped afterwards").toBe(0);
  });

  it("reports progress from the first strip, rising to 1", async () => {
    const seen: number[] = [];
    await grayScottStrips({ ...opts, kernel: "slide", progress: (f) => seen.push(f) }, { strips: 3, spawn: inProcess });
    expect(seen.length).toBeGreaterThan(5);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(seen[seen.length - 1]).toBe(1);
  });
});
