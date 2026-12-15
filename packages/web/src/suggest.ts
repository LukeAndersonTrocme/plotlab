import { suggestPalette, type Source } from "@plotlab/engine";

/** "#hex name, #hex name": the text the cell dither's Palette field takes. A paint named by its hex is written as the hex. */
export function suggestText(source: Source, n: number, seed: number): string {
  if ("kind" in source) throw new Error("Suggest needs a picture: this source is not one");
  return suggestPalette(source, n, seed)
    .map((p) => (p.name === p.hex ? p.hex : `${p.hex} ${p.name}`))
    .join(", ");
}
