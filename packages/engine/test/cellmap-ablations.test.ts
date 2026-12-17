import { describe, expect, it } from "vitest";
import type { Position } from "../src/index.ts";
import type { CellMap, Quantise, ScanOrder } from "../src/cellmap/index.ts";
import { akKernel, buildCellMap, CellIndex, cellDitherMono, cellDitherMonoOnMap, diffuse, diffusePriority, edgeKernel, geometricKernel, hexGrid, monoQuantise, scanOrder, squareGrid, voronoiCells, type CellDitherOptions, type CellWeights } from "../src/cellmap/index.ts";

const frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
const grid = { width: 20, height: 20, frame };
const base: CellDitherOptions = { family: "hex", cellMm: 1, relax: 8, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "scan", shareByArea: false };
const ORDERS = ["scan", "hilbert", "priority"] as const;
const hex = () => hexGrid(frame, 1);
const vor = () => voronoiCells(frame, 1, { relax: 8, seed: 1 });
const ramp = () => Float64Array.from({ length: 400 }, (_, k) => (k % 20) / 19);

/** Cell nearest the middle of the frame. */
function middle(m: CellMap): number {
  let best = 0, d = Infinity;
  m.centroids.forEach(([x, y], i) => { const r = Math.hypot(x - 10, y - 10); if (r < d) (d = r, best = i); });
  return best;
}
/** Records the running values each time a cell is quantised, in visit order. */
function probe(): { quantise: Quantise; seen: Float64Array[] } {
  const seen: Float64Array[] = [];
  return { seen, quantise: (v, at, chosen) => (seen.push(Float64Array.from(v)), monoQuantise(v, at, chosen)) };
}
const inOrder = (n: number, first: number): ScanOrder => ({ order: Int32Array.from([first, ...Array.from({ length: n }, (_, k) => k).filter((k) => k !== first)]), reversed: new Uint8Array(n) });
const rect = (x0: number, x1: number): Position[] => [[x0, 0], [x1, 0], [x1, 1], [x0, 1]];

describe("defaults are unchanged", () => {
  for (const [name, mk] of [["hex", hex], ["voronoi", vor]] as const) {
    for (const order of ORDERS) {
      it(`${name} ${order}`, () => {
        const m = mk(), ink = Array.from(ramp(), (x) => 0.1 + 0.8 * x);
        const a = cellDitherMonoOnMap(ink, grid, m, { ...base, order });
        const b = cellDitherMonoOnMap(ink, grid, m, { ...base, order, weights: "shape", transfer: "mass", zeta: 0 });
        expect(Array.from(b.assignment)).toEqual(Array.from(a.assignment));
      });
    }
  }
});

describe("weights none is a per-cell threshold", () => {
  for (const order of ORDERS) {
    for (const zeta of [0, 0.5]) {
      it(`${order}, zeta ${zeta}`, () => {
        const m = vor(), { assignment, target } = cellDitherMonoOnMap(Array.from(ramp()), grid, m, { ...base, family: "voronoi", order, weights: "none", zeta });
        for (let i = 0; i < m.polygons.length; i++) expect(assignment[i]).toBe(target[i]! >= 0.5 ? 1 : 0);
      });
    }
  }
});

describe("edgeKernel", () => {
  it("gives a hex cell six equal taps summing to 1", () => {
    const m = hex(), i = middle(m), taps = edgeKernel(m, { strength: 1 }).taps(i, false, new Uint8Array(m.polygons.length));
    expect(taps.length).toBe(6);
    for (const t of taps) expect(t.w).toBeCloseTo(1 / 6, 12);
    expect(taps.reduce((s, t) => s + t.w, 0)).toBeCloseTo(1, 12);
  });
  it("gives corner-only neighbours on a square grid no tap", () => {
    const m = squareGrid(frame, 1), i = middle(m), taps = edgeKernel(m, { strength: 0.8 }).taps(i, false, new Uint8Array(m.polygons.length));
    expect(m.neighbours[i]!.some((n) => n.vertexOnly)).toBe(true);
    expect(taps.length).toBe(4);
    const edge = new Set(m.neighbours[i]!.filter((n) => !n.vertexOnly).map((n) => n.j));
    for (const t of taps) expect(edge.has(t.j)).toBe(true);
    expect(taps.reduce((s, t) => s + t.w, 0)).toBeCloseTo(0.8, 12);
  });
});

