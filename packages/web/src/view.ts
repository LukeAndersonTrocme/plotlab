import type { InspectTarget } from "./protocol.ts";
import { FIT, type Zoom } from "./zoom.ts";
import { placeOnPaper, type Layout as PageLayout, type Paper } from "@plotlab/engine";
import { allStages, compareTargets, pruneCompare, readCompare, shiftAdd, shiftRefusal, thisVsBefore, type Band, type Compare, type Span } from "./compare.ts";

/**
 * The web UI's view state: what the screen shows, as opposed to the recipe (what gets made).
 * Pure and immutable, like `history.ts`: React holds one ViewState and renders from it.
 * Changing the view is never a recipe edit (no Back step, no checkpoint). The part worth
 * keeping with the project (pins and the comparison) is saved as the project's view
 * block (`toViewBlock` / `fromViewBlock`); the rest lasts for the session, or (the thumbnail
 * size) is a per-device preference.
 */

/** Design: the steps. Page: paper, inks and machine. Plot: the output. */
export type Mode = "design" | "page" | "plot";

export const MODES: Array<{ mode: Mode; label: string; hint: string }> = [
  { mode: "design", label: "Design", hint: "The steps that turn the image into lines" },
  { mode: "page", label: "Page", hint: "Paper, inks and machine" },
  { mode: "plot", label: "Plot", hint: "Time estimate, pass order, watch it plot, send and download" },
];

/**
 * What the canvas shows in Design mode, and whose settings the sidebar shows. A step is
 * named by its stable id (`RecipeStep.id`), so the selection follows it when the chain is
 * reordered; resolve it to a chain position with `canvasTarget` or `selectedIndex`.
 */
export type Selection = { kind: "result" } | { kind: "source" } | { kind: "step"; id: string };

export const RESULT: Selection = { kind: "result" };
export const SOURCE: Selection = { kind: "source" };
export const stepSelection = (id: string): Selection => ({ kind: "step", id });

/** The view only needs the step ids of the chain. */
export type Chain = { steps: ReadonlyArray<{ id: string }> };

/** Thumbnail size in the step strip, in CSS px: a per-device preference, not part of the project. */
export const THUMB = { min: 56, max: 200, step: 24, default: 96 } as const;

export interface ViewState {
  mode: Mode;
  selection: Selection;
  /** Thumbnail size in the step strip (CSS px). */
  thumb: number;
  /** Pinned steps, by step id: their settings stay in the sidebar. Shown in recipe order. */
  pins: readonly string[];
  /** Plot mode: the one pen (pass, by layer id) shown on its own; null = every pen. Not saved. */
  solo: string | null;
  /** Compare stages (Design): the canvas split into strips (`compare.ts`); null = off. */
  compare: Compare | null;
  /** CMYK lanes (Independent inks): every lane in the strip ("all"), or one ink's lane (its tab). Not saved. */
  laneView: "all" | string;
  /** The lane the selected step was picked in: the sidebar edits that ink's settings. Null outside the lanes. Not saved. */
  lane: string | null;
  /** CMYK views (`inkview.ts`): the inks stacked on one paper, or four panels, one per ink. Not saved. */
  inkPanels: InkPanels;
  /** Looking at one ink's step: the other inks faintly underneath (true), or that ink alone. Not saved. */
  otherInks: boolean;
  /** How the stacked inks mix on the canvas: see-through (multiply), or opaque in pass order. Not saved; never the export. */
  inkMix: InkMix;
  /** How far the canvas is zoomed in, and where (`zoom.ts`); every canvas shares it. Not saved. */
  zoom: Zoom;
}

export type InkPanels = "stacked" | "four";
export type InkMix = "see-through" | "opaque";

export const initialView: ViewState = {
  mode: "design",
  selection: RESULT,
  thumb: THUMB.default,
  pins: [],
  solo: null,
  compare: null,
  laneView: "all",
  lane: null,
  inkPanels: "stacked",
  otherInks: true,
  inkMix: "see-through",
  zoom: FIT,
};

const clampThumb = (px: number) => Math.round(Math.min(THUMB.max, Math.max(THUMB.min, px)));

/** Bigger or smaller thumbnails (the grip, or − / +). */
export function resizeThumbs(v: ViewState, px: number): ViewState {
  const thumb = clampThumb(px);
  return thumb === v.thumb ? v : { ...v, thumb };
}

