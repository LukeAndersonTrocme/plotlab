/**
 * Draws the preset gallery's example pictures (#110): the presets whose slow (on-demand) steps
 * the gallery skips on your picture, run in full on the sample and drawn the way the gallery
 * draws a tile (`renderThumbnail`). Writes packages/web/public/presets/<id>.png. Run after
 * changing one of those presets, or the sample:
 *   pnpm --filter @plotlab/web preset-examples
 * A test fails while a picture is missing.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { encodePng, enterAt, inkFor, Pipeline, renderThumbnail, type Recipe } from "@plotlab/engine";
import { applyPreset, createRegistry } from "@plotlab/steps";
import { readImage } from "../../cli/src/io.ts";
import { defaultRecipe } from "../src/defaults.ts";
import { BUILD_OWN, galleryItems } from "../src/gallery.ts";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const registry = createRegistry();
const sample = readImage(join(web, "public/sample-mona-lisa.jpg"));
/** The gallery's largest tile side (App's `gallerySide`). */
const SIDE = 400;
// The default page, as a fresh visit's gallery draws its other tiles.
const base: Recipe = defaultRecipe();
const fit = (r: Recipe) => ({ recipe: enterAt(r, "image", registry).recipe, note: null });

for (const item of galleryItems(base, fit)) {
  if (item.id === BUILD_OWN || !item.example) continue;
  const recipe = fit(applyPreset(base, item.id)).recipe;
  const { output } = await new Pipeline(registry).run(sample, recipe, { sourceKey: "sample" });
  const s = { paper: recipe.paper, inks: recipe.inks, inkFor: (id: string) => inkFor(recipe, id), passOrder: recipe.passOrder };
  const t = renderThumbnail(output, s, SIDE);
  const path = join(web, "public", item.example);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePng({ width: t.width, height: t.height, format: "rgba", data: t.rgba }));
  console.log(`${item.example}  ${t.width}×${t.height}`);
}
