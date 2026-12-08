import { describe, expect, it } from "vitest";
import { hexGrid, hilbertOrder, squareGrid, voronoiCells } from "../src/cellmap/index.ts";

describe("hilbertOrder", () => {
  it("visits a 4×4 square grid along the Hilbert curve", () => {
    const map = squareGrid({ xMm: 0, yMm: 0, widthMm: 4, heightMm: 4 }, 1);
    const { order, reversed } = hilbertOrder(map, 1);
    const cr = map.grid!.colRow;
    const got = [...order].map((i) => [cr[2 * i]!, cr[2 * i + 1]!]);
    expect(got).toEqual([[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [0, 3], [1, 3], [1, 2], [2, 2], [2, 3], [3, 3], [3, 2], [3, 1], [2, 1], [2, 0], [3, 0]]);
    for (let i = 1; i < got.length; i++) expect(Math.abs(got[i]![0]! - got[i - 1]![0]!) + Math.abs(got[i]![1]! - got[i - 1]![1]!)).toBe(1);
    expect([...reversed].every((r) => r === 0)).toBe(true);
  });

  it("every cell once on a long strip", () => {
    const map = hexGrid({ xMm: 0, yMm: 0, widthMm: 300, heightMm: 40 }, 0.5);
    const { order, reversed } = hilbertOrder(map, 0.5);
    const n = map.polygons.length;
    expect(order.length).toBe(n);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    expect(reversed.length).toBe(n);
    expect(reversed.every((r) => r === 0)).toBe(true);
  });

  it("consecutive cells are near", () => {
    const map = voronoiCells({ xMm: 0, yMm: 0, widthMm: 50, heightMm: 50 }, 1, { relax: 2, seed: 1 });
    const { order } = hilbertOrder(map, 1);
    const dist: number[] = [];
    for (let i = 1; i < order.length; i++) {
      const a = map.centroids[order[i - 1]!]!, b = map.centroids[order[i]!]!;
      dist.push(Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    dist.sort((p, q) => p - q);
    expect(dist[dist.length >> 1]!).toBeLessThan(2);
  });
});
