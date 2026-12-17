import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const helper = fileURLToPath(new URL("./helpers/build-family.ts", import.meta.url));

/**
 * #177: a 300 x 40 mm strip at 0.22 mm cells (just under MAX_CELLS) built in a Node with a 2 GB heap. Before the
 * families built over the frame's rectangle, these built over the disc round it and needed 3.5 to 6.5 GB. One family
 * per builder kind by default (hand-built tiles, a repeated arrangement, an Archimedean dual); SLOW=1 runs every family
 * #177 bounded to the rectangle. Not here: the stacked patterns, ripples and random dots, which already built over the
 * rectangle and peak in the region finder, and Penrose rhombs and the hat, still built over the disc (all #183).
 */
const ALL: [string, string][] = [
  ...["3-6-3-6", "4-8-8", "3-12-12", "4-6-12", "3-4-6-4", "3-3-3-4-4", "3-3-4-3-4", "3-3-3-3-6", "rhombille", "cairo", "floret", "kites",
    "herringbone", "basketweave", "two-squares", "scales", "penrose-kites", "ammann-beenker"].map((n): [string, string] => ["tiling", n]),
  ...["diamonds", "diamonds-two", "glass", "hex", "truchet", "zigzag", "hex-truchet", "flower", "spiral"].map((n): [string, string] => ["pattern", n]),
];
const QUICK = new Set(["truchet", "flower", "cairo"]);
const cases = process.env.SLOW ? ALL : ALL.filter(([, n]) => QUICK.has(n));

describe("cell family memory on a long strip near MAX_CELLS", () => {
  it.each(cases)("%s %s builds within a 2 GB heap", async (family, name) => {
    const { stdout } = await run(process.execPath, ["--max-old-space-size=2048", "--import", "tsx", helper, family, name, "300", "40", "0.22"], { timeout: 120_000 });
    expect(Number(stdout.trim())).toBeGreaterThan(200_000);
  }, 150_000);
});
