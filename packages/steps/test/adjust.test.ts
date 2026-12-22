import { describe, expect, it } from "vitest";
import { applyStep, createRng, defaultParams, type Image, type Ink, type StepContext } from "@plotlab/engine";
import { adjust } from "../src/index.ts";

const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 };
const ctx: StepContext = { paper: { widthMm: 100, heightMm: 100 }, target: { kind: "plotter" }, inks: [ink], inkFor: () => ink, passOrder: "light-to-dark" };

/** w × h pixels at mmPerPx; `f` gives each channel's value. */
function picture(w: number, h: number, channels: 1 | 3 | 4, f: (x: number, y: number, c: number) => number, mmPerPx = 0.25): Image {
  const data = new Float32Array(w * h * channels);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < channels; c++) data[(y * w + x) * channels + c] = f(x, y, c);
  return { kind: "image", width: w, height: h, channels, data, frame: { xMm: 5, yMm: 7, widthMm: w * mmPerPx, heightMm: h * mmPerPx } };
}

const run = async (img: Image, params: Record<string, unknown> = {}, c: StepContext = ctx) =>
  (await applyStep(adjust, img, { params: { ...defaultParams(adjust.params), ...params } }, c)) as Image;

const warningsOf = async (img: Image, params: Record<string, unknown>) => {
  const out: string[] = [];
  await run(img, params, { ...ctx, warn: (m) => out.push(m) });
  return out;
};

const std = (a: Float32Array) => {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};

const everything = { brightness: 20, contrast: 30, gamma: 1.5, localContrast: 50, sharpen: 100, sharpenRadius: 0.5, smooth: 0.5 };

