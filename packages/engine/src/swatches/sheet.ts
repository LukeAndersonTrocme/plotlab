import { linearOf } from "../cellmap/hatch.ts";
import type { Ink, Paper, Plot, PlotLayer, Position } from "../types.ts";
import { strokeText } from "./font.ts";

/**
 * The swatch sheet (#221): a page of patches to plot, scan and measure. Everything sits within
 * A4 and Letter alike. Positions are paper mm, a patch's being its top-left corner.
 */

export interface SheetPen {
  /** The library pen's id. */
  id: string;
  name: string;
  color: string;
  widthMm: number;
}

export interface SheetRow {
  pen: SheetPen;
  solid: Position;
  lines: Array<{ spacingMm: number; at: Position }>;
  bare: Position;
}

/** Kept after the sheet is made: it says where a scan's patches are. */
export interface SwatchSheet {
  id: string;
  /** Printed on the sheet, to tell sheets alike apart. */
  code: string;
  /** The paper's name. */
  paper: string;
  /** YYYY-MM-DD. */
  date: string;
  page: Paper;
  /** This sheet's number, and how many were made together. */
  sheet: number;
  sheets: number;
  /** Top left, top right, bottom right, bottom left. */
  marks: [Position, Position, Position, Position];
  patchMm: number;
  /** The middle of a patch that is measured: it holds a whole number of lines at every spacing. */
  cropMm: number;
  rows: SheetRow[];
}

export const SHEET_SPACINGS_MM = [0.6, 0.8, 1.2, 3];
export const PENS_PER_SHEET = 11;
const PATCH = 16, CROP = 12, GAP = 3, ROW = 20, LEFT = 12, RIGHT = 198, TOP = 14, BOTTOM = 264, FIRST_ROW = 34, FIRST_PATCH = RIGHT - 6 * PATCH - 5 * GAP - 1;
/** Pens up to this wide can write the labels and marks. */
const WRITES_MM = 1;

const luminance = (hex: string) => {
  const [r, g, b] = linearOf(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The pen that writes goes first: the darkest one that is thin enough, or else the thinnest. */
function writerFirst(pens: SheetPen[]): SheetPen[] {
  const thin = pens.filter((p) => p.widthMm <= WRITES_MM);
  const writer = thin.length ? thin.reduce((a, b) => (luminance(b.color) < luminance(a.color) ? b : a)) : pens.reduce((a, b) => (b.widthMm < a.widthMm ? b : a));
  return [writer, ...pens.filter((p) => p !== writer)];
}

/** As many sheets as the pens need. `id` names the batch, and `code` is what the paper says. */
export function swatchSheets(v: { id: string; code: string; pens: SheetPen[]; paper: string; date: string; page: Paper }): SwatchSheet[] {
  const sheets = Math.ceil(v.pens.length / PENS_PER_SHEET);
  return Array.from({ length: sheets }, (_, n) => ({
    id: `${v.id}-${n + 1}`,
    code: sheets > 1 ? `${v.code}-${n + 1}` : v.code,
    paper: v.paper,
    date: v.date,
    page: v.page,
    sheet: n + 1,
    sheets,
    marks: [[LEFT, TOP], [RIGHT, TOP], [RIGHT, BOTTOM], [LEFT, BOTTOM]],
    patchMm: PATCH,
    cropMm: CROP,
    rows: writerFirst(v.pens.slice(n * PENS_PER_SHEET, (n + 1) * PENS_PER_SHEET)).map((pen, r): SheetRow => {
      const place = (k: number): Position => [FIRST_PATCH + k * (PATCH + GAP), FIRST_ROW + r * ROW];
      return {
        pen: { id: pen.id, name: pen.name, color: pen.color, widthMm: pen.widthMm },
        solid: place(0),
        lines: SHEET_SPACINGS_MM.map((spacingMm, k) => ({ spacingMm, at: place(k + 1) })),
        bare: place(SHEET_SPACINGS_MM.length + 1),
      };
    }),
  }));
}

/** How far a wide pen's outer lines may reach past a patch: rows are 4 mm apart. */
const OVERHANG = 1.5;

const across = ([x, y]: Position, downs: number[], widthMm: number): Position[][] => {
  const inset = Math.min(PATCH / 2, widthMm / 2);
  return downs.map((d, i) => {
    const line: Position[] = [[x + inset, y + d], [x + PATCH - inset, y + d]];
    return i % 2 ? line.reverse() : line;
  });
};

/**
 * Lines across a patch, back and forth. The measured middle starts halfway between two of them,
 * and the pattern goes on around it, so a crop that is a little off still holds the same share of ink.
 */
function hatchLines(at: Position, spacingMm: number, widthMm: number): Position[][] {
  const edge = Math.min(PATCH / 2, Math.max(0, widthMm / 2 - OVERHANG)), first = (PATCH - CROP) / 2 + spacingMm / 2, downs: number[] = [];
  for (let d = first - Math.floor((first - edge) / spacingMm + 1e-9) * spacingMm; d <= PATCH - edge + 1e-9; d += spacingMm) downs.push(d);
  return across(at, downs, widthMm);
}

/** Lines at most half a pen width apart, from edge to edge. */
function solidLines(at: Position, widthMm: number): Position[][] {
  const edge = Math.min(PATCH / 2, widthMm / 2), room = PATCH - 2 * edge, n = Math.ceil(room / (widthMm / 2) - 1e-9);
  return across(at, Array.from({ length: n + 1 }, (_, i) => edge + (n ? (i / n) * room : 0)), widthMm);
}

const HEADINGS = ["SOLID", ...SHEET_SPACINGS_MM.map(String), "BARE"];

/** The sheet as a plot, one pass per pen. The first pen also writes the labels and the corner marks. */
export function sheetPlot(s: SwatchSheet): Plot {
  const cross = ([x, y]: Position): Position[][] => [[[x - 4, y], [x + 4, y]], [[x, y - 4], [x, y + 4]]];
  const width = FIRST_PATCH - LEFT - 3;
  const words = [
    ...s.marks.flatMap(cross),
    ...strokeText(s.paper, LEFT + 8, TOP - 3, 3.5, 100),
    ...strokeText(`${s.date}  sheet ${s.code}`, LEFT + 8, TOP + 3, 3),
    ...HEADINGS.flatMap((h, k) => strokeText(h, FIRST_PATCH + k * (PATCH + GAP), FIRST_ROW - 5, 3)),
    ...s.rows.flatMap((r) => [...strokeText(r.pen.name, LEFT, r.solid[1] + 3, 3, width), ...strokeText(`${r.pen.widthMm} mm`, LEFT, r.solid[1] + 9, 2.5, width)]),
  ];
  const layers = s.rows.map((r, i): PlotLayer => {
    const ink: Ink = { id: `pen-${i + 1}`, name: r.pen.name, color: r.pen.color, mix: "multiply", widthMm: r.pen.widthMm };
    const paths = [...solidLines(r.solid, r.pen.widthMm), ...r.lines.flatMap((l) => hatchLines(l.at, l.spacingMm, r.pen.widthMm))];
    return { id: ink.id, name: ink.name, ink, paths: i === 0 ? [...words, ...paths] : paths };
  });
  return { kind: "plot", paper: s.page, layers, ordered: true };
}
