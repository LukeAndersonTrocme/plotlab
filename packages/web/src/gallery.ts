import type { Recipe } from "@plotlab/engine";
import { allSteps, applyPreset, presets, starterSteps } from "@plotlab/steps";
import { autoCheckpoint } from "./checkpoints.ts";
import { nameAfterPreset } from "./drawings.ts";
import { targetLabel } from "./setup.ts";
import type { Checkpoint, ProjectStore } from "./storage/index.ts";

/**
 * The preset gallery (top bar, Presets): every preset drawn on your own picture and page.
 * Picking one saves the current recipe as a checkpoint first, then replaces the steps.
 */

/** Fits a recipe to where the current source enters the chain (App's `enter`). */
export type Fit = (r: Recipe) => { recipe: Recipe; note: string | null };

export interface GalleryItem {
  id: string;
  title: string;
  summary: string;
  /** The recipe this preset would give you: what its picture is drawn from. */
  recipe: Recipe;
  /** What else it changes besides the steps (the output), or null. */
  change: string | null;
  /**
   * A ready-made picture of the real result (a path under the site's base), for a preset whose
   * slow steps the gallery skips on your picture (#110); drawn on the sample, so it says Example.
   */
  example?: string;
}

/**
 * The gallery's last pictures for one image, so reopening shows them (dimmed) while the new
 * ones draw. Holds one image at a time: remembering another image empties it first.
 */
export class GalleryCache {
  private image: string | null = null;
  private pics: Record<string, Blob> = {};
  remember(image: string, key: string, png: Blob): void {
    if (image !== this.image) {
      this.image = image;
      this.pics = {};
    }
    this.pics[key] = png;
  }
  recall(image: string): Record<string, Blob> {
    return image === this.image ? { ...this.pics } : {};
  }
}

/** The gallery's first tile (#110): start over from Ink density alone. Not a preset. */
export const BUILD_OWN = "build-your-own";
const BUILD_TITLE = "Build your own";

/** Slow steps (run on demand), except Stroke order: drawing in traced order looks the same. */
const SLOW = new Set(allSteps.filter((d) => d.cost === "on-demand" && d.id !== "order").map((d) => d.id));

/** The recipe a tile gives you: the preset's, or Build your own's (untitled, from no preset). */
function startFrom(current: Recipe, id: string): Recipe {
  if (id !== BUILD_OWN) return applyPreset(current, id);
  const { title: _t, preset: _p, edited: _e, ...rest } = current;
  return { ...rest, input: "image", steps: starterSteps() };
}

const labels = ({ title, preset, edited }: Recipe) => ({ ...(title !== undefined && { title }), ...(preset !== undefined && { preset, edited: true }), ...(preset === undefined && edited !== undefined && { edited }) });

const titleOf = (id: string) => (id === BUILD_OWN ? BUILD_TITLE : presets.find((x) => x.id === id)?.title);

/** "Switches the output to …" when a preset changes the output; null when it keeps it. */
export function presetChange(before: Recipe, after: Recipe): string | null {
  if (JSON.stringify(before.target) === JSON.stringify(after.target)) return null;
  const label = targetLabel(after.target.kind);
  return after.target.kind !== before.target.kind ? `Switches the output to ${label}` : `Changes the ${label} settings`;
}

export function galleryItems(current: Recipe, fit: Fit): GalleryItem[] {
  const own: GalleryItem = {
    id: BUILD_OWN,
    title: BUILD_TITLE,
    summary: "Just your picture and Ink density. Add the steps you want with +.",
    recipe: fit(startFrom(current, BUILD_OWN)).recipe,
    change: null,
  };
  return [
    own,
    ...presets.map((p) => {
      const recipe = fit(applyPreset(current, p.id)).recipe;
      const slow = p.steps.some((s) => SLOW.has(s.step));
      return { id: p.id, title: p.title, summary: p.summary, recipe, change: presetChange(current, recipe), ...(slow && { example: `presets/${p.id}.png` }) };
    }),
  ];
}

/**
 * Picks a preset. The current recipe is saved as a checkpoint first (unless it already is
 * one); if that save fails, the error is thrown and nothing changes. Without storage
 * (`project` null) the preset still applies, and Back undoes it. A preset with a target
 * switches to it and keeps you there.
 */
export async function pickPreset(
  project: ProjectStore | null,
  current: Recipe,
  id: string,
  fit: Fit,
  now?: number,
): Promise<{ recipe: Recipe; saved: { checkpoint: Checkpoint; created: boolean } | null; message: string }> {
  const title = titleOf(id);
  if (!title) throw new Error(`unknown preset "${id}"`);
  const saved = project ? await autoCheckpoint(project, { recipe: current, name: `Before “${title}”`, now }) : null;
  const fitted = fit(startFrom(current, id));
  const note = fitted.note;
  // The work takes the preset's name; "· edited" shows after the first change (#108).
  // Build your own is untitled.
  // With several drawings the title is the page's, so the preset only names its drawing.
  const recipe: Recipe = current.drawings
    ? nameAfterPreset({ ...fitted.recipe, ...labels(current) }, title)
    : id === BUILD_OWN
      ? fitted.recipe
      : { ...fitted.recipe, title, preset: id, edited: false };
  // "Switches the output to …" → "… and switched the output to …".
  const change = presetChange(current, recipe)?.replace(/^Switches/, "switched").replace(/^Changes/, "changed");
  const applied = id === BUILD_OWN ? "Started over with just Ink density: add the steps you want with +." : `Applied “${title}”${change ? ` and ${change}` : ""}.`;
  const after = saved ? " Your previous settings are saved as a checkpoint." : " Checkpoints are off, so it wasn't saved first: Back undoes this.";
  return { recipe, saved, message: applied + after + (note ? `\n${note}` : "") };
}
