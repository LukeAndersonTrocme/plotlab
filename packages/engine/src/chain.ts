import { defaultParams } from "./params.ts";
import { newStepId, type Recipe, type RecipeStep } from "./recipe.ts";
import { drawingsEnterAt } from "./drawings.ts";
import { isSplitStep, newLaneIssue } from "./lanes.ts";
import { stageAfter, stageMismatch, stageOf } from "./stages.ts";
import type { AnyStep, StepRegistry } from "./step.ts";
import type { Ink, StageKind } from "./types.ts";

/**
 * Chain rules for reordering, adding and removing steps (ADR 0009). Steps may go
 * anywhere the data types allow; anything else gets a plain-language reason.
 */
export const STAGE_WORDS: Record<StageKind, string> = { image: "an image", layers: "layers", geometry: "lines", plot: "a plot" };

export interface ChainIssue {
  index: number;
  reason: string;
}

export type ChainResult = { recipe: Recipe } | { reason: string };

function advice(needs: StageKind, input: StageKind, registry: StepRegistry): string {
  if (needs === input) return `Move it earlier, while the chain still has ${STAGE_WORDS[needs]}.`;
  const maker = registry.list().find((s) => s.output === needs && s.input !== needs);
  return `Put it after a step that makes ${STAGE_WORDS[needs]}${maker ? `, like ${maker.title}` : ""}.`;
}

/** Every place an enabled step receives the wrong kind of data. */
export function checkChain(input: StageKind, steps: RecipeStep[], registry: StepRegistry): ChainIssue[] {
  const issues: ChainIssue[] = [];
  let at = stageOf(input);
  steps.forEach((rs, index) => {
    if (rs.enabled === false) return;
    const def = registry.get(rs.step);
    if (!def) {
      issues.push({ index, reason: `Unknown step "${rs.step}".` });
      return;
    }
    const needs = def.input as StageKind;
    const miss = stageMismatch(at, def, rs);
    if (miss === "kind") {
      issues.push({
        index,
        reason: `${def.title} needs ${STAGE_WORDS[needs]}, but at that point the chain has ${STAGE_WORDS[at.kind]}. ${advice(needs, input, registry)}`,
      });
    } else if (miss) issues.push({ index, reason: miss.reason });
    at = stageAfter(at, def, rs);
  });
  return issues;
}

/**
 * The edited chain, if it fits: as a whole (`checkChain`) and, in a split recipe, in every
 * ink's lane (`newLaneIssue`: the edit mustn't break a lane that worked).
 */
export function validated(recipe: Recipe, steps: RecipeStep[], registry: StepRegistry, prefix = ""): ChainResult {
  const issues = checkChain(recipe.input, steps, registry);
  if (issues.length) return { reason: prefix + issues[0]!.reason };
  const next = { ...recipe, steps };
  const lane = newLaneIssue(recipe, next, registry);
  return lane ? { reason: prefix + lane.reason } : { recipe: next };
}

/** Move the step at `from` so it ends up at index `to`. */
export function moveStep(recipe: Recipe, from: number, to: number, registry: StepRegistry): ChainResult {
  const steps = [...recipe.steps];
  const [moved] = steps.splice(from, 1);
  if (!moved) return { reason: `There is no step ${from + 1}.` };
  steps.splice(Math.max(0, Math.min(to, steps.length)), 0, moved);
  return validated(recipe, steps, registry);
}

/** Add a step with default params at `at`, or at the first place it fits. */
export function insertStep(
  recipe: Recipe,
  stepId: string,
  registry: StepRegistry,
  at?: number,
): { recipe: Recipe; index: number } | { reason: string } {
  const def = registry.get(stepId);
  if (!def) return { reason: `Unknown step "${stepId}".` };
  const id = newStepId(recipe.steps.map((s) => s.id), def.id);
  const fresh: RecipeStep = { id, step: def.id, version: def.version, params: defaultParams(def.params), enabled: true };
  const positions = at === undefined ? [...Array(recipe.steps.length + 1).keys()] : [at];
  let reason = "";
  for (const i of positions) {
    const steps = [...recipe.steps];
    steps.splice(i, 0, fresh);
    const res = validated(recipe, steps, registry);
    if ("recipe" in res) return { recipe: withStepInks(res.recipe, def), index: i };
    reason ||= res.reason;
  }
  // A lane the step would break at the place asked for: that's the reason.
  if (at !== undefined && !checkChain(recipe.input, [...recipe.steps.slice(0, at), fresh, ...recipe.steps.slice(at)], registry).length) return { reason };
  // Prefer the reason about the new step itself (it's the one the person is placing).
  const end = [...recipe.steps, fresh];
  const own = checkChain(recipe.input, end, registry).find((x) => x.index === end.length - 1);
  return { reason: own?.reason ?? reason };
}

/**
 * The recipe with a step's default inks (`layerInks` on the step) added: inks the recipe
 * lacks are appended, and layers without an ink are pointed at theirs. Inks and layer
 * assignments the recipe already has are kept, and a pen it already has under the same name
 * (your own Black, when a split needs a black) is used rather than joined by a second one.
 */
export function withStepInks(recipe: Recipe, def: AnyStep): Recipe {
  const defaults = def.layerInks as Record<string, Ink> | undefined;
  if (!defaults) return recipe;
  const inks = [...recipe.inks];
  const layerInks = { ...recipe.layerInks };
  const named = (name: string) => inks.find((i) => i.name.trim().toLowerCase() === name.toLowerCase());
  for (const [layer, ink] of Object.entries(defaults)) {
    const own = inks.find((i) => i.id === ink.id) ?? named(ink.name);
    if (!own) inks.push({ ...ink });
    if (!(layer in layerInks)) layerInks[layer] = (own ?? ink).id;
  }
  return { ...recipe, inks, layerInks };
}

