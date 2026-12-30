import { parseHex, srgbToLinear } from "../colour.ts";
import { hatchColour, hexOf, type Rgb } from "./hatch.ts";

/**
 * What a scanned swatch sheet says about a pen on one paper (#221), and how the colour of a
 * hatch that wasn't on the sheet is worked out from it.
 */

export interface MeasuredLines {
  spacingMm: number;
  /** `#rrggbb`, the average of ink and paper. */
  color: string;
}

export interface MeasuredPen {
  /** The paper's name, as typed for the sheet. */
  paper: string;
  paperColor: string;
  /** The pen's colour when it covers the paper. */
  solid: string;
  lines: MeasuredLines[];
  /** The width the pen really drew; missing when it couldn't be fitted. */
  widthMm?: number;
  /** How other spacings are predicted: from the drawn width, or between the measured spacings. */
  method: "width" | "between";
}

/** The spacing the width is fitted at, and the one for pens too wide for it. */
const FIT_MM = 0.8, WIDE_FIT_MM = 3;
/** Never used in a fit, so the prediction can be checked against it. */
export const CHECK_MM = 1.2;
/** From this coverage up the lines touch, which only says the pen is at least as wide as the spacing. */
const FILLED = 0.97;
/** Paper and ink closer than this in every channel (linear) can't be told apart well enough to measure a width. */
const MIN_CONTRAST = 0.05;
/** A miss at 1.2 mm (linear, worst channel) up to this is good enough to stay with the width. */
const GOOD_ENOUGH = 0.03;

const rgb = (hex: string): Rgb => parseHex(hex)!.map(srgbToLinear) as Rgb;
const at = (lines: MeasuredLines[], mm: number) => lines.find((l) => Math.abs(l.spacingMm - mm) < 1e-6);

/** The share of paper that is covered, weighing most the channels where paper and ink differ most; null when they are too alike. */
export function coverageOf(hatch: Rgb, paper: Rgb, solid: Rgb): number | null {
  const d = paper.map((p, k) => p - solid[k]!);
  if (Math.max(...d.map(Math.abs)) < MIN_CONTRAST) return null;
  return d.reduce((s, x, k) => s + x * (paper[k]! - hatch[k]!), 0) / d.reduce((s, x) => s + x * x, 0);
}

/** Between the measured spacings by lines per mm (0 = bare paper), leaving out filled patches and the check. */
function between(m: Pick<MeasuredPen, "paperColor" | "solid" | "lines">, spacingMm: number): Rgb | null {
  const paper = rgb(m.paperColor), solid = rgb(m.solid);
  const known: Array<{ x: number; c: Rgb }> = [{ x: 0, c: paper }];
  for (const l of [...m.lines].sort((a, b) => b.spacingMm - a.spacingMm)) {
    if (at([l], CHECK_MM)) continue;
    const c = rgb(l.color), a = coverageOf(c, paper, solid);
    if (a === null) return null;
    if (a < FILLED) known.push({ x: 1 / l.spacingMm, c });
    else if (spacingMm <= l.spacingMm) return solid;
  }
  if (known.length < 2) return null;
  const x = 1 / spacingMm, i = Math.max(1, known.findIndex((k, j) => j > 0 && k.x >= x)), j = known[i]!.x >= x ? i : known.length - 1;
  const p = known[j - 1]!, q = known[j]!, t = (x - p.x) / (q.x - p.x);
  // Closer than any measured spacing it carries on in a straight line, as far as solid.
  return p.c.map((v, k) => Math.min(Math.max(paper[k]!, solid[k]!), Math.max(Math.min(paper[k]!, solid[k]!), v + t * (q.c[k]! - v)))) as Rgb;
}

/** The colour (linear) of this pen's lines on the measured paper, or null when the measurement can't say. */
export function measuredHatch(m: MeasuredPen, spacingMm: number): Rgb | null {
  if (m.method === "between") return between(m, spacingMm);
  return m.widthMm === undefined ? null : hatchColour(rgb(m.solid), rgb(m.paperColor), m.widthMm, spacingMm);
}

export interface Guess {
  color: string;
  /** How far off the scanned patch it is: linear light, worst channel. */
  miss: number;
}

/** A pen's measurement with what is worth showing about it. */
export interface PenFit {
  measured: MeasuredPen;
  /** Why there is no width. */
  noWidth?: "too-alike" | "filled" | "no-lines";
  /** The 1.2 mm patch as scanned, and as each method predicts it. */
  check?: { scanned: string; width?: Guess; between?: Guess };
}

/** Fit a pen from its patches' colours. The same colours always give the same fit. */
export function fitPen(v: Pick<MeasuredPen, "paper" | "paperColor" | "solid" | "lines">): PenFit {
  const paper = rgb(v.paperColor), solid = rgb(v.solid);
  const coverage = (mm: number) => {
    const l = at(v.lines, mm);
    return l && coverageOf(rgb(l.color), paper, solid);
  };
  let widthMm: number | undefined, noWidth: PenFit["noWidth"];
  const near = coverage(FIT_MM), spacing = near !== undefined && near !== null && near < FILLED ? FIT_MM : WIDE_FIT_MM;
  const a = spacing === FIT_MM ? near : coverage(WIDE_FIT_MM);
  if (near === null || a === null || a === undefined) noWidth = "too-alike";
  else if (a >= FILLED) noWidth = "filled";
  else if (a < 0.01) noWidth = "no-lines";
  else widthMm = Number((a * spacing).toFixed(3));
  const measured: MeasuredPen = { paper: v.paper, paperColor: v.paperColor, solid: v.solid, lines: v.lines.map((l) => ({ ...l })), ...(widthMm !== undefined && { widthMm }), method: "width" };
  const patch = at(v.lines, CHECK_MM);
  if (!patch || noWidth === "too-alike") return { measured, ...(noWidth && { noWidth }) };
  const scanned = rgb(patch.color);
  const guess = (method: MeasuredPen["method"]): Guess | undefined => {
    const c = measuredHatch({ ...measured, method }, CHECK_MM);
    return c ? { color: hexOf(c), miss: Math.max(...c.map((x, k) => Math.abs(x - scanned[k]!))) } : undefined;
  };
  const w = guess("width"), b = guess("between");
  if (b && w && w.miss > GOOD_ENOUGH && b.miss < w.miss) measured.method = "between";
  return { measured, ...(noWidth && { noWidth }), check: { scanned: patch.color, ...(w && { width: w }), ...(b && { between: b }) } };
}

/** From a file: undefined unless it is whole, so a damaged one is as good as none. */
export function readMeasured(v: unknown): MeasuredPen | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const m = v as Record<string, unknown>;
  const hex = (x: unknown): x is string => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
  const size = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
  if (typeof m.paper !== "string" || !hex(m.paperColor) || !hex(m.solid) || !Array.isArray(m.lines)) return undefined;
  const lines = (m.lines as Array<Record<string, unknown> | null>).map((l) => ({ spacingMm: l?.spacingMm, color: l?.color }));
  if (!lines.every((l): l is MeasuredLines => size(l.spacingMm) && hex(l.color))) return undefined;
  return { paper: m.paper, paperColor: m.paperColor, solid: m.solid, lines, ...(size(m.widthMm) && { widthMm: m.widthMm }), method: m.method === "between" ? "between" : "width" };
}
