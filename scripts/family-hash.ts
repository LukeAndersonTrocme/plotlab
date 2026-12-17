/**
 * A hash of every family's cells on a few frames: `tsx scripts/family-hash.ts`. Each line is frame, family, name,
 * cell count and a hash of the cells' rings (points to 9 decimals, the rings sorted), so two runs show whether a
 * change moved any cell.
 */
import { createHash } from "node:crypto";
import { makeCellMap } from "../packages/engine/src/cellmap/dither.ts";
import { PATTERNS, TILINGS } from "../packages/engine/src/cellmap/families/index.ts";

const frames: [number, number, number, number, number][] = [[0, 0, 40, 40, 1.5], [3, 5, 120, 20, 0.6], [0, 0, 210, 297, 3]];
const cases: [string, string][] = [...TILINGS.map((t): [string, string] => ["tiling", t.name]), ...PATTERNS.map((p): [string, string] => ["pattern", p.name]), ["dots", "-"]];
for (const [x, y, w, h, c] of frames) {
  for (const [family, name] of cases) {
    const map = makeCellMap({ xMm: x, yMm: y, widthMm: w, heightMm: h }, { family, tiling: name, pattern: name, cellMm: c, seed: 1 } as never);
    const rings = map.polygons.map((p) => p.map(([a, b]) => `${a.toFixed(9)},${b.toFixed(9)}`).join(" ")).sort();
    console.log(`${w}x${h}@${c}\t${family}\t${name}\t${map.polygons.length}\t${createHash("sha1").update(rings.join("\n")).digest("hex").slice(0, 12)}`);
  }
}