/** Where this device remembers the thumbnail size. */
export const THUMB_KEY = "plotlab:thumb-size";
export type KeyValue = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** The remembered thumbnail size; the default when there is none, it can't be read, or storage is off. */
export function readThumbSize(storage: KeyValue | null): number {
  try {
    const n = Number(storage?.getItem(THUMB_KEY) ?? NaN);
    return Number.isFinite(n) && n > 0 ? clampThumb(n) : THUMB.default;
  } catch {
    return THUMB.default;
  }
}

export function writeThumbSize(storage: KeyValue | null, px: number): void {
  try {
    storage?.setItem(THUMB_KEY, String(clampThumb(px)));
  } catch {
    // Private windows and blocked storage: the size just isn't remembered.
  }
}

export const sameSelection = (a: Selection, b: Selection) =>
  a.kind === b.kind && (a.kind !== "step" || a.id === (b as { id: string }).id);

/** Each transition returns the same object when nothing changes, so React can skip a render. */
export function setMode(v: ViewState, mode: Mode): ViewState {
  // Leaving Plot mode goes back to every pen.
  return v.mode === mode ? v : { ...v, mode, solo: null };
}

/** A pen box in Plot mode: show only that pen; the same pen again, or null (All), shows every pen. */
export function toggleSolo(v: ViewState, id: string | null): ViewState {
  const solo = id === null || v.solo === id ? null : id;
  return solo === v.solo ? v : { ...v, solo };
}

/** The setup chip in the top bar opens Page mode. */
export const openSetup = (v: ViewState) => setMode(v, "page");

/** Look at a step (or the source, or the result). Step settings live in Design, so go there. A new selection is outside the lanes. */
export function select(v: ViewState, selection: Selection): ViewState {
  if (v.mode === "design" && sameSelection(v.selection, selection)) return v;
  return { ...v, mode: "design", selection, lane: null };
}

/** The lane tabs: every lane, or one ink's lane (whose settings the sidebar then edits). */
export function showLanes(v: ViewState, which: "all" | string): ViewState {
  const lane = which === "all" ? v.lane : which;
  return v.laneView === which && v.lane === lane ? v : { ...v, laneView: which, lane };
}

/** A box in lane `layer`: look at that step for that ink; the same box again goes back to the result. */
export function clickLaneBox(v: ViewState, id: string, layer: string): ViewState {
  const sel = stepSelection(id);
  if (v.mode === "design" && sameSelection(v.selection, sel) && v.lane === layer) return select(v, RESULT);
  return { ...select(v, sel), lane: layer };
}

/** Stacked / Four panels, above the canvas (only while the picture is split). */
export function setInkPanels(v: ViewState, inkPanels: InkPanels): ViewState {
  return v.inkPanels === inkPanels ? v : { ...v, inkPanels };
}

/** Show other inks: faintly underneath one ink's step, or not at all. */
export function setOtherInks(v: ViewState, otherInks: boolean): ViewState {
  return v.otherInks === otherInks ? v : { ...v, otherInks };
}

/** See-through / Opaque, in the Stack panel: only how the canvas mixes the inks. */
export function setInkMix(v: ViewState, inkMix: InkMix): ViewState {
  return v.inkMix === inkMix ? v : { ...v, inkMix };
}

/** Clicking what's already selected (in Design) goes back to the result. */
export function toggleSelect(v: ViewState, selection: Selection): ViewState {
  if (v.mode === "design" && sameSelection(v.selection, selection)) return select(v, RESULT);
  return select(v, selection);
}

/** Chain position of the selected step; -1 when no step (or a step that's gone) is selected. */
export function selectedIndex(v: ViewState, chain: Chain): number {
  const s = v.selection;
  return s.kind === "step" ? chain.steps.findIndex((x) => x.id === s.id) : -1;
}

/**
 * After a chain edit (or Back/Forward): a selected step that's gone falls back to the nearest
 * step before it that is still there (what now feeds the rest of the chain), else the result.
 */
