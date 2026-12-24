import { checkChain, insertStep, isSplitStep, moveStep, splitWith, STAGE_WORDS, swapStep, type AnyStep, type ChainResult, type Recipe, type StageKind, type StepRegistry } from "@plotlab/engine";
import { stripHidden } from "./lanes.ts";
import { stepIcon } from "./strip.ts";

/**
 * The gaps between strip boxes (#66): "+" adds a step there, and a dragged box drops into
 * one. Gap `g` sits just before chain position `g`: gap 0 is right after the source, gap
 * `steps.length` is after the last step. Pure, so the rules are tested without a browser;
 * the chain rules themselves are the engine's (ADR 0009).
 */

/** What the chain has at a gap: the entry stage, changed by each switched-on step before it. */
export function stageAt(recipe: Recipe, registry: StepRegistry, gap: number): StageKind {
  let stage = recipe.input;
  for (const rs of recipe.steps.slice(0, gap)) {
    if (rs.enabled === false) continue;
    const def = registry.get(rs.step);
    if (def) stage = def.output as StageKind;
  }
  return stage;
}

export interface AddOption {
  id: string;
  title: string;
  icon: string;
  summary: string;
  output: StageKind;
  experimental: boolean;
  /** Adding it splits the picture into inks (Separate CMYK): the steps after it apply to every ink. */
  split: boolean;
}

/** The steps that can take the place of the one at chain position `index`. */
export interface SwapGroup {
  index: number;
  /** The step they would replace. */
  title: string;
  options: AddOption[];
}

export interface AddMenu {
  /** What the chain has at this gap. */
  stage: StageKind;
  /** The steps that keep the chain valid here. */
  options: AddOption[];
  /** The steps that could take the place of one beside this gap ("Use instead of Threshold"). */
  swaps: SwapGroup[];
  /** Why nothing fits, when nothing does. */
  reason: string | null;
}

const ORDER = "Each step turns one kind of data into the next: an image → layers → lines → a plot.";

/**
 * Add a step at `gap`. A step that splits the picture into inks (Separate CMYK) splits it
 * (`splitWith`): it takes the place of the step that made the layers, and the steps after it
 * apply to every ink. Any other step goes in as it is (`insertStep`).
 */
function place(recipe: Recipe, registry: StepRegistry, gap: number, stepId: string): { recipe: Recipe; index: number; split: boolean } | { reason: string } {
  if (isSplitStep(registry.get(stepId))) {
    const res = splitWith(recipe, stepId, registry, gap);
    return "reason" in res ? res : { recipe: res.recipe, index: res.index, split: true };
  }
  const res = insertStep(recipe, stepId, registry, gap);
  return "reason" in res ? res : { ...res, split: false };
}

const option = (def: AnyStep): AddOption => ({
  id: def.id,
  title: def.title,
  icon: stepIcon(def.id),
  summary: def.summary,
  output: def.output as StageKind,
  experimental: Boolean(def.experimental),
  split: isSplitStep(def),
});

/**
 * What could be used instead of a step near `gap`: the one just before it, and the next one
 * that turns the data into another kind (past any Adjust or Levels on the way). Without these
 * a full chain never shows its alternatives: Dither can't be added beside Threshold.
 */
function swapsAt(recipe: Recipe, registry: StepRegistry, gap: number): SwapGroup[] {
  const hidden = stripHidden(recipe, registry);
  const converts = (i: number) => {
    const rs = recipe.steps[i];
    const def = rs && registry.get(rs.step);
    return Boolean(def && rs.enabled !== false && def.input !== def.output);
  };
  const next = recipe.steps.findIndex((_, i) => i >= gap && converts(i));
  return [gap - 1, next]
    .filter((i) => i >= 0 && converts(i) && !hidden.has(i))
    .map((index) => ({
      index,
      title: registry.get(recipe.steps[index]!.step)!.title,
      options: registry.list().filter((def) => "recipe" in swapStep(recipe, index, def.id, registry)).map(option),
    }))
    .filter((g) => g.options.length > 0);
}

/** The steps a "+" at `gap` offers: those that can go there (`addAt` accepts), and those that can replace a step beside it (`swapAt`). */
export function addMenu(recipe: Recipe, registry: StepRegistry, gap: number): AddMenu {
  const stage = stageAt(recipe, registry, gap);
  const options: AddOption[] = registry
    .list()
    .filter((def) => "recipe" in place(recipe, registry, gap, def.id))
    .map(option);
  const swaps = swapsAt(recipe, registry, gap);
  if (options.length || swaps.length) return { stage, options, swaps, reason: null };
  const issue = checkChain(recipe.input, recipe.steps, registry)[0];
  if (issue) return { stage, options, swaps, reason: `Nothing fits here until the chain fits together: ${issue.reason}` };
  const takes = registry.list().some((d) => d.input === stage);
  const reason = takes
    ? `Nothing fits here: at this point the chain has ${STAGE_WORDS[stage]}, and no step that works on ${STAGE_WORDS[stage]} keeps the steps after it working. ${ORDER}`
    : `Nothing fits here: at this point the chain has ${STAGE_WORDS[stage]}, and no step works on ${STAGE_WORDS[stage]}. ${ORDER}`;
  return { stage, options, swaps, reason };
}

