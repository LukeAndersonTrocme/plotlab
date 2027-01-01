import { defaultParams, retarget, withStepIds, withStepInks, type AnyStep, type Recipe, type RecipeStep, type TargetRequest } from "@plotlab/engine";
import { bands } from "./bands/index.ts";
import { cells } from "./cells/index.ts";
import { centerline } from "./centerline/index.ts";
import { cmyk } from "./cmyk/index.ts";
import { dither } from "./dither/index.ts";
import { fill } from "./fill/index.ts";
import { levels } from "./levels/index.ts";
import { outlines } from "./outlines/index.ts";
import { order } from "./order/index.ts";
import { pixelate } from "./pixelate/index.ts";
import { reaction } from "./reaction/index.ts";
import { stipple } from "./stipple/index.ts";
import { threshold } from "./threshold/index.ts";
import { tone } from "./tone/index.ts";

/**
 * Presets are recipe fragments: a starting chain of steps (ADR 0012). Each one is proven by
 * a golden case (`"preset": "<id>"` in golden/cases), so its output is reviewed.
 */
export interface Preset {
  id: string;
  title: string;
  summary: string;
  steps: RecipeStep[];
  /**
   * The output this preset is made for (e.g. a print-only look). It is applied with
   * `retarget`, like the Output panel, so mirror, registration and dpi carry over.
   * Presets without one keep the current target.
   */
  target?: TargetRequest;
  /** Turns the recipe's print screen angles on (a preset that splits the picture into inks). */
  screenAngles?: true;
}

/** A preset step; `chain` gives the steps their ids. */
const s = (def: AnyStep, params: Record<string, unknown> = {}): Omit<RecipeStep, "id"> => ({
  step: def.id,
  version: def.version,
  params: { ...defaultParams(def.params), ...params },
  enabled: true,
});

