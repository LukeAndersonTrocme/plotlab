import { describe, expect, it } from "vitest";
import { createRng, diffuse, monoQuantise, offsetKernel, scanOrder, squareGrid, type Frame } from "@plotlab/engine";
import { ditherTone } from "../src/dither/index.ts";

const frameAt0 = (w: number, h: number): Frame => ({ xMm: 0, yMm: 0, widthMm: w, heightMm: h });

describe("diffuse on square cells = ditherTone", () => {
  for (const [w, h] of [[1, 1], [7, 5], [64, 48]] as const)
    for (const method of ["floyd-steinberg", "atkinson"] as const)
      for (const serpentine of [true, false])
        it(`${method} ${w}×${h} serpentine=${serpentine}`, () => {
          const rng = createRng(w * 1000 + h), t = Float64Array.from({ length: w * h }, () => rng());
          const m = squareGrid(frameAt0(w, h), 1);
          const got = diffuse(m, t, 1, scanOrder(m, { angleDeg: 0, bandMm: 1, serpentine }), offsetKernel(m, method), monoQuantise);
          expect([...got]).toEqual([...ditherTone(t, w, h, method, 4, serpentine)]);
        });

  it("does not mutate its input", () => {
    const t = Float64Array.from([0.3, 0.6, 0.4, 0.9]), copy = Float64Array.from(t);
    const m = squareGrid(frameAt0(2, 2), 1);
    diffuse(m, t, 1, scanOrder(m, { angleDeg: 0, bandMm: 1, serpentine: false }), offsetKernel(m, "floyd-steinberg"), monoQuantise);
    expect(t).toEqual(copy);
  });
});
