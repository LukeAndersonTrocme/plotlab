/**
 * Peak memory of one cell family: `tsx scripts/family-memory.ts <family> <name> <widthMm> <heightMm> <cellMm>`.
 * Prints one line of JSON: cells, seconds, peak RSS and heap after the build, in MB. Run each case in its own process,
 * since peak RSS is per process. `all` as the family runs every family in a child process each and prints a table.
 */
import { execFileSync } from "node:child_process";
import { makeCellMap } from "../packages/engine/src/cellmap/dither.ts";
import { PATTERNS, TILINGS } from "../packages/engine/src/cellmap/families/index.ts";

const [family, name, w, h, cell] = process.argv.slice(2);
if (family === "all") {
  const cases: [string, string][] = [...TILINGS.map((t): [string, string] => ["tiling", t.name]), ...PATTERNS.map((p): [string, string] => ["pattern", p.name]), ["dots", "-"]];
  const sizes: [string, string, string][] = [["210", "297", "1"], ["300", "40", "0.22"]];
  for (const [wm, hm, c] of sizes) {
    for (const [f, n] of cases) {
      try {
        const out = execFileSync(process.execPath, ["--max-old-space-size=8192", ...process.execArgv, process.argv[1]!, f, n, wm, hm, c], { encoding: "utf8", timeout: 600_000 });
        console.log(`${wm}x${hm}@${c}\t${f}\t${n}\t${out.trim()}`);
      } catch (e) {
        console.log(`${wm}x${hm}@${c}\t${f}\t${n}\tFAILED ${(e as Error).message.split("\n")[0]}`);
      }
    }
  }
} else {
  const t0 = performance.now();
  const map = makeCellMap({ xMm: 0, yMm: 0, widthMm: Number(w), heightMm: Number(h) }, {
    family: family as "tiling", tiling: name as never, pattern: name as never, cellMm: Number(cell), seed: 1,
  } as never);
  const s = (performance.now() - t0) / 1000;
  console.log(JSON.stringify({ cells: map.polygons.length, s: +s.toFixed(2), rssMB: Math.round(process.resourceUsage().maxRSS / 1024) }));
}
