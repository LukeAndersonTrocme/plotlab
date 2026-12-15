import { defineStep, luminance, seedParam, type EnumParam, type Frame, type Image, type Target } from "@plotlab/engine";
import { help } from "../help.generated.ts";
import { PATTERNS, PX_PER_FEATURE, type PatternId } from "./gray-scott.ts";
import { defaultKernel } from "./kernels.ts";
import { grayScottAuto, type StripPort, type StripWorker } from "./strips.ts";

export { grayScott, PATTERNS, PX_PER_FEATURE, type GrayScottOptions, type PatternId } from "./gray-scott.ts";

/**
 * Most simulation cells a run may use, by output (#115). A step costs about 14–15 ns per
 * cell (Node 20, Apple laptop) and 24 bytes per cell, so at the default 2000 growth steps:
 * - lines (plotter, digital vector): 1.5 M cells, under a minute, about 36 MB. A4 reaches
 *   about 1.8 mm features; finer stripes than that fill in under a 0.3–0.5 mm pen anyway.
 * - pixels (digital image, print prep): 8 M cells, about 4 minutes, about 190 MB. A4 reaches
 *   about 0.8 mm.
 * Runs show progress and can be cancelled (#114). Past the budget the grid gets coarser and
 * features come out larger than asked; the step warns. The GPU version (#62) is the real
 * fix for finer patterns.
 */
export const CELL_BUDGET = { lines: 1_500_000, pixels: 8_000_000 } as const;
export const MAX_STEPS = 5000;
/** Fewest working pixels across one feature before the pattern blurs in the picture. */
const MIN_PX_PER_FEATURE = 4;

/** The cell budget for an output target: pixels get more than pen lines. */
export function cellBudget(target: Target): number {
  return target.kind === "raster" || target.kind === "print" ? CELL_BUDGET.pixels : CELL_BUDGET.lines;
}

/** The simulation grid for a frame: PX_PER_FEATURE cells per feature, at most `maxCells`. */
export function simGrid(frame: Frame, scaleMm: number, maxCells: number): { width: number; height: number } {
  let cellMm = scaleMm / PX_PER_FEATURE;
  const area = (frame.widthMm / cellMm) * (frame.heightMm / cellMm);
  const capped = area > maxCells;
  if (capped) cellMm *= Math.sqrt(area / maxCells);
  const fit = capped ? Math.floor : Math.round;
  const height = Math.max(4, fit(frame.heightMm / cellMm));
  let width = Math.max(4, fit(frame.widthMm / cellMm));
  if (width * height > maxCells) width = Math.max(1, Math.floor(maxCells / height));
  return { width, height };
}


