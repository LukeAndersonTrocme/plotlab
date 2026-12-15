/**
 * Writes the machine test plots (HPGL + an SVG preview of each) for every HPGL profile into
 * docs/machines/<profile>/files/. Run after changing a profile or the test plots:
 *   pnpm --filter @plotlab/machines gen:test-plots
 * A test fails while the committed files are stale.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { testPlotFiles } from "../test/testplot-files.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
for (const f of testPlotFiles()) {
  const path = join(root, f.path);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, f.text);
  console.log(f.path);
}
