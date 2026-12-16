import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CellDitherOptions, Frame, PatternName, TilingName } from "../src/index.ts";
import { makeCellMap, MAX_CELLS, PATTERNS, placeDiscs, spacedThousands, TILINGS } from "../src/index.ts";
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

const LINE_PATTERNS: PatternName[] = ["diamonds", "diamonds-two", "glass", "hex", "truchet", "zigzag", "hex-truchet", "flower", "spiral"];
const STACKED_PATTERNS: PatternName[] = ["rings", "waves", "squares", "triangles", "spirals", "mixed", "ripples"];

describe("line patterns", () => {
  const pattern: CellDitherOptions = { ...base, family: "pattern" };

  it("lists the built patterns, bosny's first, with the paper's titles", () => {
    expect(PATTERNS.map((p) => p.name)).toEqual([
      "diamonds", "diamonds-two", "glass", "hex", "rings",
      "truchet", "zigzag", "hex-truchet", "flower", "spiral", "waves", "squares", "triangles", "spirals", "mixed", "ripples",
    ]);
    expect(PATTERNS.filter((p) => p.by === "bosny").map((p) => p.name)).toEqual(["diamonds", "diamonds-two", "glass", "hex", "rings"]);
    expect(PATTERNS.find((p) => p.name === "rings")!.label).toBe("Overlapping rings");
    expect(PATTERNS.find((p) => p.name === "mixed")!.label).toBe("Stacked mixed shapes");
    expect(PATTERNS.find((p) => p.name === "diamonds")!.label).toBe("Nested diamonds");
    expect(PATTERNS.find((p) => p.name === "flower")!.label).toBe("Overlapping circles");
  });

  it("each line pattern matches the paper fixture: exactly when deterministic, count and mean within 5% when random", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const rows: string[] = [];
    for (const name of LINE_PATTERNS) {
      const want = fixture.families[name]!;
      const areas = [...makeCellMap(frame, { ...pattern, cellMm: fixture.cellMm, pattern: name }).areas].sort((a, b) => a - b);
      const sum = areas.reduce((s, a) => s + a, 0);
      const got = { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
      if (want.random) {
        const off = (["count", "mean"] as const).filter((k) => Math.abs(got[k] - want[k]) > 0.05 * want[k]);
        if (off.length) rows.push(`${name}: ${off.map((k) => `${k} ${got[k]}/${want[k]}`).join(", ")}`);
        continue;
      }
      const off = (["areaSum", "mean", "p10", "p50", "p90"] as const).filter((k) => Math.abs(got[k] - want[k]) > 1e-6);
      if (got.count !== want.count || off.length) rows.push(`${name}: count ${got.count}/${want.count}, ${off.map((k) => `${k} ${got[k]}/${want[k]}`).join(", ")}`);
    }
    expect(rows).toEqual([]);
  });

  it("each line pattern covers A4 portrait and a 300 x 40 strip", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const name of LINE_PATTERNS) {
      for (const [frame, cellMm] of frames) {
        const dropped = expectCover(makeCellMap(frame, { ...pattern, cellMm, pattern: name }), frame, 1e-4);
        if (Math.abs(dropped) > 1e-9 * frame.widthMm * frame.heightMm) console.log(`${name} on ${frame.widthMm} x ${frame.heightMm}: dropped ${dropped} mm²`);
      }
    }
  }, 120_000);

  it("the same seed gives the same Truchet cells, and another seed different ones", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    for (const name of ["truchet", "zigzag", "hex-truchet"] as const) {
      const a = makeCellMap(frame, { ...pattern, pattern: name, seed: 3 });
      expect(makeCellMap(frame, { ...pattern, pattern: name, seed: 3 }).polygons, name).toEqual(a.polygons);
      expect(makeCellMap(frame, { ...pattern, pattern: name, seed: 4 }).polygons, name).not.toEqual(a.polygons);
    }
  });

  it("an unknown or missing pattern name gets Nested diamonds", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    const want = makeCellMap(frame, { ...pattern, pattern: "diamonds" });
    expect(makeCellMap(frame, { ...pattern, pattern: "no-such-pattern" as PatternName }).polygons).toEqual(want.polygons);
    expect(makeCellMap(frame, { ...pattern, pattern: "constructor" as PatternName }).polygons).toEqual(want.polygons);
    expect(makeCellMap(frame, pattern).polygons).toEqual(want.polygons);
  });
});

