/** The cell families beyond the classic grids: a registry of builders, and `familyCells` to cut a frame with one. */
import type { Frame } from "../../types.ts";
import { buildCellMap } from "../build.ts";
import type { CellDitherOptions } from "../dither.ts";
import type { CellMap } from "../types.ts";
import { fitToFrame, type UnitBuilder } from "./fit.ts";
import { archimedean, basketweave, dual, herringbone, scales, twoSquares } from "./periodic.ts";

export { fitToFrame, type UnitBuild, type UnitBuilder } from "./fit.ts";

/** Every tiling in the gallery, in the gallery's order. Only those in `TILINGS` are built so far. */
export type TilingName =
  | "3-6-3-6" | "4-8-8" | "3-12-12" | "4-6-12" | "3-4-6-4" | "3-3-3-4-4" | "3-3-4-3-4" | "3-3-3-3-6"
  | "rhombille" | "cairo" | "floret" | "kites"
  | "herringbone" | "basketweave" | "two-squares" | "scales"
  | "penrose-rhombs" | "penrose-kites" | "ammann-beenker" | "hat"
  | "jigsaw" | "l-tromino" | "plus" | "quadtree";

export const DEFAULT_TILING: TilingName = "3-6-3-6";

const TILING_BUILDERS: Partial<Record<TilingName, { label: string; build: UnitBuilder }>> = {
  "3-6-3-6": { label: "3.6.3.6", build: archimedean("3-6-3-6") },
  "4-8-8": { label: "4.8.8", build: archimedean("4-8-8") },
  "3-12-12": { label: "3.12.12", build: archimedean("3-12-12") },
  "4-6-12": { label: "4.6.12", build: archimedean("4-6-12") },
  "3-4-6-4": { label: "3.4.6.4", build: archimedean("3-4-6-4") },
  "3-3-3-4-4": { label: "3.3.3.4.4", build: archimedean("3-3-3-4-4") },
  "3-3-4-3-4": { label: "3.3.4.3.4", build: archimedean("3-3-4-3-4") },
  "3-3-3-3-6": { label: "3.3.3.3.6", build: archimedean("3-3-3-3-6") },
  rhombille: { label: "Rhombille", build: dual("3-6-3-6") },
  cairo: { label: "Cairo pentagons", build: dual("3-3-4-3-4") },
  floret: { label: "Floret pentagons", build: dual("3-3-3-3-6") },
  kites: { label: "Kites", build: dual("3-4-6-4") },
  herringbone: { label: "Herringbone", build: herringbone },
  basketweave: { label: "Basketweave", build: basketweave },
  "two-squares": { label: "Two squares", build: twoSquares },
  scales: { label: "Fish scales", build: scales },
};

/**
 * The tilings that are built, in the gallery's order: the list the step's menu is made from. Labels are the Python
 * gallery titles with `--` written as an en dash `–` (Ammann–Beenker, when it lands).
 */
export const TILINGS: ReadonlyArray<{ name: TilingName; label: string }> = Object.entries(TILING_BUILDERS).map(([name, t]) => ({ name: name as TilingName, label: t!.label }));

/** Cut the frame into cells of one of the families in the registry (`tiling` so far). An unknown tiling gets the default. */
export function familyCells(frame: Frame, o: Pick<CellDitherOptions, "family" | "cellMm" | "seed" | "tiling">): CellMap {
  if (o.family !== "tiling") throw new Error(`The ${o.family} cell family is not available yet.`);
  const t = (o.tiling && TILING_BUILDERS[o.tiling]) || TILING_BUILDERS[DEFAULT_TILING]!;
  const map = buildCellMap(fitToFrame(t.build, frame, o.cellMm, o.seed), frame, { tolMm: 1e-6 * o.cellMm });
  map.rowPitchMm = o.cellMm;
  return map;
}