/**
 * Put the step `stepId` (default settings) in the place of the one at `index`. Only a step
 * that does the same conversion can take over (image → layers for Threshold), which is what
 * "+" can't add: the chain already has a step doing it. Steps that split the picture into
 * inks go through `splitWith`, and a step with settings for single inks stays put.
 */
export function swapStep(
  recipe: Recipe,
  index: number,
  stepId: string,
  registry: StepRegistry,
): { recipe: Recipe; index: number; replaced: string } | { reason: string } {
  const def = registry.get(stepId);
  if (!def) return { reason: `Unknown step "${stepId}".` };
  const old = recipe.steps[index];
  const oldDef = old && registry.get(old.step);
  if (!old || !oldDef) return { reason: `There is no step ${index + 1}.` };
  const no = `${def.title} can't take the place of ${oldDef.title}: `;
  if (def.id === oldDef.id) return { reason: `${no}it's the same step.` };
  if (def.input === def.output || def.input !== oldDef.input || def.output !== oldDef.output) return { reason: `${no}they don't do the same job.` };
  if (isSplitStep(def) || isSplitStep(oldDef)) return { reason: `${no}splitting the picture into inks changes the steps after it too.` };
  if (old.enabled === false) return { reason: `${no}it's switched off.` };
  if (old.layers !== undefined || Object.keys(old.layerParams ?? {}).length) return { reason: `${no}it has its own settings for some inks.` };
  const others = recipe.steps.filter((_, i) => i !== index).map((s) => s.id);
  const fresh: RecipeStep = { id: newStepId(others, def.id), step: def.id, version: def.version, params: defaultParams(def.params), enabled: true };
  const res = validated(recipe, recipe.steps.map((s, i) => (i === index ? fresh : s)), registry, no);
  return "reason" in res ? res : { recipe: withStepInks(res.recipe, def), index, replaced: oldDef.title };
}

export function removeStep(recipe: Recipe, index: number, registry: StepRegistry): ChainResult {
  const def = registry.get(recipe.steps[index]?.step ?? "");
  const steps = recipe.steps.filter((_, i) => i !== index);
  return validated(recipe, steps, registry, `Removing ${def?.title ?? "this step"} would break the chain: `);
}

const RANK: Record<StageKind, number> = { image: 0, layers: 1, geometry: 2, plot: 3 };

export interface EntryResult {
  recipe: Recipe;
  /** True when the entry stage changed. */
  changed: boolean;
  /** Titles of steps switched off because they come before the new entry stage. */
  switchedOff: string[];
  /** Titles of leading steps switched back on because the source now enters earlier. */
  switchedOn: string[];
  /** What still doesn't fit (plain language), if anything. */
  issues: ChainIssue[];
}

/**
 * Set the chain's entry stage to where a new source enters (an SVG enters as lines,
 * multi-page TIFF separations as layers). Leading steps that belong before that stage are
 * switched off, not removed, and marked `offForEntry`; marked steps are switched back on when a
 * source enters earlier again. Steps switched off by hand are never touched.
 */
export function enterAt(recipe: Recipe, stage: StageKind, registry: StepRegistry): EntryResult {
  if (recipe.input === stage) return { recipe, changed: false, switchedOff: [], switchedOn: [], issues: checkChain(stage, recipe.steps, registry) };
  const steps = recipe.steps.map((s) => ({ ...s }));
  const title = (s: RecipeStep) => registry.get(s.step)?.title ?? s.step;
  const rankOf = (s: RecipeStep) => RANK[(registry.get(s.step)?.input ?? "plot") as StageKind];
  const switchedOff: string[] = [];
  const switchedOn: string[] = [];
  if (RANK[stage] > RANK[recipe.input]) {
    for (const s of steps) {
      if (s.enabled === false) continue;
      if (!registry.get(s.step) || rankOf(s) >= RANK[stage]) break;
      s.enabled = false;
      s.offForEntry = true;
      switchedOff.push(title(s));
    }
  } else {
    // Only steps this function switched off, and only those that belong at or after the new
    // entry: this undoes the earlier switch. If the chain still doesn't fit (a step before
    // them was switched off by hand), `issues` says so.
    for (const s of steps) {
      if (s.enabled !== false || !s.offForEntry || !registry.get(s.step) || rankOf(s) < RANK[stage]) continue;
      s.enabled = true;
      delete s.offForEntry;
      switchedOn.push(title(s));
    }
  }
  return { recipe: { ...recipe, input: stage, steps, ...drawingsEnterAt(recipe, stage, registry) }, changed: true, switchedOff, switchedOn, issues: checkChain(stage, steps, registry) };
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** What to tell the person after `enterAt`, or null when nothing changed and everything fits. */
export function describeEntry(source: string, stage: StageKind, res: EntryResult): string | null {
  if (!res.changed && !res.issues.length) return null;
  const parts = [`${source} enters as ${STAGE_WORDS[stage]}, so the chain now starts there.`];
  const n = res.switchedOff.length;
  if (n) parts.push(`Switched off ${list(res.switchedOff)}: ${n === 1 ? "it works" : "they work"} before that stage, and ${n === 1 ? "stays" : "stay"} in the recipe for when you open an image again.`);
  if (res.switchedOn.length) parts.push(`Switched ${list(res.switchedOn)} back on.`);
  if (res.issues.length) parts.push(`The recipe doesn't fit yet: ${res.issues[0]!.reason}`);
  return parts.join(" ");
}