describe("disc placing", () => {
  const frame: Frame = { xMm: 2, yMm: -1, widthMm: 30, heightMm: 20 };

  it("every placed centre is at least r from the others, inside the frame grown by r", () => {
    const d = 2, r = d / 2, c = placeDiscs(frame, d, 1);
    expect(c.length).toBeGreaterThan(100);
    for (const [x, y] of c) {
      expect(x).toBeGreaterThanOrEqual(frame.xMm - r);
      expect(x).toBeLessThan(frame.xMm + frame.widthMm + r);
      expect(y).toBeGreaterThanOrEqual(frame.yMm - r);
      expect(y).toBeLessThan(frame.yMm + frame.heightMm + r);
    }
    let closest = Infinity;
    for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(c[i]![0] - c[j]![0], c[i]![1] - c[j]![1]));
    expect(closest).toBeGreaterThanOrEqual(r);
  });

  it("places to saturation: no point of the frame is r or more from every centre, bar the sweep's grid", () => {
    const d = 2, r = d / 2, c = placeDiscs(frame, d, 1);
    let worst = 0;
    for (let x = frame.xMm; x <= frame.xMm + frame.widthMm; x += 0.1) {
      for (let y = frame.yMm; y <= frame.yMm + frame.heightMm; y += 0.1) {
        let near = Infinity;
        for (const [cx, cy] of c) near = Math.min(near, Math.hypot(cx - x, cy - y));
        worst = Math.max(worst, near);
      }
    }
    // The sweep tries one point in each r/6 square, so a gap a little over r can stay (the paper sees up to ~1.05 r).
    expect(worst).toBeLessThan(1.15 * r);
  });

  it("the same seed gives the same centres; seed 2 differs", () => {
    expect(placeDiscs(frame, 2, 1)).toEqual(placeDiscs(frame, 2, 1));
    expect(placeDiscs(frame, 2, 2)).not.toEqual(placeDiscs(frame, 2, 1));
  });
});

/**
 * The paper's own seed-to-seed spread (standard deviation) of each random stacked pattern's count and mean area on the
 * fixture frame: measured with its mosaics.py (fixtures branch, 31b001c) at seeds 1 to 8. The fixture is the seed-1
 * draw, so a port with other random numbers can only be held to it within that spread: the tolerance is two standard
 * deviations, and never under 5%.
 */
const PAPER_SPREAD: Partial<Record<PatternName, { count: number; mean: number }>> = {
  rings: { count: 32.6, mean: 0.0795 },
  squares: { count: 17.6, mean: 0.0417 },
  triangles: { count: 58.6, mean: 0.1404 },
  spirals: { count: 26.6, mean: 0.0684 },
  mixed: { count: 22.8, mean: 0.0528 },
  ripples: { count: 12.1, mean: 0.0306 },
};
const stackedTolerance = (name: PatternName, want: Stats) => ({
  count: Math.max(0.05, (2 * PAPER_SPREAD[name]!.count) / want.count),
  mean: Math.max(0.05, (2 * PAPER_SPREAD[name]!.mean) / want.mean),
});

describe("stacked patterns", () => {
  const pattern: CellDitherOptions = { ...base, family: "pattern" };

  it("each stacked pattern matches the paper fixture: exactly when deterministic (waves), count and mean within tolerance when random", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const rows: string[] = [];
    for (const name of STACKED_PATTERNS) {
      const want = fixture.families[name]!;
      const areas = [...makeCellMap(frame, { ...pattern, cellMm: fixture.cellMm, pattern: name }).areas].sort((a, b) => a - b);
      const sum = areas.reduce((s, a) => s + a, 0);
      const got = { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
      if (!want.random) {
        const off = (["areaSum", "mean", "p10", "p50", "p90"] as const).filter((k) => Math.abs(got[k] - want[k]) > 1e-6);
        if (got.count !== want.count || off.length) rows.push(`${name}: count ${got.count}/${want.count}, ${off.map((k) => `${k} ${got[k]}/${want[k]}`).join(", ")}`);
        continue;
      }
      const tol = stackedTolerance(name, want);
      const pct = (k: "count" | "mean") => `${((100 * (got[k] - want[k])) / want[k]).toFixed(1)}% (tolerance ${(100 * tol[k]).toFixed(1)}%)`;
      console.log(`${name}: count ${got.count}/${want.count} ${pct("count")}, mean ${got.mean.toFixed(4)}/${want.mean.toFixed(4)} ${pct("mean")}`);
      const off = (["count", "mean"] as const).filter((k) => Math.abs(got[k] - want[k]) > tol[k] * want[k]);
      if (off.length) rows.push(`${name}: ${off.map((k) => `${k} ${got[k]}/${want[k]}`).join(", ")}`);
    }
    expect(rows).toEqual([]);
  }, 60_000);

  it("each stacked pattern covers A4 portrait and a 300 x 40 strip, dropping under 1e-6 of the frame's area", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const name of STACKED_PATTERNS) {
      for (const [frame, cellMm] of frames) {
        const dropped = expectCover(makeCellMap(frame, { ...pattern, cellMm, pattern: name }), frame, 1e-6 * frame.widthMm * frame.heightMm);
        console.log(`${name} on ${frame.widthMm} x ${frame.heightMm} at ${cellMm} mm: dropped ${dropped.toExponential(2)} mm²`);
      }
    }
  }, 120_000);

  it("the same seed gives the same cells and another seed different ones; waves take no seed", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    for (const name of STACKED_PATTERNS) {
      const a = makeCellMap(frame, { ...pattern, pattern: name, seed: 3 });
      expect(makeCellMap(frame, { ...pattern, pattern: name, seed: 3 }).polygons, name).toEqual(a.polygons);
      const b = makeCellMap(frame, { ...pattern, pattern: name, seed: 4 }).polygons;
      if (name === "waves") expect(b, name).toEqual(a.polygons);
      else expect(b, name).not.toEqual(a.polygons);
    }
  }, 30_000);
});
