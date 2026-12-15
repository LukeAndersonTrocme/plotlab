import { describe, expect, it } from "vitest";
import type { Position } from "../src/index.ts";
import { clipToRect, findNeighbours, pointInPolygon, polygonArea, polygonCentroid } from "../src/cellmap/index.ts";

describe("geometry", () => {
  it("area and centroid of a unit square and a right triangle", () => {
    expect(polygonArea([[0,0],[2,0],[2,1],[0,1]])).toBeCloseTo(2, 12);
    expect(polygonCentroid([[0,0],[2,0],[2,1],[0,1]])).toEqual([1, 0.5]);
    expect(polygonArea([[0,0],[3,0],[0,3]])).toBeCloseTo(4.5, 12);
    expect(polygonCentroid([[0,0],[3,0],[0,3]])[0]).toBeCloseTo(1, 12);
  });
  it("area is the same whichever way the ring winds", () => {
    expect(polygonArea([[0,0],[0,1],[2,1],[2,0]])).toBeCloseTo(2, 12);
  });
  it("clipToRect keeps the overlap and returns [] outside", () => {
    expect(polygonArea(clipToRect([[0,0],[2,0],[2,2],[0,2]], 1, 1, 3, 3))).toBeCloseTo(1, 12);
    expect(clipToRect([[0,0],[1,0],[1,1]], 5, 5, 6, 6)).toEqual([]);
    const L: Position[] = [[0,0],[2,0],[2,1],[1,1],[1,2],[0,2]]; // concave, area 3
    expect(polygonArea(clipToRect(L, 0, 0, 2, 2))).toBeCloseTo(3, 12);
  });
  it("pointInPolygon", () => {
    expect(pointInPolygon([0.5, 0.5], [[0,0],[1,0],[1,1],[0,1]])).toBe(true);
    expect(pointInPolygon([1.5, 0.5], [[0,0],[1,0],[1,1],[0,1]])).toBe(false);
  });
});
describe("findNeighbours", () => {
  const sq = (x: number, y: number, s = 1): Position[] => [[x,y],[x+s,y],[x+s,y+s],[x,y+s]];
  it("2×2 squares: edges share length 1, diagonals touch at a vertex only", () => {
    const n = findNeighbours([sq(0,0), sq(1,0), sq(0,1), sq(1,1)], 1e-9);
    expect(n[0]!.find((t) => t.j === 1)).toEqual({ j: 1, sharedMm: 1, vertexOnly: false });
    expect(n[0]!.find((t) => t.j === 3)).toEqual({ j: 3, sharedMm: 0, vertexOnly: true });
    expect(n[0]!.length).toBe(3);
  });
  it("partial edge overlap and T-junctions (a big cell beside two small ones)", () => {
    const n = findNeighbours([sq(0,0,2), sq(2,0), sq(2,1)], 1e-9);
    expect(n[0]!.map((t) => [t.j, t.sharedMm])).toEqual([[1, 1], [2, 1]]);
    expect(n[1]!.find((t) => t.j === 2)!.sharedMm).toBe(1);
  });
  it("snaps edges closer than the tolerance, not farther", () => {
    expect(findNeighbours([sq(0,0), sq(1 + 1e-7, 0)], 1e-6)[0]![0]!.sharedMm).toBeCloseTo(1, 6);
    expect(findNeighbours([sq(0,0), sq(1.01, 0)], 1e-6)[0]).toEqual([]);
  });
  it("is symmetric", () => {
    const polys: Position[][] = [];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) polys.push(sq(c, r));
    const n = findNeighbours(polys, 1e-9);
    for (let i = 0; i < n.length; i++) {
      for (const t of n[i]!) {
        const back = n[t.j]!.find((u) => u.j === i);
        expect(back).toBeDefined();
        expect(back!.sharedMm).toBe(t.sharedMm);
        expect(back!.vertexOnly).toBe(t.vertexOnly);
      }
    }
    expect(n[12]!.length).toBe(8);
  });
});
