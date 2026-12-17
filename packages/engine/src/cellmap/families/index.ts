/** The cell families beyond the classic grids: a registry of builders, and `familyCells` to cut a frame with one. */
import type { Frame } from "../../types.ts";
import { buildCellMap } from "../build.ts";
import { MAX_CELLS, spacedThousands, type CellDitherOptions } from "../dither.ts";
import type { CellMap } from "../types.ts";
import { ammannBeenker, hat, penroseKites, penroseRhombs } from "./aperiodic.ts";
import { dotsCells } from "./dots.ts";
import { fitToFrame, type UnitBuilder } from "./fit.ts";
import { jigsaw, lTromino, plus, quadtree } from "./irregular.ts";
import { diamonds, diamondsTwo, flower, glass, hex, hexTruchet, spiral, truchet, zigzag } from "./lines.ts";
import { archimedean, basketweave, dual, herringbone, scales, twoSquares } from "./periodic.ts";
import { DEFAULT_MOIRE, moireCells, moireEstimate, type MoireOptions } from "./moire.ts";
import { mixed, ripples, rings, spirals, squares, triangles, waves } from "./stacked.ts";

export { DOTS_A0, dotsCells, placeDiscs } from "./dots.ts";
export { DEFAULT_MOIRE, moireCells, moireEstimate, type MoireOptions } from "./moire.ts";
export { fitToFrame, type UnitBuild, type UnitBuilder } from "./fit.ts";

/** Every tiling in the gallery, in the gallery's order. */
export type TilingName =
  | "3-6-3-6" | "4-8-8" | "3-12-12" | "4-6-12" | "3-4-6-4" | "3-3-3-4-4" | "3-3-4-3-4" | "3-3-3-3-6"
  | "rhombille" | "cairo" | "floret" | "kites"
  | "herringbone" | "basketweave" | "two-squares" | "scales"
  | "penrose-rhombs" | "penrose-kites" | "ammann-beenker" | "hat"
  | "jigsaw" | "l-tromino" | "plus" | "quadtree";

export const DEFAULT_TILING: TilingName = "3-6-3-6";

const TILING_BUILDERS: Record<TilingName, { label: string; build: UnitBuilder }> = {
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
  "penrose-rhombs": { label: "Penrose rhombs", build: penroseRhombs },
  "penrose-kites": { label: "Penrose kites, darts", build: penroseKites },
  "ammann-beenker": { label: "Ammann–Beenker", build: ammannBeenker },
  hat: { label: "The hat", build: hat },
  jigsaw: { label: "Jigsaw", build: jigsaw },
  "l-tromino": { label: "L-trominoes", build: lTromino },
  plus: { label: "Plus pentominoes", build: plus },
  quadtree: { label: "Quadtree", build: quadtree },
};

/**
 * The tilings that are built, in the gallery's order: the list the step's menu is made from. Labels are the Python
 * gallery titles with `--` written as an en dash `–` (Ammann–Beenker).
 */
export const TILINGS: ReadonlyArray<{ name: TilingName; label: string }> = Object.entries(TILING_BUILDERS).map(([name, t]) => ({ name: name as TilingName, label: t!.label }));

/** Every pattern drawn from lines: bosny's five, then ours. Only those in `PATTERNS` are built so far. */
export type PatternName =
  | "diamonds" | "diamonds-two" | "glass" | "hex" | "rings"
  | "truchet" | "zigzag" | "hex-truchet" | "flower" | "spiral"
  | "waves" | "squares" | "triangles" | "spirals" | "mixed" | "ripples";

export const DEFAULT_PATTERN: PatternName = "diamonds";

