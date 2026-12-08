import { afterEach, describe, expect, it, vi } from "vitest";
import { CellIndex, cellDitherMono, diffuse, geometricKernel, hexGrid, makeCellMap, monoQuantise, sampleCells, scanOrder, triangleGrid, type CellDitherOptions, type CellFamily } from "../src/index.ts";

const frame = { xMm: 0, yMm: 0, widthMm: 60, heightMm: 60 };
const grid = { width: 60, height: 60, frame };
const flat = (t: number) => new Float64Array(60 * 60).fill(t);
const base: CellDitherOptions = { family: "square", cellMm: 1, relax: 8, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "scan", shareByArea: false };

/** Area-weighted mean ink of the assignment. */
function meanInk(t: number, o: CellDitherOptions): number {
  const { map, assignment } = cellDitherMono(flat(t), grid, o);
  let ink = 0, area = 0;
  for (let i = 0; i < map.areas.length; i++) { ink += map.areas[i]! * assignment[i]!; area += map.areas[i]!; }
  return ink / area;
}

const TONES = [0.1, 0.3, 0.5, 0.7, 0.9];
const ANGLES = [0, 45, 90, 135, 180];

describe("cellDitherMono keeps flat tones", () => {
  const combos: Array<[CellFamily, CellDitherOptions["kernel"]]> = [
    ["square", "floyd-steinberg"], ["square", "geometric"], ["hex", "geometric"], ["triangle", "geometric"], ["voronoi", "geometric"],
  ];
  for (const [family, kernel] of combos) {
    for (const angleDeg of ANGLES) {
      it(`${family} + ${kernel} at ${angleDeg} deg`, () => {
        for (const t of TONES) {
          const m = meanInk(t, { ...base, family, kernel, angleDeg });
          expect(Math.abs(m - t), `t=${t} measured ${m}`).toBeLessThan(TOL(family, kernel, angleDeg));
        }
      });
    }
  }
  it("atkinson stays plausible and monotone (it passes on only 6/8 of the error by design)", () => {
    for (const angleDeg of ANGLES) {
      const ms = TONES.map((t) => meanInk(t, { ...base, kernel: "atkinson", angleDeg }));
      for (let k = 1; k < ms.length; k++) expect(ms[k]!).toBeGreaterThan(ms[k - 1]!);
      ms.forEach((m) => { expect(m).toBeGreaterThanOrEqual(0); expect(m).toBeLessThanOrEqual(1); });
    }
  });
});

/**
 * 0.005 everywhere except Floyd-Steinberg: it hands error only right and down, so error that falls off
 * the right and bottom edges is lost, a fixed ~0.0056 shortfall at 0.1 / 0.9 on this 60 x 60 frame
 * (0.0014 at 0.3 / 0.7). Measured identical at every angle, since squares always scan at 0.
 */
function TOL(_f: CellFamily, kernel: string, _a: number): number { return kernel === "floyd-steinberg" ? 0.006 : 0.005; }

