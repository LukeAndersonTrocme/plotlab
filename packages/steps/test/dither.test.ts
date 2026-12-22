import { describe, expect, it } from "vitest";
import { hilbertD2xy, hilbertIndex } from "@plotlab/engine";
import { applyStep, defaultParams, type Image, type Ink, type Layers, type StepContext } from "@plotlab/engine";
import { dither } from "../src/index.ts";
import { bayerMatrix, blueNoiseTile, clusteredDotMatrix, ditherTone, hilbertWalk } from "../src/dither/index.ts";
import { OSTROMOUKHOV } from "../src/dither/ostromoukhov.ts";

const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 };
const ctx: StepContext = { paper: { widthMm: 100, heightMm: 100 }, target: { kind: "raster", dpi: 300 }, inks: [ink], inkFor: () => ink, passOrder: "light-to-dark" };
const methods = ["floyd-steinberg", "atkinson", "jarvis-judice-ninke", "stucki", "burkes", "sierra", "sierra-2", "sierra-lite", "ostromoukhov", "riemersma", "bayer", "clustered", "random", "blue-noise"] as const;

/** A grey image where `ink(x, y)` is the ink density (1 = black). 1 mm per pixel. */
function inkImage(w: number, h: number, inkAt: (x: number, y: number) => number): Image {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = 1 - inkAt(x, y);
  return { kind: "image", width: w, height: h, channels: 1, data, frame: { xMm: 3, yMm: 4, widthMm: w, heightMm: h } };
}

async function run(img: Image, params: Record<string, unknown> = {}): Promise<Float32Array> {
  const out = (await applyStep(dither, img, { params: { ...defaultParams(dither.params), dotMm: 1, ...params } }, ctx)) as Layers;
  const v = out.layers[0]!.values;
  if (v.kind !== "tone") throw new Error("expected a tone layer");
  return v.data;
}
const onFraction = (d: Float32Array, from = 0, to = d.length) => {
  let n = 0;
  for (let i = from; i < to; i++) n += d[i]!;
  return n / (to - from);
};

