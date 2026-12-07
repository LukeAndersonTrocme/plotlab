import { describe, expect, it } from "vitest";
import { voronoiCells } from "../src/cellmap/voronoi.ts";
import type { Frame } from "../src/types.ts";

const F: Frame = { xMm: 2, yMm: 3, widthMm: 40, heightMm: 30 };

describe("voronoiCells", () => {
  it("count is gx·gy and cells tile the frame", () => {
    const m = voronoiCells(F, 1.5, { relax: 5, seed: 1 });
    expect(m.polygons.length).toBe(Math.round(40 / 1.5) * Math.round(30 / 1.5));
    expect(m.areas.reduce((a, b) => a + b, 0)).toBeCloseTo(1200, 6);
  });
  it("same seed, same cells; another seed, other cells", () => {
    expect(voronoiCells(F, 2, { relax: 3, seed: 7 }).polygons).toEqual(voronoiCells(F, 2, { relax: 3, seed: 7 }).polygons);
    expect(voronoiCells(F, 2, { relax: 3, seed: 8 }).polygons).not.toEqual(voronoiCells(F, 2, { relax: 3, seed: 7 }).polygons);
  });
  it("relaxation evens out cell areas", () => {
    const cv = (a: Float64Array) => {
      const m = a.reduce((s, x) => s + x, 0) / a.length;
      return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length) / m;
    };
    const raw = cv(voronoiCells(F, 1, { relax: 0, seed: 1 }).areas);
    const relaxed = cv(voronoiCells(F, 1, { relax: 10, seed: 1 }).areas);
    expect(relaxed).toBeLessThan(raw);
    expect(relaxed).toBeLessThan(0.15);
  });
  it("interior cells have about six edge neighbours", () => {
    const m = voronoiCells(F, 1.5, { relax: 10, seed: 1 });
    const counts: number[] = [];
    m.centroids.forEach(([cx, cy], i) => {
      if (cx < F.xMm + 3 || cx > F.xMm + F.widthMm - 3 || cy < F.yMm + 3 || cy > F.yMm + F.heightMm - 3) return;
      counts.push(m.neighbours[i]!.filter((n) => !n.vertexOnly).length);
    });
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    expect(counts.length).toBeGreaterThan(50);
    expect(mean).toBeGreaterThan(5.5);
    expect(mean).toBeLessThan(6.5);
  });
  it("one cell when the frame is smaller than a cell", () => {
    expect(voronoiCells({ xMm: 0, yMm: 0, widthMm: 0.5, heightMm: 0.5 }, 5, { relax: 2, seed: 1 }).polygons.length).toBe(1);
  });
});
