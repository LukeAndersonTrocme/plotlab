import { linearToOklab, parsePalette, penPaint, type CellMark, type Ink, type Paint, type PenChoice, type Recipe, type StepRegistry } from "@plotlab/engine";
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
export type CellFill = FillMark | { kind: "mixed" };

/** Read from the first Fill after step `at` that takes each pen's layer. No Fill counts as solid. */
export function fillAfter(recipe: Recipe, at: number, inkIds: string[]): CellFill {
  const fills = recipe.steps.slice(at + 1).filter((s) => s.step === "fill" && s.enabled !== false);
  const marks = (inkIds.length ? inkIds : [""]).map((id): FillMark => {
    const layer = penLayerId(id), fill = fills.find((s) => !Array.isArray(s.layers) || s.layers.includes(layer));
    return fill ? wholeCellMark({ ...fill.params, ...fill.layerParams?.[layer] } as unknown as FillParams) : { kind: "solid" };
  });
  return marks.every((m) => JSON.stringify(m) === JSON.stringify(marks[0])) ? marks[0]! : { kind: "mixed" };
}

const markParams = (m: CellMark) => (m.kind === "solid" ? { cells: "solid" } : { cells: "hatched", hatchMm: Math.min(20, Math.max(0.1, m.spacingMm)) });

/** With "Cells will be" set to what Fill draws, when that is one known thing. */
export function matchFill(recipe: Recipe, at: number): Recipe {
  const m = fillAfter(recipe, at, ticked(recipe, at));
  return m.kind === "solid" || m.kind === "lines" ? setParams(recipe, at, markParams(m)) : recipe;
}

export const markText = (m: CellMark) => (m.kind === "solid" ? "solid" : `hatched every ${m.spacingMm} mm`);

