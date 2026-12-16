import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CellDitherOptions, Frame, TilingName } from "../src/index.ts";
import { makeCellMap, MAX_CELLS, spacedThousands, TILINGS } from "../src/index.ts";
import { expectCover } from "./helpers/cover.ts";

interface Stats { count: number; areaSum: number; mean: number; p10: number; p50: number; p90: number; random: boolean }
const fixture = JSON.parse(readFileSync(new URL("./fixtures/cell-families.json", import.meta.url), "utf8")) as {
  frame: { widthMm: number; heightMm: number };
  cellMm: number;
  families: Record<string, Stats>;
};

const base: CellDitherOptions = { family: "tiling", cellMm: 1.5, relax: 0, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "scan", shareByArea: false };

/** numpy's default percentile: linear interpolation between the order statistics. */
function percentile(sorted: number[], p: number): number {
  const at = (p / 100) * (sorted.length - 1), lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

const PERIODIC: TilingName[] = [
  "3-6-3-6", "4-8-8", "3-12-12", "4-6-12", "3-4-6-4", "3-3-3-4-4", "3-3-4-3-4", "3-3-3-3-6",
  "rhombille", "cairo", "floret", "kites", "herringbone", "basketweave", "two-squares", "scales",
];

describe("periodic tilings", () => {
  it("lists the built tilings, in the paper's order, with its titles", () => {
    expect(TILINGS.map((t) => t.name)).toEqual(PERIODIC);
    expect(TILINGS.find((t) => t.name === "3-3-4-3-4")!.label).toBe("3.3.4.3.4");
    expect(TILINGS.find((t) => t.name === "scales")!.label).toBe("Fish scales");
  });

  it("each periodic tiling matches the paper fixture", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const rows: string[] = [];
    for (const name of PERIODIC) {
      const want = fixture.families[name]!;
      const areas = [...makeCellMap(frame, { ...base, cellMm: fixture.cellMm, tiling: name }).areas].sort((a, b) => a - b);
      const sum = areas.reduce((s, a) => s + a, 0);
      const got = { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
      const off = (["areaSum", "mean", "p10", "p50", "p90"] as const).filter((k) => Math.abs(got[k] - want[k]) > 1e-6);
      if (got.count !== want.count || off.length) rows.push(`${name}: count ${got.count}/${want.count}, ${off.map((k) => `${k} ${got[k]}/${want[k]}`).join(", ")}`);
    }
    expect(rows).toEqual([]);
  });

  it("each periodic tiling covers A4 portrait and a 300 x 40 strip", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const name of PERIODIC) {
      for (const [frame, cellMm] of frames) {
        const dropped = expectCover(makeCellMap(frame, { ...base, cellMm, tiling: name }), frame, 1e-4);
        if (Math.abs(dropped) > 1e-9 * frame.widthMm * frame.heightMm) console.log(`${name} on ${frame.widthMm} x ${frame.heightMm}: dropped ${dropped} mm²`);
      }
    }
  });

  it("the largest cell size on a 10 x 10 mm frame gives at least one cell", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 10, heightMm: 10 };
    for (const name of PERIODIC) {
      const map = makeCellMap(frame, { ...base, cellMm: 20, tiling: name });
      expect(map.polygons.length, name).toBeGreaterThanOrEqual(1);
      expectCover(map, frame, 1e-6);
    }
  });

  it("a cell size just over MAX_CELLS is refused with the existing message, and one just under is not", () => {
    // 500 x 500 mm at 1 mm is exactly MAX_CELLS by the estimate; a hair smaller makes it one more.
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 500, heightMm: 500 };
    const over = 0.999999, n = Math.ceil((500 * 500) / (over * over));
    expect(n).toBe(MAX_CELLS + 1);
    expect(() => makeCellMap(frame, { ...base, cellMm: over, tiling: "basketweave" })).toThrow(
      `Cell size ${over} mm makes about ${spacedThousands(n)} cells on this picture; the most is ${spacedThousands(MAX_CELLS)}. Make the cell size bigger.`,
    );
    // Just under (an estimate of exactly MAX_CELLS) builds: basketweave is the quickest tiling to build at this size.
    expect(makeCellMap(frame, { ...base, cellMm: 1, tiling: "basketweave" }).polygons.length).toBeGreaterThan(MAX_CELLS * 0.99);
  }, 30_000);

  it("an unknown tiling name falls back to the default", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    const want = makeCellMap(frame, { ...base, tiling: "3-6-3-6" });
    const got = makeCellMap(frame, { ...base, tiling: "no-such-tiling" as TilingName });
    expect(got.polygons).toEqual(want.polygons);
    expect(makeCellMap(frame, base).polygons).toEqual(want.polygons);
  });
});
