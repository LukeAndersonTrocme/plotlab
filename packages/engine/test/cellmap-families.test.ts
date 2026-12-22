import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CellDitherOptions, Frame, PatternName, Position, TilingName } from "../src/index.ts";
import { makeCellMap, MAX_CELLS, PATTERNS, placeDiscs, spacedThousands, TILINGS } from "../src/index.ts";
import { polygonArea, polygonCentroid } from "../src/cellmap/geometry.ts";
import { mixed, ripples, ripplesFrom, rings, spirals, squares, stack, target, triangles, waves } from "../src/cellmap/families/stacked.ts";
import { penroseRhombs } from "../src/cellmap/families/aperiodic.ts";
import { jigsaw, lTromino, plus, quadtree } from "../src/cellmap/families/irregular.ts";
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

const APERIODIC: TilingName[] = ["penrose-rhombs", "penrose-kites", "ammann-beenker", "hat"];

const IRREGULAR: TilingName[] = ["jigsaw", "l-tromino", "plus", "quadtree"];

describe("periodic tilings", () => {
  it("lists the built tilings, in the paper's order, with its titles", () => {
    expect(TILINGS.map((t) => t.name)).toEqual([...PERIODIC, ...APERIODIC, ...IRREGULAR]);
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
    for (const { name } of TILINGS) {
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

describe("aperiodic tilings", () => {
  it("are listed after the periodic ones, with the paper's titles", () => {
    expect(TILINGS.slice(16, 20).map((t) => t.label)).toEqual(["Penrose rhombs", "Penrose kites, darts", "Ammann–Beenker", "The hat"]);
  });

  it("each aperiodic tiling matches the paper fixture exactly", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const rows: string[] = [];
    for (const name of APERIODIC) {
      const want = fixture.families[name]!;
      const areas = [...makeCellMap(frame, { ...base, cellMm: fixture.cellMm, tiling: name }).areas].sort((a, b) => a - b);
      const sum = areas.reduce((s, a) => s + a, 0);
      const got = { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
      const off = (["areaSum", "mean", "p10", "p50", "p90"] as const).filter((k) => Math.abs(got[k] - want[k]) > 1e-6);
      if (got.count !== want.count || off.length) rows.push(`${name}: count ${got.count}/${want.count}, ${off.map((k) => `${k} ${got[k]}/${want[k]}`).join(", ")}`);
    }
    expect(rows).toEqual([]);
  });

  it("each aperiodic tiling covers A4 portrait and a 300 x 40 strip", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const name of APERIODIC) {
      expect(TILINGS.some((t) => t.name === name), name).toBe(true);
      for (const [frame, cellMm] of frames) {
        const dropped = expectCover(makeCellMap(frame, { ...base, cellMm, tiling: name }), frame, 1e-4);
        expect(Math.abs(dropped), `${name} on ${frame.widthMm} x ${frame.heightMm}: dropped mm²`).toBeLessThanOrEqual(1e-9 * frame.widthMm * frame.heightMm);
      }
    }
  }, 60_000);

  it("Penrose rhombs grown for a big frame keep the small patch's tiles in the middle", () => {
    const key = (t: Position[]) => t.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).sort().join(" ");
    // Reach 65 is within the 9-step sun; reach 200 needs two more steps on a bigger sun.
    const small = penroseRhombs(65).tiles, big = penroseRhombs(200).tiles;
    expect(big.length).toBeGreaterThan(5 * small.length);
    const middle = (tiles: Position[][]) => new Set(tiles.filter((t) => t.every(([x, y]) => Math.hypot(x, y) < 60)).map(key));
    const inSmall = middle(small), inBig = middle(big);
    expect(inSmall.size).toBeGreaterThan(5000);
    expect([...inBig].filter((k) => !inSmall.has(k))).toEqual([]);
    expect(inBig.size).toBe(inSmall.size);
  });
});

describe("irregular tilings", () => {
  const stats = (frame: Frame, name: TilingName, seed = 1) => {
    const areas = [...makeCellMap(frame, { ...base, cellMm: fixture.cellMm, tiling: name, seed }).areas].sort((a, b) => a - b);
    const sum = areas.reduce((s, a) => s + a, 0);
    return { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
  };
  const fixtureFrame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };

  it("are listed last, with the paper's titles", () => {
    expect(TILINGS.slice(-4).map((t) => t.label)).toEqual(["Jigsaw", "L-trominoes", "Plus pentominoes", "Quadtree"]);
  });

  it("plus pentominoes match the paper fixture exactly", () => {
    const want = fixture.families.plus!, got = stats(fixtureFrame, "plus");
    expect(want.random).toBe(false);
    expect(got.count).toBe(want.count);
    for (const k of ["areaSum", "mean", "p10", "p50", "p90"] as const) expect(got[k], k).toBeCloseTo(want[k], 6);
  });

  it("L-trominoes match the paper fixture: count and mean within 5%", () => {
    const want = fixture.families["l-tromino"]!, got = stats(fixtureFrame, "l-tromino");
    expect(want.random).toBe(true);
    expect(Math.abs(got.count - want.count)).toBeLessThanOrEqual(0.05 * want.count);
    expect(Math.abs(got.mean - want.mean)).toBeLessThanOrEqual(0.05 * want.mean);
  });

  it("jigsaw matches the Python builder with the tab head at 0.29", () => {
    // At the Python's head depth of 0.3, two tabs bulging into one piece from neighbouring sides meet corner to corner
    // and pinch it at a point; the port's head is 0.29. These are the Python builder's statistics with the head at 0.29
    // on the fixture frame, seed 2 (its sampled unit area comes out at 1, the port's by construction).
    const want = { count: 892, areaSum: 1600, mean: 1.7937219730941707, p10: 0.012750000000000039, p50: 2.2499999999999987, p90: 2.6640000000000006 };
    const got = stats(fixtureFrame, "jigsaw", 2);
    expect(got.count).toBe(want.count);
    for (const k of ["areaSum", "mean", "p10", "p50", "p90"] as const) expect(got[k], k).toBeCloseTo(want[k], 6);
  });

  // The unit-area patch test below is what holds the quadtree's scale.
  it("quadtree: over seeds 1 to 4, the mean count and cell area match the paper's over seeds 1 to 8", () => {
    // One draw's count swings by about 14% (a depth-3 tree's leaf count has standard deviation 12.6 on a mean of 11.5),
    // so one seed cannot be held to 5%. The paper's mean and standard deviation over seeds 1 to 8 of
    // `mosaic("quadtree", 40, 40, 2.25)` (its mosaics.py, with the stress tiling's seed set); its seed-1 draw is the
    // fixture's 545 cells.
    const paper = { count: [714.75, 97.8], mean: [2.28, 0.3478] } as const;
    const counts: number[] = [], means: number[] = [];
    for (let seed = 1; seed <= PORT_SEEDS; seed++) {
      const got = stats(fixtureFrame, "quadtree", seed);
      counts.push(got.count);
      means.push(got.mean);
    }
    for (const [k, v] of [["count", counts], ["mean", means]] as const) {
      const [m, sd] = meanSd(v), [pm, psd] = paper[k];
      const limit = Math.max(0.03 * pm, 3 * Math.sqrt((sd * sd) / PORT_SEEDS + (psd * psd) / PAPER_SEEDS));
      console.log(`quadtree ${k}: ${m.toFixed(4)} vs paper ${pm} (${((100 * (m - pm)) / pm).toFixed(1)}%, limit ${((100 * limit) / pm).toFixed(1)}%)`);
      expect(Math.abs(m - pm), k).toBeLessThanOrEqual(limit);
    }
  });

  it("each builder's unit area is the mean area of its tiles over a big patch", () => {
    // Plus and L-trominoes are exact; a jigsaw's tabs move area between neighbours; a quadtree's mean leaf area is 1
    // only on average (about 0.9% spread over this patch's 14 000 roots).
    for (const [name, b, tol] of [["jigsaw", jigsaw, 1e-3], ["l-tromino", lTromino, 1e-9], ["plus", plus, 1e-9], ["quadtree", quadtree, 0.03]] as const) {
      const { tiles, unitArea } = b(200, 7, [200, 200]);
      expect(unitArea, name).toBe(b(4, 1).unitArea);
      const mean = tiles.reduce((s, t) => s + polygonArea(t), 0) / tiles.length;
      expect(Math.abs(mean / unitArea - 1), name).toBeLessThanOrEqual(tol);
    }
  });

  it("each irregular tiling covers A4 portrait and a 300 x 40 strip", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const name of IRREGULAR) {
      for (const [frame, cellMm] of frames) {
        const dropped = expectCover(makeCellMap(frame, { ...base, cellMm, tiling: name }), frame, 1e-4);
        expect(Math.abs(dropped), `${name} on ${frame.widthMm} x ${frame.heightMm}: dropped mm²`).toBeLessThanOrEqual(1e-9 * frame.widthMm * frame.heightMm);
      }
    }
  }, 60_000);

  it("the same seed gives the same cells and another seed different ones; plus pentominoes take no seed", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    for (const name of IRREGULAR) {
      const a = makeCellMap(frame, { ...base, tiling: name, seed: 3 });
      expect(makeCellMap(frame, { ...base, tiling: name, seed: 3 }).polygons, name).toEqual(a.polygons);
      const b = makeCellMap(frame, { ...base, tiling: name, seed: 4 }).polygons;
      if (name === "plus") expect(b, name).toEqual(a.polygons);
      else expect(b, name).not.toEqual(a.polygons);
    }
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
 * The paper's mean count and mean cell area (with their standard deviations) of each random stacked pattern on the
 * fixture frame (40 x 40 mm, 2.25 mm² cells), over seeds 1 to 8: measured with its mosaics.py (fixtures branch,
 * 31b001c, `mosaic(name, 40, 40, 2.25)` with the builder's seed set). The fixture file holds the seed-1 draw only.
 */
const PAPER_SEEDS = 8;
const PAPER_MEANS: Partial<Record<PatternName, { count: [number, number]; mean: [number, number] }>> = {
  rings: { count: [814.4, 32.6], mean: [1.9679, 0.0795] },
  squares: { count: [824.1, 17.6], mean: [1.9423, 0.0417] },
  triangles: { count: [818.5, 58.6], mean: [1.9648, 0.1404] },
  spirals: { count: [792.8, 26.6], mean: [2.0206, 0.0684] },
  mixed: { count: [846.6, 22.8], mean: [1.8913, 0.0528] },
  ripples: { count: [800.6, 12.1], mean: [1.9989, 0.0306] },
};
/** Seeds the port is averaged over (each costs a unit sample and a frame). */
const PORT_SEEDS = 4;

const meanSd = (v: number[]) => {
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  return [m, Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1))] as const;
};

describe("stacked patterns", () => {
  const pattern: CellDitherOptions = { ...base, family: "pattern" };

  it("on the paper's own targets and ripple seeds, the cells near the centre are the paper's", () => {
    const paper = JSON.parse(readFileSync(new URL("./fixtures/stacked-targets.json", import.meta.url), "utf8")) as {
      stacks: Record<string, { targets: [number, number, "circle" | "square" | "triangle" | "spiral", number, number][]; count: number; areaSum: number }>;
      ripples: { centres: [number, number][]; half: number; count: number; areaSum: number };
    };
    const near = (cells: [number, number][][]) => cells.filter((c) => Math.hypot(...polygonCentroid(c)) < 10).map(polygonArea);
    const check = (name: string, areas: number[], want: { count: number; areaSum: number }) => {
      expect(areas.length, name).toBe(want.count);
      expect(areas.reduce((s, a) => s + a, 0), name).toBeCloseTo(want.areaSum, 6);
    };
    for (const [name, { targets, ...want }] of Object.entries(paper.stacks)) {
      const ts = targets.map(([x, y, shape, k, turn], i) => target(x, y, shape, k, turn, shape === "spiral" && i % 2 === 1));
      check(name, near(stack(ts, 40, 40)), want);
    }
    const h = paper.ripples.half;
    check("ripples", near(ripplesFrom(paper.ripples.centres, 19, 19, [-h, -h, h, h])), paper.ripples);
  }, 30_000);

  it("given the frame, a stack and the ripples keep the same cells that meet it, in the same order (#183)", () => {
    const paper = JSON.parse(readFileSync(new URL("./fixtures/stacked-targets.json", import.meta.url), "utf8")) as {
      stacks: Record<string, { targets: [number, number, "circle" | "square" | "triangle" | "spiral", number, number][] }>;
      ripples: { centres: [number, number][]; half: number };
    };
    const fx = 9, fy = 4;
    const meets = (c: Position[]) => c.some(([x]) => x > -fx) && c.some(([x]) => x < fx) && c.some(([, y]) => y > -fy) && c.some(([, y]) => y < fy);
    for (const [name, { targets }] of Object.entries(paper.stacks)) {
      const ts = () => targets.map(([x, y, shape, k, turn], i) => target(x, y, shape, k, turn, shape === "spiral" && i % 2 === 1));
      const all = stack(ts(), 30, 30), framed = stack(ts(), 30, 30, [fx, fy]);
      expect(framed.length, name).toBeLessThan(all.length);
      expect(framed.filter(meets), name).toEqual(all.filter(meets));
    }
    const h = paper.ripples.half;
    const all = ripplesFrom(paper.ripples.centres, 19, 19, [-h, -h, h, h]), framed = ripplesFrom(paper.ripples.centres, 19, 19, [-h, -h, h, h], [fx, fy]);
    expect(framed.length).toBeLessThan(all.length);
    expect(framed.filter(meets)).toEqual(all.filter(meets));
  }, 30_000);

  it("each stacked builder's tiles are its own, no point shared, so fitToFrame may scale them in place (#183)", () => {
    const builders = { rings, waves, squares, triangles, spirals, mixed, ripples };
    for (const [name, build] of Object.entries(builders)) {
      const b = build(30, 1, [20, 8]), seen = new Set<Position>();
      let shared = 0;
      for (const t of b.tiles) {
        for (const p of t) {
          if (seen.has(p)) shared++;
          else seen.add(p);
        }
      }
      expect(b.fresh, name).toBe(true);
      expect(shared, name).toBe(0);
    }
  }, 30_000);

  it("waves match the paper fixture exactly", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const want = fixture.families.waves!;
    const areas = [...makeCellMap(frame, { ...pattern, cellMm: fixture.cellMm, pattern: "waves" }).areas].sort((a, b) => a - b);
    const sum = areas.reduce((s, a) => s + a, 0);
    const got = { count: areas.length, areaSum: sum, mean: sum / areas.length, p10: percentile(areas, 10), p50: percentile(areas, 50), p90: percentile(areas, 90) };
    expect(want.random).toBe(false);
    expect(got.count).toBe(want.count);
    for (const k of ["areaSum", "mean", "p10", "p50", "p90"] as const) expect(got[k], k).toBeCloseTo(want[k], 6);
  });

  it("each random stacked pattern's mean count and mean cell area over seeds match the paper's, within max(3%, 3 combined SE)", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const rows: string[] = [];
    for (const name of STACKED_PATTERNS.filter((n) => n !== "waves")) {
      const paper = PAPER_MEANS[name]!;
      const counts: number[] = [], means: number[] = [];
      for (let seed = 1; seed <= PORT_SEEDS; seed++) {
        const areas = makeCellMap(frame, { ...pattern, cellMm: fixture.cellMm, pattern: name, seed }).areas;
        counts.push(areas.length);
        means.push(areas.reduce((s, a) => s + a, 0) / areas.length);
      }
      for (const [k, v] of [["count", counts], ["mean", means]] as const) {
        const [m, sd] = meanSd(v), [pm, psd] = paper[k];
        const se = Math.sqrt((sd * sd) / PORT_SEEDS + (psd * psd) / PAPER_SEEDS), limit = Math.max(0.03 * pm, 3 * se);
        console.log(`${name} ${k}: ${m.toFixed(4)} vs paper ${pm} (${((100 * (m - pm)) / pm).toFixed(1)}%, limit ${((100 * limit) / pm).toFixed(1)}%)`);
        if (Math.abs(m - pm) > limit) rows.push(`${name} ${k}: ${m} vs ${pm}, limit ${limit}`);
      }
    }
    expect(rows).toEqual([]);
  }, 120_000);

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

// "Every placed centre is at least r from the others" is the disc-placing test above: the dots use placeDiscs as it is.
describe("random dots", () => {
  const dots: CellDitherOptions = { ...base, family: "dots" };

  it("dots match the fixture: count and mean within 3%", () => {
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const want = fixture.families.dots!;
    const areas = makeCellMap(frame, { ...dots, cellMm: fixture.cellMm }).areas;
    const count = areas.length, mean = areas.reduce((s, a) => s + a, 0) / count;
    console.log(`dots count ${count} vs ${want.count}, mean ${mean.toFixed(4)} vs ${want.mean}`);
    expect(Math.abs(count - want.count)).toBeLessThanOrEqual(0.03 * want.count);
    expect(Math.abs(mean - want.mean)).toBeLessThanOrEqual(0.03 * want.mean);
  });

  it("over seeds 1 to 4, the mean count and cell area match the paper's over seeds 1 to 8", () => {
    // The paper's mean and standard deviation over seeds 1 to 8 of `dots_polygons(40, 40, 2.25, seed)` (its tilings.py,
    // fixtures branch, 31b001c). The fixture file holds the seed-1 draw only.
    const paper = { count: [777.75, 15.69], mean: [2.0578, 0.0415] } as const;
    const frame: Frame = { xMm: 0, yMm: 0, ...fixture.frame };
    const counts: number[] = [], means: number[] = [];
    for (let seed = 1; seed <= PORT_SEEDS; seed++) {
      const areas = makeCellMap(frame, { ...dots, cellMm: fixture.cellMm, seed }).areas;
      counts.push(areas.length);
      means.push(areas.reduce((s, a) => s + a, 0) / areas.length);
    }
    for (const [k, v] of [["count", counts], ["mean", means]] as const) {
      const [m, sd] = meanSd(v), [pm, psd] = paper[k];
      const limit = Math.max(0.03 * pm, 3 * Math.sqrt((sd * sd) / PORT_SEEDS + (psd * psd) / PAPER_SEEDS));
      console.log(`dots ${k}: ${m.toFixed(4)} vs paper ${pm} (${((100 * (m - pm)) / pm).toFixed(1)}%, limit ${((100 * limit) / pm).toFixed(1)}%)`);
      expect(Math.abs(m - pm), k).toBeLessThanOrEqual(limit);
    }
  });

  it("dots cover A4 and the strip with no dropped area", () => {
    const frames: [Frame, number][] = [[{ xMm: 0, yMm: 0, widthMm: 210, heightMm: 297 }, 3], [{ xMm: 5, yMm: -3, widthMm: 300, heightMm: 40 }, 1.5]];
    for (const [frame, cellMm] of frames) {
      const dropped = expectCover(makeCellMap(frame, { ...dots, cellMm }), frame, 1e-9 * frame.widthMm * frame.heightMm);
      console.log(`dots on ${frame.widthMm} x ${frame.heightMm} at ${cellMm} mm: dropped ${dropped.toExponential(2)} mm²`);
    }
  }, 60_000);

  it("the same seed gives identical cells; seed 2 differs", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 20 };
    const a = makeCellMap(frame, { ...dots, seed: 1 });
    expect(makeCellMap(frame, { ...dots, seed: 1 }).polygons).toEqual(a.polygons);
    expect(makeCellMap(frame, { ...dots, seed: 2 }).polygons).not.toEqual(a.polygons);
  });

  it("a cell size over MAX_CELLS is refused before anything is built", () => {
    const frame: Frame = { xMm: 0, yMm: 0, widthMm: 500, heightMm: 500 };
    expect(() => makeCellMap(frame, { ...dots, cellMm: 0.999999 })).toThrow(/Make the cell size bigger/);
  });
});