/**
 * Add a step at `gap` (default settings and inks); `id` is the new step's stable id. `split`:
 * it split the picture into inks (the app saves a checkpoint first, as for "Split into CMYK").
 */
export function addAt(recipe: Recipe, registry: StepRegistry, gap: number, stepId: string): { recipe: Recipe; id: string; split: boolean } | { reason: string } {
  const res = place(recipe, registry, gap, stepId);
  if ("reason" in res) return res;
  return { recipe: res.recipe, id: res.recipe.steps[res.index]!.id, split: res.split };
}

/** Use step `stepId` instead of the one at `index`; `id` is the new step's stable id, `replaced` the old one's name. */
export function swapAt(recipe: Recipe, registry: StepRegistry, index: number, stepId: string): { recipe: Recipe; id: string; replaced: string } | { reason: string } {
  const res = swapStep(recipe, index, stepId, registry);
  return "reason" in res ? res : { recipe: res.recipe, id: res.recipe.steps[index]!.id, replaced: res.replaced };
}

/** Move the step at `from` into `gap` (the gap's index is counted before the move). */
export function moveToGap(recipe: Recipe, registry: StepRegistry, from: number, gap: number): ChainResult {
  return moveStep(recipe, from, gap > from ? gap - 1 : gap, registry);
}

export interface DropGap {
  gap: number;
  ok: boolean;
  /** Why the step can't go here. */
  reason?: string;
}

/** Every gap a dragged step could land in, except the two beside it (no change), and whether it fits there. */
export function dropGaps(recipe: Recipe, registry: StepRegistry, from: number): DropGap[] {
  const gaps: DropGap[] = [];
  for (let gap = 0; gap <= recipe.steps.length; gap++) {
    if (gap === from || gap === from + 1) continue;
    const res = moveToGap(recipe, registry, from, gap);
    gaps.push("reason" in res ? { gap, ok: false, reason: res.reason } : { gap, ok: true });
  }
  return gaps;
}

/** The hint while dragging the step at `from`: how many places it can go, or why none. */
export function dragHint(recipe: Recipe, registry: StepRegistry, from: number): string {
  const rs = recipe.steps[from];
  const def = rs && registry.get(rs.step);
  const title = def?.title ?? rs?.step ?? "This step";
  const n = dropGaps(recipe, registry, from).filter((g) => g.ok).length;
  if (n) return `${title} can go in ${n} other ${n === 1 ? "place: the highlighted gap" : "places: the highlighted gaps"}.`;
  if (!def) return `${title} has nowhere else to go.`;
  const input = def.input as StageKind, output = def.output as StageKind;
  const does = input === output ? `it works on ${STAGE_WORDS[input]}` : `it turns ${STAGE_WORDS[input]} into ${STAGE_WORDS[output]}`;
  return `${title} has nowhere else to go: ${does}, and only fits where the chain has ${STAGE_WORDS[input]}.`;
}

/**
 * A keyboard move (Alt+← / Alt+→ on a box, or the sidebar's Move left / Move right): the step at
 * `from` one place over, as a drop into the gap past its neighbour. The same rule as dragging it
 * there (`moveToGap`), so a refusal carries the reason the drag shows on that gap. `to` is the
 * step's new chain position.
 */
export function nudge(
  recipe: Recipe,
  registry: StepRegistry,
  from: number,
  dir: -1 | 1,
  /** Chain positions the strip doesn't show in its row (Independent inks: the lane steps, `stripHidden`). */
  hidden: ReadonlySet<number> = new Set(),
): { recipe: Recipe; gap: number; to: number } | { reason: string } {
  const rs = recipe.steps[from];
  if (!rs) return { reason: `There is no step ${from + 1}.` };
  const title = registry.get(rs.step)?.title ?? rs.step;
  const to = from + dir;
  if (to < 0 || to >= recipe.steps.length) return { reason: `${title} is already the ${dir < 0 ? "first" : "last"} step.` };
  // The drag offers no gap there either: the lanes have their own rows.
  if (hidden.has(from) || hidden.has(to)) return { reason: `${title} can't move across the ink lanes: each ink's steps are in its own row, and move along it.` };
  const gap = dir < 0 ? from - 1 : from + 2;
  const res = moveToGap(recipe, registry, from, gap);
  return "reason" in res ? res : { recipe: res.recipe, gap, to };
}

/** A step's place as the strip's row shows it (1 less for each hidden step before it): what "position N" counts. */
export function shownPlace(index: number, hidden: ReadonlySet<number> = new Set()): number {
  let n = index;
  for (const h of hidden) if (h < index) n--;
  return n;
}

/** What a screen reader hears after a keyboard move: the step and its new place (in a lane, its place in that lane). */
export const movedText = (title: string, to: number, laneName?: string) => `Moved ${title} to position ${to + 1}${laneName ? ` in the ${laneName} lane` : ""}.`;

/**
 * The "+" menu stays open only on the recipe it was opened on: after Undo, Redo or any other
 * edit its gap may point somewhere else, or past the end of the steps, so it closes.
 */
export function liveMenu<M extends { recipe: Recipe }>(menu: M | null, recipe: Recipe): M | null {
  return menu && menu.recipe === recipe ? menu : null;
}
