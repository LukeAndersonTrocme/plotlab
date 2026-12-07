import { describe, expect, it } from "vitest";
import type { Frame } from "../src/index.ts";
import { scanOrder, squareGrid } from "../src/cellmap/index.ts";

const frameAt0 = (w: number, h: number): Frame => ({ xMm: 0, yMm: 0, widthMm: w, heightMm: h });

describe("squareGrid", () => {
  it("1 mm cells on a w×h frame at the origin are numbered like pixels", () => {
    const m = squareGrid(frameAt0(7, 5), 1);
    expect(m.polygons.length).toBe(35);
    expect(m.grid!.cellAt[3 * 7 + 4]).toBe(3 * 7 + 4);
    expect(m.centroids[3 * 7 + 4]).toEqual([4.5, 3.5]);
  });
  it("is anchored at the paper origin and clips edge cells", () => {
    const m = squareGrid({ xMm: 0.5, yMm: 0, widthMm: 2, heightMm: 1 }, 1);
    expect([...m.areas]).toEqual([0.5, 1, 0.5]);
  });
  it("interior cells have 4 edge and 4 vertex-only neighbours", () => {
    const m = squareGrid(frameAt0(5, 5), 1), n = m.neighbours[12]!;
    expect(n.filter((t) => !t.vertexOnly).length).toBe(4);
    expect(n.filter((t) => t.vertexOnly).length).toBe(4);
  });
});

describe("scanOrder", () => {
  it("serpentine raster on a square grid", () => {
    const s = scanOrder(squareGrid(frameAt0(3, 2), 1), { angleDeg: 0, bandMm: 1, serpentine: true });
    expect([...s.order]).toEqual([0, 1, 2, 5, 4, 3]);
    expect([...s.reversed]).toEqual([0, 0, 0, 1, 1, 1]);
  });
  it("90° scans columns, right column first (the bands turn with the scan)", () => {
    expect([...scanOrder(squareGrid(frameAt0(2, 2), 1), { angleDeg: 90, bandMm: 1, serpentine: false }).order]).toEqual([1, 3, 0, 2]);
  });
});
