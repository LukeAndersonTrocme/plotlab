import { fitPen, type PenFit } from "../cellmap/measured.ts";
import { hexOf, linearOf, type Rgb } from "../cellmap/hatch.ts";
import { linearToOklab, srgbToLinear } from "../colour.ts";
import type { Position } from "../types.ts";
import type { SheetPen, SwatchSheet } from "./sheet.ts";

/** A scan's pixels: bytes 0..255 as a browser reads them, or 0..1 floats from a TIFF. */
export interface ScanPixels {
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  data: Uint8ClampedArray | Float32Array;
}

/** The four corner marks in the scan, in pixels, in the order of `SwatchSheet.marks`. */
export type Corners = [Position, Position, Position, Position];

const PAIRS = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]] as const;
/** How far a distance between corners may be from the sheet's shape. */
const SHAPE = 0.01;

const span = (p: Position, q: Position) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const scales = (s: SwatchSheet, c: Corners) => PAIRS.map(([i, j]) => span(c[i], c[j]) / span(s.marks[i], s.marks[j]));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** Whether the corners make the sheet's shape, the right way round. */
export function cornersFit(s: SwatchSheet, c: Corners): boolean {
  const all = scales(s, c), k = mean(all);
  const turn = (c[1][0] - c[0][0]) * (c[3][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[3][0] - c[0][0]);
  return k > 0 && turn > 0 && all.every((v) => Math.abs(v / k - 1) <= SHAPE);
}

export const scanPxPerMm = (s: SwatchSheet, c: Corners): number => mean(scales(s, c));

/** Sheet mm to scan pixels: straight lines between the four marks. */
export function scanPlace(s: SwatchSheet, c: Corners): (at: Position) => Position {
  const [a, , b] = s.marks;
  return ([x, y]) => {
    const u = (x - a[0]) / (b[0] - a[0]), v = (y - a[1]) / (b[1] - a[1]);
    return [0, 1].map((k) => (1 - v) * ((1 - u) * c[0][k]! + u * c[1][k]!) + v * ((1 - u) * c[3][k]! + u * c[2][k]!)) as Position;
  };
}

/** Average of a patch's middle, in linear light. */
function cropMean(scan: ScanPixels, s: SwatchSheet, place: (at: Position) => Position, pxPerMm: number, patch: Position, linear: (v: number) => number): Rgb {
  const n = Math.max(24, Math.ceil(s.cropMm * pxPerMm * 1.5)), edge = (s.patchMm - s.cropMm) / 2, sum: Rgb = [0, 0, 0];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [px, py] = place([patch[0] + edge + ((i + 0.5) / n) * s.cropMm, patch[1] + edge + ((j + 0.5) / n) * s.cropMm]);
      const x = Math.floor(px), y = Math.floor(py);
      if (x < 0 || y < 0 || x >= scan.width || y >= scan.height) throw new Error("Part of the sheet is outside this scan. Scan the whole page.");
      const o = (y * scan.width + x) * scan.channels;
      for (let k = 0; k < 3; k++) sum[k]! += linear(scan.data[o + (scan.channels === 1 ? 0 : k)]!);
    }
  }
  return sum.map((v) => v / (n * n)) as Rgb;
}

export interface PenReading extends PenFit {
  pen: SheetPen;
  /**
   * Reasons not to take this at face value. `no-ink`: its solid patch looks like bare paper though
   * the pen's colour doesn't. `other-colour`: the ink is far from the colour typed for the pen.
   */
  doubt?: "no-ink" | "other-colour";
}

export interface SheetReading {
  /** The bare paper, averaged over the sheet. */
  paperColor: string;
  pens: PenReading[];
  /** Things to know before trusting the numbers. */
  warnings: string[];
}

/** Less than this between two colours (linear, worst channel) is as good as none. */
const NO_INK = 0.05;
/** Further apart than this (Oklab) is another colour, not a careless guess at the same one. */
const OTHER_COLOUR = 0.2;

