import { describe, expect, it } from "vitest";
import { applyStep, defaultParams, featurePaths, type GeometryLayer, type Layers, type StepContext } from "@plotlab/engine";
import { outlines } from "../src/index.ts";

const ctx = { paper: { widthMm: 100, heightMm: 100 }, target: { kind: "plotter" }, inks: [], inkFor: () => undefined, passOrder: "light-to-dark" } as unknown as StepContext;
const N = 80;
/** Lines on an 80 mm square at `px` pixels per mm, from a tone by mm. */
async function draw(tone: (x: number, y: number) => number, params: Record<string, unknown> = {}, px = 1) {
  const n = N * px, data = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[y * n + x] = tone((x + 0.5) / px, (y + 0.5) / px);
  const layers: Layers = { kind: "layers", width: n, height: n, frame: { xMm: 0, yMm: 0, widthMm: N, heightMm: N }, layers: [{ id: "l", name: "l", values: { kind: "tone", data } }] };
  const out = (await applyStep(outlines, layers as never, { params: { ...defaultParams(outlines.params), ...params } }, ctx)) as unknown as { layers: GeometryLayer[] };
  return out.layers[0]!.features.features.map((f) => featurePaths(f)[0]!);
}
const disc = (dark: number, light = 0) => (x: number, y: number) => (Math.hypot(x - 40, y - 40) < 20 ? dark : light);

describe("Outlines", () => {
  it("draws one closed line around a disc, on its edge", async () => {
    for (const px of [1, 3]) {
      const paths = await draw(disc(1), {}, px);
      expect(paths).toHaveLength(1);
      expect(paths[0]![0]).toEqual(paths[0]!.at(-1));
      for (const [x, y] of paths[0]!) expect(Math.abs(Math.hypot(x - 40, y - 40) - 20)).toBeLessThan(1.1);
    }
  });

  it("nothing on a flat or gently shaded picture, and the picture's border is no edge", async () => {
    expect(await draw(() => 1)).toEqual([]);
    expect(await draw((x) => x / N)).toEqual([]);
  });

  it("Minimum contrast is the difference between the two sides, whatever the detail size", async () => {
    for (const detail of [1.5, 4]) {
      expect(await draw(disc(0.5, 0.2), { contrast: 20, detail })).toHaveLength(1);
      expect(await draw(disc(0.5, 0.2), { contrast: 40, detail })).toEqual([]);
    }
  });

  it("Ignore detail under smooths fine texture away", async () => {
    const stripes = (x: number) => (Math.floor(x / 4) % 2 ? 1 : 0);
    expect((await draw(stripes, { detail: 0.5 })).length).toBeGreaterThan(10);
    expect(await draw((x, y) => (x > 15 && x < 65 && y > 15 && y < 65 ? stripes(x) : 0.5), { detail: 8, contrast: 40 })).toEqual([]);
  });
});
