import type { Recipe } from "./recipe.ts";
import { featurePaths } from "./features.ts";
import type { GeoFeature, Geometry, Ink, Paper, Plot, PlotLayer, Position } from "./types.ts";

/**
 * Project-level settings: output target (ADR 0007), working resolution (ADR 0005),
 * inks (ADR 0008) and passes (ADR 0011).
 */
export type Target =
  | ({ kind: "plotter" } & Partial<Finishing> & PlotterOptions)
  | { kind: "vector" }
  | { kind: "raster"; dpi: number }
  | ({ kind: "print"; dpi: number } & PrintOptions & Partial<Finishing>);

export interface PlotterOptions {
  /** Time budget in minutes ("under 5 min"); absent = none. Advisory: the time readout warns when over. */
  budgetMin?: number;
}

/** Plate finishing shared by print prep and plotter output (ADR 0007). */
export interface Finishing {
  /** Flip left-right (screen/relief plates, transfer, emulsion side down). */
  mirror: boolean;
  /** Draw registration marks in the margin on every plate/pass so they line up. */
  registration: boolean;
}

/** Print prep: how each ink's plate is written. */
export interface PrintOptions {
  /** "bitmap" = 1-bit (solid ink or none); "gray" = 8-bit density. */
  mode: "bitmap" | "gray";
  /** Round-dot halftone screen for bitmap plates; null = plain threshold at 50%. */
  halftone: Halftone | null;
  /** Film negative: ink areas clear, paper black. Default is a film positive. */
  negative: boolean;
}

export interface Halftone {
  /** Screen ruling, lines per inch. */
  lpi: number;
  /** Screen angle per ink id, degrees. Inks not listed use the classic angle for their position. */
  angles: Record<string, number>;
}

export const DEFAULT_PRINT: PrintOptions = { mode: "bitmap", halftone: null, negative: false };

/** Classic CMYK-style screen angles by ink position (15, 75, 0, 45, then repeat shifted). */
export function screenAngle(h: Halftone, inkId: string, inkIndex: number): number {
  const a = h.angles[inkId];
  if (typeof a === "number") return a;
  return [15, 75, 0, 45][inkIndex % 4]! + 7.5 * Math.floor(inkIndex / 4);
}

export function finishing(target: Target): Finishing {
  if (target.kind === "plotter" || target.kind === "print") return { mirror: !!target.mirror, registration: !!target.registration };
  return { mirror: false, registration: false };
}

/** The target minus its time budget: the budget is advisory and never affects output. */
export function withoutBudget(target: Target): Target {
  if (target.kind !== "plotter" || !("budgetMin" in target)) return target;
  const { budgetMin: _b, ...rest } = target;
  return rest;
}

/** True when `b` differs from `a` only in its time budget: the readout changes, the run doesn't. */
export function budgetOnlyChange(a: Recipe, b: Recipe): boolean {
  if (a === b || JSON.stringify(a.target) === JSON.stringify(b.target)) return false;
  return JSON.stringify({ ...a, target: withoutBudget(a.target) }) === JSON.stringify({ ...b, target: withoutBudget(b.target) });
}

export type TargetKind = Target["kind"];

/** A request for an output target: a kind, plus print settings when it is print prep. Used by presets. */
export type TargetRequest = { kind: TargetKind } & Partial<PrintOptions>;

/** Print prep needs fine plates; switching to it never goes below this. */
export const MIN_PRINT_DPI = 600;

/**
 * Switch the output target the way the Output panel does: mirror and registration marks
 * carry over to targets that have them, dpi carries over (at least MIN_PRINT_DPI for print
 * prep), and print settings come from the request, then the current print target, then defaults.
 */
export function retarget(current: Target, req: TargetRequest): Target {
  const dpi = "dpi" in current ? current.dpi : 300;
  const fin = finishing(current);
  const keep = { ...(fin.mirror ? { mirror: true } : {}), ...(fin.registration ? { registration: true } : {}) };
  switch (req.kind) {
    case "raster":
      return { kind: "raster", dpi };
    case "vector":
      return { kind: "vector" };
    case "plotter": {
      // A time budget only means something on the plotter; keep it while staying there.
      const budget = current.kind === "plotter" && current.budgetMin ? { budgetMin: current.budgetMin } : {};
      return { kind: "plotter", ...keep, ...budget };
    }
    case "print": {
      const cur: PrintOptions = current.kind === "print" ? { mode: current.mode, halftone: current.halftone, negative: current.negative } : DEFAULT_PRINT;
      const print: PrintOptions = {
        mode: req.mode ?? cur.mode,
        halftone: req.halftone !== undefined ? req.halftone : cur.halftone,
        negative: req.negative ?? cur.negative,
      };
      return { kind: "print", dpi: Math.max(dpi, MIN_PRINT_DPI), ...print, ...keep };
    }
  }
}
export const TARGET_KINDS: TargetKind[] = ["plotter", "vector", "raster", "print"];