describe("dither", () => {
  for (const method of methods) {
    describe(method, () => {
      it("gives about half the pixels ink on a flat 50% grey", async () => {
        const d = await run(inkImage(64, 64, () => 0.5), { method });
        expect(onFraction(d)).toBeGreaterThan(0.47);
        expect(onFraction(d)).toBeLessThan(0.53);
      });
      it("gives only 0 or 1, all off on white and all on on black", async () => {
        const white = await run(inkImage(16, 16, () => 0), { method });
        const black = await run(inkImage(16, 16, () => 1), { method });
        expect([...white].every((v) => v === 0)).toBe(true);
        expect([...black].every((v) => v === 1)).toBe(true);
        const mid = await run(inkImage(16, 16, (x) => x / 15), { method });
        expect([...mid].every((v) => v === 0 || v === 1)).toBe(true);
      });
      it("puts more ink where the tone is darker, step by step along a gradient", async () => {
        // Eight vertical strips from light to dark; each strip's on-fraction must grow.
        const strips = 8, sw = 16, h = 64;
        const img = inkImage(strips * sw, h, (x) => (Math.floor(x / sw) + 0.5) / strips);
        const d = await run(img, { method });
        const fr: number[] = [];
        for (let s = 0; s < strips; s++) {
          let n = 0;
          for (let y = 0; y < h; y++) for (let x = s * sw; x < (s + 1) * sw; x++) n += d[y * img.width + x]!;
          fr.push(n / (sw * h));
        }
        for (let s = 1; s < strips; s++) expect(fr[s]!, `strip ${s}: ${fr.join(", ")}`).toBeGreaterThan(fr[s - 1]!);
      });
      it("keeps the input's size and frame, as one on/off tone layer", async () => {
        const img = inkImage(13, 7, (x) => x / 12);
        const out = (await applyStep(dither, img, { params: { ...defaultParams(dither.params), method } }, ctx)) as Layers;
        expect([out.width, out.height]).toEqual([13, 7]);
        expect(out.frame).toEqual(img.frame);
        expect(out.layers).toHaveLength(1);
        expect(out.layers[0]!.values.kind).toBe("tone");
        expect(out.layers[0]!.values.data).toHaveLength(13 * 7);
      });
      it("is deterministic", async () => {
        const img = inkImage(20, 20, (x, y) => (x + y) / 38);
        expect(await run(img, { method })).toEqual(await run(img, { method }));
      });
    });
  }

  it("builds the classic Bayer matrices", () => {
    expect(bayerMatrix(2)).toEqual([0, 2, 3, 1]);
    expect(bayerMatrix(4)).toEqual([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);
    expect([...bayerMatrix(8)].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  });

  it("Bayer 4×4 on 25% grey inks the four lowest cells of each tile", async () => {
    // Threshold at cell M is (M + 0.5) / 16, so 25% inks M = 0..3 only.
    const d = await run(inkImage(8, 4, () => 0.25), { method: "bayer", matrix: "4" });
    const row = (y: number) => [...d.slice(y * 8, y * 8 + 8)];
    expect(row(0)).toEqual([1, 0, 1, 0, 1, 0, 1, 0]);
    expect(row(1)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(row(2)).toEqual([1, 0, 1, 0, 1, 0, 1, 0]);
    expect(row(3)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("Bayer 4×4 on 50% grey inks the cells below 8", async () => {
    const d = await run(inkImage(4, 4, () => 0.5), { method: "bayer", matrix: "4" });
    expect([...d]).toEqual([1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1]);
  });

  it("Floyd–Steinberg on a tiny 40% grey matches the hand-worked result", async () => {
    // 3×2 at 0.4 ink. Worked by hand (ink when the running value ≥ 0.5):
    // (0,0) 0.4 → 0, err +0.4: b .575, d .525, e .425
    // (1,0) .575 → 1, err −.425: c .2140625, d .4453125, e .2921875, f .3734375
    // (2,0) .2140625 → 0: e .3323242, f .4403320
    // (0,1) .4453125 → 0: e .5271484 → 1, then f .2334595 → 0
    const d = await run(inkImage(3, 2, () => 0.4), { method: "floyd-steinberg", serpentine: false });
    expect([...d]).toEqual([0, 1, 0, 0, 1, 0]);
  });

  it("serpentine Floyd–Steinberg mirrors the kernel on right-to-left rows (hand-worked)", async () => {
    // Same 3×2 at 0.4 ink. Row 0 as above leaves d .4453125, e .3323242, f .4403320.
    // Row 1 runs right to left, so "ahead" is to the left:
    // (2,1) f .4403320 → 0, err +.4403320 → e += 7/16 → .5249694 → 1, err −.4750306
    // → d += 7/16 → .2374866 → 0. Without the mirror, f's error would fall off the
    // right edge and e would stay at .3323242 → 0, giving [0,1,0,0,0,0].
    const d = await run(inkImage(3, 2, () => 0.4), { method: "floyd-steinberg", serpentine: true });
    expect([...d]).toEqual([0, 1, 0, 0, 1, 0]);
  });

  it("serpentine scanning changes error diffusion but keeps the tone", async () => {
    const img = inkImage(48, 48, (x, y) => (x + y) / 94);
    const a = await run(img, { method: "floyd-steinberg", serpentine: false });
    const b = await run(img, { method: "floyd-steinberg", serpentine: true });
    expect(a).not.toEqual(b);
    expect(Math.abs(onFraction(a) - onFraction(b))).toBeLessThan(0.02);
  });

  it("dot size sets the physical size of a dither cell", async () => {
    // 1 mm per pixel and 4 mm dots: every 4×4 block is one value.
    const d = await run(inkImage(16, 16, (x) => x / 15), { method: "floyd-steinberg", dotMm: 4 });
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) expect(d[y * 16 + x]).toBe(d[Math.floor(y / 4) * 4 * 16 + Math.floor(x / 4) * 4]);
    expect(new Set(d).size).toBe(2);
  });

  it("invert puts ink on the light areas", async () => {
    const d = await run(inkImage(8, 8, () => 0), { method: "atkinson", invert: true });
    expect([...d].every((v) => v === 1)).toBe(true);
  });
});

describe("clustered dot and Bayer 16", () => {
  const perm = (m: number[], n: number) => expect([...m].sort((a, b) => a - b)).toEqual(Array.from({ length: n * n }, (_, i) => i));
  it("bayerMatrix(16) is a permutation of 0..255", () => perm(bayerMatrix(16), 16));
  it("clusteredDotMatrix(n) is a permutation for n = 2, 4, 8, 16", () => {
    for (const n of [2, 4, 8, 16]) perm(clusteredDotMatrix(n), n);
  });
  it("at 25% grey the inked cells of an 8 x 8 tile form two clumps on the torus", () => {
    const n = 8, m = clusteredDotMatrix(n);
    const inked = m.map((r) => r < (n * n) / 4);
    const seen = new Array<boolean>(n * n).fill(false);
    let clumps = 0;
    for (let s = 0; s < n * n; s++) {
      if (!inked[s] || seen[s]) continue;
      clumps++;
      const stack = [s];
      seen[s] = true;
      while (stack.length) {
        const i = stack.pop()!, x = i % n, y = (i - x) / n;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const j = ((y + dy + n) % n) * n + ((x + dx + n) % n);
          if (inked[j] && !seen[j]) (seen[j] = true), stack.push(j);
        }
      }
    }
    expect(clumps).toBe(2);
  });
  it("Bayer 16 gives about half ink at 50% grey", async () => {
    const d = await run(inkImage(64, 64, () => 0.5), { method: "bayer", matrix: "16" });
    expect(onFraction(d)).toBeGreaterThan(0.49);
    expect(onFraction(d)).toBeLessThan(0.51);
  });
  it("shows the pattern size for clustered, not the serpentine option", () => {
    const vis = (id: string, method: string) => {
      const p = (dither.params as Record<string, unknown>)[id] as { visibleWhen?: { param: string; equals: string[] } };
      return !p.visibleWhen || p.visibleWhen.equals.includes(method);
    };
    expect(vis("matrix", "clustered")).toBe(true);
    expect(vis("serpentine", "clustered")).toBe(false);
  });
});

describe("dither with randomness", () => {
  const img = inkImage(48, 48, (x, y) => (x + y) / 94);
  for (const method of ["random", "blue-noise"] as const) {
    it(`${method}: the same seed gives the same dots; a new seed gives others`, async () => {
      expect(await run(img, { method, seed: 7 })).toEqual(await run(img, { method, seed: 7 }));
      expect(await run(img, { method, seed: 7 })).not.toEqual(await run(img, { method, seed: 8 }));
    });
  }

  it("the seed is only shown for the random methods", () => {
    expect(dither.params.seed.visibleWhen).toEqual({ param: "method", equals: ["random", "blue-noise"] });
  });

  it("the seed doesn't change the other methods", async () => {
    for (const method of ["floyd-steinberg", "atkinson", "bayer"] as const) expect(await run(img, { method, seed: 7 })).toEqual(await run(img, { method, seed: 8 }));
  });

  it("the blue-noise tile ranks every cell once", () => {
    const t = blueNoiseTile(1);
    expect([...t].sort((a, b) => a - b)).toEqual(Array.from({ length: t.length }, (_, i) => i));
  });

  it("blue noise spreads its dots: far fewer touching pairs than random dots at 25% grey", async () => {
    // (At 50% blue noise makes fine mazes on purpose, so the light tones show the difference.)
    const grey = inkImage(64, 64, () => 0.25);
    const touching = (d: Float32Array) => {
      let n = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 63; x++) n += d[y * 64 + x]! * d[y * 64 + x + 1]! + d[x * 64 + y]! * d[(x + 1) * 64 + y]!;
      return n;
    };
    const blue = touching(await run(grey, { method: "blue-noise" }));
    const rand = touching(await run(grey, { method: "random" }));
    expect(blue).toBeLessThan(rand * 0.5);
  });
});

describe("Ostromoukhov table", () => {
  it("has a row for each of the 256 input levels", () => expect(OSTROMOUKHOV).toHaveLength(256));
  it("has rows whose three weights add up to the stored sum", () => {
    OSTROMOUKHOV.forEach(([r, dl, d, sum], i) => expect(r + dl + d, `row ${i}`).toBe(sum));
  });
  it("is symmetric: row i equals row 255 - i", () => {
    for (let i = 0; i < 256; i++) expect(OSTROMOUKHOV[i], `row ${i}`).toEqual(OSTROMOUKHOV[255 - i]);
  });
});

describe("Riemersma", () => {
  it("visits every cell exactly once", () => {
    const walk = hilbertWalk(13, 7);
    expect(walk).toHaveLength(13 * 7);
    expect(Array.from(walk).sort((a, b) => a - b)).toEqual(Array.from({ length: 13 * 7 }, (_, i) => i));
  });

  it("steps to a neighbouring cell each time on an 8x8 grid", () => {
    const walk = hilbertWalk(8, 8);
    for (let i = 1; i < walk.length; i++) {
      const a = walk[i - 1]!, b = walk[i]!;
      expect(Math.abs((a % 8) - (b % 8)) + Math.abs(Math.floor(a / 8) - Math.floor(b / 8))).toBe(1);
    }
  });

  it("matches the plain curve enumeration, skipping cells outside the grid", () => {
    for (const [w, h] of [[13, 7], [1, 9], [33, 2], [64, 64], [1, 1], [5, 100]] as const) {
      let k = 0;
      while (2 ** k < Math.max(w, h)) k++;
      const expected: number[] = [];
      for (let d = 0; d < 4 ** k; d++) {
        const [x, y] = hilbertD2xy(k, d);
        if (x < w && y < h) expected.push(y * w + x);
      }
      expect(Array.from(hilbertWalk(w, h))).toEqual(expected);
    }
  });

  it("hilbertD2xy inverts hilbertIndex for k = 3", () => {
    for (let d = 0; d < 64; d++) {
      const [x, y] = hilbertD2xy(3, d);
      expect(hilbertIndex(3, x, y)).toBe(d);
    }
  });

  it("pushes the original tone minus the output onto the queue", () => {
    // 2x2 at tone 0.75, walked (0,0) (0,1) (1,1) (1,0); weights newest-first 16, 13, 11 (round(16^(14/15)), round(16^(13/15))).
    // cell 1: v = 0.75 -> on, push 0.75 - 1 = -0.25.
    // cell 2: v = 0.75 + (-0.25 * 16) / 16 = 0.5 -> on, push -0.25 (pushing v - on would give -0.5).
    // cell 3: v = 0.75 + (-0.25 * 16 + -0.25 * 13) / 16 = 0.297 -> off, push 0.75.
    // cell 4: v = 0.75 + (0.75 * 16 - 0.25 * 13 - 0.25 * 11) / 16 = 1.125 -> on.
    // (With v - on pushed, cell 4 would be 0.47 -> off.) Output by index y*2+x: [1, 1, 1, 0].
    const out = ditherTone(new Float64Array(4).fill(0.75), 2, 2, "riemersma", 4, true);
    expect(Array.from(out)).toEqual([1, 1, 1, 0]);
  });
});
