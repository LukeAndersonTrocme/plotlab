import { linearToOklab, parsePalette, penPaint, type CellMark, type Ink, type MeasuredPen, type Paint, type PenChoice, type PenFit, type Recipe, type StepRegistry } from "@plotlab/engine";
import { cellMarkOf, paperPaint, penLayerId, tickedPens, wholeCellMark, type FillMark, type FillParams } from "@plotlab/steps";
import { addToPage, newInkId } from "./penLibrary.ts";
import type { PenEntry } from "./storage/index.ts";

/**
 * Pens on the page through Cell dither (#221): the recipe edits behind its card. Pure, and each
 * is one edit, so one Back undoes it. `at` is the Cell dither step's place in the chain.
 */

/** An edit, and what to tell the person about it, if anything. */
export interface Edited {
  recipe: Recipe;
  notice?: string;
}

const setParams = (r: Recipe, at: number, params: Record<string, unknown>): Recipe => ({
  ...r,
  steps: r.steps.map((s, i) => (i === at ? { ...s, params: { ...s.params, ...params } } : s)),
});

const ticked = (r: Recipe, at: number): string[] => (r.steps[at]!.params.pens as string[] | undefined) ?? [];

/** What Fill will draw in the cells of these pens: `mixed` when it isn't the same for all of them. */
export type CellFill = FillMark | { kind: "mixed" } | { kind: "recut" };

/**
 * Read from the first Fill after step `at` that takes each pen's layer; no pens stands for one
 * without settings of its own. No Fill counts as solid. `recut`: Grid cells, not Bands, makes the
 * shapes, so Fill doesn't get whole cells.
 */
export function fillAfter(recipe: Recipe, at: number, inkIds: string[]): CellFill {
  const fills = recipe.steps.slice(at + 1).filter((s) => s.step === "fill" && s.enabled !== false);
  const cutter = recipe.steps.slice(at + 1).find((s) => s.enabled !== false && (s.step === "bands" || s.step === "cells"));
  if (cutter?.step === "cells") return { kind: "recut" };
  const marks = (inkIds.length ? inkIds : [""]).map((id): FillMark => {
    const layer = penLayerId(id), fill = fills.find((s) => id === "" || !Array.isArray(s.layers) || s.layers.includes(layer));
    return fill ? wholeCellMark({ ...fill.params, ...fill.layerParams?.[layer] } as unknown as FillParams) : { kind: "solid" };
  });
  return marks.every((m) => JSON.stringify(m) === JSON.stringify(marks[0])) ? marks[0]! : { kind: "mixed" };
}

const markParams = (m: CellMark) => (m.kind === "solid" ? { cells: "solid" } : { cells: "hatched", hatchMm: Math.min(20, Math.max(0.1, m.spacingMm)) });

const tickedIds = (r: Recipe, at: number) => tickedPens(ticked(r, at), r.inks).map((i) => i.id);

/** With "Cells will be" set to what Fill draws in these pens (the ticked ones), when that is one known thing. */
export function matchFill(recipe: Recipe, at: number, inkIds = tickedIds(recipe, at)): Recipe {
  const m = fillAfter(recipe, at, inkIds);
  return m.kind === "solid" || m.kind === "lines" ? setParams(recipe, at, markParams(m)) : recipe;
}

export const markText = (m: CellMark) => (m.kind === "solid" ? "solid" : `hatched every ${m.spacingMm} mm`);

/** What the card says about the cells and the Fill that follows; `fix` when a button can put it right. */
export function fillNote(recipe: Recipe, at: number): { text: string; fix?: string } | null {
  const set = cellMarkOf(recipe.steps[at]!.params as never), m = fillAfter(recipe, at, tickedIds(recipe, at));
  if (m.kind === "mixed") return { text: "Fill draws these pens in different ways, so the pens are matched as set here for all of them." };
  if (m.kind === "recut") return { text: "Grid cells cuts these cells into squares again, so the hatch can't be predicted. Use Bands instead to keep whole cells." };
  if (m.kind === "other" && m.texture === "paper") return { text: "Fill leaves these cells as paper, so nothing will be drawn in them." };
  if (m.kind === "other") return { text: `There is no colour prediction for the texture Fill draws (${m.texture}), so the cells are matched as set here.` };
  const same = m.kind === "solid" ? set.kind === "solid" : set.kind === "lines" && Math.abs(set.spacingMm - m.spacingMm) < 1e-3;
  if (same) return null;
  return { text: `The cells are matched as ${markText(set)}, but they will be drawn ${markText(m)}.`, fix: m.kind === "solid" ? "Match as solid" : `Use Fill's spacing (${m.spacingMm} mm)` };
}

