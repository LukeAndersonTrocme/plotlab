import { linearToOklab, linearToSrgb, parseHex, srgbToLinear } from "../colour.ts";
import type { Ink, RawImage } from "../types.ts";
import { paletteProjector, type Paint } from "./palette.ts";

/**
 * What a pen looks like once it has drawn a cell, and which pens suit a picture (#221).
 * A hatched cell isn't the pen's own colour, because paper shows between the lines, so pens are
 * compared by the colour of the hatch that will be drawn.
 */

type Rgb = [number, number, number];

/** How the cells will be drawn: full ink, or parallel lines this far apart. */
export type CellMark = { kind: "solid" } | { kind: "lines"; spacingMm: number };

/** The average colour (linear RGB) of parallel lines on paper: opaque ink that doesn't spread, covering `width / spacing`. */
export function hatchColour(ink: Rgb, paper: Rgb, widthMm: number, spacingMm: number): Rgb {
  const a = Math.min(1, Math.max(0, widthMm / spacingMm));
  return [0, 1, 2].map((k) => a * ink[k]! + (1 - a) * paper[k]!) as Rgb;
}

/** Linear RGB of a `#rrggbb` colour; one that can't be read is drawn black everywhere, so it is black here too. */
export const linearOf = (colour: string): Rgb => (parseHex(colour)?.map(srgbToLinear) as Rgb | undefined) ?? [0, 0, 0];

