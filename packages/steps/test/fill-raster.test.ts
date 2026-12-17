import { describe, expect, it } from "vitest";
import type { Position } from "@plotlab/engine";
import { ditherMarks, shapeIndexAt, stippleMarks, toneGrid, type Shape } from "../src/fill/raster.ts";

const rect = (x: number, y: number, w: number, h: number): Position[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const sq = (x: number, y: number, w: number, h: number, tone: number): Shape => ({ rings: [rect(x, y, w, h)], tone });
const bayer = { method: "bayer" as const, matrix: 4, cellMm: 1, seed: 1, origin: [0, 0] as Position };
const key = (p: Position) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;

describe("shapeIndexAt", () => {
  it("holes count as outside; the shape filling the hole wins there", () => {
    const ring: Shape = { rings: [rect(0, 0, 10, 10), rect(3, 3, 4, 4)], tone: 0.5 };
    const at = shapeIndexAt([ring, sq(3, 3, 4, 4, 0.8)]);
    expect(at([5, 5])).toBe(1);
    expect(at([1, 1])).toBe(0);
    expect(at([20, 20])).toBe(-1);
  });
  it("the later of two overlapping shapes wins", () => {
    expect(shapeIndexAt([sq(0, 0, 10, 10, 0.2), sq(5, 5, 10, 10, 0.8)])([7, 7])).toBe(1);
  });
});

describe("toneGrid", () => {
  it("cells take their shape's darkness", () => {
    const g = toneGrid([sq(0, 0, 10, 10, 0.2), sq(10, 0, 10, 10, 0.8)], 1, [0, 0]);
    expect([g.w, g.h]).toEqual([20, 10]);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) expect(g.tone[y * g.w + x]).toBe(x < 10 ? 0.2 : 0.8);
  });
  it("snaps to the origin's grid", () => {
    expect(toneGrid([sq(0.5, 0, 4, 4, 1)], 1, [0, 0]).x0).toBe(0);
  });
});

describe("ditherMarks", () => {
  it("Bayer 4 inks half of a flat 50% square", () => {
    expect(ditherMarks([sq(0, 0, 8, 8, 0.5)], bayer)[0]!.length).toBe(32);
  });
  it("darkness 0 gets no marks", () => {
    expect(ditherMarks([sq(0, 0, 8, 8, 0)], bayer)[0]).toEqual([]);
  });
  it("page-wide: two touching squares dither as one", () => {
    const two = ditherMarks([sq(0, 0, 4, 4, 0.5), sq(4, 0, 4, 4, 0.5)], bayer).flat().map(key).sort();
    const one = ditherMarks([sq(0, 0, 8, 4, 0.5)], bayer).flat().map(key).sort();
    expect(two).toEqual(one);
  });
  it("lined up: the grid starts at the given origin", () => {
    const marks = ditherMarks([sq(0.5, 0, 4, 4, 1)], { ...bayer, origin: [0.5, 0] })[0]!;
    expect(Math.min(...marks.map((m) => m[0]))).toBeCloseTo(1.0);
  });
});

describe("stippleMarks", () => {
  it("dot count follows darkness, and every dot is inside its shape", () => {
    const shapes = [sq(0, 0, 10, 10, 0.25), sq(10, 0, 10, 10, 0.75)];
    const [light, dark] = stippleMarks(shapes, { spacing: 1, iterations: 5, seed: 1 });
    const ratio = dark!.length / light!.length;
    expect(ratio).toBeGreaterThan(2.5);
    expect(ratio).toBeLessThan(3.5);
    for (const [x] of light!) expect(x).toBeLessThan(10);
    for (const [x] of dark!) expect(x).toBeGreaterThanOrEqual(10);
  });
});