/** Print time is a plotter concept. */
export function showsTime(target: Target): boolean {
  return target.kind === "plotter";
}

/** mm per working pixel: the override, else half the narrowest ink (line targets) or the DPI. */
export function workingMmPerPx(recipe: Pick<Recipe, "target" | "inks" | "workingMmPerPx">): number {
  if (recipe.workingMmPerPx && recipe.workingMmPerPx > 0) return recipe.workingMmPerPx;
  const t = recipe.target;
  if (t.kind === "raster" || t.kind === "print") return 25.4 / t.dpi;
  const narrowest = Math.min(...recipe.inks.map((i) => i.widthMm).filter((w) => w > 0));
  return Number.isFinite(narrowest) ? narrowest / 2 : 0.25;
}

/** Equal for two recipes exactly when they put a source on the paper in the same place, at the same working size. */
export function placementKey(recipe: Pick<Recipe, "paper" | "layout" | "target" | "inks" | "workingMmPerPx">): string {
  return JSON.stringify([recipe.paper, recipe.layout, workingMmPerPx(recipe)]);
}

/** In `layerInks`: the pen of every layer that isn't listed (a drawing whose pen isn't the page's first, ADR 0021). */
export const ANY_LAYER = "*";

/** The ink a layer is drawn with: its own `inkId`, else `layerInks[layerId]`, else `layerInks["*"]`, else the first ink. */
export function inkFor(recipe: Pick<Recipe, "inks" | "layerInks">, layerId: string, inkId?: string): Ink {
  const id = inkId ?? recipe.layerInks[layerId] ?? recipe.layerInks[ANY_LAYER];
  return recipe.inks.find((i) => i.id === id) ?? recipe.inks[0]!;
}

/** Relative luminance of a #rgb / #rrggbb colour, 0 (black) .. 1 (white). Unknown → 0. */
export function colorLuminance(color: string): number {
  const rgb = parseColor(color);
  return rgb ? (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 : 0;
}

export function parseColor(color: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export type PassOrder = "light-to-dark" | string[];

/**
 * Pass order: an explicit order first (by layer id), then light → dark by ink luminance,
 * ties kept in their original order.
 */
export function sortPasses<T extends { id: string; ink: Ink }>(items: T[], passOrder: PassOrder): T[] {
  const rank = (id: string) => (Array.isArray(passOrder) && passOrder.includes(id) ? passOrder.indexOf(id) : Infinity);
  return items
    .map((l, i) => ({ l, i, lum: colorLuminance(l.ink.color) }))
    .sort((a, b) => rank(a.l.id) - rank(b.l.id) || b.lum - a.lum || a.i - b.i)
    .map((x) => x.l);
}

export interface PlotSettings {
  paper: Paper;
  inkFor(layerId: string, inkId?: string): Ink;
  passOrder: PassOrder;
}

/** A layer's strokes in traced order, with each one's band when its features carry one (`PlotLayer.levels`). */
function tracedPaths(fs: GeoFeature[]): { paths: Position[][]; levels?: number[] } {
  const paths: Position[][] = [];
  const levels: number[] = [];
  let any = false;
  for (const f of fs) {
    const lv = f.properties.level;
    const level = typeof lv === "number" ? lv : 0;
    if (level) any = true;
    for (const p of featurePaths(f)) {
      paths.push(p);
      levels.push(level);
    }
  }
  return any ? { paths, levels } : { paths };
}

/**
 * Lines → plot passes. Without `paths` the strokes stay in traced order and the plot
 * says so (`ordered: false`). Passes run light → dark unless an explicit order is given;
 * layers missing from an explicit order follow, light → dark.
 */
export function toPlot(geo: Geometry, s: PlotSettings, paths?: Position[][][]): Plot {
  const layers = geo.layers.map((l, i): PlotLayer => {
    const own = paths?.[i];
    const head = { id: l.id, name: l.name, ink: s.inkFor(l.id, l.inkId), ...(l.inkId !== undefined && { inkId: l.inkId }) };
    return own ? { ...head, paths: own } : { ...head, ...tracedPaths(l.features.features) };
  });
  const ordered = sortPasses(layers, s.passOrder);
  const plot: Plot = { kind: "plot", paper: s.paper, layers: ordered, ordered: paths !== undefined };
  if (geo.rasterLayers) plot.rasterLayers = geo.rasterLayers;
  return plot;
}
