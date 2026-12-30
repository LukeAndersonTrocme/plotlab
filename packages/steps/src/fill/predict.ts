import type { CellMark } from "@plotlab/engine";
import { bandPattern, shapeTexture, type FillParams, type Texture } from "./index.ts";

/** What Fill draws in whole cells (Cell dither with pens): solid ink, lines this far apart, or a texture whose colour can't be predicted. */
export type FillMark = CellMark | { kind: "other"; texture: Exclude<Texture, "solid" | "lines"> };

/** Whole cells are band 2 of 2, at full tone. Asks the same functions Fill draws with, so per-band settings count. */
export function wholeCellMark(given: FillParams): FillMark {
  const p: FillParams = given.kind === "mixed" ? { ...given, cumulative: false, skipLightest: false } : given;
  const texture = shapeTexture(2, 1, p);
  if (texture === "solid") return { kind: "solid" };
  if (texture === "lines") return { kind: "lines", spacingMm: Number(bandPattern(2, 1, 2, p).spacing.toFixed(4)) };
  return { kind: "other", texture };
}
