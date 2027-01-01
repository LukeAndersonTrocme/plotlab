import { StepRegistry } from "@plotlab/engine";
import { adjust } from "./adjust/index.ts";
import { threshold } from "./threshold/index.ts";
import { centerline } from "./centerline/index.ts";
import { outlines } from "./outlines/index.ts";
import { order } from "./order/index.ts";
import { tone } from "./tone/index.ts";
import { levels } from "./levels/index.ts";
import { bands } from "./bands/index.ts";
import { fill } from "./fill/index.ts";
import { pixelate } from "./pixelate/index.ts";
import { cells } from "./cells/index.ts";
import { dither } from "./dither/index.ts";
import { cellDither } from "./cell-dither/index.ts";
import { reaction } from "./reaction/index.ts";
import { stipple } from "./stipple/index.ts";
import { cmyk } from "./cmyk/index.ts";

export { cellDitherInk, cellDitherOptions, cellMarkOf, cellPaints, paperPaint, penLayerId, tickedPens } from "./cell-dither/index.ts";
export { wholeCellMark, type FillMark } from "./fill/predict.ts";
export type { FillParams } from "./fill/index.ts";
export { adjust, threshold, tone, levels, pixelate, bands, fill, centerline, outlines, order, cells, dither, cellDither, reaction, stipple, cmyk };
export const allSteps = [adjust, threshold, tone, cmyk, levels, pixelate, centerline, outlines, bands, fill, order, cells, dither, cellDither, reaction, stipple];
export function createRegistry(): StepRegistry {
  return new StepRegistry(allSteps);
}
export { CMYK_INKS, separatePixel } from "./cmyk/index.ts";
export { applyPreset, presets, presetSteps, starterSteps, type Preset } from "./presets.ts";
