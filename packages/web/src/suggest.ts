import { suggestPalette, suggestPens, type Paint, type PenChoice, type Pipeline, type Recipe, type Source } from "@plotlab/engine";

/** "#hex name, #hex name": the text the cell dither's Palette field takes. A paint named by its hex is written as the hex. */
export function suggestText(source: Source, n: number, seed: number): string {
  if ("kind" in source) throw new Error("Suggest needs a picture: this source is not one");
  const paints = suggestPalette(source, n, seed);
  if (paints.length < 2) throw new Error("The picture has only one colour, so there is no palette to suggest: write the paints yourself");
  return paints
    .map((p) => (p.name === p.hex ? p.hex : `${p.hex} ${p.name}`))
    .join(", ");
}

/**
 * Where a suggestion asked for by step `id` goes once the worker answers: that step's index in the recipe as it is now,
 * or null when it was removed or is no longer a cell dither (the recipe can change during the round trip).
 */
export function suggestTarget(recipe: Recipe, id: string): number | null {
  const at = recipe.steps.findIndex((s) => s.id === id);
  return at >= 0 && recipe.steps[at]!.step === "cell-dither" ? at : null;
}

/** The pens that suit the picture as it reaches step `step`: the steps before it run (or are reused), and none after. */
export async function rankPens(pipeline: Pipeline, src: { source: Source; key: string }, ask: { recipe: Recipe; step: string; pens: Array<{ id: string; paint: Paint }>; paper: Paint; n: number }): Promise<PenChoice> {
  const at = ask.recipe.steps.findIndex((s) => s.id === ask.step);
  const { output } = await pipeline.run(src.source, ask.recipe, { sourceKey: src.key, before: (i) => i < at });
  if (output.kind !== "image") throw new Error("Suggest needs a picture: this source is not one");
  return suggestPens(output, ask.pens, ask.paper, ask.n);
}