export function fitSelection(v: ViewState, before: Chain, after: Chain): ViewState {
  const s = v.selection;
  if (s.kind !== "step") return v;
  const left = new Set(after.steps.map((x) => x.id));
  if (left.has(s.id)) return v;
  const at = before.steps.findIndex((x) => x.id === s.id);
  for (let i = at - 1; i >= 0; i--) {
    const id = before.steps[i]!.id;
    if (left.has(id)) return { ...v, selection: stepSelection(id) };
  }
  return { ...v, selection: RESULT };
}

/**
 * After a chain edit (or Back/Forward): fit the selection (`fitSelection`) and drop the pins
 * and strips of steps that are gone. Dropping them matters: the engine gives a new step the
 * lowest free id, so a Fill added after removing Fill is "fill" again and mustn't come back
 * pinned, or as a strip.
 */
export function fitView(v: ViewState, before: Chain, after: Chain): ViewState {
  const w = fitSelection(v, before, after);
  const left = new Set(after.steps.map((x) => x.id));
  const pins = w.pins.filter((id) => left.has(id));
  const compare = w.compare && pruneCompare(w.compare, after);
  if (pins.length === w.pins.length && compare === w.compare) return w;
  return { ...w, pins: pins.length === w.pins.length ? w.pins : pins, compare };
}

/** The “Compare stages” toggle: on, it compares the selected step with the one before it. */
export function toggleCompare(v: ViewState, chain: Chain): ViewState {
  return { ...v, compare: v.compare ? null : thisVsBefore(chain, selectedIndex(v, chain)) };
}

/** Where the picture lies on the paper, as fractions of its width (across) and height (down). */
export type PictureSpan = { across: Span; down: Span };

/** The picture's place on the paper, from its shape (pixels) and the page layout; undefined without one. */
export function pictureSpan(paper: Paper, layout: PageLayout, shape: { width: number; height: number } | null): PictureSpan | undefined {
  if (!shape) return undefined;
  const { frame: f } = placeOnPaper(shape, paper, layout);
  return {
    across: [f.xMm / paper.widthMm, (f.xMm + f.widthMm) / paper.widthMm],
    down: [f.yMm / paper.heightMm, (f.yMm + f.heightMm) / paper.heightMm],
  };
}

/**
 * Picking a preset compares all its steps (#109): side by side, or top to bottom if you were,
 * the strips sharing out the picture (`span`; the paper without one).
 */
export function presetView(v: ViewState, chain: Chain, span?: PictureSpan): ViewState {
  const layout = v.compare?.layout === "rows" ? "rows" : "cols";
  return { ...v, compare: allStages(chain, layout, layout === "rows" ? span?.down : span?.across) };
}

/**
 * The comparisons on either side of a preset pick. History holds recipes, not the view, so
 * the pick is remembered here: Back across it brings back the comparison you had, Forward
 * the preset's. Recipes are matched by identity, as History keeps them.
 */
export type PresetMark = { before: Chain; after: Chain; was: Compare | null; now: Compare | null };

/** The comparison to show after Back or Forward from `from` to `to`, or undefined to keep it. */
export function afterTravel(mark: PresetMark | null, from: Chain, to: Chain): { compare: Compare | null } | undefined {
  if (mark && from === mark.after && to === mark.before) return { compare: mark.was };
  if (mark && from === mark.before && to === mark.after) return { compare: mark.now };
  return undefined;
}

/** Zoom the canvas (#107): a view change, never a recipe edit. */
export function setZoom(v: ViewState, zoom: Zoom): ViewState {
  return zoom === v.zoom ? v : { ...v, zoom };
}

export function setCompare(v: ViewState, compare: Compare | null): ViewState {
  return compare === v.compare ? v : { ...v, compare };
}

const bandOf = (selection: Selection): Band | null => (selection.kind === "source" ? "source" : selection.kind === "step" ? selection.id : null);

/** Whether shift-clicking that box would change the comparison (`shiftRefusal` says why not). */
export function canAddStrip(v: ViewState, selection: Selection): boolean {
  const band = bandOf(selection);
  return !!v.compare && band !== null && shiftRefusal(v.compare, band) === null;
}

/**
 * A click on a strip thumbnail. While comparing the canvas shows the comparison, so a click
 * only changes the sidebar (the selection), and shift-click puts that step (or the source)
 * in the comparison instead, leaving the sidebar alone (`shiftAdd`: a strip, what's in the
 * lens, or a box). Not comparing, shift makes no difference.
 */