/** What the card says about the cells and the Fill that follows; `fix` when a button can put it right. */
export function fillNote(recipe: Recipe, at: number): { text: string; fix?: string } | null {
  const set = cellMarkOf(recipe.steps[at]!.params as never), m = fillAfter(recipe, at, tickedPens(ticked(recipe, at), recipe.inks).map((i) => i.id));
  if (m.kind === "mixed") return { text: "Fill draws these pens in different ways, so the pens are matched as set here for all of them." };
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

const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(" ") || undefined;
const edited = (recipe: Recipe, notice: string | undefined): Edited => ({ recipe, ...(notice && { notice }) });

/** Draw with the pens on the page: all of them when none is ticked yet. */
export function drawWithPens(recipe: Recipe, at: number, registry: StepRegistry): Edited {
  const have = tickedPens(ticked(recipe, at), recipe.inks).length > 0;
  return withoutLevels(matchFill(setParams(recipe, at, { use: "pens", ...(!have && { pens: recipe.inks.map((i) => i.id) }) }), at), at, registry);
}

/** The recipe without this pen: not on the page, not on a layer, and not ticked, so a later pen that gets its id doesn't inherit the tick. */
export function dropInk(recipe: Recipe, inkId: string): Recipe {
  return {
    ...recipe,
    inks: recipe.inks.filter((i) => i.id !== inkId),
    layerInks: Object.fromEntries(Object.entries(recipe.layerInks).filter(([, v]) => v !== inkId)),
    steps: recipe.steps.map((s) => (Array.isArray(s.params.pens) && s.params.pens.includes(inkId) ? { ...s, params: { ...s.params, pens: s.params.pens.filter((id) => id !== inkId) } } : s)),
  };
}

/** Light and close to neutral: more likely the paper than a pen. */
function likePaper(p: Paint): boolean {
  const [L, a, b] = linearToOklab(...p.linear);
  return L > 0.93 && Math.hypot(a, b) < 0.03;
}

/** The recipe with these colours as pens, on the page and ticked. The lightest near-white one becomes the paper colour instead. */
function withColours(recipe: Recipe, at: number, paints: Paint[]): { recipe: Recipe; paper: Paint | undefined } {
  const paper = paints.filter(likePaper).sort((a, b) => b.lab[0] - a.lab[0])[0];
  let inks = recipe.inks;
  const pens: string[] = [];
  for (const p of paints) {
    if (p === paper) continue;
    const have = inks.find((i) => i.color.toLowerCase() === p.hex && !i.tip);
    const id = have?.id ?? newInkId(inks);
    if (!have) inks = [...inks, { id, name: p.name, color: p.hex, mix: "multiply", widthMm: recipe.inks[0]?.widthMm ?? 0.5 }];
    if (!pens.includes(id)) pens.push(id);
  }
  return { recipe: setParams({ ...recipe, inks }, at, { pens, ...(paper && { paper: true, paperColour: paper.hex }) }), paper };
}

const paperSaid = (p: Paint | undefined) => (p ? `${p.name} became the paper colour, not a pen.` : undefined);

/** The typed palette as pens on the page. Without a near-white in it, no cell was left bare, so paper stays unticked. Throws on a palette that can't be read. */
export function turnIntoPens(recipe: Recipe, at: number, registry: StepRegistry): Edited {
  const { recipe: r, paper } = withColours(recipe, at, parsePalette(String(recipe.steps[at]!.params.palette)));
  const next = withoutLevels(matchFill(setParams(r, at, { use: "pens", palette: "", ...(!paper && { paper: false }) }), at), at, registry);
  return edited(next.recipe, join("The palette's colours are now pens on the page.", paperSaid(paper), next.notice));
}

/** Colours picked from the picture (`suggestText`), as pens on the page. */
export function pictureColours(recipe: Recipe, at: number, palette: string): Edited {
  const { recipe: r, paper } = withColours(setParams(recipe, at, { paper: true }), at, parsePalette(palette));
  return edited(matchFill(r, at), join("The picture's colours are now pens on the page.", paperSaid(paper)));
}

/** What the worker ranks: each library pen's colour in a cell. */
export interface PenRequest {
  pens: Array<{ id: string; paint: Paint }>;
  paper: Paint;
  mark: CellMark;
  /** Chisel pens left out, because their hatch can't be predicted. */
  chisels: number;
}

/** A pen that is on the page counts with the page's colour and width: that is what will be drawn. */
export function penRequest(recipe: Recipe, at: number, library: PenEntry[]): PenRequest {
  const params = matchFill(recipe, at).steps[at]!.params as never as { cells: string; hatchMm: number; paperColour: string };
  const mark = cellMarkOf(params), paper = paperPaint(params.paperColour);
  const inks = library.map((e) => [e.pen.id, recipe.inks.find((i) => i.penId === e.pen.id) ?? addToPage([], e)[0]!] as const);
  const usable = inks.filter(([, i]) => mark.kind === "solid" || !i.tip);
  return { pens: usable.map(([id, i]) => ({ id, paint: penPaint(i, params.paperColour, mark) })), paper, mark, chisels: inks.length - usable.length };
}

/** The chosen library pens on the page and ticked, with paper, and the rest unticked. */
export function applySuggested(recipe: Recipe, at: number, library: PenEntry[], choice: PenChoice, asked: PenRequest): Edited {
  const chisels = asked.chisels ? `${asked.chisels === 1 ? "A chisel pen was" : `${asked.chisels} chisel pens were`} left out: a chisel's hatch can't be predicted.` : undefined;
  if (choice.ids.length === 0) return edited(recipe, join("None of your pens gets closer to this picture than bare paper, so nothing changed.", chisels));
  const chosen = choice.ids.flatMap((id) => library.find((e) => e.pen.id === id) ?? []);
  const inks = chosen.reduce(addToPage, recipe.inks);
  const picked = chosen.flatMap((e): Ink[] => inks.filter((i) => i.penId === e.pen.id).slice(0, 1));
  const share = Math.round(choice.darker * 100);
  const darker = share >= 1 ? `About ${share}% of the picture is darker than these pens can reach; ${asked.mark.kind === "lines" ? "closer lines would help" : "a darker pen would help"}.` : undefined;
  const next = setParams({ ...recipe, inks }, at, { pens: picked.map((i) => i.id), paper: true, ...markParams(asked.mark) });
  return edited(next, join(`Picked ${picked.map((i) => i.name).join(", ")} for cells that are ${markText(asked.mark)}.`, darker, chisels));
}
