import type { Paper, Plot, Recipe, RecipeStep, TargetKind } from "@plotlab/engine";
import { budgetCheck, builtinMachines, type PlotEstimate } from "@plotlab/machines";
import { PAPERS } from "./defaults.ts";

export const TARGETS: Array<{ kind: TargetKind; label: string; hint: string }> = [
  { kind: "plotter", label: "Plotter", hint: "Pens on paper. Shows plot time and pen changes." },
  { kind: "raster", label: "Digital image", hint: "A PNG or TIFF at the resolution below; inks mix like ink on paper." },
  { kind: "vector", label: "Digital vector", hint: "An SVG or PDF with strokes at their ink width; layers that aren't lines are embedded as images." },
  { kind: "print", label: "Print prep", hint: "One 1-bit or gray TIFF per ink (riso, screen print, relief, film), plus a proof." },
];

export const targetLabel = (kind: TargetKind) => TARGETS.find((t) => t.kind === kind)?.label ?? kind;

/** The named paper size these dimensions are (either orientation), or null for custom. */
export function paperName(p: Paper): string | null {
  const [a, b] = [Math.min(p.widthMm, p.heightMm), Math.max(p.widthMm, p.heightMm)];
  return Object.entries(PAPERS).find(([, q]) => Math.min(q.widthMm, q.heightMm) === a && Math.max(q.widthMm, q.heightMm) === b)?.[0] ?? null;
}

/** Smallest and largest paper a typed size may be, in mm. */
export const PAPER_MM = { min: 20, max: 2000 } as const;

/** A typed paper side in mm, or undefined if it isn't a number in range. */
export function parsePaperMm(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= PAPER_MM.min && n <= PAPER_MM.max ? n : undefined;
}

/** The margin slider's top: just under half the paper's short side. */
export const maxMarginMm = (p: Paper) => Math.floor(Math.min(p.widthMm, p.heightMm) / 2) - 1;

/** The recipe on new paper, its margin pulled in if the paper got too small for it. */
export function withPaperSize(r: Recipe, paper: Paper): Recipe {
  const marginMm = Math.min(r.layout.marginMm, maxMarginMm(paper));
  return { ...r, paper, layout: marginMm === r.layout.marginMm ? r.layout : { ...r.layout, marginMm } };
}

/** Whether the paper fits a plotter's bed, either way round (plotter software can rotate it). */
export function fitsBed(p: Paper, bed: { widthMm: number; heightMm: number }): boolean {
  const fit = (w: number, h: number) => w <= bed.widthMm && h <= bed.heightMm;
  return fit(p.widthMm, p.heightMm) || fit(p.heightMm, p.widthMm);
}

export const fmtTime = (s: number) => {
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export interface SetupSummary {
  /** "A4", or the size in mm for custom paper. */
  paper: string;
  /** For named paper; custom paper's mm size already says it. */
  orientation: "portrait" | "landscape" | null;
  /** "2 pens" for a plotter, "2 inks" otherwise. */
  pens: string;
  colors: string[];
  /** The machine profile's name for a plotter, else the output target. */
  machine: string;
  /** Null until there is a plot time estimate (plotters only). */
  time: string | null;
  /** "2,345 strokes"; null when there is no plot. */
  strokes: string | null;
}

/** What the setup chip says: paper · pens · machine · time estimate. */
export function setupSummary(r: Recipe, estimate: { totalS: number } | null, plot: Plot | null = null): SetupSummary {
  const name = paperName(r.paper);
  const plotter = r.target.kind === "plotter";
  const n = r.inks.length;
  const strokeCount = plot ? plot.layers.reduce((t, l) => t + l.paths.length, 0) : 0;
  return {
    paper: name ?? `${r.paper.widthMm} × ${r.paper.heightMm} mm`,
    orientation: name ? (r.paper.widthMm > r.paper.heightMm ? "landscape" : "portrait") : null,
    pens: `${n} ${plotter ? "pen" : "ink"}${n === 1 ? "" : "s"}`,
    colors: r.inks.map((i) => i.color),
    machine: plotter ? (builtinMachines[r.machine]?.name ?? r.machine) : targetLabel(r.target.kind),
    time: plotter && estimate ? `~${fmtTime(estimate.totalS)}` : null,
    strokes: plot ? `${strokeCount.toLocaleString("en")} stroke${strokeCount === 1 ? "" : "s"}` : null,
  };
}

/** Metres to one decimal, from mm. */
export const fmtMetres = (mm: number) => `${(mm / 1000).toFixed(1)} m`;

export interface EstimateDetails {
  time: string;
  /** The plot isn't ordered yet, so the time is for traced order: what to do about it. */
  traced: string | null;
  penChanges: number;
  drawn: string;
  travel: string;
  budget: { over: boolean; message: string } | null;
}

/**
 * Why a plot's strokes are still in traced order, and what to do about it: Stroke order is
 * missing, switched off or waiting for its Run, here or in another drawing on the page.
 * For a plot that isn't `ordered`; `ran` is the last run's steps in this drawing. The caller
 * adds what it's good for.
 */
export function tracedNote(r: Recipe, ran: ReadonlyArray<{ id: string }> = []): string {
  const orderOf = (steps: RecipeStep[]) => steps.find((s) => s.step === "order");
  const here = orderOf(r.steps);
  if (!here) return "Traced order: add Stroke order in Design";
  if (here.enabled === false) return "Traced order: Stroke order is switched off. Switch it on in Design";
  const other = r.drawings?.find((d) => d.chain && !d.hidden && !orderOf(d.chain.steps));
  if (other) return `Traced order: add Stroke order to “${other.name}” in Design`;
  if (ran.some((s) => s.id === here.id)) return "Traced order: Stroke order hasn't run yet in another drawing. Open that drawing in Design and press Run stroke order";
  return "Traced order: Stroke order hasn't run yet. Press Run stroke order in Design";
}

/** What the setup chip's info popover shows; null unless a plotter has a plot and an estimate. */
export function estimateDetails(r: Recipe, plot: Plot | null, estimate: PlotEstimate | null, ran: ReadonlyArray<{ id: string }> = []): EstimateDetails | null {
  if (r.target.kind !== "plotter" || !plot || !estimate) return null;
  const sum = (k: "drawLengthMm" | "travelLengthMm") => estimate.passes.reduce((t, p) => t + p[k], 0);
  const budgetMin = r.target.budgetMin;
  const check = budgetMin ? budgetCheck(estimate, budgetMin) : null;
  return {
    time: `~${fmtTime(estimate.totalS)}`,
    traced: plot.ordered ? null : tracedNote(r, ran),
    penChanges: estimate.penChanges,
    drawn: fmtMetres(sum("drawLengthMm")),
    travel: fmtMetres(sum("travelLengthMm")),
    budget: check ? { over: check.over, message: check.message } : null,
  };
}