const PATTERN_BUILDERS: Partial<Record<PatternName, { label: string; by: "bosny" | "plotlab"; build: UnitBuilder }>> = {
  diamonds: { label: "Nested diamonds", by: "bosny", build: diamonds },
  "diamonds-two": { label: "Two diamonds", by: "bosny", build: diamondsTwo },
  glass: { label: "Stained glass", by: "bosny", build: glass },
  hex: { label: "Hexagons", by: "bosny", build: hex },
  rings: { label: "Overlapping rings", by: "bosny", build: rings },
  truchet: { label: "Concentric Truchet", by: "plotlab", build: truchet },
  zigzag: { label: "Zigzag Truchet", by: "plotlab", build: zigzag },
  "hex-truchet": { label: "Hexagonal Truchet", by: "plotlab", build: hexTruchet },
  flower: { label: "Overlapping circles", by: "plotlab", build: flower },
  spiral: { label: "Spiral", by: "plotlab", build: spiral },
  waves: { label: "Waves", by: "plotlab", build: waves },
  squares: { label: "Stacked squares", by: "plotlab", build: squares },
  triangles: { label: "Stacked triangles", by: "plotlab", build: triangles },
  spirals: { label: "Stacked spirals", by: "plotlab", build: spirals },
  mixed: { label: "Stacked mixed shapes", by: "plotlab", build: mixed },
  ripples: { label: "Ripples", by: "plotlab", build: ripples },
};

/** The patterns that are built, bosny's first: the list the step's menu is made from. Labels are the paper's titles. */
export const PATTERNS: ReadonlyArray<{ name: PatternName; label: string; by: "bosny" | "plotlab" }> = Object.entries(PATTERN_BUILDERS).map(([name, p]) => ({ name: name as PatternName, label: p!.label, by: p!.by }));

/** The registry entry for a name, if the registry has one of its own (never an Object prototype key). */
const pick = <T,>(registry: Partial<Record<string, T>>, name: string | undefined): T | undefined =>
  name !== undefined && Object.hasOwn(registry, name) ? registry[name] : undefined;

/**
 * Cut the frame into cells of one of the families in the registry (`tiling` and `pattern` so far), or random dots.
 * An unknown tiling or pattern gets the default.
 */
export function familyCells(frame: Frame, o: Pick<CellDitherOptions, "family" | "cellMm" | "seed" | "tiling" | "pattern">): CellMap {
  if (o.family === "dots") {
    const map = buildCellMap(dotsCells(frame, o.cellMm, o.seed), frame, { tolMm: 1e-6 * o.cellMm });
    map.rowPitchMm = o.cellMm;
    return map;
  }
  let build: UnitBuilder;
  if (o.family === "tiling") build = (pick(TILING_BUILDERS, o.tiling) ?? TILING_BUILDERS[DEFAULT_TILING]!).build;
  else if (o.family === "pattern") build = (pick(PATTERN_BUILDERS, o.pattern) ?? PATTERN_BUILDERS[DEFAULT_PATTERN]!).build;
  else throw new Error(`The ${o.family} cell family is not available yet.`);
  const map = buildCellMap(fitToFrame(build, frame, o.cellMm, o.seed), frame, { tolMm: 1e-6 * o.cellMm });
  map.rowPitchMm = o.cellMm;
  return map;
}

/**
 * Cut the frame into moiré cells: `o` over `DEFAULT_MOIRE`. The ring spacing sets the cell size, so the cell count is
 * estimated from the rings, and a spacing that would make more than `MAX_CELLS` is refused before anything is built.
 */
export function moireMap(frame: Frame, o: Partial<MoireOptions> = {}): CellMap {
  const opts: MoireOptions = { ...DEFAULT_MOIRE };
  for (const [k, v] of Object.entries(o)) if (v !== undefined) (opts as unknown as Record<string, unknown>)[k] = v;
  const n = moireEstimate(frame, opts);
  if (n > MAX_CELLS) throw new Error(`Ring spacing ${opts.spacingMm} mm makes about ${spacedThousands(n)} cells on this picture; the most is ${spacedThousands(MAX_CELLS)}. Make the ring spacing bigger.`);
  const map = buildCellMap(moireCells(frame, opts), frame, { tolMm: 1e-6 * opts.spacingMm });
  map.rowPitchMm = opts.spacingMm;
  return map;
}