describe("adjust", () => {
  it("is an on-demand picture-to-picture step; only Brightness and Contrast up front", () => {
    expect([adjust.input, adjust.output, adjust.cost]).toEqual(["image", "image", "on-demand"]);
    const advanced = Object.entries(adjust.params).filter(([, d]) => "advanced" in d && d.advanced).map(([k]) => k);
    expect(advanced).toEqual(["gamma", "localContrast", "sharpen", "sharpenRadius", "smooth"]);
    expect(Object.keys(adjust.params).slice(0, 2)).toEqual(["brightness", "contrast"]);
  });

  for (const channels of [1, 3, 4] as const) {
    it(`does nothing at its defaults, byte for byte (${channels} channel${channels > 1 ? "s" : ""})`, async () => {
      const rng = createRng(1);
      const img = picture(30, 20, channels, () => rng());
      const before = Float32Array.from(img.data);
      const out = await run(img);
      expect(out.data).toEqual(before);
      expect([out.width, out.height, out.channels, out.frame]).toEqual([img.width, img.height, channels, img.frame]);
    });

    it(`never writes into its input (${channels} channel${channels > 1 ? "s" : ""})`, async () => {
      const rng = createRng(2);
      const img = picture(30, 20, channels, () => rng());
      const before = Float32Array.from(img.data);
      const out = await run(img, everything);
      expect(img.data).toEqual(before);
      expect(out.data).not.toEqual(before);
    });
  }

  it("leaves alpha untouched with every setting on, and colours in 0..1", async () => {
    const rng = createRng(3);
    const img = picture(40, 40, 4, () => rng());
    const out = await run(img, everything);
    for (let i = 0; i < out.data.length; i++) {
      if (i % 4 === 3) expect(out.data[i]).toBe(img.data[i]);
      else expect(out.data[i]! >= 0 && out.data[i]! <= 1).toBe(true);
    }
  });

  it("keeps greys grey with every setting on", async () => {
    const rng = createRng(4);
    const grey = Float32Array.from({ length: 1600 }, () => rng());
    const { data } = await run(picture(40, 40, 3, (x, y) => grey[y * 40 + x]!), everything);
    for (let i = 0; i < data.length; i += 3) {
      expect(Math.abs(data[i]! - data[i + 1]!)).toBeLessThan(1e-6);
      expect(Math.abs(data[i]! - data[i + 2]!)).toBeLessThan(1e-6);
    }
  });

  it("brightness applies equally to every channel", async () => {
    const { data } = await run(picture(4, 4, 3, (_x, _y, c) => [0.2, 0.4, 0.6][c]!), { brightness: 10 });
    for (let i = 0; i < data.length; i++) expect(data[i]!).toBeCloseTo([0.3, 0.5, 0.7][i % 3]!, 6);
  });

  it("local contrast keeps colour ratios", async () => {
    const img = picture(60, 60, 3, (x, y, c) => [1, 0.6, 0.3][c]! * (((x >> 2) + (y >> 2)) % 2 ? 0.6 : 0.4));
    const { data } = await run(img, { localContrast: 80 });
    expect(data).not.toEqual(img.data);
    let checked = 0;
    for (let i = 0; i < data.length; i += 3) {
      if (data[i]! >= 1) continue;
      checked++;
      expect(Math.abs(data[i + 1]! / data[i]! - 0.6)).toBeLessThan(0.01);
      expect(Math.abs(data[i + 2]! / data[i]! - 0.3)).toBeLessThan(0.01);
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("sharpen makes a soft edge steeper", async () => {
    const img = picture(40, 10, 1, (x) => 0.2 + 0.6 * Math.min(1, Math.max(0, (x - 16) / 8)));
    const out = await run(img, { sharpen: 100 });
    const rise = (d: Float32Array) => d[5 * 40 + 23]! - d[5 * 40 + 17]!;
    expect(rise(out.data)).toBeGreaterThan(rise(img.data) + 0.01);
  });

  it("smooth takes away grain", async () => {
    const rng = createRng(5);
    const img = picture(60, 60, 1, () => 0.5 + (rng() - 0.5) * 0.06);
    expect(std((await run(img, { smooth: 1 })).data)).toBeLessThan(std(img.data) / 2);
  });

  it("a coarse preview agrees with the full picture", async () => {
    const mm = (x: number, y: number) => 0.5 + 0.25 * Math.sin(x / 3) * Math.cos(y / 4) + (x > 20 ? 0.15 : -0.15);
    const fineImg = picture(160, 160, 3, (x, y, c) => mm((x + 0.5) * 0.25, (y + 0.5) * 0.25) * [1, 0.8, 0.6][c]!, 0.25);
    const half = (d: Float32Array) => {
      const out = new Float32Array(80 * 80 * 3);
      for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) for (let c = 0; c < 3; c++) out[((y >> 1) * 80 + (x >> 1)) * 3 + c]! += d[(y * 160 + x) * 3 + c]! / 4;
      return out;
    };
    const small = half(fineImg.data);
    const coarseImg = picture(80, 80, 3, (x, y, c) => small[(y * 80 + x) * 3 + c]!, 0.5);
    const fine = half((await run(fineImg, everything)).data), coarse = (await run(coarseImg, everything)).data;
    let diff = 0;
    for (let i = 0; i < fine.length; i++) diff += Math.abs(fine[i]! - coarse[i]!);
    expect(diff / fine.length).toBeLessThan(0.02);
  });

  describe("sizes finer than the working detail", () => {
    const img = picture(20, 20, 1, (x) => x / 20);

    it("Sharpen says it does nothing and what radius would work", async () => {
      const w = await warningsOf(img, { sharpen: 100, sharpenRadius: 0.1 });
      expect(w).toHaveLength(1);
      expect(w[0]).toContain("Sharpen does nothing");
      expect(w[0]).toContain("0.22 mm");
    });

    it("Smooth says it does nothing", async () => {
      const w = await warningsOf(img, { smooth: 0.1 });
      expect(w).toHaveLength(1);
      expect(w[0]).toContain("Smooth does nothing");
    });

    it("no warning while Sharpen is off, or when the sizes work", async () => {
      expect(await warningsOf(img, { sharpen: 0, sharpenRadius: 0.1 })).toEqual([]);
      expect(await warningsOf(img, everything)).toEqual([]);
    });
  });
});
