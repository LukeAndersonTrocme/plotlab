import { describe, expect, it } from "vitest";
import type { Frame } from "../src/index.ts";
import type { CellMap, Kernel, Quantise } from "../src/cellmap/index.ts";
import { CellIndex, diffusePriority, geometricKernel, hexGrid, monoQuantise, scanOrder, squareGrid, voronoiCells } from "../src/cellmap/index.ts";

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

describe("diffusePriority", () => {
  const kernelFor = (m: CellMap) => geometricKernel(m, 0, { forwardBias: 0, strength: 1 });
  const flat = (m: CellMap, t: number) => new Float64Array(m.polygons.length).fill(t);

  it("visits the most decided cell first", () => {
    const m = squareGrid(frameAt0(3, 1), 1), inner = kernelFor(m), seen: number[] = [];
    const recording: Kernel = { taps: (i, reversed, visited) => (seen.push(i), inner.taps(i, reversed, visited)) };
    diffusePriority(m, Float64Array.from([0.5, 0.95, 0.4]), recording, monoQuantise, 1);
    // Cell 1 (0.95) goes first and passes −0.05 half each way: cell 0 → 0.475, cell 2 → 0.375, so cell 2 is next.
    expect(seen).toEqual([1, 2, 0]);
  });

  it("deterministic per seed on a flat patch", () => {
    const m = hexGrid(frameAt0(30, 30), 1), v = flat(m, 0.5), k = kernelFor(m);
    const a = diffusePriority(m, v, k, monoQuantise, 1);
    expect(diffusePriority(m, v, k, monoQuantise, 1)).toEqual(a);
    expect(diffusePriority(m, v, k, monoQuantise, 2)).not.toEqual(a);
  });

  it("does not modify values", () => {
    const m = hexGrid(frameAt0(10, 10), 1), v = flat(m, 0.3);
    diffusePriority(m, v, kernelFor(m), monoQuantise, 1);
    expect(v).toEqual(flat(m, 0.3));
  });

  it("holds tone on flat greys, light and dark included", () => {
    const F = frameAt0(60, 60);
    for (const m of [hexGrid(F, 1), squareGrid(F, 1), voronoiCells(F, 1, { relax: 8, seed: 1 })]) {
      for (const t of [0.05, 0.25, 0.95]) {
        const out = diffusePriority(m, flat(m, t), kernelFor(m), monoQuantise, 1);
        let ink = 0, area = 0;
        m.centroids.forEach(([x, y], i) => {
          if (Math.min(x, y, 60 - x, 60 - y) < 5) return;
          ink += out[i]! * m.areas[i]!;
          area += m.areas[i]!;
        });
        expect(Math.abs(ink / area - t), `${m.polygons.length} cells, tone ${t}`).toBeLessThan(0.01);
      }
    }
  });

  it("a ramp gives strictly increasing ink across the frame", () => {
    const m = hexGrid(frameAt0(120, 20), 1);
    const out = diffusePriority(m, Float64Array.from(m.centroids, ([x]) => x / 120), kernelFor(m), monoQuantise, 1);
    const ink = new Float64Array(6), area = new Float64Array(6);
    m.centroids.forEach(([x], i) => {
      const b = Math.min(5, Math.floor(x / 20));
      ink[b]! += out[i]! * m.areas[i]!;
      area[b]! += m.areas[i]!;
    });
    const means = [...ink].map((s, b) => s / area[b]!);
    for (let b = 1; b < 6; b++) expect(means[b], means.join(" ")).toBeGreaterThan(means[b - 1]!);
  });

  it("a cell whose neighbours are all visited passes its error to the ring beyond", () => {
    // 4×1 row. Cells 0 and 2 (value 0, most decided) go first and have no error. Cell 1 (0.3) then has
    // only visited neighbours, so its +0.3 goes to cell 3, the nearest unvisited cell: 0.45 + 0.3 → ink.
    const m = squareGrid(frameAt0(4, 1), 1);
    const out = diffusePriority(m, Float64Array.from([0, 0.3, 0, 0.45]), kernelFor(m), monoQuantise, 1);
    expect([...out]).toEqual([0, 0, 0, 1]);
  });

  it("with 3 channels visits the most certain cell first and conserves error mass per channel", () => {
    const m = squareGrid(frameAt0(3, 1), 1), k = kernelFor(m), channels = 3;
    const target = Float64Array.from([0.2, 0.6, 0.9, 0.4, 0.45, 0.7, 0.9, 0.1, 0.3]);
    const visits: number[] = [], chosenOf: number[][] = [], seenValue: number[][] = [];
    // Snaps each channel to 0 or 1; index packs the three bits.
    const quantise: Quantise = (v, at, chosen) => {
      let index = 0;
      for (let c = 0; c < channels; c++) { chosen[c] = v[at + c]! >= 0.5 ? 1 : 0; index |= chosen[c]! << c; }
      const i = at / channels;
      visits.push(i);
      seenValue[i] = [...v.slice(at, at + channels)];
      chosenOf[i] = [...chosen];
      return index;
    };
    const certainty = (_v: Float64Array, at: number) => [1, 2, 3][at / channels]!;
    const out = diffusePriority(m, target, k, quantise, 1, { fallback: new CellIndex(m) }, channels, certainty);
    expect(visits).toEqual([2, 1, 0]);
    expect(seenValue[2]).toEqual([0.9, 0.1, 0.3]); // decided from its own value only
    expect(out[2]).toBe(1);
    // Error dropped at the frame edge is the last visited cell's error; everything else is conserved.
    for (let c = 0; c < channels; c++) {
      let sum = 0;
      for (let i = 0; i < 3; i++) sum += m.areas[i]! * (target[i * channels + c]! - chosenOf[i]![c]!);
      const last = visits[2]!;
      expect(sum).toBeCloseTo(m.areas[last]! * (seenValue[last]![c]! - chosenOf[last]![c]!), 12);
    }
  });

  it("refuses values of the wrong length or not finite", () => {
    const m = squareGrid(frameAt0(3, 1), 1), k = kernelFor(m);
    expect(() => diffusePriority(m, Float64Array.from([0.5, 0.5]), k, monoQuantise, 1)).toThrow("2 values for 3 cells");
    expect(() => diffusePriority(m, Float64Array.from([0.5, NaN, 0.5]), k, monoQuantise, 1)).toThrow("value NaN at cell 1 is not finite");
  });

  it("black stays black, white stays white", () => {
    const m = hexGrid(frameAt0(20, 20), 1), k = kernelFor(m);
    expect([...diffusePriority(m, flat(m, 0), k, monoQuantise, 1)].every((x) => x === 0)).toBe(true);
    expect([...diffusePriority(m, flat(m, 1), k, monoQuantise, 1)].every((x) => x === 1)).toBe(true);
  });
});
