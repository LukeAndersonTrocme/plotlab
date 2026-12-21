import { describe, expect, it } from "vitest";
import type { Frame, Position } from "../src/index.ts";
import { OFFSET_KERNELS } from "../src/cellmap/kernels.ts";
import { buildCellMap, diffuse, GEOMETRIC_DEFAULTS, geometricKernel, hexGrid, monoQuantise, scanOrder, squareGrid, triangleGrid } from "../src/cellmap/index.ts";
import type { CellMap } from "../src/cellmap/index.ts";

const F: Frame = { xMm: 0, yMm: 0, widthMm: 60, heightMm: 60 };
const families = { square: squareGrid, hex: hexGrid, triangle: triangleGrid };

/** The cell whose centroid is closest to (x, y). */
function nearest(m: CellMap, x: number, y: number): number {
  let best = 0, bd = Infinity;
  m.centroids.forEach((c, i) => {
    const d = Math.hypot(c[0] - x, c[1] - y);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

describe("grids", () => {
  for (const [name, make] of Object.entries(families)) {
    it(`${name}: cells tile the frame and interior cells have area cellMm²`, () => {
      const m = make(F, 1.5), sum = m.areas.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(3600, 6);
      expect(Math.max(...m.areas)).toBeCloseTo(2.25, 9);
    });
  }
  it("hex interior: 6 edge neighbours, side s, no vertex-only", () => {
    const c = 2, m = hexGrid(F, c), s = c * Math.sqrt(2 / (3 * Math.sqrt(3)));
    const n = m.neighbours[nearest(m, 30, 30)]!;
    expect(n.length).toBe(6);
    expect(n.every((t) => !t.vertexOnly)).toBe(true);
    for (const t of n) expect(t.sharedMm).toBeCloseTo(s, 6);
  });
  it("triangle interior: 3 edge neighbours of side t and 9 vertex-only", () => {
    const c = 2, m = triangleGrid(F, c), side = c * Math.sqrt(4 / Math.sqrt(3));
    const n = m.neighbours[nearest(m, 30, 30)]!;
    const edge = n.filter((t) => !t.vertexOnly);
    expect(edge.length).toBe(3);
    expect(n.filter((t) => t.vertexOnly).length).toBe(9);
    for (const t of edge) expect(t.sharedMm).toBeCloseTo(side, 6);
  });
  it("drops sliver cells at frame edges", () => {
    const c = 0.1, m = squareGrid({ xMm: 0.1, yMm: 0.2, widthMm: 2.9, heightMm: 1.8 }, c);
    expect(m.polygons.length).toBeGreaterThan(0);
    expect(Math.min(...m.areas)).toBeGreaterThanOrEqual(1e-9 * c * c);
  });
});

describe("geometricKernel", () => {
  it("weights sum to strength and skip visited cells", () => {
    const m = hexGrid(F, 2), i = nearest(m, 30, 30), visited = new Uint8Array(m.polygons.length);
    visited[m.neighbours[i]![0]!.j] = 1;
    const taps = geometricKernel(m, 0, { strength: 0.75 }).taps(i, false, visited);
    expect(taps.reduce((s, t) => s + t.w, 0)).toBeCloseTo(0.75, 12);
    expect(taps.some((t) => visited[t.j])).toBe(false);
  });
  it("areaWeighted equalises value change", () => {
    // Cell 0 touches cells 1 (area 1) and 2 (area 3) with equal contact and distance.
    const m: CellMap = {
      frame: F, polygons: [[], [], []], centroids: [[0, 0], [1, 0], [-1, 0]], areas: Float64Array.of(2, 1, 3),
      neighbours: [[{ j: 1, sharedMm: 1, vertexOnly: false }, { j: 2, sharedMm: 1, vertexOnly: false }], [], []],
    };
    const visited = new Uint8Array(3);
    const plain = geometricKernel(m, 0, { forwardBias: 0 }).taps(0, false, visited);
    expect(plain.map((t) => t.w)).toEqual([0.5, 0.5]);
    const taps = geometricKernel(m, 0, { forwardBias: 0, areaWeighted: true }).taps(0, false, visited);
    expect(taps.map((t) => t.w)).toEqual([0.25, 0.75]);
    const e = 0.6, dv = taps.map((t) => (e * m.areas[0]! * t.w) / m.areas[t.j]!);
    expect(dv[0]).toBeCloseTo(dv[1]!, 12);
  });
  it("default leaves areaWeighted off", () => {
    expect(GEOMETRIC_DEFAULTS).toEqual({ vertexContact: 0.25, forwardBias: 0.5, strength: 1, areaWeighted: false });
  });
  it("favours the cell ahead over the cell behind-below on squares", () => {
    const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 5, heightMm: 5 }, 1);
    const taps = geometricKernel(m, 0).taps(12, false, new Uint8Array(25));
    const w = (j: number) => taps.find((t) => t.j === j)!.w;
    expect(w(13)).toBeGreaterThan(w(16));
  });
  it("conserves error mass between cells of different size", () => {
    const big: Position[] = [[0, 0], [2, 0], [2, 2], [0, 2]], small: Position[] = [[2, 0], [3, 0], [3, 1], [2, 1]];
    const scan = { order: Int32Array.of(0, 1), reversed: new Uint8Array(2) };
    const m = buildCellMap([big, small], { xMm: 0, yMm: 0, widthMm: 3, heightMm: 2 });
    expect([...diffuse(m, Float64Array.from([0.4, 0]), 1, scan, geometricKernel(m, 0), monoQuantise)]).toEqual([0, 1]); // 0.4 × 4 mm² lands on a 1 mm² cell: 1.6
    const m2 = buildCellMap([small, big], { xMm: 0, yMm: 0, widthMm: 3, heightMm: 2 });
    expect([...diffuse(m2, Float64Array.of(0.4, 0), 1, scan, geometricKernel(m2, 0), monoQuantise)]).toEqual([0, 0]); // 0.1
  });
});

describe("tone is kept on flat greys, every family", () => {
  for (const [name, make] of Object.entries(families))
    for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1])
      it(`${name} at ${t}`, () => {
        const m = make(F, 1), n = m.polygons.length;
        const out = diffuse(m, new Float64Array(n).fill(t), 1, scanOrder(m, { angleDeg: 0, bandMm: 1, serpentine: true }), geometricKernel(m, 0), monoQuantise);
        let ink = 0;
        for (let i = 0; i < n; i++) ink += out[i]! * m.areas[i]!;
        if (t === 0 || t === 1) expect(ink / 3600).toBeCloseTo(t, 9);
        else expect(Math.abs(ink / 3600 - t)).toBeLessThan(0.02);
      });
});

describe("OFFSET_KERNELS", () => {
  for (const [name, taps] of Object.entries(OFFSET_KERNELS)) {
    it(`${name}: weights sum to ${name === "atkinson" ? "6/8" : "1"}`, () => {
      expect(taps.reduce((a, t) => a + t[2], 0)).toBeCloseTo(name === "atkinson" ? 6 / 8 : 1, 12);
    });
    it(`${name}: only passes error to cells not yet visited`, () => {
      for (const [dx, dy] of taps) expect(dy > 0 || (dy === 0 && dx > 0)).toBe(true);
    });
  }
  it("has the six fixed-weight kernels", () => {
    for (const n of ["jarvis-judice-ninke", "stucki", "burkes", "sierra", "sierra-2", "sierra-lite"]) expect(OFFSET_KERNELS).toHaveProperty(n);
  });
});