describe("scan bands follow the row pitch", () => {
  // Cells the frame edge clips have shifted centroids, so only whole cells are checked.
  for (const [name, make, rowOf] of [
    ["hex", hexGrid, (y: number, p: number) => Math.round(y / p)],
    ["triangle", triangleGrid, (y: number, p: number) => Math.floor(y / p)],
  ] as const) {
    it(`${name}: every lattice row falls in one band and every band holds one row at angle 0`, () => {
      const map = make(frame, 1.5);
      const pitch = map.rowPitchMm!;
      expect(pitch).toBeGreaterThan(0);
      const full = Math.max(...map.areas);
      const scan = scanOrder(map, { angleDeg: 0, bandMm: pitch, serpentine: false });
      const whole = [...scan.order].filter((i) => map.areas[i]! > full * 0.999);
      // Consecutive runs of the scan order that share a lattice row are the bands.
      const runs: Array<{ row: number; ys: number[] }> = [];
      for (const i of whole) {
        const y = map.centroids[i]![1], row = rowOf(y, pitch);
        const last = runs[runs.length - 1];
        if (last && last.row === row) last.ys.push(y); else runs.push({ row, ys: [y] });
      }
      // One run per lattice row (no row split in two), rows visited in order, no cells from two rows in one band.
      expect(new Set(runs.map((r) => r.row)).size).toBe(runs.length);
      runs.forEach((r, k) => { if (k) expect(r.row).toBe(runs[k - 1]!.row + 1); });
      for (const r of runs) expect(Math.max(...r.ys) - Math.min(...r.ys)).toBeLessThan(0.5 * pitch);
    });
  }
  it("cellDitherMono uses the map's row pitch as band width", () => {
    // 61 x 61 mm hex frame: every scan band holds cells of one lattice row only.
    const { map } = cellDitherMono(flat(0.5), grid, { ...base, family: "hex" });
    expect(map.rowPitchMm).toBeCloseTo(1.5 * Math.sqrt(2 / (3 * Math.sqrt(3))), 12);
  });
  it("hex bands follow the map's row pitch, not the cell size", () => {
    // cellMm 3 gives a hex row pitch of 1.5 s, about 2.79 mm. Banding by cellMm merges some rows; by rowPitchMm never.
    const ink = new Float64Array(3600).fill(0.5);
    const o: CellDitherOptions = { family: "hex", cellMm: 3, relax: 0, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "scan", shareByArea: false };
    const { map, assignment } = cellDitherMono(ink, grid, o);
    const run = (bandMm: number) => Array.from(diffuse(map, sampleCells(map, ink, 1, grid), 1,
      scanOrder(map, { angleDeg: 0, bandMm, serpentine: true }), geometricKernel(map, 0, { strength: 1 }), monoQuantise));
    expect(Array.from(assignment)).toEqual(run(map.rowPitchMm!));
    expect(Array.from(assignment)).not.toEqual(run(3)); // proves the test can tell them apart
  });
});

describe("makeCellMap refuses too many cells", () => {
  it("writes the count and the limit the same way", () => {
    const big = { xMm: 0, yMm: 0, widthMm: 1000, heightMm: 1000 };
    expect(() => makeCellMap(big, { ...base, cellMm: 1 })).toThrow(/about 1 000 000 cells .* the most is 250 000\./);
  });
});

describe("nearest-cells fallback", () => {
  afterEach(() => vi.restoreAllMocks());
  // The last cell visited never has an unvisited neighbour, so any run given a fallback asks it at least once.
  const lookups = (o: CellDitherOptions) => {
    const spy = vi.spyOn(CellIndex.prototype, "nearestUnvisited");
    cellDitherMono(flat(0.3), grid, o);
    return spy.mock.calls.length;
  };
  for (const kernel of ["floyd-steinberg", "atkinson"] as const) {
    it(`square + ${kernel} never uses it`, () => expect(lookups({ ...base, kernel })).toBe(0));
  }
  it("geometric kernels use it: other families, squares by shape, and every non-scan order", () => {
    expect(lookups({ ...base, family: "hex" })).toBeGreaterThan(0);
    expect(lookups({ ...base, kernel: "geometric" })).toBeGreaterThan(0);
    for (const order of ["hilbert", "priority"] as const) expect(lookups({ ...base, kernel: "floyd-steinberg", order }), order).toBeGreaterThan(0);
  });
  it("shareByArea changes Voronoi output", () => {
    const o = { ...base, family: "voronoi" as const, cellMm: 3, relax: 0 };
    const ramp = Float64Array.from({ length: 60 * 60 }, (_, k) => (k % 60) / 59);
    expect(cellDitherMono(ramp, grid, { ...o, shareByArea: true }).assignment).not.toEqual(cellDitherMono(ramp, grid, o).assignment);
  });
});