/** Whole cells go straight to Bands: switch off any Levels between step `at` and the first step that makes lines. */
function withoutLevels(recipe: Recipe, at: number, registry: StepRegistry): Edited {
  const lines = recipe.steps.findIndex((s, i) => i > at && s.enabled !== false && registry.get(s.step)?.output === "geometry");
  const off = (i: number) => i > at && (lines < 0 || i < lines) && recipe.steps[i]!.step === "levels" && recipe.steps[i]!.enabled !== false;
  if (!recipe.steps.some((_, i) => off(i))) return { recipe };
  return {
    recipe: { ...recipe, steps: recipe.steps.map((s, i) => (off(i) ? { ...s, enabled: false } : s)) },
    notice: "Levels was switched off: with pens, whole cells go straight to Bands. Back undoes it.",
  };
}

/**
 * The later steps' choice of layers, their per-layer settings and the pass order, moved to the
 * pens' layers. `to` gives the pens a layer became (none for paper). A step that covered every
 * pen now applies to all, so it also takes pens ticked later. `settingsTo` is `to` for the settings.
 */
function moveLayers(recipe: Recipe, at: number, to: Record<string, string[]>, settingsTo = to): Recipe {
  const pens = tickedIds(recipe, at).map(penLayerId);
  const move = (ids: string[], map = to) => [...new Set(ids.flatMap((id) => map[id]?.map(penLayerId) ?? [id]))];
  return {
    ...recipe,
    ...(Array.isArray(recipe.passOrder) && { passOrder: move(recipe.passOrder) }),
    steps: recipe.steps.map((s, i) => {
      if (i <= at) return s;
      const layers = Array.isArray(s.layers) ? move(s.layers) : undefined;
      const own = s.layerParams && Object.fromEntries(Object.entries(s.layerParams).flatMap(([id, p]) => move([id], settingsTo).map((k) => [k, p] as const)));
      return { ...s, ...(own && { layerParams: own }), ...(layers && { layers: pens.every((p) => layers.includes(p)) ? ("all" as const) : layers }) };
    }),
  };
}

/** New pens in place of the old ones: a later step that was kept to some layers would leave them out, so it applies to all again. */
function toAllPens(recipe: Recipe, at: number, registry: StepRegistry): Edited {
  const pens = tickedIds(recipe, at).map(penLayerId);
  const misses = (i: number) => i > at && Array.isArray(recipe.steps[i]!.layers) && !pens.every((p) => recipe.steps[i]!.layers!.includes(p));
  const titles = recipe.steps.flatMap((s, i) => (misses(i) ? [registry.get(s.step)?.title ?? s.step] : []));
  if (titles.length === 0) return { recipe };
  return { recipe: { ...recipe, steps: recipe.steps.map((s, i) => (misses(i) ? { ...s, layers: "all" as const } : s)) }, notice: `${titles.join(" and ")} now ${titles.length > 1 ? "apply" : "applies"} to every pen.` };
}

const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(" ") || undefined;
const edited = (recipe: Recipe, notice: string | undefined): Edited => ({ recipe, ...(notice && { notice }) });

/** The typed palette's paints; none when it is empty or can't be read. */
function paintsOf(recipe: Recipe, at: number): Paint[] {
  try {
    return parsePalette(String(recipe.steps[at]!.params.palette ?? ""));
  } catch {
    return [];
  }
}

/** Draw with the pens on the page: all of them when none is ticked yet. */
export function drawWithPens(recipe: Recipe, at: number, registry: StepRegistry): Edited {
  const have = tickedIds(recipe, at);
  const next = setParams(recipe, at, { use: "pens", ...(!have.length && { pens: recipe.inks.map((i) => i.id) }) });
  // Was one ink, or a typed palette (then paint by paint isn't this pen by that pen: Turn into pens does that).
  // So a paint's layers become all the pens', and its own settings are dropped.
  const all = tickedIds(next, at), paints = paintsOf(recipe, at).map((_, k) => `paint-${k + 1}`);
  const to = (ids: string[]) => ({ "cell-dither": all, ...Object.fromEntries(paints.map((id) => [id, ids])) });
  return withoutLevels(matchFill(moveLayers(next, at, to(all), to([])), at), at, registry);
}

/** Back to one ink (or a typed palette): a later step kept to some pens' layers would find none of them, so it applies to all. */
export function drawWithOneInk(recipe: Recipe, at: number): Edited {
  const next = setParams(recipe, at, { use: "one" }), pen = penLayerId("");
  return { recipe: { ...next, steps: next.steps.map((s, i) => (i > at && Array.isArray(s.layers) && s.layers.some((id) => id.startsWith(pen)) ? { ...s, layers: "all" as const } : s)) } };
}