export const hexOf = (linear: Rgb): string => "#" + linear.map((v) => Math.round(Math.min(1, Math.max(0, linearToSrgb(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, "0")).join("");

/**
 * The paint a pen makes of a cell. `predicted` is true for a hatch worked out from the pen's
 * width. A chisel tip's lines change width with their direction, so there is no prediction for
 * its hatch, and its own colour stands in.
 */
export function penPaint(ink: Pick<Ink, "name" | "color" | "widthMm" | "tip">, paper: string, mark: CellMark): Paint & { predicted: boolean } {
  const predicted = mark.kind === "lines" && !ink.tip;
  const own = linearOf(ink.color);
  const linear = predicted ? hatchColour(own, linearOf(paper), ink.widthMm, mark.spacingMm) : own;
  return { hex: hexOf(linear), name: ink.name, linear, lab: linearToOklab(...linear), predicted };
}

const luminanceOf = (c: ArrayLike<number>, at = 0): number => 0.2126 * c[at]! + 0.7152 * c[at + 1]! + 0.0722 * c[at + 2]!;

const MAX_PIXELS = 20000;
/** Every combination is tried up to this many; past it, one pen is added at a time and then swapped. */
const MAX_COMBINATIONS = 1500;
/** How much the distance to the nearest single paint counts beside the distance to the nearest mix. */
const SMOOTHNESS = 0.1;
/** An extra pen must lower the score by at least this much (mean squared linear RGB). */
const WORTH_IT = 1e-4;

/** Colours of the picture with how many pixels each stands for: pixels alike to 4 bits a channel are averaged. */
function sampleColours(img: RawImage): { points: Float64Array; weight: Float64Array } {
  const { channels, data } = img, total = img.width * img.height;
  if (total === 0) throw new Error("The picture is empty");
  const stride = Math.ceil(total / MAX_PIXELS), bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < total; i += stride) {
    let key = 0;
    const c: number[] = [];
    for (let k = 0; k < 3; k++) {
      const v = Math.min(1, Math.max(0, data[i * channels + (channels === 1 ? 0 : k)]!));
      key = key * 16 + Math.min(15, Math.floor(v * 16));
      c.push(srgbToLinear(v));
    }
    const b = bins.get(key) ?? [0, 0, 0, 0];
    for (let k = 0; k < 3; k++) b[k]! += c[k]!;
    b[3]++;
    bins.set(key, b);
  }
  const points = new Float64Array(bins.size * 3), weight = new Float64Array(bins.size), count = Math.ceil(total / stride);
  [...bins.values()].forEach((b, i) => {
    for (let k = 0; k < 3; k++) points[i * 3 + k] = b[k]! / b[3];
    weight[i] = b[3] / count;
  });
  return { points, weight };
}

/** How many ways to pick `k` of `n`. */
function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

export interface PenChoice {
  /** The chosen pens' ids, in the order the pens were given. */
  ids: string[];
  /** Share of the picture (0..1) clearly darker than the darkest of the chosen paints. */
  darker: number;
}

/**
 * Up to `n` pens which, with bare paper, reproduce the picture best. Each pen's `paint` is the
 * colour its cells will have (`penPaint`). A set's score is how far the picture's colours are from
 * the nearest mix, plus a little of how far they are from the nearest single paint. Without
 * the second part black and grey tie for a mid grey, because black cells and bare paper mix any grey.
 * The same input always gives the same pens, and one that doesn't help is left out.
 */
export function suggestPens(img: RawImage, pens: Array<{ id: string; paint: Paint }>, paper: Paint, n: number): PenChoice {
  const { points, weight } = sampleColours(img), point = new Float64Array(3), out = new Float64Array(3);
  const score = (set: number[]): number => {
    const paints = [paper, ...set.map((i) => pens[i]!.paint)], project = paletteProjector(paints);
    let sum = 0;
    for (let i = 0; i < weight.length; i++) {
      const at = i * 3, x = points[at]!, y = points[at + 1]!, z = points[at + 2]!;
      point[0] = x; point[1] = y; point[2] = z;
      project(point, 0, out);
      const reach = (x - out[0]!) ** 2 + (y - out[1]!) ** 2 + (z - out[2]!) ** 2;
      let near = Infinity;
      for (const { linear: p } of paints) near = Math.min(near, (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2);
      sum += weight[i]! * (reach + SMOOTHNESS * near);
    }
    return sum;
  };
  const size = Math.min(Math.max(0, Math.floor(n)), pens.length);
  let best: number[] = [], bestScore = score([]);
  /** Take the set if it's better by more than rounding, so equals go to the pens given first. */
  const consider = (set: number[]): boolean => {
    const s = score(set);
    if (s >= bestScore - 1e-12) return false;
    best = set;
    bestScore = s;
    return true;
  };
  if (choose(pens.length, size) <= MAX_COMBINATIONS) {
    const pick = (from: number, set: number[]) => {
      if (set.length === size) return void consider(set);
      for (let i = from; i <= pens.length - (size - set.length); i++) pick(i + 1, [...set, i]);
    };
    if (size > 0) pick(0, []);
  } else {
    const others = () => pens.map((_, i) => i).filter((i) => !best.includes(i));
    while (best.length < size) {
      const base = best;
      if (!others().map((i) => consider([...base, i])).some(Boolean)) break;
    }
    for (let round = 0, better = true; better && round < 10; round++) {
      better = false;
      for (let at = 0; at < best.length; at++) for (const i of others()) if (consider(best.map((x, j) => (j === at ? i : x)))) better = true;
    }
  }
  // Leave out what doesn't earn its place, the least useful first.
  while (best.length > 0) {
    const without = best.map((_, at) => best.filter((_, j) => j !== at)).map((set) => ({ set, s: score(set) }));
    const least = without.reduce((a, b) => (b.s < a.s ? b : a));
    if (least.s - bestScore >= WORTH_IT) break;
    best = least.set;
    bestScore = least.s;
  }
  const set = [...best].sort((a, b) => a - b);
  const darkest = Math.min(luminanceOf(paper.linear), ...set.map((i) => luminanceOf(pens[i]!.paint.linear)));
  let darker = 0;
  for (let i = 0; i < weight.length; i++) if (luminanceOf(points, i * 3) < darkest - 0.02) darker += weight[i]!;
  return { ids: set.map((i) => pens[i]!.id), darker };
}