const contrast = (a: Rgb, b: Rgb) => Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));

/** Whether an ink is far from the colour typed for its pen. */
export function otherColour(scanned: string, typed: string): boolean {
  const a = linearToOklab(...linearOf(scanned)), b = linearToOklab(...linearOf(typed));
  return Math.hypot(...a.map((v, k) => v - b[k]!)) > OTHER_COLOUR;
}

const chroma = (c: Rgb) => Math.max(...c) - Math.min(...c);

/** Measure every pen on the sheet. Each row's light is evened out with its own bare paper. */
export function readSheet(scan: ScanPixels, s: SwatchSheet, corners: Corners): SheetReading {
  if (!cornersFit(s, corners)) throw new Error("These four points don't have the sheet's shape.");
  const pxPerMm = scanPxPerMm(s, corners);
  const table = scan.data instanceof Float32Array ? null : Float64Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
  const linear = table ? (v: number) => table[v]! : srgbToLinear;
  const colourFrom = (c: Corners) => {
    const place = scanPlace(s, c);
    return (at: Position) => cropMean(scan, s, place, pxPerMm, at, linear);
  };
  const colour = colourFrom(corners);
  const rows = s.rows.map((r) => ({ pen: r.pen, bare: colour(r.bare), solid: colour(r.solid), lines: r.lines.map((l) => ({ spacingMm: l.spacingMm, c: colour(l.at) })) }));
  // The marks look the same upside down, but the patches don't: read the right way up, the solid ones stand out most.
  const total = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const turned = colourFrom([corners[2], corners[3], corners[0], corners[1]]);
  if (total(s.rows.map((r) => contrast(turned(r.solid), turned(r.bare)))) > total(rows.map((r) => contrast(r.solid, r.bare)))) {
    throw new Error("This looks upside down. Start again with the cross beside the paper's name, wherever it is in the scan.");
  }
  if (rows.filter((r) => contrast(r.solid, r.bare) < NO_INK).length > rows.length / 2) {
    throw new Error("Most solid patches look like bare paper. Check that this is the sheet you scanned and that the boxes sit on the patches.");
  }
  const paper = [0, 1, 2].map((k) => mean(rows.map((r) => r.bare[k]!))) as Rgb;
  const pens = rows.map((r): PenReading => {
    const even = (c: Rgb) => hexOf(c.map((v, k) => (r.bare[k]! > 0 ? (v * paper[k]!) / r.bare[k]! : v)) as Rgb);
    const fit = fitPen({ paper: s.paper, paperColor: hexOf(paper), solid: even(r.solid), lines: r.lines.map((l) => ({ spacingMm: l.spacingMm, color: even(l.c) })) });
    const typed = linearOf(r.pen.color), blank = contrast(r.solid, r.bare) < NO_INK && contrast(typed, paper) > 3 * NO_INK;
    const doubt = blank ? ("no-ink" as const) : otherColour(fit.measured.solid, r.pen.color) ? ("other-colour" as const) : undefined;
    return { pen: r.pen, ...fit, ...(doubt && { doubt }) };
  });
  const warnings: string[] = [];
  if (pxPerMm * 25.4 < 285) warnings.push(`This scan is about ${Math.round(pxPerMm * 25.4)} dpi. Scan at 300 dpi or more for widths you can trust.`);
  if (rows.every((r) => chroma(r.solid) < 0.004 && chroma(r.bare) < 0.004) && s.rows.some((r) => chroma(linearOf(r.pen.color)) > 0.1)) warnings.push("This scan has no colour. Scan it again in colour, or every pen will be saved as grey.");
  if (paper.some((v) => v > 0.995)) warnings.push("The paper came out pure white, so the scanner may be brightening the page. Switch off its automatic corrections if you can.");
  return { paperColor: hexOf(paper), pens, warnings };
}
