import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CellDitherOptions, CellMap, Frame, MoireOptions, Position } from "../src/index.ts";
import { cellDitherMono, DEFAULT_MOIRE, makeCellMap, MAX_CELLS, moireCells, moireEstimate, spacedThousands } from "../src/index.ts";
import { polygonArea } from "../src/cellmap/geometry.ts";
import { moirePieces } from "../src/cellmap/families/moire.ts";
import { expectCover } from "./helpers/cover.ts";

interface Stats { count: number; areaSum: number; mean: number; p10: number; p50: number; p90: number }
const fixture = JSON.parse(readFileSync(new URL("./fixtures/cell-families.json", import.meta.url), "utf8")) as {
  moire: Record<string, Stats>;
};

const base: CellDitherOptions = { family: "moire", cellMm: 1.5, relax: 0, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "scan", shareByArea: false };

/** numpy's default percentile: linear interpolation between the order statistics. */
function percentile(sorted: number[], p: number): number {
  const at = (p / 100) * (sorted.length - 1), lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

function stats(map: CellMap): Stats {
  const areas = [...map.areas].sort((a, b) => a - b);
  const sum = areas.reduce((s, a) => s + a, 0);
  return { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
}

// The fixture frame is 40 x 40 band widths, centred on the origin. A point (x, y) in band widths, as % of that frame.
const SIDE = 40;
const pct = (x: number, y: number): Position => [50 + (100 * x) / SIDE, 50 + (100 * y) / SIDE];
const GAP = 20.5;
const R3 = GAP / Math.sqrt(3);
const three = [Math.PI / 2, Math.PI / 2 + (2 * Math.PI) / 3, Math.PI / 2 + (4 * Math.PI) / 3].map((t) => pct(R3 * Math.cos(t), R3 * Math.sin(t)));

const VARIANTS: Record<string, Partial<MoireOptions>> = {
  moire: { a: pct(-GAP / 2, 0), b: pct(GAP / 2, 0) },
  "moire-three": { a: three[0], b: three[1], c: three[2] },
  "moire-lines": { a: pct(0, 0), cross: "lines" },
  "moire-uneven": { a: pct(-GAP / 2, 0), b: pct(GAP / 2, 0), spacingBMm: 1.5 },
};

describe("moiré", () => {
  it("has the brief's defaults", () => {
    expect(DEFAULT_MOIRE).toEqual({ a: [33, 50], b: [67, 50], cross: "rings", spacingMm: 1 });
  });

  for (const [name, o] of Object.entries(VARIANTS)) {
    it(`${name} matches its fixture (count and mean to 2%), at spacing 1 and 1.5 mm`, () => {
      const want = fixture.moire[name]!;
      for (const s of [1, 1.5]) {
        const frame: Frame = { xMm: 0, yMm: 0, widthMm: SIDE * s, heightMm: SIDE * s };
        const spacing = { spacingMm: s, ...(o.spacingBMm ? { spacingBMm: o.spacingBMm * s } : {}) };
        const got = stats(makeCellMap(frame, { ...base, moire: { ...o, ...spacing } }));
        const k = s * s;
        console.log(`${name} @ ${s}: count ${got.count}/${want.count}, mean ${(got.mean / k).toFixed(6)}/${want.mean}, p10 ${(got.p10 / k).toFixed(6)}/${want.p10}, p50 ${(got.p50 / k).toFixed(6)}/${want.p50}, p90 ${(got.p90 / k).toFixed(6)}/${want.p90}`);
        // Python drops the same crumbs (moire-three loses 3e-6 band widths² of them), so the sums match too.
        expect(Math.abs(got.areaSum / k - want.areaSum)).toBeLessThan(1e-6);
        expect(Math.abs(got.count - want.count), `${name} count`).toBeLessThanOrEqual(0.02 * want.count);
        expect(Math.abs(got.mean / k - want.mean), `${name} mean`).toBeLessThanOrEqual(0.02 * want.mean);
      }
    });
  }

  it("identical centres give one ring set (concentric annuli), no NaN", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    const two = makeCellMap(frame, { ...base, moire: { a: [50, 50], b: [50, 50] } });
    const all = makeCellMap(frame, { ...base, moire: { a: [50, 50], b: [50, 50], c: [50, 50] } });
    expect(all.polygons).toEqual(two.polygons);
    for (const a of two.areas) expect(Number.isFinite(a) && a > 0).toBe(true);
    for (const ring of two.polygons) for (const [x, y] of ring) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    // Rings at 0.5 .. 9.5 mm lie inside the frame: the centre disc, then nine annuli, each cut in two.
    const inner = two.polygons.filter((r) => r.every(([x, y]) => Math.hypot(x - 10, y - 10) <= 9.5 + 1e-9));
    expect(inner.length).toBe(19);
    expectCover(two, frame, 1e-6);
  });

  it("centres placed so rings are tangent (to 1e-7 mm, or exactly): area sum = frame area to 1e-6", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 40, heightMm: 40 };
    // Centres 20 mm apart: ring a of A and ring b of B touch outside when a + b + 1 = 20, inside when |a - b| = 20.
    for (const delta of [1e-7, -1e-7, 0]) {
      for (const deg of [0, 37, 90]) {
        const t = (deg * Math.PI) / 180, d = (20 + delta) / 2;
        const a = pct(-d * Math.cos(t), -d * Math.sin(t)), b = pct(d * Math.cos(t), d * Math.sin(t));
        // Cells plus the crumbs dropped (under 1e-6 mm² each, as in Python) make up the frame.
        const { cells, droppedMm2 } = moirePieces(frame, { ...DEFAULT_MOIRE, a, b });
        const sum = cells.reduce((s, c) => s + polygonArea(c), 0);
        expect(Math.abs(sum + droppedMm2 - 1600), `delta ${delta} at ${deg}°`).toBeLessThanOrEqual(1e-6);
        if (droppedMm2 > 1e-9) console.log(`tangent, delta ${delta} at ${deg}°: dropped ${droppedMm2} mm²`);
        expectCover(makeCellMap(frame, { ...base, moire: { a, b } }), frame, 1e-5);
      }
    }
    // Lines 2 mm apart touch rings round A at their top and bottom points (y = 2k + 0.5 = r), or miss by 1e-7 mm.
    for (const spacingBMm of [2, 2 + 1e-7, 2 - 1e-7]) {
      const o = { ...DEFAULT_MOIRE, a: [50, 50] as Position, cross: "lines" as const, spacingBMm };
      const { cells, droppedMm2 } = moirePieces(frame, o);
      const sum = cells.reduce((s, c) => s + polygonArea(c), 0);
      expect(Math.abs(sum + droppedMm2 - 1600), `lines ${spacingBMm}`).toBeLessThanOrEqual(1e-6);
      if (droppedMm2 > 1e-9) console.log(`tangent lines ${spacingBMm}: dropped ${droppedMm2} mm²`);
      expectCover(makeCellMap(frame, { ...base, moire: o }), frame, 1e-5);
    }
  });

  it("moiré covers A4 and the strip, every variant", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const [name, o] of Object.entries<Partial<MoireOptions>>({ default: {}, ...VARIANTS })) {
      for (const [frame, s] of frames) {
        const map = makeCellMap(frame, { ...base, moire: { ...o, spacingMm: s, ...(o.spacingBMm ? { spacingBMm: 1.5 * s } : {}) } });
        const dropped = expectCover(map, frame, 1e-4);
        if (Math.abs(dropped) > 1e-9 * frame.widthMm * frame.heightMm) console.log(`${name} on ${frame.widthMm} x ${frame.heightMm}: dropped ${dropped} mm²`);
      }
    }
  }, 60_000);

  it("centres outside the frame and a capped ring count still cover", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 40, heightMm: 30 };
    expectCover(makeCellMap(frame, { ...base, moire: { a: [-20, 120], b: [130, -10] } }), frame, 1e-6);
    // One ring each, far apart: the two discs, and the rest of the frame (cut where it had holes).
    const within = (cells: Position[][], r: number) =>
      cells.filter((c) => c.every(([x, y]) => Math.min(Math.hypot(x - 13.2, y - 15), Math.hypot(x - 26.8, y - 15)) <= r + 1e-9)).length;
    const one = makeCellMap(frame, { ...base, moire: { rings: 1 } });
    expect(within(one.polygons, 0.5)).toBe(2);
    expect(one.polygons.length).toBeLessThanOrEqual(2 + 3);
    expectCover(one, frame, 1e-6);
    // Three rings each: a disc and two annuli (each cut in two) round each centre, and no ring past 2.5 mm.
    const capped = moireCells(frame, { ...DEFAULT_MOIRE, rings: 3 });
    expect(within(capped, 2.5)).toBe(10);
    expect(capped.length).toBeLessThanOrEqual(10 + 3);
  });

  it("ignores the cell size, and sets the row pitch to the ring spacing", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 30, heightMm: 20 };
    const a = makeCellMap(frame, { ...base, cellMm: 0.01, moire: { spacingMm: 2 } });
    const b = makeCellMap(frame, { ...base, cellMm: 5, moire: { spacingMm: 2 } });
    expect(a.polygons).toEqual(b.polygons);
    expect(a.rowPitchMm).toBe(2);
    expect(makeCellMap(frame, { ...base }).polygons).toEqual(makeCellMap(frame, { ...base, moire: DEFAULT_MOIRE }).polygons);
  });

  it("a ring spacing that makes too many cells is refused, in the existing message style", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 };
    let message = "";
    try { makeCellMap(frame, { ...base, moire: { spacingMm: 0.2 } }); } catch (e) { message = (e as Error).message; }
    const n = Number(/about ([\d ]+) cells/.exec(message)?.[1]?.replace(/ /g, ""));
    expect(n).toBeGreaterThan(MAX_CELLS);
    expect(message).toBe(`Ring spacing 0.2 mm makes about ${spacedThousands(n)} cells on this picture; the most is ${spacedThousands(MAX_CELLS)}. Make the ring spacing bigger.`);
    expect(() => makeCellMap(frame, { ...base, moire: { spacingMm: 0 } })).toThrow("Ring spacing 0 mm is not a size. Use a number above zero.");
    // A spacing far too fine is refused at once, without listing its rings.
    const t = performance.now();
    expect(() => makeCellMap(frame, { ...base, moire: { spacingMm: 1e-6, c: [50, 10] } })).toThrow(/^Ring spacing 0.000001 mm makes about [\d ]+ cells/);
    expect(performance.now() - t).toBeLessThan(100);
  });

  it("the estimate is near the real count", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: SIDE, heightMm: SIDE };
    for (const [name, o] of Object.entries(VARIANTS)) {
      const n = moireEstimate(frame, { ...DEFAULT_MOIRE, ...o }), want = fixture.moire[name]!.count;
      console.log(`${name}: estimate ${n} for a fixture count of ${want}`);
      expect(n / want).toBeGreaterThan(0.8);
      expect(n / want).toBeLessThan(1.5);
    }
  });
});

describe("moiré dithering", () => {
  it("the Hilbert order ignores the hidden cell size", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 30, heightMm: 30 };
    const grid = { width: 60, height: 60, frame };
    const ink = new Float64Array(60 * 60).map((_, i) => (i % 60) / 59);
    const o: CellDitherOptions = { family: "moire", moire: { spacingMm: 1.5 }, cellMm: 1, relax: 8, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "hilbert", shareByArea: false };
    expect(cellDitherMono(ink, grid, o).assignment).toEqual(cellDitherMono(ink, grid, { ...o, cellMm: 15 }).assignment);
  });
});