/** Bilinear sample of a w × h grid at continuous cell coordinates (cell centres at integers). */
function sample(a: Float32Array, w: number, h: number, x: number, y: number): number {
  x = Math.min(w - 1, Math.max(0, x));
  y = Math.min(h - 1, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  const top = a[y0 * w + x0]! + fx * (a[y0 * w + x1]! - a[y0 * w + x0]!);
  const bot = a[y1 * w + x0]! + fx * (a[y1 * w + x1]! - a[y1 * w + x0]!);
  return top + fy * (bot - top);
}

/** Resample grid a (aw × ah) onto bw × bh, both covering the same rectangle. */
function resampleGrid(a: Float32Array, aw: number, ah: number, bw: number, bh: number): Float32Array {
  const out = new Float32Array(bw * bh);
  const sx = aw / bw, sy = ah / bh;
  for (let y = 0; y < bh; y++) {
    const ay = (y + 0.5) * sy - 0.5;
    for (let x = 0; x < bw; x++) out[y * bw + x] = sample(a, aw, ah, (x + 0.5) * sx - 0.5, ay);
  }
  return out;
}

/**
 * A strip worker in a browser. A worker that fails to load reports an error message instead
 * of hanging the run, and the step falls back to one thread.
 */
function spawnStrip(): StripWorker {
  const wk = new Worker(new URL("./strip-worker.ts", import.meta.url), { type: "module" });
  const port: StripPort = {
    postMessage: (m, t) => wk.postMessage(m, t ?? []),
    get onmessage() { return wk.onmessage as StripPort["onmessage"]; },
    set onmessage(fn) {
      wk.onmessage = fn;
      wk.onerror = (e) => { e.preventDefault(); fn?.({ data: { type: "error", message: e.message || "strip worker failed to start" } }); };
    },
  };
  return { port, terminate: () => wk.terminate() };
}

const patternParam = (label: string, help: string, def: PatternId): EnumParam<PatternId> => ({
  type: "enum",
  label,
  help,
  options: (Object.keys(PATTERNS) as PatternId[]).map((value) => ({ value, label: PATTERNS[value].label })),
  default: def,
});

export const reaction = defineStep({
  id: "reaction",
  version: 2,
  title: "Reaction–diffusion",
  experimental: true,
  summary: "Grow a Turing pattern (Gray–Scott) whose spots and stripes follow the picture's light and dark.",
  input: "image",
  output: "image",
  cost: "on-demand",
  params: {
    light: patternParam("Light areas", "The pattern grown where the picture is lightest.", "spots"),
    dark: patternParam("Dark areas", "The pattern grown where the picture is darkest. Tones in between blend the two.", "holes"),
    scale: {
      type: "number",
      label: "Feature size",
      help: "Distance from one spot or stripe to the next, on the paper.",
      min: 0.5,
      max: 30,
      step: 0.1,
      default: 4,
      unit: "mm",
      scale: "log",
      // 2–4 mm is where the patterns look best (bosny), so it gets 40% of the slider.
      focus: { from: 2, to: 4, share: 0.4 },
    },
    iterations: {
      type: "number",
      label: "Growth steps",
      help: "How long the pattern grows. More steps = more settled shapes, but slower.",
      min: 100,
      max: MAX_STEPS,
      step: 100,
      default: 2000,
      unit: "",
    },
    seed: seedParam(),
  },
  help: help.reaction ?? "",
  async run(img, p, ctx): Promise<Image> {
    // The simulation grid is set by the feature size in mm, not by the working pixels, so a
    // proxy and the full-resolution run grow the same pattern (ADR 0005).
    const budget = cellBudget(ctx.target);
    const { width: sw, height: sh } = simGrid(img.frame, p.scale, budget);
    // Past the budget the grid gets coarser, so features grow (it depends only on the frame
    // in mm and the target, so a proxy run warns exactly when the full run does).
    const actual = (img.frame.widthMm / sw) * PX_PER_FEATURE;
    const mm = (x: number) => `${Number(x.toFixed(1))} mm`;
    if (actual > p.scale * 1.05) {
      const finer = budget < CELL_BUDGET.pixels ? " Digital image and Print prep can grow finer patterns." : "";
      ctx.warn?.(`The picture is too big on the paper for ${mm(p.scale)} features, so they came out about ${mm(actual)}. Set Feature size to ${mm(actual)} or more to get what you see, or make the picture smaller on the paper.${finer}`);
    }
    // Too few working pixels per feature and the stripes blur together in the picture.
    const pxMm = img.frame.widthMm / img.width;
    if (actual < MIN_PX_PER_FEATURE * pxMm) {
      ctx.warn?.(`At the working detail (${Number(pxMm.toFixed(3))} mm per pixel) features under ${mm(MIN_PX_PER_FEATURE * pxMm)} blur together. Set a finer Working detail in Page, or a Feature size of ${mm(MIN_PX_PER_FEATURE * pxMm)} or more.`);
    }
    const light = resampleGrid(luminance(img), img.width, img.height, sw, sh);
    const sim = { light, width: sw, height: sh, lightPattern: p.light, darkPattern: p.dark, iterations: p.iterations, seed: p.seed, progress: ctx.progress, kernel: defaultKernel() };
    const v = await grayScottAuto(sim, typeof Worker === "undefined" ? null : spawnStrip);
    let lo = Infinity, hi = -Infinity;
    for (const x of v) (lo = Math.min(lo, x)), (hi = Math.max(hi, x));
    const data = resampleGrid(v, sw, sh, img.width, img.height);
    // Grey image: high V = ink (dark), stretched to the full range.
    const span = hi - lo;
    for (let i = 0; i < data.length; i++) data[i] = span > 1e-6 ? Math.min(1, Math.max(0, 1 - (data[i]! - lo) / span)) : 1;
    return { kind: "image", width: img.width, height: img.height, channels: 1, data, frame: img.frame };
  },
});
