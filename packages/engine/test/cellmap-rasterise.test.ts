import { describe, expect, it } from "vitest";
import { hexGrid, squareGrid, triangleGrid } from "../src/cellmap/grids.ts";
import { ownerRaster, sampleCells } from "../src/cellmap/rasterise.ts";
import { voronoiCells } from "../src/cellmap/voronoi.ts";
import type { Grid } from "../src/step.ts";

const grid = (w: number, h: number, frame = { xMm: 0, yMm: 0, widthMm: w, heightMm: h }): Grid => ({
  width: w,
  height: h,
  frame,
});

describe("sampleCells", () => {
  it("flat tone samples flat, every family", () => {
    const f = { xMm: 0, yMm: 0, widthMm: 30, heightMm: 30 };
    const data = new Float32Array(900).fill(0.3);
    const maps = [
      squareGrid(f, 2.3),
      hexGrid(f, 2.3),
      triangleGrid(f, 2.3),
      voronoiCells(f, 2.3, { relax: 2, seed: 1 }),
    ];
    for (const m of maps) {
      const s = sampleCells(m, Float32Array.from(data), 1, grid(30, 30));
      expect(s.length).toBe(m.polygons.length);
      for (const v of s) expect(Math.abs(v - Math.fround(0.3))).toBeLessThan(1e-9);
    }
  });

  it("a cell straddling a hard edge gets the covered share", () => {
    const data = Float32Array.from({ length: 4 * 2 }, (_, p) => (p % 4 < 1 ? 1 : 0));
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 4, heightMm: 2 }, 2);
    expect([...sampleCells(m, data, 1, grid(4, 2))]).toEqual([0.5, 0]);
  });

  it("a cell smaller than a pixel takes that pixel's value", () => {
    const data = Float64Array.from([0.2, 0.8]);
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 2, heightMm: 1 }, 0.25);
    const s = sampleCells(m, data, 1, grid(2, 1));
    m.centroids.forEach((c, i) => expect(s[i]).toBeCloseTo(c[0] < 1 ? 0.2 : 0.8, 12));
  });

  it("averages each channel separately", () => {
    const data = Float64Array.from([0, 1, 0.5, 0.2, 0.4, 0.6, 1, 0, 0.5, 0.8, 0.2, 0.1]);
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 2, heightMm: 2 }, 2);
    const s = sampleCells(m, data, 3, grid(2, 2));
    expect(s.length).toBe(3);
    const mean = (c: number) => (data[c]! + data[3 + c]! + data[6 + c]! + data[9 + c]!) / 4;
    for (let c = 0; c < 3; c++) expect(s[c]).toBeCloseTo(mean(c), 12);
  });

  it("square cells on pixels reproduce the input exactly", () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const data = Float64Array.from({ length: 24 }, rnd);
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 6, heightMm: 4 }, 1);
    expect(sampleCells(m, data, 1, grid(6, 4))).toEqual(data);
  });

  it("same cells at two resolutions", () => {
    const frame = { xMm: 1.2, yMm: 0.7, widthMm: 40, heightMm: 30 };
    const m = hexGrid(frame, 1.7);
    const render = (w: number, h: number) => {
      const d = new Float64Array(w * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) d[y * w + x] = 0.2 + 0.4 * ((x + 0.5) / w) + 0.3 * ((y + 0.5) / h);
      return sampleCells(m, d, 1, grid(w, h, frame));
    };
    const a = render(40, 30);
    const b = render(160, 120);
    expect(a.length).toBe(m.polygons.length);
    for (let i = 0; i < a.length; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(0.02);
  });
});

describe("ownerRaster", () => {
  it("on aligned 1 mm squares is the identity", () => {
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 6, heightMm: 4 }, 1);
    expect([...ownerRaster(m, grid(6, 4))]).toEqual([...Array(24).keys()]);
  });

  it("is -1 outside every cell", () => {
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 2, heightMm: 2 }, 1);
    const r = ownerRaster(m, grid(4, 2, { xMm: 0, yMm: 0, widthMm: 4, heightMm: 2 }));
    expect([...r]).toEqual([0, 1, -1, -1, 2, 3, -1, -1]);
  });
});