describe("akKernel follows Eq. 3", () => {
  it("weights (aj/ai)·exp(−r²/2σ²), summing to strength", () => {
    const m = vor(), i = middle(m), sigmaMm = 0.9, strength = 0.7;
    const taps = akKernel(m, { sigmaMm, strength }).taps(i, false, new Uint8Array(m.polygons.length));
    const want = m.neighbours[i]!.map((n) => {
      const r2 = (m.centroids[n.j]![0] - m.centroids[i]![0]) ** 2 + (m.centroids[n.j]![1] - m.centroids[i]![1]) ** 2;
      return { j: n.j, raw: (m.areas[n.j]! / m.areas[i]!) * Math.exp(-r2 / (2 * sigmaMm * sigmaMm)) };
    });
    const total = want.reduce((s, w) => s + w.raw, 0);
    expect(taps.length).toBe(want.length);
    for (const { j, raw } of want) expect(taps.find((t) => t.j === j)!.w).toBeCloseTo((raw / total) * strength, 12);
    expect(taps.reduce((s, t) => s + t.w, 0)).toBeCloseTo(strength, 12);
  });
  it("matches hand-worked weights on three cells in a row", () => {
    // Areas 1, 1, 2; centroids at x = 0.5, 1.5, 3. From the middle cell, σ = 1:
    // raw₀ = (1/1)·e^(−1/2) ≈ 0.6065, raw₂ = (2/1)·e^(−1.5²/2) ≈ 0.6493, normalised to 0.48297 and 0.51703.
    const m = buildCellMap([rect(0, 1), rect(1, 2), rect(2, 4)], { xMm: 0, yMm: 0, widthMm: 4, heightMm: 1 });
    const taps = akKernel(m, { sigmaMm: 1, strength: 1 }).taps(1, false, new Uint8Array(3));
    expect(taps.find((t) => t.j === 0)!.w).toBeCloseTo(0.4829698, 6);
    expect(taps.find((t) => t.j === 2)!.w).toBeCloseTo(0.5170302, 6);
  });
});

describe("transfer", () => {
  // Cell 0 has area 1, cell 1 has area 3; they share an edge of length 1.
  const two = () => buildCellMap([rect(0, 1), rect(1, 4)], { xMm: 0, yMm: 0, widthMm: 4, heightMm: 1 });
  const run = (transfer: "mass" | "tone") => {
    const m = two(), p = probe();
    diffuse(m, Float64Array.from([0.3, 0.1]), 1, inOrder(2, 0), edgeKernel(m, { strength: 0.5 }), p.quantise, { transfer });
    return p.seen[1]![1]! - 0.1;
  };
  it("tone adds e·w regardless of area", () => {
    expect(run("tone")).toBeCloseTo(0.3 * 0.5, 12);
    expect(run("mass")).toBeCloseTo(0.3 * 0.5 / 3, 12);
  });
  it("tone also applies in the fallback", () => {
    const polys = [rect(0, 1), rect(1.5, 4.5)], m = buildCellMap(polys, { xMm: 0, yMm: 0, widthMm: 4.5, heightMm: 1 });
    expect(m.neighbours[0]!.length).toBe(0);
    for (const [transfer, want] of [["tone", 0.3], ["mass", 0.1]] as const) {
      const p = probe();
      diffuse(m, Float64Array.from([0.3, 0.1]), 1, inOrder(2, 0), edgeKernel(m, { strength: 1 }), p.quantise, { fallback: new CellIndex(m), transfer });
      expect(p.seen[1]![1]! - 0.1).toBeCloseTo(want, 12);
    }
  });
  it("tone also applies in the priority ring search", () => {
    const m = two(), kernel = { taps: () => [] };
    for (const [transfer, want] of [["tone", 0.1], ["mass", 0.3]] as const) {
      const p = probe();
      // Cell 1 (0.1, area 3) is the more certain; with no taps its error rings out to cell 0 (area 1).
      diffusePriority(m, Float64Array.from([0.45, 0.1]), kernel, p.quantise, 1, { transfer });
      expect(p.seen[1]![0]! - 0.45).toBeCloseTo(want, 12);
    }
  });
});

describe("priority ring with unequal areas", () => {
  // Cell 0 (area 1) touches cells 1 (area 2) and 2 (area 3); both are in the first ring.
  const m = buildCellMap([rect(2, 3), rect(0, 2), rect(3, 6)], { xMm: 0, yMm: 0, widthMm: 6, heightMm: 1 });
  it("gives each reached cell err·aj/A under tone, err·ai/A under mass", () => {
    for (const [transfer, f] of [["tone", [2 / 5, 3 / 5]], ["mass", [1 / 5, 1 / 5]]] as const) {
      const p = probe();
      // Cell 0 (0.1) is the most certain; its error 0.1 rings out to cells 1 and 2, whose values start at 0.45.
      diffusePriority(m, Float64Array.from([0.1, 0.45, 0.45]), { taps: () => [] }, p.quantise, 1, { transfer });
      expect(p.seen[1]![1]! - 0.45).toBeCloseTo(0.1 * f[0]!, 12);
      expect(p.seen[1]![2]! - 0.45).toBeCloseTo(0.1 * f[1]!, 12);
    }
  });
});

