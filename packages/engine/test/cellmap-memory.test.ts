import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const helper = fileURLToPath(new URL("./helpers/build-family.ts", import.meta.url));

/**
 * #177, #183: a 300 x 40 mm strip at 0.22 mm cells (just under MAX_CELLS) built in a Node with a 2 GB heap. Before
 * the families built over the frame's rectangle, the tilings and line patterns needed 3.5 to 6.5 GB (#177); the
 * stacked patterns, ripples and random dots 1.9 to 7.3 GB of resident memory, most of it in cutting the frame and in
 * copying the cells (#183). A few quick families by default (hand-built tiles, a repeated arrangement, an Archimedean
 * dual, the waves and the hat); SLOW=1 runs every family listed, the stacked patterns taking up to a minute and a half
 * each. Their cells alone fill most of the heap: the stacked spirals' are 1.6 GB of it in Node.
 */
const ALL: [string, string][] = [
  ...["3-6-3-6", "4-8-8", "3-12-12", "4-6-12", "3-4-6-4", "3-3-3-4-4", "3-3-4-3-4", "3-3-3-3-6", "rhombille", "cairo", "floret", "kites",
    "herringbone", "basketweave", "two-squares", "scales", "penrose-rhombs", "penrose-kites", "ammann-beenker", "hat"].map((n): [string, string] => ["tiling", n]),
  ...["diamonds", "diamonds-two", "glass", "hex", "rings", "truchet", "zigzag", "hex-truchet", "flower", "spiral", "waves", "squares", "triangles",
    "spirals", "mixed", "ripples"].map((n): [string, string] => ["pattern", n]),
  ["dots", "-"],
];
const QUICK = new Set(["truchet", "flower", "cairo", "waves", "hat"]);
const cases = process.env.SLOW ? ALL : ALL.filter(([, n]) => QUICK.has(n));

describe("cell family memory on a long strip near MAX_CELLS", () => {
  it.each(cases)("%s %s builds within a 2 GB heap", async (family, name) => {
    const { stdout } = await run(process.execPath, ["--max-old-space-size=2048", "--import", "tsx", helper, family, name, "300", "40", "0.22"], { timeout: 300_000 });
    expect(Number(stdout.trim())).toBeGreaterThan(200_000);
  }, 330_000);
});