const chains: Array<Omit<Preset, "steps"> & { steps: Array<Omit<RecipeStep, "id">> }> = [
  {
    id: "topo-hatch",
    title: "Topographic hatching",
    summary: "Six bands from light to dark, each hatched in a new direction, building up like cross-hatching.",
    steps: [
      s(tone),
      s(levels, { count: 6, smoothing: 0.8 }),
      s(bands, { simplify: 0.2 }),
      s(fill, { mapping: "cycle", cumulative: true, minSpacing: 0.7, maxSpacing: 2.4 }),
      s(order),
    ],
  },
  {
    id: "contours",
    title: "Contour map",
    summary: "Only the borders between eight levels, like the lines on a topographic map.",
    steps: [s(tone), s(levels, { count: 8, smoothing: 1.2 }), s(bands, { mode: "contours", simplify: 0.3 }), s(order)],
  },
  {
    id: "outlines",
    title: "Outlines",
    summary: "Lines along the edges of things, with no shading. Made to go over another drawing.",
    steps: [s(tone), s(outlines), s(order)],
  },
  {
    id: "pixel-bands",
    title: "Pixel hatching",
    summary: "Big square cells in five tones, each hatched in its own direction. Change a band's direction in Fill › Per-band settings, or turn them all with Turn with darkness.",
    steps: [
      s(tone),
      s(pixelate, { cellMm: 6 }),
      s(levels, { count: 5, smoothing: 0 }),
      s(bands, { simplify: 0 }),
      s(fill, { mapping: "cycle", minSpacing: 0.7, maxSpacing: 2.2 }),
      s(order),
    ],
  },
  {
    id: "vector-mosaic",
    title: "Vector mosaic",
    summary: "A grid of squares, one per cell, sized in five steps of darkness: sharp at any size.",
    steps: [s(tone), s(levels, { count: 5, smoothing: 0.5 }), s(cells, { mode: "scaled", cellMm: 4, threshold: 10, minSize: 15, maxSize: 95 }), s(order)],
  },
  {
    id: "halftone",
    title: "Halftone",
    summary: "One dot per grid cell, bigger where the picture is darker, like a newspaper photo. Change the cell size in Grid cells and the dot in Fill (experimental).",
    steps: [s(tone), s(cells, { mode: "outline", cellMm: 3, threshold: 3 }), s(fill, { kind: "single", alignToShape: true, skipLightest: false }), s(order)],
  },
  {
    id: "filled-mosaic",
    title: "Filled mosaic",
    summary: "Vector mosaic's squares filled solid with ink: five sizes of square, one per tone (experimental).",
    steps: [
      s(tone),
      s(levels, { count: 5, smoothing: 0.5 }),
      s(cells, { mode: "scaled", cellMm: 4, threshold: 10, minSize: 15, maxSize: 95 }),
      s(fill, { kind: "solid", skipLightest: false }),
      s(order),
    ],
  },
  {
    id: "mixed-bands",
    title: "Mixed bands",
    summary: "Topographic hatching with a texture per range of tones: bare paper in the lightest tones, dots in the light ones, lines in the middle, solid in the darkest (experimental).",
    steps: [
      s(tone),
      s(levels, { count: 6, smoothing: 0.8 }),
      s(bands, { simplify: 0.2 }),
      s(fill, {
        kind: "mixed",
        mapping: "cycle",
        minSpacing: 0.7,
        maxSpacing: 2.4,
        textureRanges: [
          { to: 0.15, value: "paper" },
          { to: 0.35, value: "dots" },
          { to: 0.8, value: "lines" },
          { to: 1, value: "solid" },
        ],
      }),
      s(order),
    ],
  },
  {
    id: "dithered-mosaic",
    title: "Dithered mosaic",
    summary: "Mosaic squares filled with an ordered dither lined up with each square: darker squares get more dots (experimental).",
    steps: [
      s(tone),
      s(levels, { count: 5, smoothing: 0.5 }),
      s(cells, { mode: "outline", cellMm: 4, threshold: 0 }),
      s(fill, { kind: "dither", ditherMethod: "bayer4", ditherCell: 1, alignToShape: true, skipLightest: false }),
      s(order),
    ],
  },
  {
    id: "cmyk-print",
    title: "CMYK print",
    summary: "Four inks, cyan, magenta, yellow and black, each hatched in four bands at its own print angle. Linked: one set of settings for all four.",
    steps: [
      s(cmyk),
      s(levels, { count: 4, smoothing: 0.8 }),
      s(bands, { simplify: 0.2 }),
      // Sparser than the one-ink presets: four inks plot four times the lines.
      s(fill, { minSpacing: 1, maxSpacing: 3 }),
      s(order),
    ],
    screenAngles: true,
  },
  {
    id: "atkinson-print",
    title: "Atkinson print",
    summary: "One ink of crisp 1-bit dots in the early-Macintosh style, for print or screen. Not plottable yet.",
    steps: [s(dither, { method: "atkinson", dotMm: 0.4 })],
    target: { kind: "print", mode: "bitmap", halftone: null },
  },
  // Less everyday looks, then the experiments (#110).
  {
    id: "centerline",
    title: "Single-line trace",
    summary: "Black and white, then one pen line down the middle of each shape.",
    steps: [s(threshold), s(centerline), s(order)],
  },
  {
    id: "topo-dots",
    title: "Dotted bands",
    summary: "Five bands filled with dots that grow with darkness, for screen print or letterpress.",
    steps: [s(tone), s(levels, { count: 5, smoothing: 0.8 }), s(bands), s(fill, { kind: "dots", minSpacing: 1.6, maxSpacing: 3, dotSize: 1.5 }), s(order)],
  },
  {
    id: "turing",
    title: "Turing pattern",
    summary: "Grow spots, mazes and holes that follow the picture's tones, then trace each one with a single pen line. Experimental and slow.",
    steps: [s(reaction), s(threshold), s(centerline, { minLength: 0, smoothing: 0.05 }), s(order)],
  },
  {
    id: "turing-print",
    title: "Turing print",
    summary: "The same Turing pattern, but its shapes printed solid: stripes stay as fat or thin as they grew, for screen print or digital. Experimental and slow.",
    steps: [s(reaction), s(threshold)],
    target: { kind: "print", mode: "bitmap", halftone: null },
  },
  {
    id: "stipple",
    title: "Stipple portrait",
    summary: "Evenly spread pen dots, denser where the picture is darker (experimental).",
    steps: [s(tone, { contrast: 1.5 }), s(stipple), s(order)],
  },
  {
    id: "tsp-line",
    title: "One-line stipple (TSP)",
    summary: "Stipple dots joined into a single continuous line that never lifts the pen (experimental).",
    steps: [s(tone, { contrast: 1.5 }), s(stipple, { spacing: 1.4, curve: 2 }), s(order, { method: "single" })],
  },
];

export const presets: Preset[] = chains.map((p) => ({ ...p, steps: withStepIds(p.steps) }));

/**
 * "Build your own" (#110): the smallest start, Ink density alone, to add steps to. Not a
 * preset (it has no look of its own), so it has no golden case and no `?preset=` link.
 */
export function starterSteps(): RecipeStep[] {
  return withStepIds([s(tone)]);
}

/** A fresh copy of a preset's steps, ready to put in a recipe. */
export function presetSteps(id: string): RecipeStep[] {
  const p = presets.find((x) => x.id === id);
  if (!p) throw new Error(`unknown preset "${id}"`);
  return structuredClone(p.steps);
}

/** Steps whose default inks a preset adds (as adding the step from the strip does). */
const INKED: AnyStep[] = [cmyk];

/**
 * The recipe with a preset picked: its steps replace the chain, its steps' default inks are
 * added (Separate CMYK's four), and its target (if any) is switched to. A splitting preset
 * turns the print screen angles on.
 */
export function applyPreset(recipe: Recipe, id: string): Recipe {
  const p = presets.find((x) => x.id === id);
  if (!p) throw new Error(`unknown preset "${id}"`);
  // Every preset chain starts from an image; fit it to another source with `enterAt`.
  let out: Recipe = { ...recipe, input: "image", steps: presetSteps(id), ...(p.target ? { target: retarget(recipe.target, p.target) } : {}) };
  for (const def of INKED) if (out.steps.some((s) => s.step === def.id)) out = withStepInks(out, def);
  return p.screenAngles ? { ...out, screenAngles: true } : out;
}
