import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_HPGL } from "@plotlab/engine";
import { describe, expect, it } from "vitest";
import { TEST_PAPER, testPlotHpgl, testPlots } from "../src/index.ts";
import { testPlotFiles } from "./testplot-files.ts";

const root = join(import.meta.dirname, "../../..");

describe("machine test plots", () => {
  it("five plots, in test order, all on the paper", () => {
    const plots = testPlots();
    expect(plots.map((t) => t.name)).toEqual(["1-origin", "2-scale", "3-corners", "4-speed", "5-drawing"]);
    for (const t of plots)
      for (const l of t.plot.layers)
        for (const p of l.paths)
          for (const [x, y] of p) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(TEST_PAPER.widthMm);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(TEST_PAPER.heightMm);
          }
  });

  it("the speed ladder is one file that sets each row's speed before drawing it", () => {
    const ladder = testPlots().find((t) => t.name === "4-speed")!;
    const text = testPlotHpgl(ladder, DEFAULT_HPGL);
    expect(text.startsWith("IN;\nSP1;\nVS5;\n")).toBe(true);
    expect(text.match(/VS\d+;/g)).toEqual(["VS5;", "VS10;", "VS20;", "VS30;", "VS45;"]);
    expect(text.match(/IN;/g)).toHaveLength(1);
  });

  it("the scale square is 4000 units (100 mm) a side", () => {
    const text = testPlotHpgl(testPlots().find((t) => t.name === "2-scale")!, DEFAULT_HPGL);
    // Default axes: paper (40, 40) → (1600, (297-40)*40) = (1600, 10280).
    expect(text).toContain("PU1600,10280;\nPD5600,10280,5600,6280,1600,6280,1600,10280;");
  });

  it("the committed files are up to date (pnpm --filter @plotlab/machines gen:test-plots)", () => {
    for (const f of testPlotFiles()) expect(readFileSync(join(root, f.path), "utf8"), f.path).toBe(f.text);
  });
});
