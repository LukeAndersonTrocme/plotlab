import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRecipe, Pipeline } from "@plotlab/engine";
import { createRegistry } from "@plotlab/steps";
import { describe, expect, it } from "vitest";
import { batchImage } from "../../web/src/batch.ts";
import { defaultRecipe } from "../../web/src/defaults.ts";
import { readSource } from "../src/io.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const main = join(root, "packages", "cli", "src", "main.ts");

describe("batch and the CLI write the same bytes", () => {
  // PNG only: a JPEG may differ, because the browser and jpeg-js decode it slightly differently (see #222).
  it("for several PNGs", async () => {
    const dir = mkdtempSync(join(tmpdir(), "plotlab-batch-"));
    const names = ["gradient", "shapes"];
    for (const n of names) copyFileSync(join(root, "golden", "fixtures", `${n}.png`), join(dir, `${n}.png`));
    const recipePath = join(dir, "recipe.in.json");
    writeFileSync(recipePath, JSON.stringify(defaultRecipe()));
    const out = join(dir, "out");
    const r = spawnSync(process.execPath, ["--import", "tsx", main, "run", recipePath, "-i", join(dir, "*.png"), "-o", out], { cwd: root, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    const registry = createRegistry();
    // The recipe as the CLI (and the app, on Open) loads it: normalised, so the embedded copy matches.
    const recipe = loadRecipe(JSON.parse(readFileSync(recipePath, "utf8")), registry).recipe;
    for (const n of names) {
      const res = await batchImage(new Pipeline(registry), readSource(join(dir, `${n}.png`)), { key: n, name: `${n}.png`, stem: n, recipe, format: "svg", registry });
      if (!res.ok) throw new Error(res.reason);
      expect(res.entries.length).toBeGreaterThan(0);
      for (const e of res.entries) {
        const file = readFileSync(join(out, e.path));
        expect(file.equals(Buffer.from(typeof e.data === "string" ? new TextEncoder().encode(e.data) : e.data))).toBe(true);
      }
    }
  }, 60_000);
});