/** The recipe without this pen: not on the page, not on a layer, and not ticked, so a later pen that gets its id doesn't inherit the tick. */
export function dropInk(recipe: Recipe, inkId: string): Recipe {
  const without = <C extends Pick<Recipe, "layerInks" | "steps">>(c: C): C => ({
    ...c,
    layerInks: Object.fromEntries(Object.entries(c.layerInks).filter(([, v]) => v !== inkId)),
    steps: c.steps.map((s) => (Array.isArray(s.params.pens) && s.params.pens.includes(inkId) ? { ...s, params: { ...s.params, pens: s.params.pens.filter((id) => id !== inkId) } } : s)),
  });
  return {
    ...without(recipe),
    inks: recipe.inks.filter((i) => i.id !== inkId),
    ...(recipe.drawings && { drawings: recipe.drawings.map((d) => (d.chain ? { ...d, chain: without(d.chain) } : d)) }),
  };
}

/** Light and close to neutral: more likely the paper than a pen. */
function likePaper(p: Paint): boolean {
  const [L, a, b] = linearToOklab(...p.linear);
  return L > 0.93 && Math.hypot(a, b) < 0.03;
}

/** The recipe with these colours as pens, on the page and ticked. The lightest near-white one becomes the paper colour instead. */
function withColours(recipe: Recipe, at: number, paints: Paint[], most = Infinity): { recipe: Recipe; paper: Paint | undefined; penOf: Map<Paint, string> } {
  const paper = paints.filter(likePaper).sort((a, b) => b.lab[0] - a.lab[0])[0];
  // Too many: the darkest ones, which paper can't stand in for.
  const kept = paints.filter((p) => p !== paper).sort((a, b) => a.lab[0] - b.lab[0]).slice(0, most);
  const penOf = new Map<Paint, string>();
  let inks = recipe.inks;
  const pens: string[] = [];
  for (const p of paints) {
    if (!kept.includes(p)) continue;
    const have = inks.find((i) => i.color.toLowerCase() === p.hex && !i.tip);
    const id = have?.id ?? newInkId(inks);
    if (!have) inks = [...inks, { id, name: p.name, color: p.hex, mix: "multiply", widthMm: recipe.inks[0]?.widthMm ?? 0.5 }];
    penOf.set(p, id);
    if (!pens.includes(id)) pens.push(id);
  }
  return { recipe: setParams({ ...recipe, inks }, at, { pens, ...(paper && { paper: true, paperColour: paper.hex }) }), paper, penOf };
}

const paperSaid = (p: Paint | undefined) => (p ? `${p.name} became the paper colour, not a pen.` : undefined);

/** The typed palette as pens on the page. Without a near-white in it, no cell was left bare, so paper stays unticked. Throws on a palette that can't be read. */
export function turnIntoPens(recipe: Recipe, at: number, registry: StepRegistry): Edited {
  const paints = parsePalette(String(recipe.steps[at]!.params.palette));
  const { recipe: r, paper, penOf } = withColours(recipe, at, paints);
  const to = Object.fromEntries(paints.map((p, k) => [`paint-${k + 1}`, penOf.has(p) ? [penOf.get(p)!] : []]));
  const next = withoutLevels(matchFill(moveLayers(setParams(r, at, { use: "pens", palette: "", ...(!paper && { paper: false }) }), at, to), at), at, registry);
  return edited(next.recipe, join("The palette's colours are now pens on the page.", paperSaid(paper), next.notice));
}

/** Colours picked from the picture (`suggestText`), as pens on the page. */
export function pictureColours(recipe: Recipe, at: number, palette: string, registry: StepRegistry): Edited {
  const { recipe: r, paper } = withColours(setParams(recipe, at, { paper: true }), at, parsePalette(palette), Number(recipe.steps[at]!.params.penCount));
  const next = toAllPens(r, at, registry);
  return edited(matchFill(next.recipe, at), join("The picture's colours are now pens on the page.", paperSaid(paper), next.notice));
}

/** What the worker ranks: each library pen's colour in a cell. */
export interface PenRequest {
  pens: Array<{ id: string; paint: Paint }>;
  paper: Paint;
  mark: CellMark;
  /** Chisel pens left out, because their hatch can't be predicted. */
  chisels: number;
}

/**
 * A pen that is on the page counts with the page's colour and width: that is what will be drawn.
 * They are ranked for Fill's settings for every pen, not for those of the pens ticked now.
 */