describe("zeta", () => {
  const strip = () => squareGrid({ xMm: 0, yMm: 0, widthMm: 5, heightMm: 1 }, 1);
  const kernel = (m: CellMap) => geometricKernel(m, 0, { forwardBias: 0 });
  const order = (m: CellMap) => scanOrder(m, { angleDeg: 0, bandMm: 1, serpentine: false });
  it("sends that share to the next cell in visit order", () => {
    const m = strip(), p = probe();
    diffuse(m, new Float64Array(5).fill(0.3), 1, order(m), kernel(m), p.quantise, { zeta: 0.5 });
    // e = 0.3; cell 1 gets 0.5e directly and 0.5e·w (w = 1, its only unvisited tap).
    expect(p.seen[1]![1]).toBeCloseTo(0.3 + 0.5 * 0.3 + 0.5 * 0.3, 12);
  });
  it("with zeta 1 the taps get nothing; the last cell has no next cell", () => {
    const m = strip(), p = probe();
    const out = diffuse(m, new Float64Array(5).fill(0.3), 1, order(m), kernel(m), p.quantise, { zeta: 1 });
    expect(p.seen[1]![1]).toBeCloseTo(0.6, 12);
    expect(p.seen[1]![2]).toBeCloseTo(0.3, 12);
    expect(out.length).toBe(5);
  });
  it("is ignored in priority order", () => {
    const m = hexGrid(frame, 1), t = new Float64Array(m.polygons.length).fill(0.3), opts = { fallback: new CellIndex(m) };
    const k = geometricKernel(m, 0, { forwardBias: 0 });
    expect(Array.from(diffusePriority(m, t, k, monoQuantise, 1, { ...opts, zeta: 0.5 }))).toEqual(Array.from(diffusePriority(m, t, k, monoQuantise, 1, opts)));
  });
});

describe("mass is conserved under every weights × zeta", () => {
  for (const [name, mk] of [["hex", hex], ["voronoi", vor]] as const) {
    for (const weights of ["shape", "edge", "ak"] as const) {
      for (const zeta of [0, 0.5]) {
        it(`${name} ${weights} zeta ${zeta}`, () => {
          const m = mk(), n = m.polygons.length, i = middle(m), t = Float64Array.from({ length: n }, (_, k) => 0.2 + 0.001 * (k % 7));
          const kernel = weights === "edge" ? edgeKernel(m, { strength: 1 }) : weights === "ak" ? akKernel(m, { sigmaMm: 1, strength: 1 }) : geometricKernel(m, 0, { forwardBias: 0 });
          const p = probe();
          diffuse(m, t, 1, inOrder(n, i), kernel, p.quantise, { zeta });
          const e = t[i]! - 0; // 0.2-ish quantises to paper
          let sum = 0;
          for (let j = 0; j < n; j++) if (j !== i) sum += m.areas[j]! * (p.seen[1]![j]! - t[j]!);
          expect(sum).toBeCloseTo(e * m.areas[i]!, 12);
        });
      }
    }
  }
});

describe("cellDitherMono accepts the new options", () => {
  const weights: CellWeights[] = ["shape", "edge", "ak", "none"];
  const fs = () => cellDitherMono(new Array(400).fill(0.4), grid, { ...base, family: "square", kernel: "floyd-steinberg" }).assignment;
  for (const w of weights.filter((x) => x === "ak")) {
    it(`weights ${w} on squares with an offset kernel uses cells, not the offset kernel`, () => {
      const { assignment } = cellDitherMono(new Array(400).fill(0.4), grid, { ...base, family: "square", kernel: "floyd-steinberg", weights: w });
      expect(Array.from(assignment)).not.toEqual(Array.from(fs()));
    });
  }
  it("weights none on squares with an offset kernel is the per-cell threshold", () => {
    const ink = Array.from(ramp()), { assignment, target } = cellDitherMono(ink, grid, { ...base, family: "square", kernel: "floyd-steinberg", weights: "none" });
    for (let i = 0; i < 400; i++) expect(assignment[i]).toBe(target[i]! >= 0.5 ? 1 : 0);
  });
  it("squares + floyd-steinberg differ from the offset kernel once weights is ak", () => {
    const ink = new Array(400).fill(0.4), o = { ...base, family: "square" as const, kernel: "floyd-steinberg" as const };
    const a = cellDitherMono(ink, grid, o).assignment, b = cellDitherMono(ink, grid, { ...o, weights: "ak" }).assignment;
    expect(Array.from(b)).not.toEqual(Array.from(a));
  });
  it("weights edge (the default since cell-dither v7) keeps squares + floyd-steinberg on the classic kernel", () => {
    const { assignment } = cellDitherMono(new Array(400).fill(0.4), grid, { ...base, family: "square", kernel: "floyd-steinberg", weights: "edge" });
    expect(Array.from(assignment)).toEqual(Array.from(fs()));
  });
});