export function clickBox(v: ViewState, selection: Selection, shift: boolean): ViewState {
  const band = bandOf(selection);
  if (!v.compare || !shift || band === null) return select(v, selection);
  const compare = shiftAdd(v.compare, band);
  return compare === v.compare ? v : { ...v, compare };
}

/** The step being looked at, which a newly drawn box shows: the selected step, the source, or for the result the last step. */
export function lookingBand(v: ViewState, chain: Chain): Band {
  const s = v.selection;
  if (s.kind === "source") return "source";
  const at = selectedIndex(v, chain);
  return at >= 0 ? chain.steps[at]!.id : (chain.steps.at(-1)?.id ?? "source");
}

export const isPinned = (v: ViewState, id: string) => v.pins.includes(id);

/** Keep a step's settings in the sidebar while looking at other steps. */
export function pin(v: ViewState, id: string): ViewState {
  return isPinned(v, id) ? v : { ...v, pins: [...v.pins, id] };
}

export function unpin(v: ViewState, id: string): ViewState {
  return isPinned(v, id) ? { ...v, pins: v.pins.filter((p) => p !== id) } : v;
}

export const togglePin = (v: ViewState, id: string) => (isPinned(v, id) ? unpin(v, id) : pin(v, id));

/**
 * The step cards in the sidebar (Design): the step being looked at always on top, pinned or
 * not, then the other pinned steps in recipe order. `looking` is null for the source or the
 * result (which shows every step).
 */
export function sidebarSteps(v: ViewState, chain: Chain): { looking: string | null; pinned: string[]; lookingPinned: boolean } {
  const at = selectedIndex(v, chain);
  const looking = at < 0 ? null : chain.steps[at]!.id;
  const pinned = chain.steps.map((s) => s.id).filter((id) => id !== looking && isPinned(v, id));
  return { looking, pinned, lookingPinned: looking !== null && isPinned(v, looking) };
}

/**
 * The project's view block: `view.json` in the project folder (ADR 0014), beside recipe.json
 * and not part of it. Version 1 holds the pins and the comparison (`compare`, null when off;
 * added without a version bump, since older builds keep fields they don't know).
 */
export const VIEW_BLOCK_VERSION = 1;

export interface ViewBlock {
  version: number;
  pins: string[];
  compare?: Compare | null;
  /** Whatever a newer build saved that this one doesn't know: kept, not lost. */
  [more: string]: unknown;
}

const record = (x: unknown): Record<string, unknown> | null => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** The view block to save. `kept`: the block as read, so fields from a newer build survive. */
export function toViewBlock(v: ViewState, kept?: unknown): ViewBlock {
  const old = record(kept) ?? {};
  const version = Math.max(VIEW_BLOCK_VERSION, typeof old.version === "number" ? old.version : 0);
  return { ...old, version, pins: [...v.pins], compare: v.compare };
}

/**
 * The view with a project's saved view block applied: its pins and comparison, for steps that
 * are in this recipe. A missing or unreadable block (or part of one) is ignored: it's only the view.
 */
export function fromViewBlock(v: ViewState, block: unknown, chain: Chain): ViewState {
  const raw = record(block)?.pins;
  const ids = new Set(chain.steps.map((s) => s.id));
  const pins = Array.isArray(raw) ? [...new Set(raw.filter((p): p is string => typeof p === "string" && ids.has(p)))] : [];
  const compare = readCompare(record(block)?.compare, chain);
  const samePins = pins.join("\n") === v.pins.join("\n");
  const sameCompare = JSON.stringify(compare) === JSON.stringify(v.compare);
  if (samePins && sameCompare) return v;
  return { ...v, pins: samePins ? v.pins : pins, compare: sameCompare ? v.compare : compare };
}

/** What the worker should render: the selection in Design (unless comparing); the result in Page and Plot. */
export function canvasTarget(v: ViewState, chain: Chain): InspectTarget {
  if (v.mode !== "design" || v.compare) return null;
  const s = v.selection;
  if (s.kind === "source") return "source";
  const i = selectedIndex(v, chain);
  return i < 0 ? null : i;
}

/** The strips the worker should draw (Design, comparing): one target per strip; null otherwise. */
export function compareTargetsOf(v: ViewState, chain: Chain): InspectTarget[] | null {
  return v.mode === "design" && v.compare ? compareTargets(v.compare, chain) : null;
}