export function penRequest(recipe: Recipe, at: number, library: PenEntry[]): PenRequest {
  const params = matchFill(recipe, at, []).steps[at]!.params as never as { cells: string; hatchMm: number; paperColour: string };
  const mark = cellMarkOf(params), paper = paperPaint(params.paperColour);
  const inks = library.map((e) => [e.pen.id, recipe.inks.find((i) => i.penId === e.pen.id) ?? addToPage([], e)[0]!] as const);
  const usable = inks.filter(([, i]) => mark.kind === "solid" || !i.tip);
  return { pens: usable.map(([id, i]) => ({ id, paint: penPaint(i, params.paperColour, mark) })), paper, mark, chisels: inks.length - usable.length };
}

/** The chosen library pens on the page and ticked, with paper, and the rest unticked. */
export function applySuggested(recipe: Recipe, at: number, library: PenEntry[], choice: PenChoice, asked: PenRequest, registry: StepRegistry): Edited {
  // The answer took a moment: it must still be an answer to what the recipe says now.
  const now = penRequest(recipe, at, library);
  if (JSON.stringify([now.mark, now.paper]) !== JSON.stringify([asked.mark, asked.paper])) return { recipe, notice: "How the cells will be drawn changed while the pens were being compared, so nothing was picked. Suggest again." };
  const chisels = asked.chisels ? `${asked.chisels === 1 ? "A chisel pen was" : `${asked.chisels} chisel pens were`} left out: a chisel's hatch can't be predicted.` : undefined;
  if (choice.ids.length === 0) return edited(recipe, join("None of your pens gets closer to this picture than bare paper, so nothing changed.", chisels));
  const chosen = choice.ids.flatMap((id) => library.find((e) => e.pen.id === id) ?? []);
  const inks = chosen.reduce(addToPage, recipe.inks);
  const picked = chosen.flatMap((e): Ink[] => inks.filter((i) => i.penId === e.pen.id).slice(0, 1));
  const paints = picked.map((i) => penPaint(i, asked.paper.hex, asked.mark)), named = (from: string) => picked.filter((_, k) => (paints[k]!.from === "measured") === (from === "measured")).map((i) => i.name).join(", ");
  const sources = paints.some((c) => c.from === "measured") ? [`Colours measured on paper: ${named("measured")}.`, named("other") && `${asked.mark.kind === "lines" ? "Predicted" : "Not measured"}: ${named("other")}.`].filter(Boolean).join(" ") : undefined;
  const share = Math.round(choice.darker * 100);
  const darker = share >= 1 ? `About ${share}% of the picture is darker than these pens can reach; ${asked.mark.kind === "lines" ? "closer lines would help" : "a darker pen would help"}.` : undefined;
  const next = setParams({ ...recipe, inks }, at, { pens: picked.map((i) => i.id), paper: true, ...markParams(asked.mark) });
  const all = toAllPens(next, at, registry);
  return edited(all.recipe, join(`Picked ${picked.map((i) => i.name).join(", ")} for cells that are ${markText(asked.mark)}.`, sources, darker, chisels, all.notice));
}

/**
 * Whether drawn width and "between the swatches" make Suggest pick different pens for the open
 * picture. Null when there is nothing to ask: no hatched Cell dither with pens, or no pen with both.
 */
export async function compareMethods(recipe: Recipe, library: PenEntry[], fits: PenFit[], ids: string[], rank: (step: string, asked: PenRequest, n: number) => Promise<PenChoice>): Promise<string | null> {
  const at = recipe.steps.findIndex((s) => s.step === "cell-dither" && s.enabled !== false && s.params.use === "pens");
  if (at < 0 || !fits.some((f) => f.check?.width && f.check.between)) return null;
  // The library's pens as each method sees them, not the copies on the page.
  const asked = (method: MeasuredPen["method"]) => {
    const pens = library.map((e) => {
      const f = fits[ids.indexOf(e.pen.id)], ink = addToPage([], e)[0]!;
      return f ? { ...ink, measured: { ...f.measured, method: f.check?.[method] ? method : f.measured.method } } : ink;
    });
    return penRequest({ ...recipe, inks: pens }, at, library);
  };
  const [byWidth, between] = [asked("width"), asked("between")];
  if (byWidth.mark.kind !== "lines") return null;
  const step = recipe.steps[at]!, n = Number(step.params.penCount);
  const names = async (q: PenRequest) => (await rank(step.id, q, n)).ids.map((id) => library.find((e) => e.pen.id === id)?.pen.name ?? id).join(", ") || "no pens";
  const a = await names(byWidth), b = await names(between);
  return a === b ? `With these scans, Suggest would pick the same pens for the open picture either way: ${a}.` : `For the open picture the choice matters. With these scans, Suggest would pick ${a} by line width, and ${b} between the swatches.`;
}
